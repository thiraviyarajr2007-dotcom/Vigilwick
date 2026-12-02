import { QUOTE_LABEL, revivalKit } from '../../core';
import type { StoredCertificate } from '../../io/storage';
import { zipStore } from '../../io/zip';
import { certificateText } from '../certificate-text';
import { causeBanner } from '../components';
import { fnv1a, isoDate, num, recordNo, utcTime, VERDICT_WORD } from '../format';
import { html } from '../html';
import type { Screen } from '../screen';
import type { Opened } from '../session';

export function certificate(opened: Opened, cert: StoredCertificate | null): Screen {
  const r = opened.reading;
  const intel = opened.intelligence;
  const slug = opened.slug;
  const s = r.snapshot;
  const kit = revivalKit(s, r, intel);
  const hash = fnv1a(kit.map((file) => `${file.path}\n${file.content}`).join('\n'));
  const quote = r.testimony[0];
  const sealedAt = cert ? new Date(cert.sealedAt) : null;

  const body = !cert
    ? html`
        <div class="certificate">
          <div class="cert-sheet crosshairs">
            <span class="ch-bl">+</span><span class="ch-br">+</span>
            <div class="cert-top">
              <span>FOLIO ARTIFACT // SPECIMEN NO. ${recordNo(slug)}</span>
              <span>UNSEALED</span>
            </div>
            <h1 class="cert-title">Certificate of formal interment</h1>
            <p class="cert-folio">no vigil has been kept for this record</p>
            <div class="cert-body">
              <p class="cert-name">${slug}</p>
              <p class="dim" style="margin-top:1.5rem;font-family:var(--body);font-style:italic">
                A certificate is only issued after the vigil. Sit with the deposition, then release it.
              </p>
            </div>
            <div class="cert-actions">
              <a class="btn" href="#/read/${slug}/vigil">Keep the vigil <span aria-hidden="true">→</span></a>
              <a class="btn-quiet" href="#/read/${slug}">Back to the reading</a>
            </div>
          </div>
        </div>
      `
    : html`
        <div class="certificate">
          <article class="cert-sheet crosshairs" aria-labelledby="cert-title">
            <span class="ch-bl">+</span><span class="ch-br">+</span>
            <div class="cert-top">
              <span>FOLIO ARTIFACT // SPECIMEN NO. ${recordNo(slug)}</span>
              <span>OFFICIAL INK RECORD · LIGHTWELL REF ${recordNo(slug)}</span>
            </div>

            <h1 class="cert-title" id="cert-title">Certificate of formal interment</h1>
            <p class="cert-folio">Folio No. ${recordNo(slug)}-${s.repo.owner.slice(0, 2).toUpperCase()}</p>

            <div class="cert-body">
              <div class="cert-label">Deceased repository nomenclature</div>
              <p class="cert-name">${slug}</p>

              <div class="cert-label" style="margin-top:2rem">Official verdict</div>
              <p class="cert-verdict">${VERDICT_WORD[r.verdict]}</p>
              <p class="cert-vitality">Vitality index <b>${num(r.vitality)} / 100</b> · final reading ${isoDate(s.capturedAt)}</p>

              ${causeBanner(r, 'Primary cause')}

              ${quote
                ? html`
                    <div class="cert-quote">
                      <div class="cert-label">Testimony on the record</div>
                      <blockquote style="margin-top:0.75rem">“${quote.text}”</blockquote>
                      <p class="prov">
                        ${QUOTE_LABEL[quote.kind].toUpperCase()} · ${isoDate(quote.at)} · ${quote.author} ·
                        <a class="underlined" href="${quote.url}" target="_blank" rel="noopener noreferrer">source</a>
                      </p>
                    </div>
                  `
                : ''}

              <section class="conditions">
                <h2>
                  Conditions for resurrection (${intel.mode === 'ai'
                    ? `AI SYNTHESIS · ${intel.provenance?.provider ?? 'ai'}/${intel.provenance?.model ?? intel.modelLabel ?? 'model'}`
                    : 'DETERMINISTIC HEURISTIC'} · ${intel.posture.replace(/-/g, ' ')})
                </h2>
                <ol>
                  ${intel.recommendations.map(
                    (rec, i) => html`
                      <li>
                        <span class="n">${i + 1}.</span>
                        <span class="what">
                          ${rec.action}
                          <span class="basis">Problem: ${rec.problem}</span>
                          <span class="basis">
                            Evidence: ${rec.evidence}
                            ${rec.referenceUrl
                              ? html` · <a class="underlined" href="${rec.referenceUrl}" target="_blank" rel="noopener noreferrer">${rec.referenceLabel ?? 'source'} ↗</a>`
                              : ''}
                          </span>
                          <span class="meta-row">
                            <span>Skills: ${rec.skills.join(', ')}</span>
                            <span>Effort: ${rec.effort}</span>
                            <span>Benefit: ${rec.benefit}</span>
                          </span>
                          <span class="meta-row">
                            <span>Acceptance: ${rec.acceptanceCriteria.join(' | ')}</span>
                          </span>
                          <span class="meta-row">
                            <span>Verify: ${rec.verificationSteps.join(' | ')}</span>
                          </span>
                        </span>
                      </li>
                    `,
                  )}
                </ol>
              </section>

              <div class="cert-disclaimer">
                INTERPRETIVE REPORT: This certificate is a heuristic project-health reading derived from public
                GitHub metadata on ${isoDate(s.capturedAt)}. It is not an official declaration of abandonment, and
                following these recommendations does not guarantee project revival.
              </div>

              <div class="witness-record">
                WITNESS RECORD: <b>${cert.witness}</b> ·
                <b>${cert.watched ? 'watched to the last line' : 'released before the last line'}</b> · sealed
                ${sealedAt ? `${isoDate(sealedAt.toISOString())} ${utcTime(sealedAt)}` : ''}
              </div>

              <div class="cert-seal">
                <span>Preserved in the mortuary archive</span>
                <span>Record sealed · MMXXVI</span>
              </div>
            </div>
          </article>

          <div class="cert-actions">
            <button class="btn" type="button" id="print">Print / save as PDF</button>
            <button class="btn" type="button" id="copy">Copy the reading</button>
            <button class="btn" type="button" id="share">Copy reading link</button>
            <button class="btn" type="button" id="kit">Download the revival kit (ZIP) ↓</button>
            <a class="btn" href="#/">Start another investigation</a>
          </div>
          <p class="cert-hash">
            <span>Kit checksum // FNV-1a ${hash}</span>
            <span id="action-status" aria-live="polite">Reverence protocol engaged</span>
          </p>
        </div>
      `;

  return {
    body,
    title: `${r.verdict.toUpperCase()} — certificate for ${slug} · Vigilwick`,
    mount(root) {
      const status = root.querySelector<HTMLElement>('#action-status');
      const say = (text: string): void => {
        if (status) status.textContent = text;
      };

      const print = root.querySelector<HTMLButtonElement>('#print');
      print?.addEventListener('click', () => window.print());

      const copyText = (text: string, okMessage: string): void => {
        const fallback = (): void => {
          const area = document.createElement('textarea');
          area.value = text;
          area.setAttribute('readonly', 'readonly');
          area.style.position = 'fixed';
          area.style.left = '-9999px';
          document.body.appendChild(area);
          area.select();
          try {
            document.execCommand('copy');
            say(okMessage);
          } catch {
            say('The browser refused the clipboard');
          }
          area.remove();
        };
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(text).then(
            () => say(okMessage),
            () => fallback(),
          );
        } else {
          fallback();
        }
      };

      const copy = root.querySelector<HTMLButtonElement>('#copy');
      copy?.addEventListener('click', () => {
        copyText(certificateText(r, cert, hash), 'Copied to the clipboard');
      });

      const share = root.querySelector<HTMLButtonElement>('#share');
      share?.addEventListener('click', () => {
        const shareUrl = `${window.location.origin}${window.location.pathname}#/read/${slug}`;
        copyText(shareUrl, 'Reading link copied to clipboard');
      });

      const kitBtn = root.querySelector<HTMLButtonElement>('#kit');
      kitBtn?.addEventListener('click', () => {
        const blob = zipStore(kit, s.capturedAt);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `vigilwick-${s.repo.owner}-${s.repo.name}-kit.zip`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 2000);
        say('Kit downloaded · three files');
      });
    },
  };
}
