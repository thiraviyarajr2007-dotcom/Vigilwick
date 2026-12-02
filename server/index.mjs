import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAiRouter } from './ai/router.mjs';
import { checkDistributedAiQuota, redisQuotaConfigured } from './ai/quota.mjs';
import { sanitizeText } from './ai/schema.mjs';
import { configured, login, complete, session, clear, sameOrigin, invalidate } from './auth.mjs';
import { analyzeRepository, computeReading } from './core-bundle.mjs';
import { createGithubClient, rateFor } from './github-client.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

function loadLocalEnv() {
  for (const filename of ['.env', '.env.local']) {
    const filePath = path.join(ROOT_DIR, filename);
    if (fs.existsSync(filePath) && typeof process.loadEnvFile === 'function') {
      try {
        process.loadEnvFile(filePath);
      } catch {
        // Ignore unreadable env files; rely on process.env
      }
    }
  }
}

loadLocalEnv();

const PORT = Number(process.env.PORT || 8787);
const CACHE_TTL_MS = 2 * 60 * 1000;
const githubCache = new Map();
const inflightGithub = new Map();
const rateWindow = new Map(); // ip -> { count, resetAt }
const aiRouter = createAiRouter({ env: process.env });

function allowRate(ip) {
  const now = Date.now();
  const entry = rateWindow.get(ip);
  if (!entry || now > entry.resetAt) {
    rateWindow.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 60) return false;
  entry.count += 1;
  return true;
}

function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function readBody(req, maxBytes = 131072) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function fetchRepoSnapshot(owner, name, client) {
  const key = `${client.rateKey}:${owner}/${name}`.toLowerCase();
  const cached = githubCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.snapshot;
  }
  if (inflightGithub.has(key)) {
    return inflightGithub.get(key);
  }

  const work = (async () => {
    const ghFetch = client.request;
    const base = `/repos/${owner}/${name}`;
    const repo = await ghFetch(base);
    if (repo.private) { const err = new Error('Repository not found'); err.statusCode = 404; throw err; }
    const optional = async (endpoint, accept) => {
      try {
        return { data: await ghFetch(endpoint, accept), failed: false };
      } catch (error) {
        if (error.statusCode === 404) return { data: [], failed: false };
        return { data: null, failed: true };
      }
    };
    // Three concurrent GitHub requests at a time; cap history at two pages (200 items) per collection.
    const paged = async (endpoint) => {
      const first = await optional(`${endpoint}&page=1`);
      if (first.failed) return { data: [], failed: true };
      if (!Array.isArray(first.data) || first.data.length < 100) {
        return { data: Array.isArray(first.data) ? first.data : [], failed: false };
      }
      const second = await optional(`${endpoint}&page=2`);
      if (second.failed) {
        return { data: first.data, failed: true };
      }
      return { data: first.data.concat(Array.isArray(second.data) ? second.data : []), failed: false };
    };
    const jobs = [
      () => paged(`${base}/commits?per_page=100`),
      () => paged(`${base}/contributors?per_page=100`),
      () => paged(`${base}/issues?state=all&per_page=100&sort=created&direction=desc`),
      () => paged(`${base}/pulls?state=all&per_page=100&sort=created&direction=desc`),
      () => optional(`${base}/releases?per_page=5`),
      () => optional(`${base}/readme`, 'application/vnd.github.raw+json'),
      () => optional(`${base}/contents`),
    ];
    const results = [];
    for (let i = 0; i < jobs.length; i += 3) results.push(...await Promise.all(jobs.slice(i, i + 3).map(job => job())));
    const [
      commitsResult,
      contributorsResult,
      issuesResult,
      pullsResult,
      releasesResult,
      readmeResult,
      contentsResult,
    ] = results;
    const commits = commitsResult.data || [];
    const contributors = contributorsResult.data || [];
    const issues = issuesResult.data || [];
    const pulls = pullsResult.data || [];
    const releases = releasesResult.data || [];
    const readmeRaw = readmeResult.data || '';
    const contentsRaw = contentsResult.data || [];

    const day = (iso) => (typeof iso === 'string' ? iso.slice(0, 10) : '');
    const now = new Date();
    const capturedAt = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(
      now.getUTCDate(),
    ).padStart(2, '0')}`;

    const seen = new Map();
    const commitRecords = (Array.isArray(commits) ? commits : []).map((c) => {
      const at = day(c.commit?.author?.date);
      const author = c.author?.login || 'anonymous';
      const prev = seen.get(author);
      if (prev === undefined || at > prev) seen.set(author, at);
      return {
        sha: c.sha,
        message: (c.commit?.message || '').split('\n')[0] || '',
        author,
        at,
      };
    });

    const contributorRecords = (Array.isArray(contributors) ? contributors : []).map((c) => ({
      login: c.login,
      commits: c.contributions,
      lastCommitAt: seen.get(c.login) ?? null,
    }));

    const issueRecords = (Array.isArray(issues) ? issues : [])
      .filter((i) => i.pull_request === undefined)
      .map((i) => ({
        number: i.number,
        title: i.title,
        state: i.state,
        createdAt: day(i.created_at),
        closedAt: i.closed_at === null ? null : day(i.closed_at),
        comments: i.comments,
        author: i.user?.login || 'anonymous',
        url: i.html_url,
      }));

    const pullRecords = (Array.isArray(pulls) ? pulls : []).map((p) => ({
      number: p.number,
      title: p.title,
      state: p.state,
      createdAt: day(p.created_at),
      author: p.user?.login || 'anonymous',
      url: p.html_url,
    }));

    const releaseRecords = (Array.isArray(releases) ? releases : []).map((r) => ({
      tag: r.tag_name,
      publishedAt: day(r.published_at),
      body: r.body || '',
    }));

    const rootFiles = Array.isArray(contentsRaw)
      ? contentsRaw.map((f) => f?.name).filter((n) => typeof n === 'string').slice(0, 40)
      : [];

    const snapshot = {
      schemaVersion: 1,
      capturedAt,
      repo: {
        owner: repo.owner.login,
        name: repo.name,
        archived: Boolean(repo.archived),
        stars: Number(repo.stargazers_count || 0),
        defaultBranch: repo.default_branch || 'main',
        createdAt: day(repo.created_at),
        pushedAt: day(repo.pushed_at),
        description: sanitizeText(repo.description || '', 280),
        license: repo.license?.spdx_id || repo.license?.name || null,
        topics: Array.isArray(repo.topics) ? repo.topics.slice(0, 12) : [],
      },
      commits: commitRecords,
      contributors: contributorRecords,
      issues: issueRecords,
      pulls: pullRecords,
      releases: releaseRecords,
      readmeExcerpt: typeof readmeRaw === 'string' ? sanitizeText(readmeRaw, 2000) : '',
      rootFiles,
      evidenceFreshness: new Date().toISOString(),
      collectionStatus: Object.fromEntries(
        [
          ['commits', commits, commitsResult.failed, 200],
          ['contributors', contributors, contributorsResult.failed, 200],
          ['issues', issues, issuesResult.failed, 200],
          ['pulls', pulls, pullsResult.failed, 200],
          ['releases', releases, releasesResult.failed, 5],
          ['readme', readmeRaw, readmeResult.failed, 0],
          ['rootFiles', contentsRaw, contentsResult.failed, 0],
        ].map(([colKey, value, failed, limit]) => {
          const count = Array.isArray(value) ? value.length : value ? 1 : 0;
          const truncated = limit > 0 && count >= limit;
          return [
            colKey,
            { count, complete: !failed && !truncated, status: failed ? 'failed' : truncated ? 'truncated' : 'ok' },
          ];
        }),
      ),
    };

    githubCache.set(key, { at: Date.now(), snapshot });
    return snapshot;
  })().finally(() => {
    inflightGithub.delete(key);
  });

  inflightGithub.set(key, work);
  return work;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

export async function handler(req, res) {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const clientIp = String(
    req.headers['x-vercel-forwarded-for'] ||
      req.headers['x-real-ip'] ||
      req.socket?.remoteAddress ||
      (req.headers['x-forwarded-for'] || '').split(',')[0] ||
      'unknown',
  ).trim();

  if (url.pathname.startsWith('/api/') && !allowRate(clientIp)) {
    return json(res, 429, { error: 'Rate limit exceeded. Please wait a moment.' });
  }

  if (url.pathname.startsWith('/api/auth/') || url.pathname === '/api/github/rate-limit') {
    try {
      if (req.method === 'GET' && url.pathname === '/api/auth/github') return await login(res);
      if (req.method === 'GET' && url.pathname === '/api/auth/github/callback') return await complete(req, res, url.searchParams);
      if (req.method === 'GET' && url.pathname === '/api/auth/session') {
        const active = await session(req);
        if (!active) return json(res, 200, { authenticated: false, configured: configured() });
        if (active.record.tokenExpires && active.record.tokenExpires <= Date.now()) {
          await invalidate(req, res);
          return json(res, 200, { authenticated: false, configured: true, reauthenticate: true });
        }
        return json(res, 200, { authenticated: true, profile: active.record.profile });
      }
      if (req.method === 'POST' && (url.pathname === '/api/auth/logout' || url.pathname === '/api/auth/disconnect')) {
        if (!sameOrigin(req) || req.headers['x-vigilwick-action'] !== '1') return json(res, 403, { error: 'Invalid request origin' });
        await clear(req, res, url.pathname.endsWith('/disconnect'));
        return json(res, 200, { authenticated: false });
      }
      if (req.method === 'GET' && url.pathname === '/api/github/rate-limit') {
        const active = await session(req);
        if (active?.record.tokenExpires && active.record.tokenExpires <= Date.now()) {
          await invalidate(req, res); return json(res, 401, { error: 'Reconnect GitHub' });
        }
        const client = createGithubClient(active?.token, active ? `user:${active.record.profile.id}` : 'guest');
        const data = await client.request('/rate_limit');
        return json(res, 200, { ...rateFor(client.rateKey), resources: data.resources, authenticated: Boolean(active) });
      }
      return json(res, 405, { error: 'Method not allowed' });
    } catch (error) {
      if (error.statusCode === 401) { await invalidate(req, res); return json(res, 401, { error: 'Reconnect GitHub' }); }
      return json(res, error.message === 'GitHub sign-in is not configured' ? 503 : 502, { error: error.message === 'GitHub sign-in is not configured' ? error.message : 'Authentication request failed. Please retry.' });
    }
  }

  if (req.method === 'GET' && url.pathname === '/api/health') {
    return json(res, 200, {
      ok: true,
      githubAuthenticated: Boolean(process.env.GITHUB_TOKEN),
      oauthConfigured: configured(),
      ai: {
        ...aiRouter.status(),
        paidEnabled: process.env.AI_PAID_ENABLED === 'true',
        distributedQuotaConfigured: redisQuotaConfigured(process.env),
        liveConnectivityChecked: false,
        note: 'Provider configuration status only; run `npm run smoke` locally to test live connectivity.',
      },
    });
  }

  if (req.method === 'GET' && url.pathname === '/api/github') {
    const slug = (url.searchParams.get('slug') || '').trim();
    const match = /^([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})$/.exec(slug);
    if (!match) return json(res, 400, { error: 'Invalid repository slug' });

    try {
      const active = await session(req);
      if (active?.record.tokenExpires && active.record.tokenExpires <= Date.now()) { await invalidate(req, res); return json(res, 401, { error: 'Reconnect GitHub' }); }
      const client = createGithubClient(active?.token, active ? `user:${active.record.profile.id}` : 'guest');
      const snapshot = await fetchRepoSnapshot(match[1], match[2], client);
      return json(res, 200, { snapshot, source: 'github' });
    } catch (error) {
      const status = error?.statusCode || 502;
      if (status === 401) await invalidate(req, res);
      return json(res, status, { error: status === 401 ? 'Reconnect GitHub' : error?.message || 'GitHub request failed' });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/analyze') {
    const abortController = new AbortController();
    const onResClose = () => {
      if (!res.writableFinished) abortController.abort();
    };
    res.on?.('close', onResClose);

    try {
      const raw = await readBody(req);
      const body = JSON.parse(raw);
      const slug = body?.slug;
      const match = typeof slug === 'string' && /^([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})$/.exec(slug);
      if (!match || Object.keys(body).some((key) => key !== 'slug')) {
        return json(res, 400, { error: 'Expected a canonical public repository slug' });
      }

      const active = await session(req);
      if (active?.record.tokenExpires && active.record.tokenExpires <= Date.now()) {
        await invalidate(req, res);
        return json(res, 401, { error: 'Reconnect GitHub' });
      }
      const client = createGithubClient(active?.token, active ? `user:${active.record.profile.id}` : 'guest');
      const snapshot = await fetchRepoSnapshot(match[1], match[2], client);
      const reading = computeReading(snapshot);
      const heuristic = analyzeRepository(reading);

      if (Object.values(snapshot.collectionStatus || {}).some((entry) => entry.status === 'failed')) {
        return json(res, 200, { mode: 'heuristic', intelligence: heuristic, evidencePartial: true });
      }
      if (process.env.AI_PAID_ENABLED !== 'true') {
        return json(res, 200, { mode: 'heuristic', intelligence: heuristic, paidDisabled: true });
      }

      const quota = await checkDistributedAiQuota({
        env: process.env,
        userId: active?.record?.profile?.id ?? null,
        clientIp,
      });
      if (!quota.allowed) {
        return json(res, 200, { mode: 'heuristic', intelligence: heuristic, quotaExceeded: quota.reason });
      }

      let attemptIndex = 0;
      const intelligence = await aiRouter.analyze({
        snapshot,
        reading,
        heuristic,
        outerSignal: abortController.signal,
        onProviderAttempt: async () => {
          attemptIndex += 1;
          if (attemptIndex === 1) return true; // First attempt covered by admission quota
          const extra = await checkDistributedAiQuota({
            env: process.env,
            userId: active?.record?.profile?.id ?? null,
            clientIp,
          });
          return extra.allowed;
        },
      });
      return json(res, 200, { mode: intelligence.mode, intelligence });
    } catch (error) {
      const status = error?.statusCode || 400;
      if (status === 401) await invalidate(req, res);
      return json(res, status, { error: status === 401 ? 'Reconnect GitHub' : error?.message || 'Invalid analysis request' });
    } finally {
      res.off?.('close', onResClose);
    }
  }

  if (fs.existsSync(DIST_DIR)) {
    const safePath = path.normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[/\\])+/, '');
    const filePath = path.join(DIST_DIR, safePath);
    if (filePath.startsWith(DIST_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      return fs.createReadStream(filePath).pipe(res);
    }
  }

  json(res, 404, { error: 'Not found' });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  http.createServer(handler).listen(PORT, () => console.log(`Vigilwick server listening on http://localhost:${PORT}`));
}
