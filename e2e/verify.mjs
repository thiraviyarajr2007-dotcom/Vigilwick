import { spawn } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const PORT = 8789;
const BASE_URL = `http://localhost:${PORT}`;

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

  const server = spawn('node', ['server/index.mjs'], {
    env: { ...process.env, PORT: String(PORT), OPENAI_API_KEY: '', XAI_API_KEY: '', GEMINI_API_KEY: '' },
    stdio: 'pipe',
  });

  try {
    const health = await waitForHealth(BASE_URL);
    assert.equal(health.ok, true);
    assert.equal(health.ai.deterministicFallback, true);
    console.log('✓ /api/health OK');

    const browser = await chromium.launch({ headless: true });
    try {
      const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();

      // 1. Threshold + inline validation
      await page.goto(BASE_URL, { waitUntil: 'networkidle' });
      await page.fill('#repo-input', 'not-a-valid-slug');
      const statusText = await page.textContent('#form-status');
      assert.match(statusText || '', /owner\/name/i);
      console.log('✓ Threshold inline validation OK');

      // 2. Open held exemplar github/hub -> Reading
      await page.click('button.exemplar[data-slug="github/hub"]');
      await page.waitForSelector('#verdict-word');
      const verdict = (await page.textContent('#verdict-word'))?.trim().toLowerCase();
      assert.equal(verdict, 'dead');
      const coverageText = await page.textContent('.mark-row');
      assert.match(coverageText || '', /DETERMINISTIC HEURISTIC/i);
      console.log('✓ Reading screen + deterministic outage fallback OK');

      // 3. Testimony -> keyboard/step advance
      await page.click('.folio-foot a.btn-quiet');
      await page.waitForSelector('#fragment-text');
      await page.click('#step-fragment');
      const gutterNote = await page.textContent('.testimony-gutter-note');
      assert.match(gutterNote || '', /1 of 5 received/i);
      console.log('✓ Testimony accessible advance OK');

      // 4. Vigil -> Pause / Resume -> Release
      await page.click('.testimony-finish a.btn-quiet');
      await page.waitForSelector('#pause-toggle');
      await page.click('#pause-toggle');
      const pausedState = await page.textContent('#vigil-state');
      assert.match(pausedState || '', /low/i);
      await page.click('#pause-toggle');
      const resumedState = await page.textContent('#vigil-state');
      assert.match(resumedState || '', /lit/i);
      await page.click('#release');
      console.log('✓ Vigil pause/resume & release OK');

      // 5. Certificate + ZIP download + Share link restoration
      await page.waitForSelector('#cert-title');
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.click('#kit'),
      ]);
      const zipPath = await download.path();
      assert.ok(zipPath && fs.statSync(zipPath).size > 200, 'Downloaded ZIP should be non-empty');
      console.log('✓ Certificate & Revival Kit ZIP download OK');

      // 6. Share link restoration after reload
      await page.goto(`${BASE_URL}/#/read/github/hub/certificate`, { waitUntil: 'networkidle' });
      await page.waitForSelector('#cert-title');
      console.log('✓ Certificate share link restoration OK');

      // 7. Mobile viewport check (actnav visible)
      await page.setViewportSize({ width: 390, height: 844 });
      const navVisible = await page.isVisible('.actnav');
      assert.equal(navVisible, true);
      console.log('✓ Mobile viewport navigation OK');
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
