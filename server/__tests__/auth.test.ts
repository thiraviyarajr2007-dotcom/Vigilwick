import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { complete, configured, login, session, clear } from '../auth.mjs';
import { createGithubClient, rateFor } from '../github-client.mjs';

class ResponseStub {
  headers: Record<string, any> = {};
  status = 0;
  setHeader(name: string, value: any) { this.headers[name] = value; }
  getHeader(name: string) { return this.headers[name]; }
  writeHead(status: number, headers: Record<string, string>) { this.status = status; Object.assign(this.headers, headers); }
  end() {}
}
const db = new Map<string, string>();
const original = { ...process.env };
let calls: Array<{ url: string; init: any }>;
const fetchMock = vi.fn(async (url: string, init: any = {}) => {
  calls.push({ url, init });
  if (url.includes('redis.example')) {
    const [command, key, value] = JSON.parse(init.body);
    let result: any = null;
    if (command === 'SET') { db.set(key, value); result = 'OK'; }
    if (command === 'GET' || command === 'GETDEL') { result = db.get(key) || null; if (command === 'GETDEL') db.delete(key); }
    if (command === 'DEL') { result = Number(db.delete(key)); }
    return new Response(JSON.stringify({ result }), { status: 200 });
  }
  if (url.includes('/oauth/access_token')) return new Response(JSON.stringify({ access_token: 'fake-secret', scope: '' }), { status: 200 });
  if (url.endsWith('/user')) return new Response(JSON.stringify({ id: 42, login: 'testuser', avatar_url: 'https://avatars.githubusercontent.com/u/42', html_url: 'https://github.com/testuser' }), { status: 200 });
  if (url.includes('/applications/')) return new Response(null, { status: 204 });
  return new Response(JSON.stringify({ id: 1 }), { status: 200, headers: { 'content-type': 'application/json', 'x-ratelimit-limit': '5000', 'x-ratelimit-remaining': '4999', 'x-ratelimit-used': '1', 'x-ratelimit-reset': '1893456000', 'x-ratelimit-resource': 'core' } });
});
function getCookie(res: ResponseStub, name: string) {
  return (res.headers['Set-Cookie'] || []).find((v: string) => v.startsWith(`${name}=`))?.split(';')[0];
}
function setup() {
  process.env.GITHUB_CLIENT_ID = 'client'; process.env.GITHUB_CLIENT_SECRET = 'secret';
  process.env.APP_URL = 'https://vigilwick.vercel.app';
  process.env.GITHUB_CALLBACK_URL = 'https://vigilwick.vercel.app/api/auth/github/callback';
  process.env.SESSION_SECRET = '0123456789abcdef0123456789abcdef';
  process.env.TOKEN_ENCRYPTION_KEY = 'a'.repeat(64);
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'redis-secret';
}
beforeEach(() => { setup(); db.clear(); calls = []; vi.stubGlobal('fetch', fetchMock); fetchMock.mockClear(); });
afterEach(() => { process.env = { ...original }; vi.unstubAllGlobals(); });

describe('GitHub OAuth flow (mocked upstream)', () => {
  it('uses empty scope and S256; stores encrypted token; persists and invalidates session', async () => {
    const start = new ResponseStub(); await login(start as any);
    const destination = new URL(start.headers.Location);
    expect(destination.searchParams.get('scope')).toBe('');
    expect(destination.searchParams.get('code_challenge_method')).toBe('S256');
    const flowCookie = getCookie(start, 'vw_flow');
    const finish = new ResponseStub();
    await complete({ headers: { cookie: flowCookie } } as any, finish as any,
      new URLSearchParams({ state: destination.searchParams.get('state')!, code: 'one-time-code' }));
    const saved = [...db.values()].find(v => v.includes('testuser'))!;
    expect(saved).not.toContain('fake-secret');
    const request = { headers: { cookie: getCookie(finish, 'vw_session') } } as any;
    expect((await session(request))?.record.profile.login).toBe('testuser');
    expect((await session({ headers: { cookie: 'vw_session=invalid' } } as any))).toBeNull();
    await clear(request, new ResponseStub() as any, true);
    expect(await session(request)).toBeNull();
    expect(calls.some(c => c.url.includes('/applications/') && c.init.method === 'DELETE')).toBe(true);
    await expect(complete({ headers: { cookie: flowCookie } } as any, new ResponseStub() as any,
      new URLSearchParams({ state: destination.searchParams.get('state')!, code: 'one-time-code' }))).rejects.toThrow('Invalid or expired');
  });
  it('rejects callback without matching browser nonce before code exchange', async () => {
    const start = new ResponseStub(); await login(start as any);
    const state = new URL(start.headers.Location).searchParams.get('state')!;
    await expect(complete({ headers: { cookie: 'vw_flow=wrong' } } as any, new ResponseStub() as any,
      new URLSearchParams({ state, code: 'code' }))).rejects.toThrow();
    expect(calls.some(c => c.url.includes('/oauth/access_token'))).toBe(false);
  });
  it('remains unconfigured without durable storage', () => { delete process.env.UPSTASH_REDIS_REST_TOKEN; expect(configured()).toBe(false); });
});
describe('GitHub request isolation (mocked upstream)', () => {
  it('uses user credential for user, service credential for guest, and real rate headers', async () => {
    process.env.GITHUB_TOKEN = 'service-secret';
    await createGithubClient('user-secret', 'user:42').request('/repos/example/one');
    await createGithubClient(null, 'guest').request('/repos/example/two');
    const githubCalls = calls.filter(c => c.url.includes('api.github.com/repos'));
    expect(githubCalls[0].init.headers.Authorization).toBe('Bearer user-secret');
    expect(githubCalls[1].init.headers.Authorization).toBe('Bearer service-secret');
    expect(rateFor('user:42')?.remaining).toBe(4999);
    expect(rateFor('service')?.resource).toBe('core');
  });
});
