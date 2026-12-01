import { CAUSE_LABEL } from '../core';
import type { Reading } from '../core/types';
import { num, recordNo, VERDICT_WORD, verdictClass } from './format';
import { html } from './html';
import { shield, wordmarkFlame } from './icons';
import type { Session } from './session';

export interface Route {
  name: 'threshold' | 'reading' | 'testimony' | 'vigil' | 'certificate' | 'archive';
}

const ACTS: Array<{ key: Route['name']; label: string }> = [
  { key: 'threshold', label: 'I. Threshold' },
  { key: 'reading', label: 'II. The Reading' },
  { key: 'testimony', label: 'III. The Testimony' },
  { key: 'vigil', label: 'IV. The Vigil' },
  { key: 'certificate', label: 'V. Certificate' },
  { key: 'archive', label: 'VI. Archive' },
];

function hrefFor(key: Route['name'], slug: string | null): string {
  if (key === 'threshold') return '#/';
  if (key === 'archive') return '#/archive';
  if (slug === null) return '#/';
  return key === 'reading' ? `#/read/${slug}` : `#/read/${slug}/${key}`;
}

export function masthead(session: Session | null, route: Route): ReturnType<typeof html> {
  const slug = session?.opened.slug ?? null;
  const reading = session?.opened.reading ?? null;
  return html`
    <header class="masthead">
      <div class="masthead-inner">
        <div class="brand">
          <a class="wordmark" href="#/">Vigilwick</a>
        </div>
        <nav class="actnav" aria-label="Acts of the ledger">
          ${ACTS.map(
            (act) => html`
              <a
                href="${hrefFor(act.key, slug)}"
                ${act.key === route.name ? html`aria-current="page"` : ''}
                >${act.label}</a
              >
            `,
          )}
        </nav>
        <div class="masthead-right">
          <div class="rec" aria-live="polite">
            <span class="dot"></span>
            <b>REC:</b>
            <span>${reading ? `${slug} · ${VERDICT_WORD[reading.verdict].toUpperCase()}` : 'no record open'}</span>
          </div>
          <div class="flame-mark" title="Vigilwick">${wordmarkFlame()}</div>
        </div>
      </div>
    </header>
  `;
}

export function footer(): ReturnType<typeof html> {
  return html`
    <footer class="footer">
      <div class="footer-inner">
        <span>ARCHIVAL REGISTER // VIGILWICK HISTORICAL PRESERVATION</span>
        <span class="sealed">ENTRIES SEALED UNDER REVERENTIAL OVERSIGHT</span>
        <span class="year">ANNO DOMINI MMXXVI</span>
      </div>
    </footer>
  `;
}

export function folioLine(left: unknown, right: unknown): ReturnType<typeof html> {
  return html`<div class="folio-line"><div>${left}</div><div class="dim">${right}</div></div>`;
}

const capitalised = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

export function causeBanner(reading: Reading, label = 'CAUSE OF DISSOLUTION'): ReturnType<typeof html> {
  return html`
    <div class="cause">
      <span class="cause-label">${label}</span>
      <p class="cause-text"><span class="cause-name">${capitalised(CAUSE_LABEL[reading.cause])}</span></p>
    </div>
  `;
}

/**
 * Eight matches. Lit ones are the top contributors still seen inside a year;
 * the caption never claims more than the record supports.
 */
export function matches(reading: Reading): ReturnType<typeof html> {
  const active = Math.min(8, reading.metrics.contributorsActive);
  const items = Array.from({ length: 8 }, (_, i) => i < active);
  return html`
    <div class="matches" role="img" aria-label="${active} of 8 embers still lit">
      <div class="bank">
        ${items.map(
          (lit) => html`
            <div class="match ${lit ? 'lit' : ''}">
              <span class="head"></span>
              <span class="shard"></span>
            </div>
          `,
        )}
      </div>
      <span class="match-caption">
        ${num(active)} of 8 embers lit · <b>${num(reading.metrics.contributorsActive)}</b> contributors active
        within the year
      </span>
    </div>
  `;
}

export function verdictTag(reading: Reading): ReturnType<typeof html> {
  return html`<span class="chip ${verdictClass(reading.verdict)}"><b>${VERDICT_WORD[reading.verdict].toUpperCase()}</b></span>`;
}

export function catalogue(slug: string): string {
  return `#VW-${recordNo(slug)}`;
}

export function covenant(): ReturnType<typeof html> {
  return html`
    <div class="covenant">
      <span>${shield()} COVENANT: NO ACCOUNT CREATED. NOTHING LEAVES YOUR CLIENT BUT THE CANONICAL REPOSITORY NAME.</span>
      <span class="right"><span>SESSION: EPHEMERAL</span><span>·</span><span>REST STRICT</span></span>
    </div>
  `;
}
