import { QUOTE_LABEL } from '../../core';
import { daysBetween } from '../../core/dates';
import type { Quote, Reading } from '../../core/types';
import { folioLine } from '../components';
import { isoDate, recordNo } from '../format';
import { html } from '../html';
import { bindHold } from '../hold';
import { flame } from '../icons';
import type { Screen } from '../screen';
import { deliverFragment } from '../session';
import type { Ctx } from './context';

/**
 * A factual frame around a real quotation. Nothing here is invented: every number
 * is read from the same snapshot the quote came from.
 */
function noteFor(reading: Reading, quote: Quote): string {
  const s = reading.snapshot;
  if (quote.kind === 'oldest-open-issue' || quote.kind === 'most-discussed-open-issue') {
    const issue = s.issues.find((i) => i.url === quote.url);
    if (!issue) return 'still open when this record was captured';
    const age = daysBetween(issue.createdAt, s.capturedAt);
    const thread = quote.kind === 'oldest-open-issue' ? 'the oldest open thread' : 'the loudest open thread';
    return `still open at capture · ${age}d old · ${issue.comments} comment${issue.comments === 1 ? '' : 's'} · ${thread}`;
  }
  if (quote.kind === 'last-commit') {
    return 'the newest commit in the captured window';
  }
  if (quote.kind === 'final-commit-of-top-contributor') {
    const n = s.contributors.find((c) => c.login === quote.author)?.commits;
    return n === undefined
      ? 'the last captured commit of its most prolific contributor'
      : `the last captured commit of its most prolific contributor · ${n} commits in the window`;
  }
  return 'the opening line of the most recent release note';
}

export function testimony(ctx: Ctx): Screen {
  const { opened, rerender } = ctx;
  const quotes = opened.reading.testimony;
  const total = quotes.length;
  const received = Math.min(total, ctx.fragments);
  const current = total === 0 ? 0 : Math.min(total - 1, received);
  const complete = total > 0 && received >= total;
  const quote = quotes[current];

  const body = html`
    <div class="testimony">
      ${folioLine(
        html`<span class="strong">FOLIO III</span><span class="sep">·</span><span>ENTRY NO. ${recordNo(opened.slug)}</span><span class="sep">/</span><span>${opened.slug}.git</span>`,
        html`<span>${total === 0 ? 'NO VOICE RECORDED' : `FRAGMENT ${Math.min(current + 1, total)} OF ${total}`}</span>`,
      )}

      <div class="testimony-inner">
        <div class="testimony-stage">
          ${quote
            ? html`
                <div class="fragment-meta">
                  <span>Archived voice record · ${QUOTE_LABEL[quote.kind]}</span>
                </div>
                <blockquote class="fragment" id="fragment-text">${quote.text}</blockquote>
                <div class="provenance" id="fragment-prov">
                  <span>${isoDate(quote.at)}</span>
                  <span class="d">·</span>
                  <span>${quote.author}</span>
                  <span class="d">·</span>
                  <a href="${quote.url}" target="_blank" rel="noopener noreferrer">↗ view on github</a>
                </div>
                <p class="fragment-note">${noteFor(opened.reading, quote)}</p>
              `
            : html`
                <div class="fragment-meta"><span>Archived voice record</span></div>
                <blockquote class="fragment">The record holds no testimony this chamber can quote.</blockquote>
                <p class="dim mono" style="margin-top:1.5rem;font-size:11px">
                  No open issue, commit message, release note or contributor word was captured.
                </p>
              `}
        </div>

        ${total > 0
          ? html`
              <div
                class="ticks"
                role="progressbar"
                aria-label="Testimony received"
                aria-valuemin="1"
                aria-valuemax="${total}"
                aria-valuenow="${Math.min(current + 1, total)}"
              >
                ${Array.from({ length: total }, (_, i) => {
                  const cls = i < received ? 'done' : i === current ? 'now' : '';
                  return html`<span class="tick ${cls}"></span>`;
                })}
              </div>
            `
          : ''}

        <p class="hold-caption" id="hold-caption">
          ${complete ? 'THE TESTIMONY IS COMPLETE' : 'HOLD THE FLAME — DO NOT LOOK AWAY'}
        </p>

        ${total > 0 && !complete
          ? html`
              <div class="hold-zone">
                <button
                  class="hold"
                  id="hold"
                  type="button"
                  aria-label="Hold to receive the next fragment, ${received + 1} of ${total}"
                  aria-describedby="hold-hint"
                >
                  <span class="fill"></span>
                  <span class="halo"></span>
                  <span class="visually-hidden" role="progressbar" data-meter aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"></span>
                  ${flame(24)}
                </button>
                <span class="hold-hint" id="hold-hint">press &amp; keep · 0.8s (or tap if reduced motion)</span>
                <button class="btn-quiet" id="step-fragment" type="button" style="font-size:10px;margin-top:4px">
                  Receive fragment without holding
                </button>
                <span class="testimony-gutter-note" aria-live="polite">
                  ${received === 0 ? 'The first fragment waits behind the flame.' : `${received} of ${total} received.`}
                  ${total < 5 ? ` · Note: only ${total} of 5 possible verbatim fragments exist in the captured record.` : ''}
                </span>
              </div>
            `
          : html`
              <p class="testimony-gutter-note">
                ${total === 0
                  ? 'There is nothing to hold here.'
                  : 'All fragments have been received. The vigil is next.'}
              </p>
            `}

        <div class="testimony-finish">
          <a class="btn-quiet" href="#/read/${opened.slug}/vigil">
            ${complete || total === 0 ? 'Enter the vigil' : 'Leave the testimony and enter the vigil'}
            <span class="arrow" aria-hidden="true">→</span>
          </a>
        </div>
      </div>
    </div>
  `;

  return {
    body,
    title: `Testimony — ${opened.slug} · Vigilwick`,
    mount(root) {
      const button = root.querySelector<HTMLButtonElement>('#hold');
      const stepBtn = root.querySelector<HTMLButtonElement>('#step-fragment');
      const advance = (): void => {
        deliverFragment();
        rerender();
      };
      stepBtn?.addEventListener('click', advance);
      if (!button) return;
      return bindHold(button, {
        durationMs: 800,
        onComplete: advance,
      });
    },
  };
}
