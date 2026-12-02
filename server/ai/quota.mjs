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

const ATOMIC_INCR_EXPIRE_LUA =
  "local c = redis.call('INCR', KEYS[1]); if c == 1 then redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1])) end; return c";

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

async function atomicIncrementWindow(env, fetchImpl, key, ttlSeconds, limit) {
  const count = Number(
    await redisCommand(env, fetchImpl, 'EVAL', ATOMIC_INCR_EXPIRE_LUA, 1, key, ttlSeconds),
  );
  if (!Number.isFinite(count) || count < 1) {
    throw new Error('Invalid Redis quota counter');
  }
  return { count, allowed: count <= limit };
}

/**
 * Enforces durable distributed AI request quotas in Upstash Redis under a separate
 * `vw:q:*` namespace using atomic Lua `EVAL` (`INCR` + conditional `EXPIRE`).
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
    const [actorRes, globalRes] = await Promise.all([
      atomicIncrementWindow(env, fetchImpl, actorKey, 3600, actorLimit),
      atomicIncrementWindow(env, fetchImpl, globalKey, 86400, globalLimit),
    ]);

    if (!actorRes.allowed) {
      return { allowed: false, reason: 'actor-quota-exceeded', count: actorRes.count, limit: actorLimit };
    }
    if (!globalRes.allowed) {
      return { allowed: false, reason: 'global-quota-exceeded', count: globalRes.count, limit: globalLimit };
    }
    return { allowed: true, actorCount: actorRes.count, globalCount: globalRes.count };
  } catch {
    // Fail safely into deterministic mode when Redis cannot enforce quotas.
    return { allowed: false, reason: 'quota-unavailable' };
  }
}
