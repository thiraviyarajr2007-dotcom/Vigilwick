import { classifyHttpError, ProviderError } from '../errors.mjs';
import { ANALYSIS_JSON_SCHEMA } from '../schema.mjs';

export function createOpenAiProvider(env = process.env, fetchImpl = null) {
  const name = 'openai';
  const defaultModel = 'gpt-4o-mini';

  return {
    name,
    isConfigured() {
      return Boolean(env.OPENAI_API_KEY && env.OPENAI_API_KEY.trim().length > 0);
    },
    model() {
      return (env.OPENAI_MODEL || defaultModel).trim();
    },
    async generate({ prompt, signal }) {
      const apiKey = env.OPENAI_API_KEY?.trim();
      if (!apiKey) {
        throw new ProviderError(name, 'UNCONFIGURED', 'OPENAI_API_KEY is not set', { transient: false });
      }
      const model = this.model();
      let res;
      try {
        res = await (fetchImpl || globalThis.fetch)('https://api.openai.com/v1/chat/completions', {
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
          throw new ProviderError(name, 'TIMEOUT', 'OpenAI request timed out or was aborted', { transient: true });
        }
        throw new ProviderError(name, 'NETWORK_ERROR', 'OpenAI network request failed', { transient: true });
      }

      if (!res.ok) {
        let errBody = null;
        try {
          errBody = await res.json();
        } catch {
          // Ignore non-JSON error body
        }
        const errCode = errBody?.error?.code || errBody?.error?.type || '';
        if (errCode === 'insufficient_quota' || errCode === 'credit_balance_exhausted') {
          throw new ProviderError(name, 'BILLING_ERROR', `${name} billing/quota exhausted`, {
            transient: false,
            status: res.status,
          });
        }
        throw classifyHttpError(name, res.status, res.headers?.get?.('retry-after') ?? null);
      }

      let data;
      try {
        data = await res.json();
      } catch {
        throw new ProviderError(name, 'MALFORMED_JSON', 'OpenAI returned invalid JSON envelope', { transient: true });
      }

      const message = data?.choices?.[0]?.message;
      if (message?.refusal) {
        throw new ProviderError(name, 'SAFETY_REFUSAL', 'OpenAI refused the request due to safety policy', {
          transient: false,
          safetyRefusal: true,
        });
      }

      const content = message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        throw new ProviderError(name, 'EMPTY_RESPONSE', 'OpenAI returned empty content', { transient: true });
      }

      let parsed;
      try {
        parsed = JSON.parse(content);
      } catch {
        throw new ProviderError(name, 'MALFORMED_JSON', 'OpenAI structured output was not valid JSON', {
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
