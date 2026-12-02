import { classifyHttpError, ProviderError } from '../errors.mjs';
import { ANALYSIS_JSON_SCHEMA } from '../schema.mjs';

export function createGrokProvider(env = process.env, fetchImpl = null) {
  const name = 'grok';
  const defaultModel = 'grok-3-mini';

  return {
    name,
    isConfigured() {
      return Boolean(env.XAI_API_KEY && env.XAI_API_KEY.trim().length > 0);
    },
    model() {
      return (env.XAI_MODEL || defaultModel).trim();
    },
    async generate({ prompt, signal }) {
      const apiKey = env.XAI_API_KEY?.trim();
      if (!apiKey) {
        throw new ProviderError(name, 'UNCONFIGURED', 'XAI_API_KEY is not set', { transient: false });
      }
      const model = this.model();
      let res;
      try {
        res = await (fetchImpl || globalThis.fetch)('https://api.x.ai/v1/chat/completions', {
          method: 'POST',
          signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.2,
            max_tokens: 1400,
            response_format: {
              type: 'json_schema',
              json_schema: {
                name: 'vigilwick_analysis',
                strict: true,
                schema: ANALYSIS_JSON_SCHEMA,
              },
            },
            messages: [
              {
                role: 'system',
                content:
                  'You are a careful open-source sustainability analyst. Never fabricate URLs, issue numbers, or file paths.',
              },
              { role: 'user', content: prompt },
            ],
          }),
        });
      } catch (err) {
        if (err?.name === 'AbortError') {
          throw new ProviderError(name, 'TIMEOUT', 'xAI Grok request timed out or was aborted', { transient: true });
        }
        throw new ProviderError(name, 'NETWORK_ERROR', 'xAI Grok network request failed', { transient: true });
      }

      if (!res.ok) {
        throw classifyHttpError(name, res.status, res.headers?.get?.('retry-after') ?? null);
      }

      let data;
      try {
        data = await res.json();
      } catch {
        throw new ProviderError(name, 'MALFORMED_JSON', 'xAI Grok returned invalid JSON envelope', { transient: true });
      }

      const message = data?.choices?.[0]?.message;
      if (message?.refusal) {
        throw new ProviderError(name, 'SAFETY_REFUSAL', 'xAI Grok refused the request due to safety policy', {
          transient: false,
          safetyRefusal: true,
        });
      }

      const content = message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        throw new ProviderError(name, 'EMPTY_RESPONSE', 'xAI Grok returned empty content', { transient: true });
      }

      let parsed;
      try {
        parsed = JSON.parse(content);
      } catch {
        throw new ProviderError(name, 'MALFORMED_JSON', 'xAI Grok structured output was not valid JSON', {
          transient: false,
        });
      }

      return {
        provider: name,
        model,
        parsed,
        usage: data?.usage
          ? {
              promptTokens: data.usage.prompt_tokens ?? null,
              completionTokens: data.usage.completion_tokens ?? null,
              totalTokens: data.usage.total_tokens ?? null,
            }
          : null,
      };
    },
  };
}
