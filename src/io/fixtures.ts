import type { RepoSnapshot } from '../core/types';

const MODULES = import.meta.glob('../data/fixtures/*.json', { eager: true }) as Record<
  string,
  { default?: unknown } | unknown
>;

function unwrap(mod: unknown): unknown {
  if (typeof mod === 'object' && mod !== null && 'default' in mod) {
    return (mod as { default: unknown }).default;
  }
  return mod;
}

export interface HeldRecord {
  /** The name a visitor is likely to type, e.g. github/hub. */
  slug: string;
  snapshot: RepoSnapshot;
}

/**
 * The six readings committed with the app. They are imported, not fetched,
 * so the chamber works with the network unplugged.
 */
export const HELD: readonly HeldRecord[] = Object.keys(MODULES)
  .filter((key) => !key.endsWith('manifest.json'))
  .map((key) => {
    const file = key.slice(key.lastIndexOf('/') + 1).replace(/\.json$/, '');
    return {
      slug: file.replace('__', '/'),
      snapshot: unwrap(MODULES[key]) as RepoSnapshot,
    };
  })
  .sort((a, b) => a.slug.localeCompare(b.slug));

export function slugOf(s: RepoSnapshot): string {
  return `${s.repo.owner}/${s.repo.name}`;
}

export function heldFor(slug: string): RepoSnapshot | undefined {
  const wanted = slug.trim().toLowerCase();
  const direct = HELD.find((r) => r.slug.toLowerCase() === wanted);
  if (direct) return direct.snapshot;
  return HELD.find((r) => slugOf(r.snapshot).toLowerCase() === wanted)?.snapshot;
}

export function heldByFile(file: string): RepoSnapshot | undefined {
  return HELD.find((r) => `${r.slug.replace('/', '__')}.json` === file)?.snapshot;
}

export function newestCapture(): string {
  return HELD.reduce((latest, r) => (r.snapshot.capturedAt > latest ? r.snapshot.capturedAt : latest), '');
}
