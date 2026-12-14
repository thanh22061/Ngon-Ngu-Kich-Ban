const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ApiError = require('../utils/apiError');
const { createLlmClient } = require('./llmClient');
const { createChatContext } = require('./chatContext');
const { createChatTools } = require('./chatTools');

const DEFAULT_STORE_PATH = path.join(__dirname, '../data/chat_sessions.json');
const MAX_MESSAGE_LENGTH = 1000;
const MAX_MESSAGES_PER_SESSION = 100;
const MAX_SESSIONS_PER_USER = 20;

function todayKey() {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function ownerKey(actor) {
  if (actor?.user?.id) return `user:${actor.user.id}`;
  if (actor?.anonToken) return `anon:${actor.anonToken}`;
  return null;
}

function createChatService(deps = {}) {
  const storePath = deps.storePath || DEFAULT_STORE_PATH;
  const llmClient = deps.llmClient || createLlmClient();
  const chatContext = deps.chatContext || createChatContext();
  const chatTools = deps.chatTools || createChatTools();

  const maxToolRounds = Number(deps.maxToolRounds ?? process.env.CHAT_MAX_TOOL_ROUNDS ?? 4);
  const maxContextChars = Number(deps.maxContextChars ?? process.env.CHAT_MAX_CONTEXT_CHARS ?? 12000);
  const dailyLimit = Number(deps.dailyLimit ?? process.env.CHAT_DAILY_LIMIT ?? 30);
  const anonDailyLimit = Number(deps.anonDailyLimit ?? Math.max(5, Math.floor(dailyLimit / 3)));
  const sessionTtlDays = Number(deps.sessionTtlDays ?? process.env.CHAT_SESSION_TTL_DAYS ?? 30);

  const activeLocks = new Set();

  function loadStore() {
    if (!fs.existsSync(storePath)) {
      return { sessions: [], dailyUsage: {} };
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
      return {
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        dailyUsage: parsed.dailyUsage && typeof parsed.dailyUsage === 'object' ? parsed.dailyUsage : {},
      };
    } catch {
      return { sessions: [], dailyUsage: {} };
    }
  }

  function saveStore(data) {
    fs.mkdirSync(path.dirname(storePath), { recursive: true });
    const tmp = `${storePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, storePath);
  }

  function getOwnedSession(store, sessionId, actor) {
    const key = ownerKey(actor);
    if (!key) throw ApiError.notFound('Không tìm thấy phiên hội thoại');
    const session = store.sessions.find((s) => s.id === sessionId && s.ownerKey === key);
    if (!session) throw ApiError.notFound('Không tìm thấy phiên hội thoại');
    return session;
  }

  async function createSession(actor, { title } = {}) {
    const key = ownerKey(actor);
    if (!key) throw ApiError.unauthorized('Thiếu định danh phiên');

    const store = loadStore();
    const userSessions = store.sessions.filter((s) => s.ownerKey === key);
    if (userSessions.length >= MAX_SESSIONS_PER_USER) {
      throw new ApiError(429, `Bạn chỉ có thể tạo tối đa ${MAX_SESSIONS_PER_USER} phiên hội thoại`);
    }

    const now = new Date().toISOString();
    const session = {
      id: crypto.randomUUID(),
      ownerKey: key,
      title: (title && String(title).trim().slice(0, 80)) || 'Cuộc trò chuyện mới',
      summary: '',
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    store.sessions.push(session);
    saveStore(store);
    return { id: session.id, title: session.title, createdAt: session.createdAt, updatedAt: session.updatedAt };
  }

  async function listSessions(actor) {
    const key = ownerKey(actor);
    if (!key) return [];
    const store = loadStore();
    return store.sessions
      .filter((s) => s.ownerKey === key)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((s) => ({
        id: s.id,
        title: s.title,
        messageCount: s.messages.length,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      }));
  }

  async function getSession(sessionId, actor) {
    const store = loadStore();
    const session = getOwnedSession(store, sessionId, actor);
    return {
      id: session.id,
      title: session.title,
      summary: session.summary,
      messages: session.messages,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
    };
  }

  async function renameSession(sessionId, title, actor) {
    const cleanTitle = String(title || '').trim().slice(0, 80);
    if (!cleanTitle) throw ApiError.badRequest('Tiêu đề không được để trống');
    const store = loadStore();
    const session = getOwnedSession(store, sessionId, actor);
    session.title = cleanTitle;
    session.updatedAt = new Date().toISOString();
    saveStore(store);
    return { id: session.id, title: session.title, updatedAt: session.updatedAt };
  }

  async function deleteSession(sessionId, actor) {
    const store = loadStore();
    const session = getOwnedSession(store, sessionId, actor);
    store.sessions = store.sessions.filter((s) => s.id !== session.id);
    saveStore(store);
    return { deleted: true };
  }

  function checkAndIncrementDailyLimit(store, actor) {
    const key = ownerKey(actor);
    const day = todayKey();
    const limit = actor?.user?.id ? dailyLimit : anonDailyLimit;
    const usageKey = `${key}:${day}`;
    const current = Number(store.dailyUsage[usageKey] || 0);
    if (current >= limit) {
      throw new ApiError(429, `Bạn đã đạt giới hạn ${limit} tin nhắn hôm nay`);
    }
    store.dailyUsage[usageKey] = current + 1;
  }

  async function buildContextMessages(session) {
    const msgs = session.messages.map((m) => ({ role: m.role, content: m.content }));
    let total = msgs.reduce((sum, m) => sum + String(m.content || '').length, 0);
    if (total <= maxContextChars) {
      return session.summary
        ? [{ role: 'user', content: `Tóm tắt hội thoại trước đó: ${session.summary}` }, ...msgs]
        : msgs;
    }

    const kept = [];
    let budget = maxContextChars;
    for (let i = msgs.length - 1; i >= 0; i -= 1) {
      const len = String(msgs[i].content || '').length;
      if (kept.length > 0 && budget - len < 0) break;
      kept.unshift(msgs[i]);
      budget -= len;
    }

    const dropped = msgs.slice(0, msgs.length - kept.length);
    if (dropped.length > 0) {
      try {
        const sumRes = await llmClient.chat({
          system: 'Tóm tắt ngắn gọn các ý chính của đoạn hội thoại sau bằng tiếng Việt (tối đa 3 câu).',
          messages: [{ role: 'user', content: dropped.map((m) => `${m.role}: ${m.content}`).join('\n') }],
          tools: [],
        });
        if (sumRes?.text) {
          session.summary = sumRes.text.slice(0, 500);
        }
      } catch {
        // Lỗi tóm tắt thì chỉ cắt bớt
      }
    }

    return session.summary
      ? [{ role: 'user', content: `Tóm tắt hội thoại trước đó: ${session.summary}` }, ...kept]
      : kept;
  }

  async function sendMessage(sessionId, { content, clientMessageId } = {}, actor) {
    const text = String(content || '').trim();
    if (!text) throw ApiError.badRequest('Nội dung tin nhắn không được để trống');
    if (text.length > MAX_MESSAGE_LENGTH) {
      throw ApiError.badRequest(`Tin nhắn tối đa ${MAX_MESSAGE_LENGTH} ký tự`);
    }

    if (activeLocks.has(sessionId)) {
      throw ApiError.conflict('Phiên đang xử lý tin nhắn trước đó, vui lòng chờ');
    }

    activeLocks.add(sessionId);
    try {
      const store = loadStore();
      const session = getOwnedSession(store, sessionId, actor);

      if (clientMessageId) {
        const existingIdx = session.messages.findIndex(
          (m) => m.role === 'user' && m.clientMessageId === clientMessageId
        );
        if (existingIdx !== -1 && session.messages[existingIdx + 1]?.role === 'assistant') {
          return {
            userMessage: session.messages[existingIdx],
            assistantMessage: session.messages[existingIdx + 1],
            deduplicated: true,
          };
        }
      }

      if (session.messages.length >= MAX_MESSAGES_PER_SESSION) {
        throw ApiError.badRequest('Phiên hội thoại đã đạt giới hạn số tin nhắn, vui lòng tạo phiên mới');
      }

      checkAndIncrementDailyLimit(store, actor);

      const userMsg = {
        id: crypto.randomUUID(),
        role: 'user',
        content: text,
        clientMessageId: clientMessageId || null,
        createdAt: new Date().toISOString(),
      };
      session.messages.push(userMsg);

      if (session.messages.length === 1 && session.title === 'Cuộc trò chuyện mới') {
        session.title = text.slice(0, 50);
      }
      session.updatedAt = new Date().toISOString();
      saveStore(store);

      const system = await chatContext.buildSystemPrompt({
        isAuthenticated: Boolean(actor?.user?.id),
        role: actor?.user?.role || null,
      });
      const tools = chatTools.getToolDefinitions({ user: actor?.user || null });
      const contextMessages = await buildContextMessages(session);

      let finalReply = '';
      try {
        const loopMessages = [...contextMessages];
        for (let round = 0; round < maxToolRounds; round += 1) {
          const llmRes = await llmClient.chat({ system, messages: loopMessages, tools });
          if (llmRes.toolCalls && llmRes.toolCalls.length > 0) {
            for (const call of llmRes.toolCalls) {
              const toolResult = await chatTools.executeTool(call.name, call.args, {
                user: actor?.user || null,
              });
              loopMessages.push({
                role: 'tool',
                name: call.name,
                content: JSON.stringify(toolResult),
              });
            }
            continue;
          }
          finalReply = llmRes.text || '';
          break;
        }
        if (!finalReply) {
          finalReply = 'Mình chưa tìm được câu trả lời phù hợp, bạn vui lòng hỏi cụ thể hơn nhé.';
        }
      } catch {
        return {
          userMessage: userMsg,
          assistantMessage: {
            id: null,
            role: 'assistant',
            content: 'Xin lỗi, trợ lý đang bận hoặc gặp sự cố kết nối. Bạn vui lòng bấm gửi lại nhé.',
            createdAt: new Date().toISOString(),
          },
          fallback: true,
        };
      }

      const assistantMsg = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: finalReply,
        createdAt: new Date().toISOString(),
      };
      session.messages.push(assistantMsg);
      session.updatedAt = new Date().toISOString();
      saveStore(store);

      return { userMessage: userMsg, assistantMessage: assistantMsg, fallback: false };
    } finally {
      activeLocks.delete(sessionId);
    }
  }

  function cleanupExpiredSessions() {
    const store = loadStore();
    const cutoff = Date.now() - sessionTtlDays * 24 * 60 * 60 * 1000;
    const before = store.sessions.length;
    store.sessions = store.sessions.filter((s) => new Date(s.updatedAt).getTime() >= cutoff);
    const removed = before - store.sessions.length;
    if (removed > 0) {
      saveStore(store);
    }
    return removed;
  }

  return {
    createSession,
    listSessions,
    getSession,
    renameSession,
    deleteSession,
    sendMessage,
    cleanupExpiredSessions,
  };
}

module.exports = {
  createChatService,
};
