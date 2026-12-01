import type { Cause, Verdict } from '../core/types';

const KEY = 'vigilwick.v1';

export interface StoredCertificate {
  slug: string;
  capturedAt: string;
  verdict: Verdict;
  cause: Cause;
  vitality: number;
  witness: string;
  watched: boolean;
  sealedAt: string;
}

export interface Store {
  schemaVersion: 1;
  certificates: Record<string, StoredCertificate>;
  recent: string[];
}

function empty(): Store {
  return { schemaVersion: 1, certificates: {}, recent: [] };
}

function isCertificate(value: unknown): value is StoredCertificate {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.slug === 'string' &&
    typeof c.capturedAt === 'string' &&
    typeof c.verdict === 'string' &&
    typeof c.cause === 'string' &&
    typeof c.vitality === 'number' &&
    typeof c.witness === 'string' &&
    typeof c.watched === 'boolean' &&
    typeof c.sealedAt === 'string'
  );
}

export function load(): Store {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw === null) return empty();
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return empty();
    const store = parsed as Record<string, unknown>;
    if (store.schemaVersion !== 1) return empty();
    const certificates: Record<string, StoredCertificate> = {};
    if (typeof store.certificates === 'object' && store.certificates !== null) {
      for (const [slug, cert] of Object.entries(store.certificates as Record<string, unknown>)) {
        if (isCertificate(cert)) certificates[slug] = cert;
      }
    }
    const recent = Array.isArray(store.recent)
      ? store.recent.filter((s): s is string => typeof s === 'string').slice(0, 12)
      : [];
    return { schemaVersion: 1, certificates, recent };
  } catch {
    return empty();
  }
}

function save(store: Store): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Private windows and blocked storage must never break a reading.
  }
}

export function rememberReading(slug: string): void {
  const store = load();
  store.recent = [slug, ...store.recent.filter((s) => s !== slug)].slice(0, 12);
  save(store);
}

export function saveCertificate(cert: StoredCertificate): void {
  const store = load();
  store.certificates[cert.slug] = cert;
  store.recent = [cert.slug, ...store.recent.filter((s) => s !== cert.slug)].slice(0, 12);
  save(store);
}

export function certificateFor(slug: string): StoredCertificate | undefined {
  return load().certificates[slug];
}

export function certificates(): StoredCertificate[] {
  return Object.values(load().certificates).sort((a, b) => b.sealedAt.localeCompare(a.sealedAt));
}

export function recentSlugs(): string[] {
  return load().recent;
}

export function forgetEverything(): void {
  try {
    window.localStorage.removeItem(KEY);
    window.sessionStorage.removeItem(`${KEY}.progress`);
  } catch {
    // nothing to do
  }
}

export interface SessionProgress {
  fragments: number;
  vigilDelivered: number;
  vigilLitMs: number;
}

export function loadProgress(slug: string): SessionProgress {
  try {
    const raw = window.sessionStorage.getItem(`${KEY}.progress`);
    if (!raw) return { fragments: 0, vigilDelivered: 0, vigilLitMs: 0 };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const entry = parsed[slug.toLowerCase()];
    if (typeof entry !== 'object' || entry === null) return { fragments: 0, vigilDelivered: 0, vigilLitMs: 0 };
    const e = entry as Record<string, unknown>;
    return {
      fragments: typeof e.fragments === 'number' ? Math.max(0, e.fragments) : 0,
      vigilDelivered: typeof e.vigilDelivered === 'number' ? Math.max(0, e.vigilDelivered) : 0,
      vigilLitMs: typeof e.vigilLitMs === 'number' ? Math.max(0, e.vigilLitMs) : 0,
    };
  } catch {
    return { fragments: 0, vigilDelivered: 0, vigilLitMs: 0 };
  }
}

export function saveProgress(slug: string, patch: Partial<SessionProgress>): void {
  try {
    const key = `${KEY}.progress`;
    const raw = window.sessionStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as Record<string, SessionProgress>) : {};
    const prev = loadProgress(slug);
    parsed[slug.toLowerCase()] = { ...prev, ...patch };
    window.sessionStorage.setItem(key, JSON.stringify(parsed));
  } catch {
    // Ignore blocked storage
  }
}
