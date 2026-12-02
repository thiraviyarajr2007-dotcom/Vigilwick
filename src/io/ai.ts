import { analyzeRepository, type RepositoryIntelligence } from '../core/intelligence';
import type { Reading, RepoSnapshot } from '../core/types';

/**
 * Requests AI-grounded synthesis from the server-side /api/analyze endpoint
 * using only the canonical repository slug (the server fetches and recomputes
 * evidence). Falls back deterministically to analyzeRepository() when offline,
 * unconfigured, or timed out. Never fabricates AI results or exposes keys.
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
  const timer = window.setTimeout(() => controller.abort(), 20000);

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: `${snapshot.repo.owner}/${snapshot.repo.name}` }),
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
