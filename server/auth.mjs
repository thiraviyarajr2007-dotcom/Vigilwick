import { createHash, createHmac, createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto';

const SESSION_SECONDS = 7 * 24 * 3600;
const FLOW_SECONDS = 600;
const id = () => randomBytes(32).toString('base64url');
const hash = (s) => createHmac('sha256', process.env.SESSION_SECRET || '').update(s).digest('hex');
const key = () => {
  const value = process.env.TOKEN_ENCRYPTION_KEY || '';
  if (!/^[a-f0-9]{64}$/i.test(value)) throw new Error('TOKEN_ENCRYPTION_KEY must be 32 bytes of hex');
  return Buffer.from(value, 'hex');
};
export function configured() {
  return Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET && process.env.APP_URL &&
    process.env.GITHUB_CALLBACK_URL && process.env.SESSION_SECRET?.length >= 32 &&
    /^[a-f0-9]{64}$/i.test(process.env.TOKEN_ENCRYPTION_KEY || '') &&
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}
function appOrigin() {
  const url = new URL(process.env.APP_URL);
  if (url.pathname !== '/' || url.search || url.hash || (url.protocol !== 'https:' && url.hostname !== '127.0.0.1' && url.hostname !== 'localhost')) throw new Error('Invalid APP_URL');
  return url.origin;
}
function callback() {
  const url = new URL(process.env.GITHUB_CALLBACK_URL);
  if (url.origin !== appOrigin() || url.pathname !== '/api/auth/github/callback' || url.search || url.hash) throw new Error('Invalid GITHUB_CALLBACK_URL');
  return url.href;
}
function cookie(req, name) {
  const match = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(`${name}=`));
  return match?.slice(name.length + 1) || '';
}
function setCookie(res, name, value, maxAge) {
  const secure = appOrigin().startsWith('https:') ? '; Secure' : '';
  res.setHeader('Set-Cookie', [...(res.getHeader('Set-Cookie') || []), `${name}=${value}; Path=/; HttpOnly; SameSite=Lax${secure}; Max-Age=${maxAge}`]);
}
async function redis(...args) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  if (!/^https:\/\//.test(url || '')) throw new Error('Redis URL must use HTTPS');
  const response = await fetch(`${url.replace(/\/$/, '')}`, {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args), signal: AbortSignal.timeout(5000), cache: 'no-store',
  });
  if (!response.ok) throw new Error('Session store unavailable');
  const data = await response.json();
  if (data.error) throw new Error('Session store unavailable');
  return data.result;
}
function encrypt(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}
function decrypt(value) {
  const bytes = Buffer.from(value, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key(), bytes.subarray(0, 12));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
}
function safeProfile(profile) {
  return { id: profile.id, login: profile.login, avatar_url: profile.avatar_url, html_url: profile.html_url };
}
function equal(a, b) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export async function session(req) {
  if (!configured()) return null;
  const sid = cookie(req, 'vw_session');
  if (!/^[\w-]{43}$/.test(sid)) return null;
  const raw = await redis('GET', `vw:s:${hash(sid)}`);
  if (!raw) return null;
  const record = JSON.parse(raw);
  if (record.expires <= Date.now()) return null;
  return { sid, record, token: decrypt(record.token) };
}
export function sameOrigin(req) {
  try { return new URL(req.headers.origin).origin === appOrigin(); } catch { return false; }
}
export async function login(res) {
  if (!configured()) throw new Error('GitHub sign-in is not configured');
  const redirect = callback();
  const state = id(), verifier = id(), nonce = id();
  await redis('SET', `vw:f:${hash(state)}`, JSON.stringify({ verifier: encrypt(verifier), nonce: hash(nonce) }), 'EX', FLOW_SECONDS);
  setCookie(res, 'vw_flow', nonce, FLOW_SECONDS);
  const url = new URL('https://github.com/login/oauth/authorize');
  url.searchParams.set('client_id', process.env.GITHUB_CLIENT_ID);
  url.searchParams.set('redirect_uri', redirect);
  url.searchParams.set('state', state);
  url.searchParams.set('scope', '');
  url.searchParams.set('code_challenge', createHash('sha256').update(verifier).digest('base64url'));
  url.searchParams.set('code_challenge_method', 'S256');
  res.writeHead(302, { Location: url.href, 'Cache-Control': 'no-store' }); res.end();
}
export async function complete(req, res, query) {
  if (!configured()) throw new Error('GitHub sign-in is not configured');
  callback();
  const state = query.get('state') || '';
  const nonce = cookie(req, 'vw_flow');
  setCookie(res, 'vw_flow', '', 0);
  if (!/^[\w-]{43}$/.test(state) || !/^[\w-]{43}$/.test(nonce)) throw new Error('Invalid or expired authorization');
  const raw = await redis('GETDEL', `vw:f:${hash(state)}`);
  if (!raw) throw new Error('Invalid or expired authorization');
  const flow = JSON.parse(raw);
  if (!equal(flow.nonce, hash(nonce))) throw new Error('Invalid or expired authorization');
  if (query.has('error')) { res.writeHead(302, { Location: '/?auth=denied', 'Cache-Control': 'no-store' }); res.end(); return; }
  const code = query.get('code') || '';
  if (!/^[\w-]{1,256}$/.test(code)) throw new Error('Missing authorization code');
  const response = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: process.env.GITHUB_CLIENT_ID, client_secret: process.env.GITHUB_CLIENT_SECRET,
      code, redirect_uri: callback(), code_verifier: decrypt(flow.verifier) }), signal: AbortSignal.timeout(8000), cache: 'no-store',
  });
  if (!response.ok) throw new Error('GitHub authorization failed');
  const result = await response.json();
  if (!result.access_token || result.error || (result.scope || '').trim()) throw new Error('GitHub authorization failed or granted unexpected permissions');
  const profileResponse = await fetch('https://api.github.com/user', {
    headers: { Authorization: `Bearer ${result.access_token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'Vigilwick' }, signal: AbortSignal.timeout(8000), cache: 'no-store',
  });
  if (!profileResponse.ok) throw new Error('Could not identify GitHub account');
  const profile = safeProfile(await profileResponse.json());
  if (!Number.isSafeInteger(profile.id) || !/^[\w-]+$/.test(profile.login || '')) throw new Error('Invalid GitHub profile');
  const previous = cookie(req, 'vw_session');
  if (/^[\w-]{43}$/.test(previous)) await redis('DEL', `vw:s:${hash(previous)}`);
  const sid = id();
  const record = { profile, token: encrypt(result.access_token), expires: Date.now() + SESSION_SECONDS * 1000,
    tokenExpires: result.expires_in ? Date.now() + result.expires_in * 1000 : null };
  await redis('SET', `vw:s:${hash(sid)}`, JSON.stringify(record), 'EX', SESSION_SECONDS);
  setCookie(res, 'vw_session', sid, SESSION_SECONDS);
  res.writeHead(302, { Location: '/?auth=connected', 'Cache-Control': 'no-store' }); res.end();
}
export async function clear(req, res, disconnect = false) {
  const active = await session(req);
  if (disconnect && active) {
    const basic = Buffer.from(`${process.env.GITHUB_CLIENT_ID}:${process.env.GITHUB_CLIENT_SECRET}`).toString('base64');
    const response = await fetch(`https://api.github.com/applications/${encodeURIComponent(process.env.GITHUB_CLIENT_ID)}/token`, {
      method: 'DELETE', headers: { Authorization: `Basic ${basic}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'User-Agent': 'Vigilwick' },
      body: JSON.stringify({ access_token: active.token }), signal: AbortSignal.timeout(8000), cache: 'no-store',
    });
    if (response.status !== 204 && response.status !== 404) throw new Error('GitHub revocation failed; account is still connected');
  }
  if (active) await redis('DEL', `vw:s:${hash(active.sid)}`);
  setCookie(res, 'vw_session', '', 0);
}
export async function invalidate(req, res) {
  await clear(req, res);
}
export { safeProfile };
