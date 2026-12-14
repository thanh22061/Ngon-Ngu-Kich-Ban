const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const { createChatService } = require('../src/services/chatService');

function makeTempStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sz-chat-'));
  return path.join(dir, 'chat_sessions.json');
}

function makeActorUser(id, role = 'CUSTOMER') {
  return { user: { id, role }, anonToken: null };
}

function makeActorAnon(token) {
  return { user: null, anonToken: token };
}

test('user A không đọc/đổi tên/xóa/gửi vào phiên của user B (404)', async () => {
  const service = createChatService({
    storePath: makeTempStore(),
    llmClient: { chat: async () => ({ text: 'ok', toolCalls: [] }) },
    chatContext: { buildSystemPrompt: async () => 'sys' },
    chatTools: { getToolDefinitions: () => [], executeTool: async () => ({}) },
  });

  const session = await service.createSession(makeActorUser(1));
  await assert.rejects(() => service.getSession(session.id, makeActorUser(2)), { statusCode: 404 });
  await assert.rejects(() => service.renameSession(session.id, 'Hack', makeActorUser(2)), { statusCode: 404 });
  await assert.rejects(() => service.deleteSession(session.id, makeActorUser(2)), { statusCode: 404 });
  await assert.rejects(() => service.sendMessage(session.id, { content: 'hi' }, makeActorUser(2)), { statusCode: 404 });

  // ADMIN cũng không đọc được phiên của user khác
  await assert.rejects(() => service.getSession(session.id, makeActorUser(99, 'ADMIN')), { statusCode: 404 });
});

test('hai request song song cùng phiên -> một request nhận 409', async () => {
  let resolveLlm;
  const llmPromise = new Promise((r) => { resolveLlm = r; });

  const service = createChatService({
    storePath: makeTempStore(),
    llmClient: {
      chat: async () => {
        await llmPromise;
        return { text: 'Xong', toolCalls: [] };
      },
    },
    chatContext: { buildSystemPrompt: async () => 'sys' },
    chatTools: { getToolDefinitions: () => [], executeTool: async () => ({}) },
  });

  const actor = makeActorUser(1);
  const session = await service.createSession(actor);

  const p1 = service.sendMessage(session.id, { content: 'Câu 1', clientMessageId: 'm1' }, actor);
  await new Promise((r) => setTimeout(r, 10));
  await assert.rejects(
    () => service.sendMessage(session.id, { content: 'Câu 2', clientMessageId: 'm2' }, actor),
    { statusCode: 409 }
  );

  resolveLlm();
  const res1 = await p1;
  assert.equal(res1.assistantMessage.content, 'Xong');
});

test('clientMessageId gửi lặp trả kết quả cũ và không tạo tin trùng', async () => {
  let llmCalls = 0;
  const service = createChatService({
    storePath: makeTempStore(),
    llmClient: {
      chat: async () => {
        llmCalls += 1;
        return { text: `Trả lời ${llmCalls}`, toolCalls: [] };
      },
    },
    chatContext: { buildSystemPrompt: async () => 'sys' },
    chatTools: { getToolDefinitions: () => [], executeTool: async () => ({}) },
  });

  const actor = makeActorUser(1);
  const session = await service.createSession(actor);

  const r1 = await service.sendMessage(session.id, { content: 'Chào', clientMessageId: 'dup-1' }, actor);
  const r2 = await service.sendMessage(session.id, { content: 'Chào', clientMessageId: 'dup-1' }, actor);

  assert.equal(llmCalls, 1);
  assert.equal(r1.assistantMessage.id, r2.assistantMessage.id);
  const detail = await service.getSession(session.id, actor);
  assert.equal(detail.messages.length, 2);
});

test('LLM lỗi trả fallback thân thiện, không lưu tin trợ lý dở dang, giữ tin user', async () => {
  const service = createChatService({
    storePath: makeTempStore(),
    llmClient: { chat: async () => { throw new Error('ETIMEDOUT'); } },
    chatContext: { buildSystemPrompt: async () => 'sys' },
    chatTools: { getToolDefinitions: () => [], executeTool: async () => ({}) },
  });

  const actor = makeActorUser(1);
  const session = await service.createSession(actor);
  const res = await service.sendMessage(session.id, { content: 'Còn sân không?', clientMessageId: 'err-1' }, actor);

  assert.equal(res.fallback, true);
  assert.ok(res.assistantMessage.content.toLowerCase().includes('xin lỗi'));
  const detail = await service.getSession(session.id, actor);
  assert.equal(detail.messages.length, 1, 'Chỉ giữ tin user, không lưu tin trợ lý dở dang');
  assert.equal(detail.messages[0].role, 'user');
});

test('vượt hạn mức ngày bị chặn 429', async () => {
  const service = createChatService({
    storePath: makeTempStore(),
    dailyLimit: 2,
    anonDailyLimit: 1,
    llmClient: { chat: async () => ({ text: 'ok', toolCalls: [] }) },
    chatContext: { buildSystemPrompt: async () => 'sys' },
    chatTools: { getToolDefinitions: () => [], executeTool: async () => ({}) },
  });

  const anon = makeActorAnon('anon-1');
  const sAnon = await service.createSession(anon);
  await service.sendMessage(sAnon.id, { content: '1', clientMessageId: 'a1' }, anon);
  await assert.rejects(
    () => service.sendMessage(sAnon.id, { content: '2', clientMessageId: 'a2' }, anon),
    { statusCode: 429 }
  );
});

test('lịch sử dài được cắt/tóm tắt trong ngân sách CHAT_MAX_CONTEXT_CHARS', async () => {
  let lastMessagesSent = [];
  const service = createChatService({
    storePath: makeTempStore(),
    maxContextChars: 120,
    llmClient: {
      chat: async ({ messages }) => {
        lastMessagesSent = messages;
        return { text: 'Tóm tắt ngắn', toolCalls: [] };
      },
    },
    chatContext: { buildSystemPrompt: async () => 'sys' },
    chatTools: { getToolDefinitions: () => [], executeTool: async () => ({}) },
  });

  const actor = makeActorUser(1);
  const session = await service.createSession(actor);
  for (let i = 0; i < 6; i += 1) {
    await service.sendMessage(session.id, { content: `Tin nhắn dài số ${i} `.repeat(3), clientMessageId: `c-${i}` }, actor);
  }

  const totalChars = lastMessagesSent.reduce((sum, m) => sum + String(m.content || '').length, 0);
  assert.ok(totalChars <= 200, 'Ngữ cảnh gửi LLM phải được giữ gọn theo ngân sách');
});

test('dọn phiên hết hạn quá CHAT_SESSION_TTL_DAYS', async () => {
  const storePath = makeTempStore();
  const service = createChatService({
    storePath,
    sessionTtlDays: 7,
    llmClient: { chat: async () => ({ text: 'ok', toolCalls: [] }) },
    chatContext: { buildSystemPrompt: async () => 'sys' },
    chatTools: { getToolDefinitions: () => [], executeTool: async () => ({}) },
  });

  const actor = makeActorUser(1);
  const oldSession = await service.createSession(actor);
  const newSession = await service.createSession(actor);

  // Giả lập oldSession cũ hơn 8 ngày
  const raw = JSON.parse(fs.readFileSync(storePath, 'utf8'));
  raw.sessions[0].updatedAt = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
  fs.writeFileSync(storePath, JSON.stringify(raw));

  const service2 = createChatService({ storePath, sessionTtlDays: 7 });
  const removed = service2.cleanupExpiredSessions();
  assert.equal(removed, 1);

  const list = await service2.listSessions(actor);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, newSession.id);
  assert.notEqual(list[0].id, oldSession.id);
});
