import { createHash } from 'node:crypto';

function hashIp(ip) {
  return createHash('sha256').update(String(ip || 'unknown')).digest('hex').slice(0, 16);
}

export function redisQuotaConfigured(env = process.env) {
  return Boolean(
    env.UPSTASH_REDIS_REST_URL &&
      /^https:\/\//.test(env.UPSTASH_REDIS_REST_URL) &&
      env.UPSTASH_REDIS_REST_TOKEN,
  );
}

/**
 * Single atomic Redis Lua script evaluating BOTH actor and global limits before
 * committing either counter. Prevents rejected actor requests from consuming
 * global quota (BUG-001) and sets TTL on first increment.
 */
export const ATOMIC_DUAL_QUOTA_LUA = [
  "local actor = tonumber(redis.call('GET', KEYS[1]) or '0')",
  'if actor >= tonumber(ARGV[2]) then',
  "  return {0, 'actor-quota-exceeded', actor, tonumber(redis.call('GET', KEYS[2]) or '0')}",
  'end',
  "local global = tonumber(redis.call('GET', KEYS[2]) or '0')",
  'if global >= tonumber(ARGV[4]) then',
  "  return {0, 'global-quota-exceeded', actor, global}",
  'end',
  "local newActor = redis.call('INCR', KEYS[1])",
  'if newActor == 1 then redis.call(\'EXPIRE\', KEYS[1], tonumber(ARGV[1])) end',
  "local newGlobal = redis.call('INCR', KEYS[2])",
  'if newGlobal == 1 then redis.call(\'EXPIRE\', KEYS[2], tonumber(ARGV[3])) end',
  "return {1, 'ok', newActor, newGlobal}",
].join('\n');

async function redisCommand(env, fetchImpl, ...args) {
  const url = env.UPSTASH_REDIS_REST_URL.replace(/\/$/, '');
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(4000),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('Redis quota store unavailable');
  const data = await res.json();
  if (data.error) throw new Error('Redis quota error');
  return data.result;
}

/**
 * Enforces durable distributed AI request quotas in Upstash Redis under a separate
 * `vw:q:*` namespace using a single atomic Lua `EVAL`.
 * Fails safely into deterministic mode if Redis is unconfigured or unreachable.
 */
export async function checkDistributedAiQuota({
  env = process.env,
  fetchImpl = fetch,
  userId = null,
  clientIp = 'unknown',
} = {}) {
  if (!redisQuotaConfigured(env)) {
    return { allowed: false, reason: 'quota-unconfigured' };
  }

  const userLimit = Math.max(1, Number(env.AI_QUOTA_USER_HOURLY || 10));
  const guestLimit = Math.max(1, Number(env.AI_QUOTA_GUEST_HOURLY || 3));
  const globalLimit = Math.max(1, Number(env.AI_QUOTA_GLOBAL_DAILY || 200));

  const now = new Date();
  const hourKey = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(
    now.getUTCDate(),
  ).padStart(2, '0')}${String(now.getUTCHours()).padStart(2, '0')}`;
  const dayKey = hourKey.slice(0, 8);

  const actorKey = userId
    ? `vw:q:user:${String(userId)}:h:${hourKey}`
    : `vw:q:guest:${hashIp(clientIp)}:h:${hourKey}`;
  const actorLimit = userId ? userLimit : guestLimit;
  const globalKey = `vw:q:global:d:${dayKey}`;

  try {
    const result = await redisCommand(
      env,
      fetchImpl,
      'EVAL',
      ATOMIC_DUAL_QUOTA_LUA,
      2,
      actorKey,
      globalKey,
      3600,
      actorLimit,
      86400,
      globalLimit,
    );

    if (!Array.isArray(result) || result.length < 4) {
      throw new Error('Invalid Redis quota response');
    }

    const [ok, reason, actorCount, globalCount] = result;
    if (Number(ok) !== 1) {
      return {
        allowed: false,
        reason: String(reason || 'quota-exceeded'),
        count: reason === 'global-quota-exceeded' ? Number(globalCount) : Number(actorCount),
        limit: reason === 'global-quota-exceeded' ? globalLimit : actorLimit,
      };
    }

    return {
      allowed: true,
      actorCount: Number(actorCount),
      globalCount: Number(globalCount),
    };
  } catch {
    // Fail safely into deterministic mode when Redis cannot enforce quotas.
    return { allowed: false, reason: 'quota-unavailable' };
  }
}
