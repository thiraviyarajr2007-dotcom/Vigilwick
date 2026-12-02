import { footer, masthead } from './components';
import { html, type Markup } from './html';
import { parse } from './router';
import { archive } from './screens/archive';
import { certificate } from './screens/certificate';
import type { Ctx } from './screens/context';
import { reading } from './screens/reading';
import { testimony } from './screens/testimony';
import { threshold } from './screens/threshold';
import { vigil } from './screens/vigil';
import { begin, current, open, type Opened, type Session } from './session';
import type { Screen } from './screen';
import { certificateFor } from '../io/storage';
import { NetworkError, NotFoundError, RateLimitError } from '../io/github';

let teardown: (() => void) | null = null;
let root: HTMLElement | null = null;
let renderToken = 0;

function loading(slug: string): Markup {
  return html`
    <div class="loading">
      <span class="overline">Consulting the public record</span>
      <div class="subject">${slug}</div>
      <p class="note">
        Six requests at most. If GitHub does not answer, this chamber will say so rather than invent a record.
      </p>
    </div>
  `;
}

function failure(message: string): Markup {
  return html`
    <div class="failure">
      <span class="overline">The record could not be opened</span>
      <h1 class="display">Nothing answered.</h1>
      <p class="note">${message}</p>
      <button class="btn" type="button" id="retry-reading">Retry reading</button>
      <a class="btn" href="#/">Return to the threshold</a>
    </div>
  `;
}

function messageFor(error: unknown): string {
  if (error instanceof NotFoundError) {
    return 'No public repository answers to that name. Check the spelling of owner/name.';
  }
  if (error instanceof RateLimitError) {
    return 'The public GitHub allowance for this hour is spent. The six held readings still open.';
  }
  if (error instanceof NetworkError) {
    return 'GitHub did not answer. The six held readings are still available in the archive.';
  }
  if (error instanceof Error) return error.message;
  return 'The reading failed for a reason this chamber cannot name.';
}

function paint(
  body: Markup,
  session: Session | null,
  active: ReturnType<typeof parse>,
  screen?: Screen,
): void {
  if (root === null) return;

  const shell = html`
    <div class="shell">
      ${masthead(session, { name: active.name })}
      <main id="view" class="view-enter" tabindex="-1">${body}</main>
      ${footer()}
    </div>
  `;

  if (teardown) teardown();
  teardown = null;

  root.innerHTML = shell.toString();
  const view = root.querySelector<HTMLElement>('#view');
  if (view && screen?.mount) {
    const result = screen.mount(view);
    if (typeof result === 'function') teardown = result;
  }
}

export function boot(element: HTMLElement): void {
  root = element;
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  const render = async (focus = false): Promise<void> => {
    if (root === null) return;
    window.scrollTo({ top: 0 });
    const active = parse(window.location.hash);
    const token = ++renderToken;

    if (active.name === 'threshold' || active.name === 'archive') {
      const screen = active.name === 'archive' ? archive() : threshold();
      paint(screen.body, current(), active, screen);
      document.title = screen.title;
      if (focus) root.querySelector<HTMLElement>('#view')?.focus({ preventScroll: true });
      return;
    }

    const slug = active.slug;
    if (slug === null) {
      window.location.hash = '#/';
      return;
    }

    const existing = current();
    let opened: Opened | null =
      existing !== null && existing.opened.slug.toLowerCase() === slug.toLowerCase() ? existing.opened : null;

    if (opened === null) {
      paint(loading(slug), existing, active);
      document.title = `Opening ${slug} · Vigilwick`;
      try {
        opened = await open(slug);
      } catch (error) {
        if (token !== renderToken) return;
        paint(failure(messageFor(error)), current(), { name: 'threshold', slug: null });
        root?.querySelector('#retry-reading')?.addEventListener('click', () => { void render(true); });
        document.title = 'The record could not be opened · Vigilwick';
        return;
      }
      if (token !== renderToken) return;
    }

    const session = begin(opened);
    const ctx: Ctx = {
      opened,
      fragments: session.fragments,
      rerender: () => {
        void render(true);
      },
    };

    let screen: Screen;
    switch (active.name) {
      case 'testimony':
        screen = testimony(ctx);
        break;
      case 'vigil':
        screen = vigil(ctx);
        break;
      case 'certificate':
        screen = certificate(opened, session.certificate ?? certificateFor(opened.slug) ?? null);
        break;
      case 'reading':
      default:
        screen = reading(opened);
        break;
    }

    paint(screen.body, session, active, screen);
    document.title = screen.title;
    if (focus) root.querySelector<HTMLElement>('#view')?.focus({ preventScroll: true });
  };

  window.addEventListener('hashchange', () => {
    void render(true);
    window.scrollTo({ top: 0 });
  });

  void render();
}
