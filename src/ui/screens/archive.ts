import { computeReading } from '../../core';
import { latestCommitRecord } from '../../core/metrics';
import { HELD, heldFor } from '../../io/fixtures';
import { certificates, forgetEverything, recentSlugs } from '../../io/storage';
import { folioLine } from '../components';
import { isoDate, num, recordNo, VERDICT_WORD, verdictClass } from '../format';
import { html } from '../html';
import type { Screen } from '../screen';

const RECORDS = HELD.map((record) => {
  const reading = computeReading(record.snapshot);
  const last = latestCommitRecord(record.snapshot);
  return {
    slug: record.slug,
    reading,
    capturedAt: record.snapshot.capturedAt,
    commit: last ? `${last.sha.slice(0, 7)} · ${last.message.split('\n')[0] ?? ''}` : '—',
  };
});

const VERDICT_ORDER = ['buried', 'dead', 'dying', 'dormant', 'alive'] as const;

export function archive(): Screen {
  const sealed = certificates();
  const liveRecent = recentSlugs().filter((s) => !heldFor(s));
  const cold = RECORDS.filter((r) => r.reading.verdict === 'dead' || r.reading.verdict === 'buried').length;
  const newest = RECORDS.reduce((latest, r) => (r.capturedAt > latest ? r.capturedAt : latest), '');
  const present = VERDICT_ORDER.filter((v) => RECORDS.some((r) => r.reading.verdict === v));

  const body = html`
    <div class="archive">
      ${folioLine(
        html`<span class="strong">REGISTER REF: REG-${newest.replace(/-/g, '')}-408</span><span class="sep">·</span><span>DISCIPLINA HISTORICA ET VERITAS</span>`,
        html`<span>CATALOGUS UNIVERSALIS · MMXXVI</span>`,
      )}

      <header class="archive-head">
        <span class="overline">Folio VI · General Mortuary Ledger</span>
        <h1 class="display">The Mortuary Register</h1>
        <p>
          These six held readings are historical snapshots taken from GitHub, with captured verdicts,
          vitality and commit evidence. Recent live inquiries appear separately below when available.
        </p>
      </header>

      <div class="archive-stats">
        <div class="stat">
          <div class="k">Total readings</div>
          <div class="v">${String(RECORDS.length).padStart(2, '0')}</div>
          <div class="n">held in the chamber</div>
        </div>
        <div class="stat">
          <div class="k">Certificates sealed</div>
          <div class="v">${String(sealed.length).padStart(2, '0')}</div>
          <div class="n">in this browser only</div>
        </div>
        <div class="stat">
          <div class="k">Cold records</div>
          <div class="v">${String(cold).padStart(2, '0')}</div>
          <div class="n">dead or buried</div>
        </div>
        <div class="stat">
          <div class="k">Last capture</div>
          <div class="v" style="font-size:16px;line-height:34px">${newest}</div>
          <div class="n">all readings from GitHub</div>
        </div>
      </div>

      <div class="archive-tools">
        <div class="input-row">
          <label class="visually-hidden" for="register-search">Search the register</label>
          <input id="register-search" type="search" placeholder="search owner/name" autocomplete="off" />
          <span class="sub dim" aria-hidden="true">SEARCH</span>
        </div>
        <div class="filters" role="group" aria-label="Filter by verdict">
          <button class="filter" type="button" data-filter="all" aria-pressed="true">All</button>
          ${present.map(
            (v) => html`
              <button class="filter" type="button" data-filter="${v}" aria-pressed="false">${VERDICT_WORD[v]}</button>
            `,
          )}
        </div>
      </div>

      <div class="table-wrap">
        <table class="register">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Repository nomenclature</th>
              <th scope="col">Verdict</th>
              <th scope="col">Vitality</th>
              <th scope="col">Date recorded</th>
              <th scope="col">Terminal commit</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody id="register-body">
            ${RECORDS.map(
              (record, i) => html`
                <tr data-slug="${record.slug}" data-verdict="${record.reading.verdict}">
                  <td class="idx">${String(i + 1).padStart(3, '0')}</td>
                  <td>
                    <a class="rowlink name" href="#/read/${record.slug}">${record.slug}</a>
                  </td>
                  <td>
                    <span class="chip ${verdictClass(record.reading.verdict)}">${VERDICT_WORD[record.reading.verdict].toUpperCase()}</span>
                  </td>
                  <td class="nums">${num(record.reading.vitality)}<small> /100</small></td>
                  <td class="date">${isoDate(record.capturedAt)}</td>
                  <td class="commit" title="${record.commit}">${record.commit}</td>
                  <td><a class="rowlink action" href="#/read/${record.slug}">open →</a></td>
                </tr>
              `,
            )}
          </tbody>
        </table>
        <p class="empty" id="register-empty" hidden>
          No reading matches that query. The register only holds what was captured; try one of the six.
        </p>
      </div>

      ${liveRecent.length > 0
        ? html`
            <div class="recent-history" id="archive-recent" style="max-width:100%;margin-top:1.5rem">
              <div class="recent-head">
                <span class="sub">Recent live inquiries in this browser</span>
                <button class="btn-quiet" id="archive-clear" type="button" style="font-size:10px">
                  Clear local history
                </button>
              </div>
              <div class="recent-list">
                ${liveRecent.map(
                  (slug) => html`
                    <a class="recent-pill" href="#/read/${slug}">
                      <span>${slug}</span>
                      <span class="dim">reopen →</span>
                    </a>
                  `,
                )}
              </div>
            </div>
          `
        : ''}

      <div class="archive-note">
        <span>Index record 408-${recordNo('archive')} // Bureau of Forgotten Source</span>
        <span>${sealed.length === 0 ? 'no certificate sealed in this browser' : `${sealed.length} sealed certificate${sealed.length === 1 ? '' : 's'} held locally`}</span>
      </div>
    </div>
  `;

  return {
    body,
    title: 'The Mortuary Register · Vigilwick',
    mount(root) {
      const search = root.querySelector<HTMLInputElement>('#register-search');
      const rows = Array.from(root.querySelectorAll<HTMLTableRowElement>('#register-body tr'));
      const empty = root.querySelector<HTMLElement>('#register-empty');
      const filters = Array.from(root.querySelectorAll<HTMLButtonElement>('.filter'));
      let verdict = 'all';

      const apply = (): void => {
        const needle = (search?.value ?? '').trim().toLowerCase();
        let visible = 0;
        for (const row of rows) {
          const slug = (row.dataset.slug ?? '').toLowerCase();
          const rowVerdict = row.dataset.verdict ?? '';
          const matchesText = needle.length === 0 || slug.includes(needle);
          const matchesVerdict = verdict === 'all' || rowVerdict === verdict;
          const show = matchesText && matchesVerdict;
          row.hidden = !show;
          if (show) visible += 1;
        }
        if (empty) empty.hidden = visible > 0;
      };

      search?.addEventListener('input', apply);
      for (const button of filters) {
        button.addEventListener('click', () => {
          verdict = button.dataset.filter ?? 'all';
          for (const other of filters) other.setAttribute('aria-pressed', String(other === button));
          apply();
        });
      }

      const clearBtn = root.querySelector<HTMLButtonElement>('#archive-clear');
      clearBtn?.addEventListener('click', () => {
        forgetEverything();
        root.querySelector('#archive-recent')?.remove();
      });
    },
  };
}
