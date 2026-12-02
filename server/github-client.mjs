const cache = new Map();
const inflight = new Map();
const rates = new Map();
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
export class GithubError extends Error {
  constructor(status, message) { super(message); this.statusCode = status; }
}
export function rateFor(identity) { return rates.get(identity) || null; }
export function createGithubClient(token, identity = 'guest') {
  const service = !token && process.env.GITHUB_TOKEN ? process.env.GITHUB_TOKEN : null;
  const credential = token || service;
  const rateKey = token ? identity : service ? 'service' : 'anonymous';
  async function request(path, accept = 'application/vnd.github+json') {
    if (!path.startsWith('/') || path.startsWith('//')) throw new GithubError(400, 'Invalid GitHub path');
    const publicCache = /^\/repos\/[\w.-]+\/[\w.-]+/.test(path);
    const key = `${rateKey}:${accept}:${path}`;
    const cached = publicCache ? cache.get(key) : null;
    if (cached && cached.expires > Date.now()) return cached.value;
    if (inflight.has(key)) return inflight.get(key);
    const work = (async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const response = await fetch(`https://api.github.com${path}`, { headers: {
          Accept: accept, 'User-Agent': 'Vigilwick-Archive/1.0', ...(credential ? { Authorization: `Bearer ${credential}` } : {})
        }, signal: AbortSignal.timeout(9000), cache: 'no-store' });
        const h = response.headers;
        const limit = Number(h.get('x-ratelimit-limit'));
        const remaining = Number(h.get('x-ratelimit-remaining'));
        const used = Number(h.get('x-ratelimit-used'));
        const reset = Number(h.get('x-ratelimit-reset'));
        if (h.has('x-ratelimit-limit')) rates.set(rateKey, { resource: h.get('x-ratelimit-resource') || 'core', limit, remaining, used, resetAt: new Date(reset * 1000).toISOString(),
          error: response.status === 429 || response.status === 403 ? remaining === 0 ? 'primary' : 'secondary' : null });
        if (response.status === 401) throw new GithubError(401, 'GitHub authorization expired. Connect again.');
        if (response.status === 404) throw new GithubError(404, 'Repository not found');
        if (response.status === 403 || response.status === 429) throw new GithubError(response.status === 403 && remaining !== 0 ? 403 : 429,
          remaining === 0 ? 'GitHub API rate limit exceeded' : 'GitHub limited the request; retry later');
        if (response.status >= 500 && attempt < 2) {
          const retryAfter = Math.min(Number(h.get('retry-after') || 0) * 1000, 4000);
          await wait(Math.max(retryAfter, 300 * 2 ** attempt + Math.random() * 200)); continue;
        }
        if (!response.ok) throw new GithubError(response.status, `GitHub answered ${response.status}`);
        const value = (h.get('content-type') || '').includes('application/json') ? await response.json() : await response.text();
        if (publicCache) cache.set(key, { value, expires: Date.now() + 120_000 });
        return value;
      }
    })().finally(() => inflight.delete(key));
    inflight.set(key, work);
    return work;
  }
  return { request, rateKey };
}
