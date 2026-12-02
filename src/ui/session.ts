import { analyzeRepository, computeReading, type RepositoryIntelligence } from '../core';
import type { Reading } from '../core/types';
import { resolveIntelligence } from '../io/ai';
import { heldFor, slugOf } from '../io/fixtures';
import { fetchSnapshot, parseSlug } from '../io/github';
import { loadProgress, rememberReading, saveProgress, type StoredCertificate } from '../io/storage';

export interface Opened {
  slug: string;
  reading: Reading;
  intelligence: RepositoryIntelligence;
  source: 'github' | 'held';
}

const cache = new Map<string, Opened>();
const inflight = new Map<string, Promise<Opened>>();

export async function open(rawSlug: string): Promise<Opened> {
  const parsed = parseSlug(rawSlug);
  if (parsed === null) throw new Error('A repository is written owner/name, e.g. github/hub.');

  const input = `${parsed.owner}/${parsed.name}`;
  const key = input.toLowerCase();
  const cached = cache.get(key);
  if (cached) return cached;

  const existingFlight = inflight.get(key);
  if (existingFlight) return existingFlight;

  const held = heldFor(input);
  if (held) {
    const reading = computeReading(held);
    // Historical held evidence must not be silently replaced with a fresh server fetch.
    const intelligence = analyzeRepository(reading);
    const opened: Opened = { slug: slugOf(held), reading, intelligence, source: 'held' };
    cache.set(key, opened);
    cache.set(opened.slug.toLowerCase(), opened);
    rememberReading(opened.slug);
    return opened;
  }

  const promise = fetchSnapshot(parsed.owner, parsed.name)
    .then(async ({ snapshot, source }) => {
      const reading = computeReading(snapshot);
      const intelligence = await resolveIntelligence(snapshot, reading);
      const opened: Opened = { slug: slugOf(snapshot), reading, intelligence, source };
      cache.set(key, opened);
      cache.set(opened.slug.toLowerCase(), opened);
      rememberReading(opened.slug);
      return opened;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, promise);
  return promise;
}

export interface Session {
  opened: Opened;
  /** Fragments received on the testimony screen. */
  fragments: number;
  certificate: StoredCertificate | null;
}

let session: Session | null = null;

export function begin(opened: Opened): Session {
  if (session !== null && session.opened.slug === opened.slug) return session;
  const saved = loadProgress(opened.slug);
  const total = opened.reading.testimony.length;
  session = { opened, fragments: Math.min(total, saved.fragments), certificate: null };
  return session;
}

export function current(): Session | null {
  return session;
}

export function deliverFragment(): number {
  if (session === null) return 0;
  const total = session.opened.reading.testimony.length;
  session.fragments = Math.min(total, session.fragments + 1);
  saveProgress(session.opened.slug, { fragments: session.fragments });
  return session.fragments;
}

export function seal(certificate: StoredCertificate): void {
  if (session !== null) session.certificate = certificate;
}
