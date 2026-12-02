import type { RepoSnapshot, Verdict } from '../core/types';
import { latestCommitRecord } from '../core/metrics';

export function num(value: number): string {
  return value.toLocaleString('en-US');
}

export function days(value: number): string {
  return `${num(value)}d`;
}

export function textOr(text: string, fallback: string): string {
  const trimmed = text.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

export function isoDate(value: string): string {
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : value;
}

export function clock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function utcTime(at: Date): string {
  return `${String(at.getUTCHours()).padStart(2, '0')}:${String(at.getUTCMinutes()).padStart(2, '0')}:${String(
    at.getUTCSeconds(),
  ).padStart(2, '0')} UTC`;
}

/** A short, stable catalogue number derived from the slug alone. */
export function recordNo(slug: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < slug.length; i += 1) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
}

export function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).toUpperCase().padStart(8, '0');
}

export const VERDICT_WORD: Record<Verdict, string> = {
  alive: 'alive',
  dormant: 'dormant',
  dying: 'dying',
  dead: 'dead',
  buried: 'buried',
};

export function lastCommit(s: RepoSnapshot): string {
  return latestCommitRecord(s)?.at ?? 'unknown';
}

export function verdictClass(v: Verdict): string {
  return `v-${v}`;
}
