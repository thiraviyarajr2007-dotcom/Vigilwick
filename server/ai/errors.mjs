export class ProviderError extends Error {
  /**
   * @param {string} provider
   * @param {string} code
   * @param {string} message
   * @param {{ transient?: boolean, status?: number, retryAfterMs?: number | null, safetyRefusal?: boolean }} [opts]
   */
  constructor(provider, code, message, opts = {}) {
    super(message);
    this.name = 'ProviderError';
    this.provider = provider;
    this.code = code;
    this.transient = Boolean(opts.transient);
    this.status = opts.status ?? null;
    this.retryAfterMs = opts.retryAfterMs ?? null;
    this.safetyRefusal = Boolean(opts.safetyRefusal);
  }
}

/**
 * Parse Retry-After header (seconds or HTTP-date) into milliseconds, capped cleanly.
 * @param {string | null} header
 * @returns {number | null}
 */
export function parseRetryAfterMs(header) {
  if (!header) return null;
  const secs = Number(header);
  if (Number.isFinite(secs) && secs >= 0) {
    return Math.min(10_000, Math.round(secs * 1000));
  }
  const dateMs = Date.parse(header);
  if (!Number.isNaN(dateMs)) {
    const delta = dateMs - Date.now();
    if (delta > 0) return Math.min(10_000, delta);
  }
  return null;
}

/**
 * Classify HTTP status from an AI provider without leaking raw upstream bodies.
 * @param {string} provider
 * @param {number} status
 * @param {string | null} retryAfterHeader
 */
export function classifyHttpError(provider, status, retryAfterHeader = null) {
  if (status === 401 || status === 403) {
    return new ProviderError(provider, 'AUTH_ERROR', `${provider} authentication failed (${status})`, {
      transient: false,
      status,
    });
  }
  if (status === 402) {
    return new ProviderError(provider, 'BILLING_ERROR', `${provider} billing/quota exhausted (402)`, {
      transient: false,
      status,
    });
  }
  if (status === 400 || status === 404 || status === 422) {
    return new ProviderError(provider, 'CONFIG_ERROR', `${provider} rejected request or model (${status})`, {
      transient: false,
      status,
    });
  }
  if (status === 429) {
    return new ProviderError(provider, 'RATE_LIMIT', `${provider} rate limited (429)`, {
      transient: true,
      status,
      retryAfterMs: parseRetryAfterMs(retryAfterHeader),
    });
  }
  if (status >= 500) {
    return new ProviderError(provider, 'UPSTREAM_5XX', `${provider} service unavailable (${status})`, {
      transient: true,
      status,
    });
  }
  return new ProviderError(provider, 'UNKNOWN_HTTP', `${provider} returned HTTP ${status}`, {
    transient: false,
    status,
  });
}
