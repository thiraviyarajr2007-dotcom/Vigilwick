import type { Reading } from '../core/types';
import type { StoredCertificate } from '../io/storage';
import { isoDate, num } from './format';

export function certificateText(reading: Reading, cert: StoredCertificate | null, kitHash: string): string {
  const s = reading.snapshot;
  const slug = `${s.repo.owner}/${s.repo.name}`;
  const lines = [
    'VIGILWICK — CERTIFICATE OF FORMAL INTERMENT',
    '==========================================',
    '',
    `Repository:        ${slug}`,
    `Verdict:           ${reading.verdict.toUpperCase()} (${num(reading.vitality)}/100)`,
    `Cause:             ${reading.cause}`,
    `Evidence:          ${reading.evidence}.`,
    `Record captured:   ${isoDate(s.capturedAt)}`,
    `Last commit:       ${s.commits[0]?.at ?? s.repo.pushedAt}`,
    '',
    cert
      ? `Witness record:    ${cert.witness} · ${cert.watched ? 'watched' : 'unwatched'} · sealed ${cert.sealedAt}`
      : 'Witness record:    not sealed',
    '',
    'Conditions for resurrection',
    '---------------------------',
    ...reading.plan.map((step, i) => `${i + 1}. ${step.step}\n   derives from: ${step.basis}`),
    '',
  ];

  const quote = reading.testimony[0];
  if (quote) {
    lines.push('Testimony on the record', '-----------------------', `"${quote.text}"`);
    lines.push(`— ${quote.author}, ${isoDate(quote.at)}`, quote.url, '');
  }

  lines.push(
    'The revival kit',
    '---------------',
    'TRIAGE.md',
    '.github/workflows/revive.yml',
    'MAINTENANCE.md',
    `Kit checksum:      ${kitHash}`,
    '',
    'Nothing here is a claim that the project is healthy.',
  );

  return lines.join('\n');
}
