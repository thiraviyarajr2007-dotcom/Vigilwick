import { CAUSE_LABEL, latestCommitRecord } from '../../core';
import { vitalityBreakdown } from '../../core/vitality';
import type { Reading } from '../../core/types';
import { num, days, isoDate, lastCommit, recordNo, verdictClass, VERDICT_WORD } from '../format';
import { html } from '../html';
import type { Screen } from '../screen';
import { causeBanner, catalogue, matches, verdictTag } from '../components';
import type { Opened } from '../session';

interface TimelineEvent {
  date: string;
  label: string;
  detail: string;
  url?: string;
  verified: boolean;
}

function buildTimeline(r: Reading): TimelineEvent[] {
  const s = r.snapshot;
  const repoUrl = `https://github.com/${s.repo.owner}/${s.repo.name}`;
  const events: TimelineEvent[] = [
    {
      date: isoDate(s.repo.createdAt),
      label: 'Project created',
      detail: `Repository ${s.repo.owner}/${s.repo.name} initialized on GitHub`,
      url: repoUrl,
      verified: true,
    },
  ];

  const oldestOpen = [...s.issues]
    .filter((i) => i.state === 'open')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number)[0];

  if (oldestOpen) {
    events.push({
      date: isoDate(oldestOpen.createdAt),
      label: `${s.collectionStatus?.issues?.status === 'truncated' ? 'Oldest captured' : 'Oldest'} unresolved issue #${oldestOpen.number}`,
      detail: oldestOpen.title,
      url: oldestOpen.url,
      verified: true,
    });
  }

  const lastRelease = s.releases[0];
  if (lastRelease && lastRelease.publishedAt) {
    events.push({
      date: isoDate(lastRelease.publishedAt),
      label: `Latest captured release ${lastRelease.tag}`,
      detail: lastRelease.body.split('\n')[0]?.trim() || 'Release published in the captured window',
      url: `${repoUrl}/releases/tag/${lastRelease.tag}`,
      verified: true,
    });
  }

  const latestCommit = latestCommitRecord(s);
  if (latestCommit) {
    events.push({
      date: isoDate(latestCommit.at),
      label: `Latest captured commit ${latestCommit.sha.slice(0, 7)}`,
      detail: `${latestCommit.author}: ${latestCommit.message}`,
      url: `${repoUrl}/commit/${latestCommit.sha}`,
      verified: true,
    });
  } else if (s.repo.pushedAt) {
    events.push({
      date: isoDate(s.repo.pushedAt),
      label: 'Last recorded push',
      detail:
        s.collectionStatus?.commits?.status === 'failed'
          ? 'Commit history could not be retrieved (endpoint failed)'
          : 'No individual commits were returned in the captured window',
      url: repoUrl,
      verified: true,
    });
  }

  events.push({
    date: isoDate(s.capturedAt),
    label: 'Interpretive inquest captured',
    detail: `Heuristic verdict: ${VERDICT_WORD[r.verdict].toUpperCase()} (${num(r.vitality)}/100)`,
    verified: false,
  });

  return events.sort((a, b) => a.date.localeCompare(b.date));
}

export function reading(opened: Opened): Screen {
  const r = opened.reading;
  const s = r.snapshot;
  const slug = opened.slug;
  const last = lastCommit(s);
  const release = s.releases[0];
  const observed = (key: string, value: number): string => {
    const entry = s.collectionStatus?.[key];
    if (entry?.status === 'failed') return 'unknown';
    return entry?.status === 'truncated' ? `${num(value)} (sample)` : num(value);
  };
  const breakdown = vitalityBreakdown(r.metrics, s.collectionStatus);
  const timeline = buildTimeline(r);
  const intel = opened.intelligence;
  const sparseData = intel.coverage.level === 'insufficient';
  const hasPartialCollection = Boolean(
    s.collectionStatus && Object.values(s.collectionStatus).some((entry) => entry.status !== 'ok'),
  );
  const analysisLabel =
    intel.mode === 'ai'
      ? `AI SYNTHESIS (${intel.provenance?.provider ?? 'ai'} / ${intel.provenance?.model ?? intel.modelLabel ?? 'model'})`
      : 'DETERMINISTIC HEURISTIC';
  const provenanceNote = intel.provenance
    ? `${intel.provenance.provider} · ${intel.provenance.model} · cache ${intel.provenance.cacheStatus} · schema ${intel.provenance.schemaVersion}`
    : 'deterministic local rules';
  const postureLabel = intel.posture.replace(/-/g, ' ').toUpperCase();

  const collectionNote = (() => {
    if (opened.source === 'held') {
      return `Held reading, captured from the GitHub public record on ${s.capturedAt}. This chamber can read it with the network unplugged.`;
    }
    if (!s.collectionStatus) {
      return `Read from the GitHub public record on ${s.capturedAt} using bounded endpoint pagination.`;
    }
    const truncated = Object.entries(s.collectionStatus)
      .filter(([, e]) => e.status === 'truncated')
      .map(([k, e]) => `${k} (${e.count} sampled)`);
    const failed = Object.entries(s.collectionStatus)
      .filter(([, e]) => e.status === 'failed')
      .map(([k]) => k);
    const parts: string[] = [];
    if (truncated.length > 0) parts.push(`truncated samples: ${truncated.join(', ')}`);
    if (failed.length > 0) parts.push(`unavailable endpoints: ${failed.join(', ')}`);
    return parts.length > 0
      ? `Read from the GitHub public record on ${s.capturedAt} (${parts.join('; ')}).`
      : `Read from the GitHub public record on ${s.capturedAt}; all queried endpoints completed within bounds.`;
  })();
  const note = collectionNote;

  const body = html`
    <div class="reading-wrap">
      <article class="folio crosshairs" aria-labelledby="verdict-word">
        <span class="ch-bl">+</span><span class="ch-br">+</span>
        <div class="folio-head">
          <div>
            <span>Record of Autopsy // <span class="strong">${slug}</span></span>
            <span class="sep"> | </span>
            <span class="folio-no">Folio No. ${recordNo(slug)}-REV</span>
          </div>
          <div>EXAMINED <span class="strong">${isoDate(s.capturedAt)}</span> · ${catalogue(slug)}</div>
        </div>

        <div class="folio-body">
          <section class="folio-main">
            <div>
              <div class="mark-row">
                <span>Judicial Inquest · ${analysisLabel}</span>
                <span class="chip">COVERAGE ${intel.coverage.percent}% (${intel.coverage.level.toUpperCase()})</span>
              </div>
              <h1 class="verdict ${verdictClass(r.verdict)}" id="verdict-word">${VERDICT_WORD[r.verdict]}</h1>
              <p class="verdict-sub">
                <b>${num(r.vitality)}/100</b> · ${CAUSE_LABEL[r.cause]} · posture <b>${postureLabel}</b> · last commit
                <b>${isoDate(last)}</b>
              </p>
              ${causeBanner(r)}
              <div class="evidence">
                <div class="evidence-head"><span class="mark"></span><span>Evidence &amp; Posture</span></div>
                <p>${r.evidence}. ${intel.postureSummary}</p>
              </div>

              ${sparseData
                ? html`
                    <p class="heuristic-note">
                      Insufficient public evidence: no commits, issues, or releases were returned in the captured
                      window. Inactivity alone does not prove abandonment.
                    </p>
                  `
                : ''}

              <div class="vitality-breakdown" aria-label="Vitality score methodology">
                ${s.collectionStatus && Object.values(s.collectionStatus).some((entry) => entry.status !== 'ok')
                  ? html`<p class="heuristic-note">Partial GitHub sample: collection limits or unavailable endpoints
                      affect some counts. Treat this vitality score as provisional; missing data is not zero.</p>`
                  : ''}
                <div class="vitality-breakdown-head">
                  <span>Vitality score breakdown (${hasPartialCollection ? 'provisional heuristic' : 'heuristic'})</span>
                  <span>100 − penalties = ${num(r.vitality)}/100</span>
                </div>
                <div class="breakdown-grid">
                  ${breakdown.map((f) => {
                    const pct = f.maxPenalty > 0 ? Math.round((f.penalty / f.maxPenalty) * 100) : 0;
                    return html`
                      <div class="breakdown-row">
                        <span class="breakdown-label">${f.label} <span class="dim">(${f.detail})</span></span>
                        <span class="breakdown-penalty">−${f.penalty} / ${f.maxPenalty}</span>
                        <div class="breakdown-bar" aria-hidden="true">
                          <span style="width:${pct}%"></span>
                        </div>
                      </div>
                    `;
                  })}
                </div>
                <p class="heuristic-note">
                  Heuristic assessment only — inactivity or quiet maintenance does not prove a project is
                  abandoned.
                </p>
              </div>
            </div>
            <div class="seal-note">
              <span>Archival fingerprint // REC-${recordNo(slug)}-${isoDate(s.capturedAt).replace(/-/g, '')}</span>
              <span class="dots">· · ·</span>
              <span>Recorded under seal</span>
            </div>
          </section>

          <aside class="folio-aside" aria-label="Repository vital signs">
            <div>
              <div class="metrics-head">
                <span>Repository vital signs</span>
                <span>${isoDate(s.capturedAt)}</span>
              </div>
              <dl class="metrics">
                <div class="row">
                  <dt>Days since last commit</dt>
                  <dd>${s.collectionStatus?.commits?.status === 'failed' || r.metrics.daysSinceLastCommit == null ? 'unknown' : days(r.metrics.daysSinceLastCommit)}</dd>
                </div>
                <div class="row">
                  <dt>Commits / 90d</dt>
                  <dd>${observed('commits', r.metrics.commits90d)} <small>captured window</small></dd>
                </div>
                <div class="row">
                  <dt>Contributors active / total</dt>
                  <dd>${observed('contributors', r.metrics.contributorsActive)} <small>/ ${observed('contributors', r.metrics.contributorsTotal)}</small></dd>
                </div>
                <div class="row">
                  <dt>Open issues</dt>
                  <dd>${observed('issues', r.metrics.openIssues)}</dd>
                </div>
                <div class="row">
                  <dt>Median age of open issues</dt>
                  <dd>${s.collectionStatus?.issues?.status === 'failed' ? 'unknown' : days(r.metrics.medianOpenIssueAgeDays)}</dd>
                </div>
                <div class="row">
                  <dt>Open PRs older than 180d</dt>
                  <dd>${observed('pulls', r.metrics.staleOpenPrs)}</dd>
                </div>
                <div class="row">
                  <dt>Days since last release</dt>
                  <dd>
                    ${s.collectionStatus?.releases?.status === 'failed' ? 'unknown' : r.metrics.daysSinceRelease == null ? 'none' : days(r.metrics.daysSinceRelease)}
                    <small>${s.collectionStatus?.releases?.status === 'failed' ? 'release history unavailable' : release ? release.tag : 'no release recorded'}</small>
                  </dd>
                </div>
                <div class="row">
                  <dt>Archived status</dt>
                  <dd>${s.repo.archived ? 'YES' : 'NO'} <small>${s.repo.archived ? '(read-only)' : '(writable)'}</small></dd>
                </div>
              </dl>
            </div>
            <div class="aside-note">
              <div class="row">
                <span>Inquest verified</span>
                <span class="ok">${opened.source === 'held' ? 'HELD RECORD' : 'LIVE RECORD'}</span>
              </div>
              <p>${note}</p>
              <p style="margin-top:4px;font-family:var(--mono);font-size:10px;font-style:normal">
                Provenance: ${provenanceNote}
              </p>
            </div>
          </aside>
        </div>

        <section class="timeline-section" aria-label="First contribution finder">
          <div class="timeline-head">
            <span>First Contribution Finder</span>
            <span>${intel.deprecation.deprecated ? 'DISCONTINUED / ARCHIVED' : 'EVIDENCE-VERIFIED OPPORTUNITIES'}</span>
          </div>
          <ol class="timeline-list">
            ${intel.contributions.map(
              (c) => html`
                <li class="timeline-item ${c.kind === 'closed-to-contributions' ? '' : 'is-verified'}">
                  <div class="timeline-meta">
                    <span class="date">${c.kind.toUpperCase()}</span>
                    ${c.url
                      ? html`<span>·</span><a class="underlined" href="${c.url}" target="_blank" rel="noopener noreferrer">view on github ↗</a>`
                      : ''}
                  </div>
                  <p class="timeline-title"><b>${c.title}</b> — ${c.reason}</p>
                  <p class="heuristic-note" style="margin-top:4px">
                    Prerequisites: ${c.prerequisites.join('; ')} · Next: ${c.nextSteps.join(' ')}
                  </p>
                </li>
              `,
            )}
          </ol>
        </section>

        <section class="timeline-section" aria-label="Chronological evidence timeline">
          <div class="timeline-head">
            <span>Chronological evidence timeline</span>
            <span>Amber = verified GitHub timestamp · Muted = interpretive inquest</span>
          </div>
          <ol class="timeline-list">
            ${timeline.map(
              (ev) => html`
                <li class="timeline-item ${ev.verified ? 'is-verified' : ''}">
                  <div class="timeline-meta">
                    <span class="date">${ev.date}</span>
                    <span>·</span>
                    <span>${ev.label}</span>
                    ${ev.url
                      ? html`<span>·</span><a class="underlined" href="${ev.url}" target="_blank" rel="noopener noreferrer">source ↗</a>`
                      : ''}
                  </div>
                  <p class="timeline-title">${ev.detail}</p>
                </li>
              `,
            )}
          </ol>
        </section>

        <div class="folio-foot">
          ${matches(r)}
          <a class="btn-quiet" href="#/read/${slug}/testimony">
            <span>Proceed to testimony</span> <span class="arrow">→</span>
          </a>
        </div>
      </article>

      <div class="view-note">
        <span>Index record 408-${recordNo(slug)} // Bureau of Forgotten Source</span>
        <span>Terminal: ${recordNo(slug)} · ${verdictTag(r)}</span>
      </div>
    </div>
  `;

  return {
    body,
    title: `${VERDICT_WORD[r.verdict].toUpperCase()} — ${slug} · Vigilwick`,
  };
}
