import { analyzeRepository, type RepositoryIntelligence } from '../core/intelligence';
import type { Reading, RepoSnapshot } from '../core/types';

/**
 * Requests AI-grounded synthesis from the server-side /api/analyze endpoint when
 * available, and falls back deterministically to analyzeRepository() when
 * offline or unconfigured. Never fabricates AI results or exposes keys.
 */
export async function resolveIntelligence(
  snapshot: RepoSnapshot,
  reading: Reading,
): Promise<RepositoryIntelligence> {
  const heuristic = analyzeRepository(reading);

  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return heuristic;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ snapshot, reading, heuristic }),
    });
    if (!res.ok) return heuristic;
    const data = (await res.json()) as { mode?: string; intelligence?: RepositoryIntelligence };
    if (data && data.intelligence && (data.mode === 'ai' || data.mode === 'heuristic')) {
      return data.intelligence;
    }
    return heuristic;
  } catch {
    return heuristic;
  } finally {
    window.clearTimeout(timer);
  }
}
