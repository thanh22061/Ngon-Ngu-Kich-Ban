const test = require('node:test');
const assert = require('node:assert/strict');

const { createLlmClient } = require('../src/services/llmClient');

test('gemini adapter chuẩn hóa text và toolCalls từ response', async () => {
  let calledUrl = '';
  const mockFetch = async (url) => {
    calledUrl = url;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                { text: 'Mình tìm thấy sân phù hợp:' },
                { functionCall: { name: 'searchVenues', args: { sport: 'football' } } },
              ],
            },
          },
        ],
      }),
    };
  };

  const client = createLlmClient({
    provider: 'gemini',
    model: 'gemini-2.0-flash',
    apiKey: 'secret-key-123',
    fetchImpl: mockFetch,
  });

  const res = await client.chat({
    system: 'Bạn là trợ lý SportZone',
    messages: [{ role: 'user', content: 'Tìm sân bóng đá' }],
    tools: [{ name: 'searchVenues', description: 'Tìm sân', parameters: { type: 'object', properties: {} } }],
  });

  assert.ok(calledUrl.includes('gemini-2.0-flash'));
  assert.equal(res.text, 'Mình tìm thấy sân phù hợp:');
  assert.equal(res.toolCalls.length, 1);
  assert.equal(res.toolCalls[0].name, 'searchVenues');
  assert.deepEqual(res.toolCalls[0].args, { sport: 'football' });
});

test('anthropic adapter chuẩn hóa text và toolCalls', async () => {
  const mockFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      content: [
        { type: 'text', text: 'Để mình kiểm tra.' },
        { type: 'tool_use', id: 'toolu_1', name: 'getPolicies', input: {} },
      ],
    }),
  });

  const client = createLlmClient({
    provider: 'anthropic',
    model: 'claude-3-5-sonnet-latest',
    apiKey: 'ant-secret',
    fetchImpl: mockFetch,
  });

  const res = await client.chat({
    system: 'System',
    messages: [{ role: 'user', content: 'Chính sách hủy sân?' }],
    tools: [],
  });

  assert.equal(res.text, 'Để mình kiểm tra.');
  assert.equal(res.toolCalls.length, 1);
  assert.equal(res.toolCalls[0].id, 'toolu_1');
  assert.equal(res.toolCalls[0].name, 'getPolicies');
});

test('llmClient retry đúng 1 lần khi gặp lỗi 503 rồi thành công', async () => {
  let attempts = 0;
  const mockFetch = async () => {
    attempts += 1;
    if (attempts === 1) {
      return { ok: false, status: 503, text: async () => 'Service Unavailable' };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'Xin chào!' }] } }],
      }),
    };
  };

  const client = createLlmClient({
    provider: 'gemini',
    model: 'gemini-2.0-flash',
    apiKey: 'secret-key',
    fetchImpl: mockFetch,
    retryDelayMs: 1,
  });

  const res = await client.chat({ system: 'sys', messages: [{ role: 'user', content: 'hi' }] });
  assert.equal(attempts, 2);
  assert.equal(res.text, 'Xin chào!');
});

test('llmClient ném lỗi không chứa apiKey khi thiếu cấu hình hoặc provider không hỗ trợ', async () => {
  const clientNoKey = createLlmClient({ provider: 'gemini', apiKey: '' });
  await assert.rejects(
    () => clientNoKey.chat({ system: 'sys', messages: [{ role: 'user', content: 'hi' }] }),
    /LLM_API_KEY/
  );

  const clientBadProvider = createLlmClient({ provider: 'unknown', apiKey: 'secret-xyz' });
  await assert.rejects(
    () => clientBadProvider.chat({ system: 'sys', messages: [{ role: 'user', content: 'hi' }] }),
    (err) => !String(err.message).includes('secret-xyz')
  );
});
