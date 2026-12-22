import { config } from '../../config.js';

/**
 * Multi-provider LLM client using native fetch.
 * Automatically picks whichever API key is configured:
 *   GEMINI_API_KEY > GROQ_API_KEY > OPENROUTER_API_KEY > OPENAI_API_KEY
 * Falls back cleanly (returns null) if no key is configured, timed out, or errored.
 */
export function getActiveLLMProvider(llmConfig = config.llm) {
  if (llmConfig.geminiApiKey) {
    return { name: 'gemini', model: llmConfig.geminiModel, apiKey: llmConfig.geminiApiKey };
  }
  if (llmConfig.groqApiKey) {
    return {
      name: 'groq',
      model: llmConfig.groqModel,
      apiKey: llmConfig.groqApiKey,
      url: 'https://api.groq.com/openai/v1/chat/completions',
    };
  }
  if (llmConfig.openrouterApiKey) {
    return {
      name: 'openrouter',
      model: llmConfig.openrouterModel,
      apiKey: llmConfig.openrouterApiKey,
      url: 'https://openrouter.ai/api/v1/chat/completions',
    };
  }
  if (llmConfig.openaiApiKey) {
    return {
      name: 'openai',
      model: llmConfig.openaiModel,
      apiKey: llmConfig.openaiApiKey,
      url: 'https://api.openai.com/v1/chat/completions',
    };
  }
  return null;
}

export async function generateText({
  system,
  prompt,
  temperature = 0.2,
  maxTokens = 220,
  llmConfig = config.llm,
}) {
  const provider = getActiveLLMProvider(llmConfig);
  if (!provider) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), llmConfig.timeoutMs || 5000);

  try {
    if (provider.name === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(provider.model)}:generateContent?key=${encodeURIComponent(provider.apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: system ? { parts: [{ text: system }] } : undefined,
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature,
            maxOutputTokens: maxTokens,
          },
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      return text ? { text, source: `gemini:${provider.model}` } : null;
    }

    // OpenAI-compatible providers (Groq, OpenRouter, OpenAI)
    const res = await fetch(provider.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${provider.apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: provider.model,
        temperature,
        max_tokens: maxTokens,
        messages: [
          ...(system ? [{ role: 'system', content: system }] : []),
          { role: 'user', content: prompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content?.trim();
    return text ? { text, source: `${provider.name}:${provider.model}` } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
