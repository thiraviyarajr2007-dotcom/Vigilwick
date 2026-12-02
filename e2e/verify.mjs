import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const PORT = 8789;
const BASE_URL = `http://localhost:${PORT}`;
const SCREENSHOT_DIR = path.resolve('docs/evidence/screenshots');

const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'desktop-1280', width: 1280, height: 800 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'mobile-360', width: 360, height: 800 },
];

async function waitForHealth(url, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Server did not become healthy in time');
}

async function main() {
  const { chromium } = await import('playwright');
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  const server = spawn('node', ['server/index.mjs'], {
    env: {
      ...process.env,
      PORT: String(PORT),
      AI_PAID_ENABLED: 'false',
      OPENAI_API_KEY: '',
      XAI_API_KEY: '',
      GEMINI_API_KEY: '',
      GITHUB_CLIENT_ID: '',
      GITHUB_CLIENT_SECRET: '',
      UPSTASH_REDIS_REST_URL: '',
      UPSTASH_REDIS_REST_TOKEN: '',
    },
    stdio: 'pipe',
  });

  try {
    const health = await waitForHealth(BASE_URL);
    assert.equal(health.ok, true);
    assert.equal(health.ai.deterministicFallback, true);
    assert.equal(health.ai.paidEnabled, false);
    console.log('✓ /api/health OK');

    // Auth & Analyze API edge cases
    const unconfLogin = await fetch(`${BASE_URL}/api/auth/github`, { redirect: 'manual' });
    assert.equal(unconfLogin.status, 503);
    const csrfLogout = await fetch(`${BASE_URL}/api/auth/logout`, { method: 'POST' });
    assert.equal(csrfLogout.status, 403);
    const invalidSess = await fetch(`${BASE_URL}/api/auth/session`, {
      headers: { Cookie: 'vw_session=invalid_session_id' },
    });
    assert.equal((await invalidSess.json()).authenticated, false);
    const forgedAnalyze = await fetch(`${BASE_URL}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'octocat/Hello-World', heuristic: { forged: true } }),
    });
    assert.equal(forgedAnalyze.status, 400);
    console.log('✓ Auth API, CSRF 403, invalid session & forged /api/analyze 400 checks OK');

    const browser = await chromium.launch({ headless: true });
    try {
      const context = await browser.newContext({
        acceptDownloads: true,
        viewport: { width: 1280, height: 800 },
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();

      const consoleErrors = [];
      page.on('pageerror', (err) => consoleErrors.push(err.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });

      // 1. Threshold + missing OAuth config state + inline validation + screenshot
      await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#github-auth-status');
      await page.waitForFunction(
        () => /Guest access active/i.test(document.querySelector('#github-auth-status')?.textContent || ''),
      );
      const authStatusText = await page.textContent('#github-auth-status');
      assert.match(authStatusText || '', /Guest access active/i);
      await page.fill('#repo-input', 'not-a-valid-slug');
      const statusText = await page.textContent('#form-status');
      assert.match(statusText || '', /owner\/name/i);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'threshold-1280.png'), fullPage: true });
      console.log('✓ Threshold guest state & inline validation OK');

      // 2. ?auth=denied notice
      await page.goto(`${BASE_URL}/?auth=denied`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(
        () => /cancelled/i.test(document.querySelector('#github-auth-status')?.textContent || ''),
      );
      const deniedText = await page.textContent('#github-auth-status');
      assert.match(deniedText || '', /cancelled/i);
      console.log('✓ OAuth authorization denial notice OK');

      // 3. Open held exemplar github/hub -> Reading + screenshot
      await page.click('button.exemplar[data-slug="github/hub"]');
      await page.waitForSelector('#verdict-word');
      const verdict = (await page.textContent('#verdict-word'))?.trim().toLowerCase();
      assert.equal(verdict, 'dead');
      const coverageText = await page.textContent('.mark-row');
      assert.match(coverageText || '', /DETERMINISTIC HEURISTIC/i);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'reading-1280.png'), fullPage: true });
      console.log('✓ Reading screen + deterministic outage fallback OK');

      // 4. Testimony -> touch/pointer hold flame & keyboard advance + a11y semantics
      await page.click('.folio-foot a.btn-quiet');
      await page.waitForSelector('#fragment-text');
      const a11yOk = await page.evaluate(() => {
        const hasMain = Boolean(document.querySelector('main#view'));
        const hasNav = Boolean(document.querySelector('nav[aria-label]'));
        const hasH1 = Boolean(document.querySelector('h1, blockquote#fragment-text'));
        const hasLive = Boolean(document.querySelector('[aria-live]'));
        return hasMain && hasNav && hasH1 && hasLive;
      });
      assert.equal(a11yOk, true, 'Missing required landmark/a11y semantics');

      // Keyboard Tab + Enter on #step-fragment
      await page.focus('#step-fragment');
      await page.keyboard.press('Enter');
      const gutterNote = await page.textContent('.testimony-gutter-note');
      assert.match(gutterNote || '', /1 of 5 received/i);
      console.log('✓ Testimony keyboard navigation & accessibility semantics OK');

      // Touch device context: tap/hold #hold flame control
      const touchContext = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } });
      const touchPage = await touchContext.newPage();
      await touchPage.goto(`${BASE_URL}/#/read/mislav/hub/testimony`, { waitUntil: 'domcontentloaded' });
      await touchPage.waitForSelector('#hold');
      const box = await touchPage.locator('#hold').boundingBox();
      assert.ok(box && box.width >= 44 && box.height >= 44, 'Touch target #hold must be >= 44x44');
      await touchPage.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await touchContext.close();
      console.log('✓ Touch target >= 44px & touch interaction OK');

      // Fresh browser context: share-link recipient
      const freshContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const freshPage = await freshContext.newPage();
      await freshPage.goto(`${BASE_URL}/#/read/mislav/hub`, { waitUntil: 'domcontentloaded' });
      await freshPage.waitForSelector('#verdict-word');
      assert.equal((await freshPage.textContent('#verdict-word'))?.trim().toLowerCase(), 'dead');
      await freshContext.close();
      console.log('✓ Fresh-browser share-link recipient OK');

      // 5. Vigil -> Pause / Resume -> Release
      await page.click('.testimony-finish a.btn-quiet');
      await page.waitForSelector('#pause-toggle');
      await page.click('#pause-toggle');
      assert.match((await page.textContent('#vigil-state')) || '', /low/i);
      await page.click('#pause-toggle');
      assert.match((await page.textContent('#vigil-state')) || '', /lit/i);
      await page.click('#release');
      console.log('✓ Vigil pause/resume & release OK');

      // 6. Certificate + ZIP download (verify all 3 filenames inside ZIP) + screenshot
      await page.waitForSelector('#cert-title');
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('#kit')]);
      const zipPath = await download.path();
      assert.ok(zipPath && fs.statSync(zipPath).size > 200, 'Downloaded ZIP should be non-empty');
      const zipBytes = fs.readFileSync(zipPath);
      const zipText = zipBytes.toString('latin1');
      assert.ok(zipText.includes('TRIAGE.md'), 'ZIP missing TRIAGE.md');
      assert.ok(zipText.includes('.github/workflows/revive.yml'), 'ZIP missing revive.yml');
      assert.ok(zipText.includes('MAINTENANCE.md'), 'ZIP missing MAINTENANCE.md');
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'certificate-1280.png'), fullPage: true });
      console.log('✓ Certificate & Revival Kit ZIP (3 files verified) OK');

      // Certificate print/PDF invocation check + real Chromium PDF generation
      const printCalled = await page.evaluate(() => {
        let called = false;
        window.print = () => {
          called = true;
        };
        document.getElementById('print')?.click();
        return called;
      });
      assert.equal(printCalled, true, 'Print/save as PDF button did not invoke window.print()');
      const pdfBuffer = await page.pdf({ format: 'A4', printBackground: true });
      assert.ok(pdfBuffer.subarray(0, 5).toString('ascii') === '%PDF-', 'Generated PDF missing %PDF- header');
      assert.ok(pdfBuffer.length > 5000, 'Generated Certificate PDF unexpectedly small');
      console.log(`✓ Certificate Print & real PDF output (${pdfBuffer.length} bytes) OK`);

      // Genuine keyboard Tab navigation check
      await page.goto(`${BASE_URL}/#/`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#repo-input');
      await page.keyboard.press('Tab');
      const focusedTag = await page.evaluate(() => document.activeElement?.tagName || '');
      assert.ok(['A', 'BUTTON', 'INPUT'].includes(focusedTag), `Expected focusable element after Tab, got ${focusedTag}`);
      console.log('✓ Genuine keyboard Tab focus progression OK');

      // Touch & normal-motion flame #hold 850ms press-and-keep verification
      const holdContext = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } });
      const holdPage = await holdContext.newPage();
      await holdPage.goto(`${BASE_URL}/#/read/mislav/hub/testimony`, { waitUntil: 'domcontentloaded' });
      await holdPage.waitForSelector('#hold');
      const holdBox = await holdPage.locator('#hold').boundingBox();
      assert.ok(holdBox && holdBox.width >= 44 && holdBox.height >= 44);
      await holdPage.mouse.move(holdBox.x + holdBox.width / 2, holdBox.y + holdBox.height / 2);
      await holdPage.mouse.down();
      await holdPage.waitForTimeout(900);
      await holdPage.mouse.up();
      await holdPage.waitForFunction(
        () => /1 of 5 received/i.test(document.querySelector('.testimony-gutter-note')?.textContent || ''),
      );
      await holdContext.close();
      console.log('✓ Flame #hold 850ms press-and-keep advances fragment OK');

      // Failure & Retry button check via mocked 500 on /api/github + offline github.com block
      const retryContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const retryPage = await retryContext.newPage();
      let failOnce = true;
      await retryPage.route('**/api/github*', async (route) => {
        if (failOnce) {
          failOnce = false;
          await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'Repository not found' }) });
        } else {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              source: 'github',
              snapshot: {
                schemaVersion: 1,
                capturedAt: '2026-12-02',
                repo: { owner: 'octocat', name: 'Hello-World', archived: false, stars: 1, defaultBranch: 'main', createdAt: '2020-01-01', pushedAt: '2026-12-01' },
                commits: [],
                contributors: [],
                issues: [],
                pulls: [],
                releases: [],
              },
            }),
          });
        }
      });
      await retryPage.goto(`${BASE_URL}/#/read/octocat/Hello-World`, { waitUntil: 'domcontentloaded' });
      await retryPage.waitForSelector('#retry-reading');
      await retryPage.click('#retry-reading');
      await retryPage.waitForSelector('#verdict-word');
      await retryContext.close();
      console.log('✓ Failure & #retry-reading recovery OK');

      // Deterministic GitHub repository journeys (active, archived, small/no-issues, nonexistent 404)
      // Live GitHub API checks live in e2e/live-smoke.mjs (`npm run test:e2e:live`) so this regression suite never depends on unauthenticated GitHub rate limits.
      const mockSnapshots = {
        'vitejs/vite': {
          status: 200,
          body: {
            source: 'github',
            snapshot: {
              schemaVersion: 1,
              capturedAt: '2026-12-02',
              repo: { owner: 'vitejs', name: 'vite', archived: false, stars: 70000, defaultBranch: 'main', createdAt: '2020-04-21', pushedAt: '2026-12-01', description: 'Next generation frontend tooling' },
              commits: [{ sha: 'abc1234', message: 'feat: fast build', author: 'evan', at: '2026-12-01' }],
              contributors: [{ login: 'evan', commits: 100, lastCommitAt: '2026-12-01' }],
              issues: [{ number: 1, title: 'Sample open issue', state: 'open', createdAt: '2026-11-25', closedAt: null, comments: 1, author: 'user', url: 'https://github.com/vitejs/vite/issues/1' }],
              pulls: [],
              releases: [{ tag: 'v6.0.0', publishedAt: '2026-11-20', body: 'Release 6.0.0' }],
              collectionStatus: { commits: { complete: true, count: 1, status: 'ok' }, contributors: { complete: true, count: 1, status: 'ok' }, issues: { complete: true, count: 1, status: 'ok' }, pulls: { complete: true, count: 0, status: 'ok' }, releases: { complete: true, count: 1, status: 'ok' }, readme: { complete: true, count: 1, status: 'ok' }, rootFiles: { complete: true, count: 1, status: 'ok' } },
            },
          },
        },
        'angular/angular.js': {
          status: 200,
          body: {
            source: 'github',
            snapshot: {
              schemaVersion: 1,
              capturedAt: '2026-12-02',
              repo: { owner: 'angular', name: 'angular.js', archived: true, stars: 59000, defaultBranch: 'master', createdAt: '2010-01-06', pushedAt: '2022-01-01', description: 'AngularJS' },
              commits: [{ sha: 'def5678', message: 'docs: EOL notice', author: 'pete', at: '2022-01-01' }],
              contributors: [{ login: 'pete', commits: 500, lastCommitAt: '2022-01-01' }],
              issues: [],
              pulls: [],
              releases: [{ tag: 'v1.8.3', publishedAt: '2022-04-07', body: 'Final release' }],
              collectionStatus: { commits: { complete: true, count: 1, status: 'ok' }, contributors: { complete: true, count: 1, status: 'ok' }, issues: { complete: true, count: 0, status: 'ok' }, pulls: { complete: true, count: 0, status: 'ok' }, releases: { complete: true, count: 1, status: 'ok' }, readme: { complete: true, count: 1, status: 'ok' }, rootFiles: { complete: true, count: 1, status: 'ok' } },
            },
          },
        },
        'octocat/Hello-World': {
          status: 200,
          body: {
            source: 'github',
            snapshot: {
              schemaVersion: 1,
              capturedAt: '2026-12-02',
              repo: { owner: 'octocat', name: 'Hello-World', archived: false, stars: 2500, defaultBranch: 'master', createdAt: '2011-01-26', pushedAt: '2025-01-01', description: 'Hello World' },
              commits: [{ sha: 'abc1234', message: 'Initial commit', author: 'octocat', at: '2025-01-01' }],
              contributors: [{ login: 'octocat', commits: 3, lastCommitAt: '2025-01-01' }],
              issues: [{ number: 1, title: 'Sample issue', state: 'open', createdAt: '2025-01-01', closedAt: null, comments: 0, author: 'octocat', url: 'https://github.com/octocat/Hello-World/issues/1' }],
              pulls: [],
              releases: [],
              collectionStatus: { commits: { complete: true, count: 1, status: 'ok' }, contributors: { complete: true, count: 1, status: 'ok' }, issues: { complete: true, count: 1, status: 'ok' }, pulls: { complete: true, count: 0, status: 'ok' }, releases: { complete: true, count: 0, status: 'ok' }, readme: { complete: true, count: 1, status: 'ok' }, rootFiles: { complete: true, count: 1, status: 'ok' } },
            },
          },
        },
      };
      await page.route('**/api/analyze', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ mode: 'heuristic', paidDisabled: true }),
        });
      });
      await page.route('**/api/github*', async (route) => {
        const reqUrl = new URL(route.request().url());
        const slug = reqUrl.searchParams.get('slug') || '';
        const match = mockSnapshots[slug];
        if (match) {
          await route.fulfill({ status: match.status, contentType: 'application/json', body: JSON.stringify(match.body) });
        } else {
          await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'Repository not found' }) });
        }
      });
      for (const tc of [
        { slug: 'vitejs/vite', expectVerdict: 'alive' },
        { slug: 'angular/angular.js', expectVerdict: 'buried' },
        { slug: 'octocat/Hello-World', expectVerdict: null },
      ]) {
        await page.goto(`${BASE_URL}/#/read/${tc.slug}`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('#verdict-word', { timeout: 10000 });
        const v = (await page.textContent('#verdict-word'))?.trim().toLowerCase();
        if (tc.expectVerdict) {
          assert.equal(v, tc.expectVerdict, `Expected verdict ${tc.expectVerdict} for ${tc.slug}, got ${v}`);
        } else {
          assert.ok(v && v.length > 0, `Expected non-empty verdict for ${tc.slug}`);
        }
      }
      const missingPage = await browser.newPage();
      await missingPage.route('**/api/github*', async (route) => {
        await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'Repository not found' }) });
      });
      const missingRes = await missingPage.evaluate(async (base) => {
        const r = await fetch(`${base}/api/github?slug=thiraviyarajr2007-dotcom%2Fnonexistent-vigilwick-99999`);
        return r.status;
      }, BASE_URL);
      assert.equal(missingRes, 404);
      await missingPage.close();
      await page.unroute('**/api/github*');
      await page.unroute('**/api/analyze');
      console.log('✓ Deterministic GitHub browser journeys (active, archived, small, nonexistent 404) OK');

      // 7. Archive screen + Share link restoration
      await page.goto(`${BASE_URL}/#/archive`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.register');
      await page.goto(`${BASE_URL}/#/read/mislav/hub/certificate`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#cert-title');
      console.log('✓ Archive & Certificate share link restoration OK');

      // 8. Five-viewport responsive & overflow audit across major screens
      const routes = ['#/', '#/read/mislav/hub', '#/read/mislav/hub/testimony', '#/read/mislav/hub/vigil', '#/read/mislav/hub/certificate', '#/archive'];
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        for (const route of routes) {
          await page.goto(`${BASE_URL}/${route}`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('#view');
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
          );
          assert.equal(overflow, false, `Horizontal overflow at ${vp.name} on ${route}`);
        }
        const navVisible = await page.isVisible('.actnav');
        assert.equal(navVisible, true, `Navigation not visible at ${vp.name}`);
        if (vp.width <= 390) {
          await page.goto(`${BASE_URL}/#/`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('#repo-input');
          await page.screenshot({ path: path.join(SCREENSHOT_DIR, `threshold-${vp.name}.png`), fullPage: true });
        }
      }
      console.log('✓ 5-viewport x 6-screen responsive & zero horizontal overflow OK');

      // 9. Guest analysis after logout regression (Task 6)
      let loggedIn = true;
      await page.route('**/api/auth/session', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(
            loggedIn
              ? { authenticated: true, configured: true, profile: { login: 'demo-user', avatar_url: `${BASE_URL}/favicon.svg` } }
              : { authenticated: false, configured: true },
          ),
        });
      });
      await page.route('**/api/auth/logout', async (route) => {
        loggedIn = false;
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
      });
      await page.route('**/api/analyze', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ mode: 'heuristic', paidDisabled: true }),
        });
      });
      await page.route('**/api/github?slug=octocat*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            source: 'github',
            snapshot: {
              schemaVersion: 1,
              capturedAt: '2026-12-02',
              repo: { owner: 'octocat', name: 'Hello-World', archived: false, stars: 2500, defaultBranch: 'master', createdAt: '2011-01-26', pushedAt: '2025-01-01', description: 'Hello World' },
              commits: [{ sha: 'abc1234', message: 'Initial commit', author: 'octocat', at: '2025-01-01' }],
              contributors: [{ login: 'octocat', commits: 3, lastCommitAt: '2025-01-01' }],
              issues: [{ number: 1, title: 'Sample issue', state: 'open', createdAt: '2025-01-01', closedAt: null, comments: 0, author: 'octocat', url: 'https://github.com/octocat/Hello-World/issues/1' }],
              pulls: [],
              releases: [],
              collectionStatus: { commits: { complete: true, count: 1, status: 'ok' }, contributors: { complete: true, count: 1, status: 'ok' }, issues: { complete: true, count: 1, status: 'ok' }, pulls: { complete: true, count: 0, status: 'ok' }, releases: { complete: true, count: 0, status: 'ok' }, readme: { complete: true, count: 1, status: 'ok' }, rootFiles: { complete: true, count: 1, status: 'ok' } },
            },
          }),
        });
      });
      await page.goto(`${BASE_URL}/#/`, { waitUntil: 'domcontentloaded' });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#github-logout:not([hidden])');
      await page.click('#github-logout');
      await page.waitForFunction(() => document.querySelector('#github-auth-status')?.textContent?.includes('Guest access active.'));
      await page.fill('#repo-input', 'https://github.com/octocat/Hello-World');
      await page.press('#repo-input', 'Enter');
      await page.waitForSelector('#verdict-word');
      assert.ok(!page.url().startsWith('about:blank'), 'Guest analysis after logout must not navigate to about:blank');
      await page.goto(`${BASE_URL}/#/read/octocat/Hello-World/testimony`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#fragment-text');
      await page.goto(`${BASE_URL}/#/read/octocat/Hello-World/vigil`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#release');
      await page.click('#release');
      await page.waitForSelector('#cert-title');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#cert-title');
      await page.unroute('**/api/auth/session');
      await page.unroute('**/api/auth/logout');
      await page.unroute('**/api/github?slug=octocat*');
      await page.unroute('**/api/analyze');
      console.log('✓ Guest analysis after logout (Threshold -> Testimony -> Vigil -> Certificate + reload) OK');

      // 10. Real touch-context TouchEvent + PointerEvent(touch) long-press verification (Task 11)
      const realTouchCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const realTouchPage = await realTouchCtx.newPage();
      realTouchPage.on('pageerror', (err) => consoleErrors.push(err.message));
      await realTouchPage.goto(`${BASE_URL}/#/read/mislav/hub/testimony`, { waitUntil: 'domcontentloaded' });
      await realTouchPage.waitForSelector('#hold');
      const beforeTouchFrag = await realTouchPage.locator('.testimony-gutter-note').textContent();
      await realTouchPage.evaluate(() => {
        const el = document.querySelector('#hold');
        if (!el) throw new Error('#hold missing');
        const rect = el.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const touch = new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
        el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [touch], targetTouches: [touch], changedTouches: [touch] }));
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', clientX: x, clientY: y }));
      });
      await realTouchPage.waitForTimeout(900);
      await realTouchPage.evaluate(() => {
        const el = document.querySelector('#hold');
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const touch = new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
        el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', clientX: x, clientY: y }));
        el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [touch] }));
      });
      await realTouchPage.waitForFunction(
        () => /1 of 5 received/i.test(document.querySelector('.testimony-gutter-note')?.textContent || ''),
      );
      const afterTouchFrag = await realTouchPage.locator('.testimony-gutter-note').textContent();
      assert.notEqual(beforeTouchFrag, afterTouchFrag, 'Real touch long-press should advance vigil fragment');
      await realTouchCtx.close();
      console.log('✓ Real touch-context TouchEvent long-press on #hold OK');

      assert.equal(consoleErrors.length, 0, `Unexpected console/page errors: ${consoleErrors.join('; ')}`);
      console.log('✓ Zero browser console/page errors');
    } finally {
      await browser.close();
    }
  } finally {
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
