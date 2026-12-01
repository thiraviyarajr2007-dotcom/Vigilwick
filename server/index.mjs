import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAiRouter } from './ai/router.mjs';
import { sanitizeText } from './ai/schema.mjs';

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
const GITHUB_API = 'https://api.github.com';
const CACHE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 9000;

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

async function ghFetch(endpoint, accept = 'application/vnd.github+json') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const headers = {
    Accept: accept,
    'User-Agent': 'Vigilwick-Archive/1.0',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  try {
    const res = await fetch(`${GITHUB_API}${endpoint}`, { signal: controller.signal, headers });
    if (res.status === 403 || res.status === 429) {
      if (res.headers.get('x-ratelimit-remaining') === '0') {
        const err = new Error('GitHub API rate limit exceeded');
        err.statusCode = 429;
        throw err;
      }
      const err = new Error('GitHub refused the request');
      err.statusCode = 403;
      throw err;
    }
    if (res.status === 404) {
      const err = new Error('Repository not found');
      err.statusCode = 404;
      throw err;
    }
    if (!res.ok) {
      const err = new Error(`GitHub answered ${res.status}`);
      err.statusCode = res.status;
      throw err;
    }
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      return await res.json();
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchRepoSnapshot(owner, name) {
  const key = `${owner}/${name}`.toLowerCase();
  const cached = githubCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.snapshot;
  }
  if (inflightGithub.has(key)) {
    return inflightGithub.get(key);
  }

  const work = (async () => {
    const base = `/repos/${owner}/${name}`;
    const [repo, commits, contributors, issues, pulls, releases, readmeRaw, contentsRaw] = await Promise.all([
      ghFetch(base),
      ghFetch(`${base}/commits?per_page=100`),
      ghFetch(`${base}/contributors?per_page=100`).catch(() => []),
      ghFetch(`${base}/issues?state=all&per_page=100&sort=created&direction=desc`).catch(() => []),
      ghFetch(`${base}/pulls?state=all&per_page=100&sort=created&direction=desc`).catch(() => []),
      ghFetch(`${base}/releases?per_page=5`).catch(() => []),
      ghFetch(`${base}/readme`, 'application/vnd.github.raw+json').catch(() => ''),
      ghFetch(`${base}/contents`).catch(() => []),
    ]);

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

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const clientIp = req.socket?.remoteAddress || 'unknown';

  if (url.pathname.startsWith('/api/') && !allowRate(clientIp)) {
    return json(res, 429, { error: 'Rate limit exceeded. Please wait a moment.' });
  }

  if (req.method === 'GET' && url.pathname === '/api/health') {
    return json(res, 200, {
      ok: true,
      githubAuthenticated: Boolean(process.env.GITHUB_TOKEN),
      ai: {
        ...aiRouter.status(),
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
      const snapshot = await fetchRepoSnapshot(match[1], match[2]);
      return json(res, 200, { snapshot, source: 'github' });
    } catch (error) {
      const status = error?.statusCode || 502;
      return json(res, status, { error: error?.message || 'GitHub request failed' });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/analyze') {
    const abortController = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) abortController.abort();
    });

    try {
      const raw = await readBody(req);
      const body = JSON.parse(raw);
      const { snapshot, reading, heuristic } = body || {};
      if (!snapshot?.repo?.owner || !snapshot?.repo?.name || !reading || !heuristic) {
        return json(res, 400, { error: 'Missing snapshot, reading, or heuristic payload' });
      }
      const intelligence = await aiRouter.analyze({
        snapshot,
        reading,
        heuristic,
        outerSignal: abortController.signal,
      });
      return json(res, 200, { mode: intelligence.mode, intelligence });
    } catch {
      return json(res, 400, { error: 'Invalid analysis request' });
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
});

server.listen(PORT, () => {
  console.log(`Vigilwick server listening on http://localhost:${PORT}`);
});
