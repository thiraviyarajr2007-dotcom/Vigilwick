import { classifyHttpError, ProviderError } from '../errors.mjs';
import { GEMINI_RESPONSE_SCHEMA } from '../schema.mjs';

export function createGeminiProvider(env = process.env, fetchImpl = null) {
  const name = 'gemini';
  const defaultModel = 'gemini-3.5-flash-lite';

  return {
    name,
    isConfigured() {
      return Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 0);
    },
    model() {
      return (env.GEMINI_MODEL || defaultModel).trim();
    },
    async generate({ prompt, signal }) {
      const apiKey = env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        throw new ProviderError(name, 'UNCONFIGURED', 'GEMINI_API_KEY is not set', { transient: false });
      }
      const model = this.model();
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

      let res;
      try {
        res = await (fetchImpl || globalThis.fetch)(url, {
          method: 'POST',
          signal,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              responseSchema: GEMINI_RESPONSE_SCHEMA,
              temperature: 0.2,
              maxOutputTokens: 1600,
            },
          }),
        });
      } catch (err) {
        if (err?.name === 'AbortError') {
          throw new ProviderError(name, 'TIMEOUT', 'Gemini request timed out or was aborted', { transient: true });
        }
        throw new ProviderError(name, 'NETWORK_ERROR', 'Gemini network request failed', { transient: true });
      }

      if (!res.ok) {
        throw classifyHttpError(name, res.status, res.headers?.get?.('retry-after') ?? null);
      }

      let data;
      try {
        data = await res.json();
      } catch {
        throw new ProviderError(name, 'MALFORMED_JSON', 'Gemini returned invalid JSON envelope', { transient: true });
      }

      const candidate = data?.candidates?.[0];
      if (candidate?.finishReason === 'SAFETY' || data?.promptFeedback?.blockReason) {
        throw new ProviderError(name, 'SAFETY_REFUSAL', 'Gemini blocked the request due to safety policy', {
          transient: false,
          safetyRefusal: true,
        });
      }

      const text = candidate?.content?.parts?.[0]?.text;
      if (typeof text !== 'string' || !text.trim()) {
        throw new ProviderError(name, 'EMPTY_RESPONSE', 'Gemini returned empty content', { transient: true });
      }

      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new ProviderError(name, 'MALFORMED_JSON', 'Gemini structured output was not valid JSON', {
          transient: false,
        });
      }

      return {
        provider: name,
        model,
        parsed,
        usage: data?.usageMetadata
          ? {
              promptTokens: data.usageMetadata.promptTokenCount ?? null,
              completionTokens: data.usageMetadata.candidatesTokenCount ?? null,
              totalTokens: data.usageMetadata.totalTokenCount ?? null,
            }
          : null,
      };
    },
  };
}
