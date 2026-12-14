const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_RETRY_DELAY_MS = 300;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toGeminiContents(messages = []) {
  return messages.map((m) => {
    if (m.role === 'tool') {
      return {
        role: 'user',
        parts: [
          {
            functionResponse: {
              name: m.name || 'tool',
              response: { result: m.content },
            },
          },
        ],
      };
    }
    return {
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content || '') }],
    };
  });
}

function toAnthropicMessages(messages = []) {
  return messages.map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
  }));
}

async function callGemini({ model, apiKey, system, messages, tools, fetchImpl, timeoutMs }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const body = {
    systemInstruction: system ? { parts: [{ text: system }] } : undefined,
    contents: toGeminiContents(messages),
  };

  if (Array.isArray(tools) && tools.length > 0) {
    body.tools = [
      {
        functionDeclarations: tools.map((t) => ({
          name: t.name,
          description: t.description,
          parameters: t.parameters || { type: 'object', properties: {} },
        })),
      },
    ];
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const err = new Error(`LLM_HTTP_${res.status}`);
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const textParts = [];
    const toolCalls = [];
    for (const part of parts) {
      if (typeof part.text === 'string') textParts.push(part.text);
      if (part.functionCall) {
        toolCalls.push({
          id: `call_${toolCalls.length + 1}`,
          name: part.functionCall.name,
          args: part.functionCall.args || {},
        });
      }
    }
    return { text: textParts.join('\n').trim(), toolCalls };
  } finally {
    clearTimeout(timer);
  }
}

async function callAnthropic({ model, apiKey, system, messages, tools, fetchImpl, timeoutMs }) {
  const body = {
    model,
    max_tokens: 1024,
    system: system || undefined,
    messages: toAnthropicMessages(messages),
  };
  if (Array.isArray(tools) && tools.length > 0) {
    body.tools = tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.parameters || { type: 'object', properties: {} },
    }));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const err = new Error(`LLM_HTTP_${res.status}`);
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    const blocks = Array.isArray(data?.content) ? data.content : [];
    const textParts = [];
    const toolCalls = [];
    for (const block of blocks) {
      if (block.type === 'text' && typeof block.text === 'string') {
        textParts.push(block.text);
      } else if (block.type === 'tool_use') {
        toolCalls.push({
          id: block.id || `call_${toolCalls.length + 1}`,
          name: block.name,
          args: block.input || {},
        });
      }
    }
    return { text: textParts.join('\n').trim(), toolCalls };
  } finally {
    clearTimeout(timer);
  }
}

function isRetryable(err) {
  if (!err) return false;
  if (err.name === 'AbortError') return true;
  return err.status === 429 || (err.status >= 500 && err.status < 600);
}

/**
 * Tạo LLM client thống nhất, hỗ trợ Gemini (mặc định) và Anthropic.
 */
function createLlmClient(config = {}) {
  const provider = (config.provider ?? process.env.LLM_PROVIDER ?? 'gemini').toLowerCase();
  const model =
    config.model ??
    process.env.LLM_MODEL ??
    (provider === 'anthropic' ? 'claude-3-5-sonnet-latest' : 'gemini-2.0-flash');
  const apiKey = config.apiKey ?? process.env.LLM_API_KEY ?? '';
  const timeoutMs = Number(config.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const retryDelayMs = Number(config.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS);
  const fetchImpl = config.fetchImpl || globalThis.fetch;

  async function chat({ system, messages, tools = [] }) {
    if (!apiKey) {
      const err = new Error('Chưa cấu hình LLM_API_KEY');
      err.code = 'MISSING_LLM_API_KEY';
      throw err;
    }
    if (typeof fetchImpl !== 'function') {
      throw new Error('Môi trường không hỗ trợ fetch');
    }

    const runner =
      provider === 'gemini'
        ? callGemini
        : provider === 'anthropic'
          ? callAnthropic
          : null;

    if (!runner) {
      throw new Error(`LLM_PROVIDER không được hỗ trợ: ${provider}`);
    }

    let lastError;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await runner({ model, apiKey, system, messages, tools, fetchImpl, timeoutMs });
      } catch (err) {
        lastError = err;
        if (attempt === 0 && isRetryable(err)) {
          await sleep(retryDelayMs);
          continue;
        }
        throw err;
      }
    }
    throw lastError;
  }

  return { chat, provider, model };
}

module.exports = {
  createLlmClient,
};
