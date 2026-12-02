import { computeReading } from '../../core';
import { HELD, heldFor } from '../../io/fixtures';
import { parseSlug } from '../../io/github';
import { forgetEverything, recentSlugs } from '../../io/storage';
import { covenant, folioLine } from '../components';
import { VERDICT_WORD, verdictClass } from '../format';
import { html } from '../html';
import { flame } from '../icons';
import type { Screen } from '../screen';

const EXEMPLARS = HELD.map((record) => ({
  slug: record.slug,
  verdict: computeReading(record.snapshot).verdict,
  capturedAt: record.snapshot.capturedAt,
}));

export function threshold(failed?: string): Screen {
  const newest = EXEMPLARS.reduce((latest, e) => (e.capturedAt > latest ? e.capturedAt : latest), '');
  const recent = recentSlugs();

  const body = html`
    <div class="threshold">
      ${folioLine(
        html`<span class="strong">Folio 01</span><span class="sep">//</span><span>Entry of Inquiry</span>`,
        html`<span>INDEX REF: 408-TH-01</span><span class="sep">·</span><span>STATUS: LEDGER OPEN</span>`,
      )}
      <div class="threshold-room">
        <div class="candle-motif" aria-hidden="true">${flame(26)}<span class="sink"></span></div>
        <span class="overline">Mortuary Register of Abandoned Repositories</span>
        <h1 class="display">Summon the record for autopsy.</h1>

        <section class="github-connect" aria-label="GitHub account">
          <p class="sub">GitHub connection</p>
          <div id="github-auth-status" role="status" aria-live="polite">Checking connection…</div>
          <div id="github-rate-status" class="hint"></div>
          <div class="github-connect-actions">
            <a class="btn" id="github-login" href="/api/auth/github" hidden>Continue with GitHub</a>
            <button class="btn-quiet" id="github-guest" type="button" hidden>Continue as Guest</button>
            <button class="btn-quiet" id="github-logout" type="button" hidden>Sign out</button>
            <button class="btn-quiet" id="github-disconnect" type="button" hidden>Disconnect GitHub</button>
          </div>
          <p class="note">Connect for a higher GitHub API allowance. Public repository readings remain available as a guest. Vigilwick requests public information only.</p>
        </section>

        <form class="inquiry" id="inquiry" novalidate>
          <div class="field-label">
            <label for="repo-input">Repository coordinates</label>
            <span class="hint">[OWNER / NAME OR GITHUB URL]</span>
          </div>
          <div class="input-row" id="input-row">
            <input
              id="repo-input"
              name="repo"
              type="text"
              placeholder="github/hub or https://github.com/owner/name"
              autocomplete="off"
              spellcheck="false"
              maxlength="160"
              aria-describedby="inquiry-meta form-status"
            />
            <button class="go" id="inquiry-submit" type="submit">
              Begin the reading <span aria-hidden="true">→</span>
            </button>
          </div>
          <div class="form-meta" id="inquiry-meta">
            <span>Public GitHub repositories only. Held exemplars open offline.</span>
            <span class="count" id="char-count">0/160</span>
          </div>
          <p class="form-status" id="form-status" aria-live="polite"></p>
          ${failed ? html`<p class="form-error" role="alert">${failed}</p>` : ''}
        </form>

        ${recent.length > 0
          ? html`
              <div class="recent-history" id="recent-history">
                <div class="recent-head">
                  <span class="sub">Recent inquiries in this browser</span>
                  <button class="btn-quiet" id="clear-history" type="button" style="font-size:10px">
                    Clear history
                  </button>
                </div>
                <div class="recent-list">
                  ${recent.map(
                    (slug) => html`
                      <a class="recent-pill" href="#/read/${slug}">
                        <span>${slug}</span>
                        <span class="dim">${heldFor(slug) ? 'held' : 'live'}</span>
                      </a>
                    `,
                  )}
                </div>
              </div>
            `
          : ''}

        <div class="exemplars">
          <div class="sub">Archived exemplars preserved for study</div>
          <div class="exemplar-grid">
            ${EXEMPLARS.map(
              (e) => html`
                <button class="exemplar" type="button" data-slug="${e.slug}">
                  <span class="name">${e.slug}</span>
                  <span class="chip ${verdictClass(e.verdict)}">${VERDICT_WORD[e.verdict].toUpperCase()}</span>
                </button>
              `,
            )}
          </div>
          <p class="exemplar-note">
            Six readings were taken from GitHub on ${newest} and are held inside this chamber, so they can be
            read with the network unplugged. Any other public repository is read from GitHub at the moment you
            ask for it.
          </p>
        </div>
      </div>
      ${covenant()}
    </div>
  `;

  return {
    body,
    title: 'Vigilwick — a vigil for abandoned software',
    mount(root) {
      const form = root.querySelector<HTMLFormElement>('#inquiry');
      const input = root.querySelector<HTMLInputElement>('#repo-input');
      const row = root.querySelector<HTMLElement>('#input-row');
      const status = root.querySelector<HTMLElement>('#form-status');
      const submitBtn = root.querySelector<HTMLButtonElement>('#inquiry-submit');
      const count = root.querySelector<HTMLElement>('#char-count');
      const clearBtn = root.querySelector<HTMLButtonElement>('#clear-history');
      const recentBlock = root.querySelector<HTMLElement>('#recent-history');
      if (!form || !input) return;

      const authStatus = root.querySelector<HTMLElement>('#github-auth-status');
      const rateStatus = root.querySelector<HTMLElement>('#github-rate-status');
      const login = root.querySelector<HTMLAnchorElement>('#github-login');
      const guest = root.querySelector<HTMLButtonElement>('#github-guest');
      const logout = root.querySelector<HTMLButtonElement>('#github-logout');
      const disconnect = root.querySelector<HTMLButtonElement>('#github-disconnect');
      const show = (element: HTMLElement | null, visible: boolean): void => { if (element) element.hidden = !visible; };

      const params = new URLSearchParams(window.location.search);
      const authNotice = params.get('auth');
      if (authNotice && typeof window.history?.replaceState === 'function') {
        const cleanUrl = `${window.location.pathname}${window.location.hash}`;
        window.history.replaceState(null, '', cleanUrl);
      }

      const loadAuth = async (): Promise<void> => {
        try {
          const response = await fetch('/api/auth/session', { cache: 'no-store' });
          if (!response.ok) throw new Error('Unavailable');
          const state = await response.json() as { authenticated: boolean; configured: boolean; profile?: { login: string; avatar_url: string }; reauthenticate?: boolean };
          if (authStatus) {
            authStatus.textContent = '';
            if (state.authenticated && state.profile) {
              const avatar = document.createElement('img');
              avatar.src = state.profile.avatar_url;
              avatar.alt = '';
              avatar.width = 28; avatar.height = 28;
              authStatus.append(avatar, document.createTextNode(` @${state.profile.login} · Connected`));
            } else if (authNotice === 'denied') {
              authStatus.textContent = 'GitHub authorization was cancelled. Guest access remains active.';
            } else if (!state.configured) {
              authStatus.textContent = 'Guest access active · GitHub OAuth not configured on this server.';
            } else {
              authStatus.textContent = state.reauthenticate ? 'GitHub session expired. Connect again.' : 'Guest access active.';
            }
          }
          show(login, !state.authenticated && state.configured);
          show(guest, !state.authenticated);
          show(logout, state.authenticated);
          show(disconnect, state.authenticated);
          if (state.authenticated || state.configured) {
            const rateResponse = await fetch('/api/github/rate-limit', { cache: 'no-store' });
            if (rateResponse.ok) {
              const rate = await rateResponse.json() as { remaining?: number; limit?: number; resetAt?: string };
              if (rateStatus) rateStatus.textContent = Number.isFinite(rate.remaining) ? `GitHub API: ${rate.remaining} of ${rate.limit} requests remaining. Resets ${new Date(rate.resetAt || '').toLocaleString()}.` : '';
            }
          }
        } catch {
          if (authStatus) authStatus.textContent = 'Guest access active. GitHub connection is unavailable here.';
          show(guest, true);
        }
      };
      void loadAuth();
      guest?.addEventListener('click', () => { if (authStatus) authStatus.textContent = 'Guest access active.'; input.focus(); });
      const act = async (path: string): Promise<void> => {
        if (authStatus) authStatus.textContent = 'Updating GitHub connection…';
        try {
          const response = await fetch(path, { method: 'POST', headers: { 'X-Vigilwick-Action': '1' }, credentials: 'same-origin' });
          if (!response.ok) throw new Error('Could not update GitHub connection. Try again.');
          await loadAuth();
        } catch (error) { if (authStatus) authStatus.textContent = error instanceof Error ? error.message : 'Request failed'; }
      };
      logout?.addEventListener('click', () => void act('/api/auth/logout'));
      disconnect?.addEventListener('click', () => void act('/api/auth/disconnect'));

      let submitting = false;

      const validateInline = (): ReturnType<typeof parseSlug> => {
        const raw = input.value;
        if (count) count.textContent = `${raw.length}/160`;

        const trimmed = raw.trim();
        if (trimmed.length === 0) {
          row?.classList.remove('is-valid', 'is-invalid');
          input.removeAttribute('aria-invalid');
          if (status) {
            status.textContent = '';
            status.className = 'form-status';
          }
          return null;
        }

        const parsed = parseSlug(trimmed);
        if (parsed === null) {
          row?.classList.remove('is-valid');
          row?.classList.add('is-invalid');
          input.setAttribute('aria-invalid', 'true');
          if (status) {
            status.textContent = 'Enter owner/name or a full https://github.com/owner/name URL.';
            status.className = 'form-status is-invalid';
          }
          return null;
        }

        const canonical = `${parsed.owner}/${parsed.name}`;
        const isHeld = heldFor(canonical) !== null;
        row?.classList.remove('is-invalid');
        row?.classList.add('is-valid');
        input.removeAttribute('aria-invalid');
        if (status) {
          status.textContent = isHeld
            ? `Canonical: ${canonical} · held exemplar (opens offline)`
            : `Canonical: ${canonical} · ready to query GitHub public API`;
          status.className = 'form-status is-valid';
        }
        return parsed;
      };

      input.addEventListener('input', validateInline);
      validateInline();

      form.addEventListener('submit', (event) => {
        event.preventDefault();
        if (submitting) return;
        const parsed = validateInline();
        if (parsed === null) {
          if (status && input.value.trim().length === 0) {
            status.textContent = 'Enter a repository name or GitHub URL before beginning.';
            status.className = 'form-status is-invalid';
            row?.classList.add('is-invalid');
            input.setAttribute('aria-invalid', 'true');
          }
          input.focus();
          return;
        }
        submitting = true;
        if (submitBtn) submitBtn.disabled = true;
        window.location.hash = `#/read/${parsed.owner}/${parsed.name}`;
      });

      for (const button of root.querySelectorAll<HTMLButtonElement>('.exemplar')) {
        button.addEventListener('click', () => {
          if (submitting) return;
          const slug = button.dataset.slug;
          if (slug === undefined) return;
          submitting = true;
          input.value = slug;
          validateInline();
          window.location.hash = `#/read/${slug}`;
        });
      }

      clearBtn?.addEventListener('click', () => {
        forgetEverything();
        recentBlock?.remove();
      });
    },
  };
}
