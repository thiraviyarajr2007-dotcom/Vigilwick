import { CAUSE_LABEL, clip, latestCommitRecord, witnessLine } from '../../core';
import type { VigilState } from '../../core';
import { LINE_MS } from '../../core/vigil';
import { loadProgress, saveCertificate, saveProgress } from '../../io/storage';
import { causeBanner, folioLine } from '../components';
import { clock, isoDate, num, recordNo, textOr } from '../format';
import { html } from '../html';
import { bindHold } from '../hold';
import { candle, flame } from '../icons';
import type { Screen } from '../screen';
import { seal } from '../session';
import type { Ctx } from './context';
import { startVigil } from '../vigil-run';

export function vigil(ctx: Ctx): Screen {
  const { opened } = ctx;
  const r = opened.reading;
  const s = r.snapshot;
  const slug = opened.slug;
  const lines =
    r.testimony.length > 0
      ? r.testimony.map((q) => q.text)
      : ['The record holds nothing this chamber is willing to quote.'];
  const total = lines.length;
  const release = s.releases[0];
  const last = latestCommitRecord(s);

  const body = html`
    <div class="vigil">
      ${folioLine(
        html`<span class="strong">FOLIO IV</span><span class="sep">·</span><span>${'DEPOSITION IN RETIREMENT'}</span><span class="sep">/</span><span>LOC: 0x${recordNo(slug)}</span>`,
        html`<span>${CAUSE_LABEL[r.cause].toUpperCase()}</span><span class="sep">·</span><span>${isoDate(s.capturedAt)}</span>`,
      )}

      <div class="vigil-head">
        <div class="vigil-subject">
          <span>SUBJECT:</span>
          <strong>${slug}</strong>
          <span class="dim">[captured ${isoDate(s.capturedAt)}]</span>
        </div>
        <a class="btn-quiet" href="#/read/${slug}/testimony"><span aria-hidden="true">←</span> <span>return to testimony</span></a>
      </div>

      ${causeBanner(r)}

      <div class="vigil-grid">
        <section class="deposition" aria-labelledby="deposition-heading">
          <h2 id="deposition-heading">Deposition · ${total} line${total === 1 ? '' : 's'}</h2>
          <ol id="deposition">
            ${lines.map(
              (line, i) => html`
                <li data-line="${i}">
                  <span class="line-no">Line ${String(i + 1).padStart(2, '0')}</span>
                  <span>
                    ${line}
                    <span class="paused" data-paused hidden>[paused]</span>
                  </span>
                </li>
              `,
            )}
          </ol>
          <p class="deposition-foot">
            The clock speaks one line every ${LINE_MS / 1000} seconds while attention holds. Lines are quoted
            from the record; none are rewritten for the vigil.
          </p>
        </section>

        <aside class="vigil-aside">
          <div class="sanctum">
            ${candle()}
            <p class="vigil-state" id="vigil-state" aria-live="polite">The flame is lit.</p>
            <p class="vigil-meta" id="vigil-meta">
              reading line 1 of ${total} · <span class="time">00:00</span>
            </p>
            <div class="vigil-controls">
              <button
                class="hold"
                id="relight"
                type="button"
                aria-label="Hold to rekindle the flame"
                hidden
              >
                <span class="fill"></span>
                <span class="halo"></span>
                ${flame(24)}
              </button>
              <span class="hold-hint" id="relight-hint" hidden>press &amp; hold 0.8s to rekindle</span>
              <button class="btn vigil-pause-btn" id="pause-toggle" type="button">
                Pause vigil
              </button>
              <p class="gutter-warning" id="gutter-warning" aria-live="polite"></p>
            </div>
          </div>

          <div class="witness">
            <div class="witness-label">Witness record · live</div>
            <p class="witness-line" id="witness-line">kept the vigil 0s · never guttered</p>
          </div>

          <dl class="vigil-facts">
            <div class="row">
              <dt>Last observed commit</dt>
              <dd>${last ? `${last.sha.slice(0, 7)} · ${clip(textOr(last.message, 'no message'), 80)}` : 'none in the window'}</dd>
            </div>
            <div class="row">
              <dt>Inspected revision</dt>
              <dd>${release ? release.tag : 'none recorded'}</dd>
            </div>
            <div class="row">
              <dt>Stars</dt>
              <dd>${num(s.repo.stars)}</dd>
            </div>
            <div class="row">
              <dt>First record</dt>
              <dd>${isoDate(s.repo.createdAt)}</dd>
            </div>
            <div class="row">
              <dt>Restraint record</dt>
              <dd>${s.repo.archived ? 'ARCHIVED BY OWNER' : 'NONE'}</dd>
            </div>
            <div class="row">
              <dt>Vitality</dt>
              <dd>${num(r.vitality)} / 100</dd>
            </div>
          </dl>
        </aside>
      </div>

      <div class="vigil-actions">
        <p>
          Releasing the vigil seals the certificate. If all ${total} line${total === 1 ? '' : 's'} were not
          delivered, the certificate will say so, plainly.
        </p>
        <button class="btn" id="release" type="button">Release the vigil <span aria-hidden="true">→</span></button>
      </div>
    </div>
  `;

  return {
    body,
    title: `The vigil — ${slug} · Vigilwick`,
    mount(root) {
      const stage = root.querySelector<HTMLElement>('.flame-stage');
      const stateEl = root.querySelector<HTMLElement>('#vigil-state');
      const metaEl = root.querySelector<HTMLElement>('#vigil-meta');
      const gutterEl = root.querySelector<HTMLElement>('#gutter-warning');
      const witnessEl = root.querySelector<HTMLElement>('#witness-line');
      const relight = root.querySelector<HTMLButtonElement>('#relight');
      const relightHint = root.querySelector<HTMLElement>('#relight-hint');
      const pauseBtn = root.querySelector<HTMLButtonElement>('#pause-toggle');
      const items = Array.from(root.querySelectorAll<HTMLLIElement>('#deposition li'));
      const releaseBtn = root.querySelector<HTMLButtonElement>('#release');

      let run: ReturnType<typeof startVigil> | null = null;
      let stopped = false;
      const saved = loadProgress(slug);

      const paint = (state: VigilState): void => {
        if (stage) stage.dataset.evidence = state.evidence;
        const done = state.delivered;
        const complete = done >= total;

        saveProgress(slug, { vigilDelivered: done, vigilLitMs: state.totalLitMs });

        if (stateEl) {
          stateEl.textContent = complete
            ? 'The vigil is kept.'
            : state.evidence === 'out'
              ? 'The flame is out.'
              : state.evidence === 'guttering'
                ? 'The flame is low.'
                : 'The flame is lit.';
        }

        if (pauseBtn) {
          pauseBtn.hidden = complete || state.evidence === 'out';
          pauseBtn.textContent = state.evidence === 'guttering' ? 'Resume vigil' : 'Pause vigil';
        }

        if (metaEl) {
          const lineNo = Math.min(done + 1, total);
          const verb = complete ? 'finished' : state.evidence === 'lit' ? 'reading line' : 'paused at line';
          metaEl.innerHTML = `${verb} ${complete ? total : lineNo} of ${total} · <span class="time">${clock(
            state.totalLitMs,
          )}</span>`;
        }

        items.forEach((item, i) => {
          item.classList.toggle('done', i < done);
          item.classList.toggle('current', i === done && !complete);
          const paused = item.querySelector<HTMLElement>('[data-paused]');
          if (paused) paused.hidden = !(i === done && state.evidence !== 'lit' && !complete);
        });

        if (gutterEl) {
          const count = state.interruptions.length;
          gutterEl.textContent =
            state.evidence === 'out'
              ? 'the wick has gone cold — hold to rekindle'
              : count === 0
                ? 'the record of attention is clean'
                : `${count} gutter warning${count === 1 ? '' : 's'} recorded`;
        }

        if (witnessEl) witnessEl.textContent = witnessLine(state);

        if (relight) relight.hidden = state.evidence !== 'out';
        if (relightHint) relightHint.hidden = state.evidence !== 'out';
      };

      run = startVigil(total, (state) => paint(state), {
        initialDelivered: saved.vigilDelivered,
        initialLitMs: saved.vigilLitMs,
      });

      pauseBtn?.addEventListener('click', () => {
        if (!run) return;
        const st = run.state();
        if (st.evidence === 'lit') run.pause();
        else run.resume();
      });

      if (relight) bindHold(relight, { durationMs: 800, onComplete: () => run?.relight() });

      if (releaseBtn) {
        releaseBtn.addEventListener('click', () => {
          if (run === null) return;
          const final = run.release();
          run.stop();
          stopped = true;
          const cert = {
            slug,
            capturedAt: s.capturedAt,
            verdict: r.verdict,
            cause: r.cause,
            vitality: r.vitality,
            witness: witnessLine(final),
            watched: final.delivered >= total,
            sealedAt: new Date().toISOString(),
          };
          saveCertificate(cert);
          seal(cert);
          window.location.hash = `#/read/${slug}/certificate`;
        });
      }

      return () => {
        if (!stopped) run?.stop();
      };
    },
  };
}
