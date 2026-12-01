import crypto from 'node:crypto';
import { INTELLIGENCE_SCHEMA_VERSION, PROMPT_VERSION } from './schema.mjs';

export class AnalysisCache {
  /**
   * @param {{ maxEntries?: number, aiTtlMs?: number, fallbackTtlMs?: number }} [opts]
   */
  constructor(opts = {}) {
    this.maxEntries = opts.maxEntries ?? 100;
    this.aiTtlMs = opts.aiTtlMs ?? 900_000; // 15 min default
    this.fallbackTtlMs = opts.fallbackTtlMs ?? 60_000; // 60s shorter TTL for heuristic fallback
    this.entries = new Map();
    this.inflight = new Map();
  }

  buildKey({ slug, snapshotId, configSignature }) {
    const raw = `${slug.toLowerCase()}|${snapshotId}|${INTELLIGENCE_SCHEMA_VERSION}|${PROMPT_VERSION}|${configSignature}`;
    return crypto.createHash('sha256').update(raw).digest('hex');
  }

  get(key) {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.entries.delete(key);
      return null;
    }
    // Refresh LRU order
    this.entries.delete(key);
    this.entries.set(key, entry);
    return {
      ...entry.value,
      provenance: {
        ...entry.value.provenance,
        cacheStatus: 'hit',
      },
    };
  }

  set(key, value) {
    if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) this.entries.delete(oldestKey);
    }
    const ttl = value?.mode === 'ai' ? this.aiTtlMs : this.fallbackTtlMs;
    this.entries.set(key, {
      value,
      expiresAt: Date.now() + ttl,
    });
  }

  size() {
    return this.entries.size;
  }

  clear() {
    this.entries.clear();
    this.inflight.clear();
  }
}
