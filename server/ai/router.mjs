import { AnalysisCache } from './cache.mjs';
import { ProviderError } from './errors.mjs';
import { createGeminiProvider } from './providers/gemini.mjs';
import { createGrokProvider } from './providers/grok.mjs';
import { createGroqProvider } from './providers/groq.mjs';
import { createOpenAiProvider } from './providers/openai.mjs';
import {
  buildEvidencePrompt,
  computeSnapshotId,
  INTELLIGENCE_SCHEMA_VERSION,
  validateAndMergeAnalysis,
} from './schema.mjs';

export const PROVIDER_PRIORITY = ['groq', 'openai', 'grok', 'gemini'];

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Aborted'));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new Error('Aborted'));
      },
      { once: true },
    );
  });
}

export function createAiRouter({ env = process.env, fetchImpl = null, cache } = {}) {
  const requestTimeoutMs = Math.max(1000, Number(env.AI_REQUEST_TIMEOUT_MS || 8000));
  const totalTimeoutMs = Math.max(requestTimeoutMs, Number(env.AI_TOTAL_TIMEOUT_MS || 16000));
  const maxRetries = Math.min(3, Math.max(0, Number(env.AI_MAX_RETRIES ?? 1)));
  const cacheTtlMs = Math.max(10_000, Number(env.AI_CACHE_TTL_SECONDS || 900) * 1000);

  const analysisCache = cache ?? new AnalysisCache({ aiTtlMs: cacheTtlMs, fallbackTtlMs: 60_000 });
  const circuit = new Map(); // providerName -> { failures: number, openUntil: number }

  // Fixed priority order: 1. Groq Cloud -> 2. OpenAI -> 3. xAI Grok -> 4. Google Gemini
  const providers = [
    createGroqProvider(env, fetchImpl),
    createOpenAiProvider(env, fetchImpl),
    createGrokProvider(env, fetchImpl),
    createGeminiProvider(env, fetchImpl),
  ];

  function isCircuitOpen(name) {
    const entry = circuit.get(name);
    if (!entry) return false;
    if (Date.now() > entry.openUntil) {
      circuit.delete(name);
      return false;
    }
    return true;
  }

  function recordFailure(name, err) {
    // Open circuit briefly on repeated transient/rate-limit/auth/billing errors
    const prev = circuit.get(name) ?? { failures: 0, openUntil: 0 };
    const failures = prev.failures + 1;
    const cooldownMs = err?.code === 'AUTH_ERROR' || err?.code === 'BILLING_ERROR' ? 120_000 : 30_000;
    if (failures >= 2 || err?.code === 'AUTH_ERROR' || err?.code === 'BILLING_ERROR') {
      circuit.set(name, { failures, openUntil: Date.now() + cooldownMs });
    } else {
      circuit.set(name, { failures, openUntil: 0 });
    }
  }

  function recordSuccess(name) {
    circuit.delete(name);
  }

  function configSignature() {
    return providers.map((p) => `${p.name}:${p.isConfigured() ? p.model() : 'off'}`).join(',');
  }

  function deterministicResult(snapshot, heuristic, cacheStatus = 'miss') {
    return {
      ...heuristic,
      mode: 'heuristic',
      modelLabel: null,
      provenance: {
        mode: 'heuristic',
        provider: 'deterministic',
        model: 'vigilwick-rules-v1',
        snapshotId: computeSnapshotId(snapshot),
        analyzedAt: new Date().toISOString(),
        schemaVersion: INTELLIGENCE_SCHEMA_VERSION,
        cacheStatus,
        usage: null,
      },
    };
  }

  async function analyze({ snapshot, reading, heuristic, outerSignal, onProviderAttempt }) {
    const slug = `${snapshot.repo.owner}/${snapshot.repo.name}`;
    const snapshotId = computeSnapshotId(snapshot);
    const cacheKey = analysisCache.buildKey({
      slug,
      snapshotId,
      configSignature: configSignature(),
    });

    const cached = analysisCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    if (analysisCache.inflight.has(cacheKey)) {
      const entry = analysisCache.inflight.get(cacheKey);
      entry.waiters += 1;
      try {
        if (!outerSignal) return await entry.promise;
        return await Promise.race([
          entry.promise,
          new Promise((_, reject) => {
            if (outerSignal.aborted) return reject(new Error('Aborted'));
            outerSignal.addEventListener('abort', () => reject(new Error('Aborted')), { once: true });
          }),
        ]);
      } finally {
        entry.waiters -= 1;
        if (entry.waiters <= 0) entry.sharedController.abort();
      }
    }

    const sharedController = new AbortController();
    const entry = { waiters: 1, sharedController, promise: null };

    const work = (async () => {
      const configured = providers.filter((p) => p.isConfigured());
      if (configured.length === 0) {
        const res = deterministicResult(snapshot, heuristic);
        analysisCache.set(cacheKey, res);
        return res;
      }

      const deadlineAt = Date.now() + totalTimeoutMs;
      const prompt = buildEvidencePrompt(snapshot, reading, heuristic);

      for (const provider of configured) {
        if (sharedController.signal.aborted) break;
        if (Date.now() >= deadlineAt) break;
        if (isCircuitOpen(provider.name)) continue;

        let attempt = 0;
        while (attempt <= maxRetries) {
          const remainingMs = deadlineAt - Date.now();
          if (remainingMs <= 150 || sharedController.signal.aborted) break;

          const controller = new AbortController();
          const onSharedAbort = () => controller.abort();
          sharedController.signal.addEventListener('abort', onSharedAbort, { once: true });
          const timer = setTimeout(() => controller.abort(), Math.min(requestTimeoutMs, remainingMs));

          try {
            if (typeof onProviderAttempt === 'function') {
              const allowed = await onProviderAttempt(provider.name, attempt);
              if (!allowed) {
                const fallback = deterministicResult(snapshot, heuristic);
                analysisCache.set(cacheKey, fallback);
                return fallback;
              }
            }
            const rawResult = await provider.generate({ prompt, signal: controller.signal });
            const validated = validateAndMergeAnalysis({
              parsed: rawResult.parsed,
              snapshot,
              heuristic,
              provider: rawResult.provider,
              model: rawResult.model,
              usage: rawResult.usage,
            });
            recordSuccess(provider.name);
            analysisCache.set(cacheKey, validated);
            return validated;
          } catch (err) {
            // Never fail over to circumvent safety refusals!
            if (err instanceof ProviderError && err.safetyRefusal) {
              const res = deterministicResult(snapshot, heuristic);
              analysisCache.set(cacheKey, res);
              return res;
            }

            const isTransient = err instanceof ProviderError && err.transient;
            if (isTransient && attempt < maxRetries) {
              const waitMs = Math.min(err.retryAfterMs ?? 350 * (attempt + 1), Math.max(0, deadlineAt - Date.now() - 200));
              attempt += 1;
              if (waitMs > 0) {
                try {
                  await sleep(waitMs, sharedController.signal);
                } catch {
                  break;
                }
              }
              continue;
            }

            recordFailure(provider.name, err);
            break;
          } finally {
            clearTimeout(timer);
            sharedController.signal.removeEventListener('abort', onSharedAbort);
          }
        }
      }

      const fallback = deterministicResult(snapshot, heuristic);
      analysisCache.set(cacheKey, fallback);
      return fallback;
    })().finally(() => {
      analysisCache.inflight.delete(cacheKey);
    });

    entry.promise = work;
    analysisCache.inflight.set(cacheKey, entry);

    try {
      if (!outerSignal) return await work;
      return await Promise.race([
        work,
        new Promise((_, reject) => {
          if (outerSignal.aborted) return reject(new Error('Aborted'));
          outerSignal.addEventListener('abort', () => reject(new Error('Aborted')), { once: true });
        }),
      ]);
    } finally {
      entry.waiters -= 1;
      if (entry.waiters <= 0) sharedController.abort();
    }
  }

  function status() {
    return {
      priority: PROVIDER_PRIORITY,
      providers: providers.map((p) => ({
        name: p.name,
        configured: p.isConfigured(),
        model: p.model(),
        circuitOpen: isCircuitOpen(p.name),
      })),
      cacheEntries: analysisCache.size(),
      deterministicFallback: true,
    };
  }

  return { analyze, status, cache: analysisCache };
}
