const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ApiError = require('../utils/apiError');
const prisma = require('../config/db');
const { createLlmClient } = require('./llmClient');
const { createChatContext } = require('./chatContext');
const { createChatTools } = require('./chatTools');
const { isAdmin } = require('../config/roles');
const paymentPolicy = require('../../shared/paymentPolicy');
const pricing = require('../../shared/pricing');

const SPORT_KEYWORDS = [
  { key: 'pickleball', patterns: ['pickleball', 'pickle', 'píc'] },
  { key: 'cầu lông', patterns: ['cầu lông', 'cau long', 'badminton'] },
  { key: 'bóng đá', patterns: ['bóng đá', 'bong da', 'đá bóng', 'da bong', 'football', 'mini'] },
  { key: 'tennis', patterns: ['tennis', 'quần vợt', 'quan vot'] },
  { key: 'bóng rổ', patterns: ['bóng rổ', 'bong ro', 'basketball'] },
];

const DISTRICT_LIST = [
  'Bắc Từ Liêm',
  'Cầu Giấy',
  'Nam Từ Liêm',
  'Tây Hồ',
  'Ba Đình',
  'Đống Đa',
  'Hai Bà Trưng',
  'Thanh Xuân',
  'Hoàng Mai',
  'Hà Đông',
  'Long Biên',
  'Hoàn Kiếm',
  'Gia Lâm',
  'Hoài Đức',
];

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

async function buildLocalFallbackReply(text, actor, chatTools) {
  const lower = String(text || '').toLowerCase().trim();
  const norm = normalizeText(lower);

  // 1. Chào hỏi
  if (/^(xin chao|chao|hello|hi|hey|alo)\b/.test(norm) && norm.length <= 25) {
    return (
      'Chào bạn! Mình là **Trợ lý SportZone**.\n' +
      'Bạn có thể hỏi mình:\n' +
      '• Tìm sân theo môn & quận (VD: *"Tìm sân cầu lông Cầu Giấy"*, *"Sân pickleball Tây Hồ"*)\n' +
      '• Chính sách giữ chỗ, hủy sân & hoàn tiền\n' +
      '• Mã giảm giá đang áp dụng\n' +
      '• Xem lịch đặt sân của bạn (khi đã đăng nhập)'
    );
  }

  // 2. Chính sách hủy / hoàn tiền / thanh toán / giữ chỗ
  if (/(chinh sach|huy|hoan tien|hoan coc|giu cho|thanh toan|vnpay|vietqr|coc)/.test(norm)) {
    const policy = await chatTools.executeTool('getPolicies', {}, { user: actor?.user || null });
    const hold = policy.holdMinutes || 10;
    return (
      '**Chính sách đặt sân & hoàn hủy SportZone:**\n' +
      `• **Giữ chỗ tạm thời:** ${hold} phút kể từ khi tạo đơn ${paymentPolicy.BOOKING_STATUS.PENDING}.\n` +
      '• **Phương thức thanh toán:** VNPay Sandbox, chuyển khoản VietQR, hoặc tiền mặt tại sân.\n' +
      `• **Hoàn tiền khi hủy:** Hủy trước giờ chơi tối thiểu **${paymentPolicy.REFUND_MIN_HOURS} tiếng** sẽ được hoàn **100%** số tiền đã thanh toán (Admin đối chiếu & xác nhận chuyển hoàn).`
    );
  }

  // 3. Mã giảm giá / voucher / coupon
  if (/(ma giam gia|voucher|coupon|khuyen mai|giam gia|uu dai)/.test(norm)) {
    const coupons = await prisma.coupon.findMany({ where: { isActive: true } }).catch(() => []);
    const active = (coupons || []).filter(
      (c) => c && c.isActive !== false && (!c.validUntil || new Date(c.validUntil) >= new Date())
    );
    if (active.length === 0) {
      return 'Hiện tại chưa có mã giảm giá nào đang hoạt động. Bạn theo dõi thêm tại trang chủ SportZone nhé!';
    }
    const lines = active.slice(0, 6).map((c) => {
      const val =
        c.discountType === pricing.COUPON_DISCOUNT_TYPES.FIXED || (c.discountAmount && !c.discountPercent)
          ? `giảm **${Number(c.discountAmount || c.discountValue || 0).toLocaleString('vi-VN')}đ**`
          : `giảm **${c.discountPercent || c.discountValue || 0}%**`;
      return `• **${c.code}**: ${val}`;
    });
    return `**Mã giảm giá đang áp dụng tại SportZone:**\n${lines.join('\n')}\nBạn nhập mã trực tiếp ở bước Thanh toán nhé!`;
  }

  // 4. Lịch đặt của tôi / đơn hàng của tôi
  if (/(lich dat|don dat|don cua toi|san da dat|booking cua toi|my booking)/.test(norm)) {
    if (!actor?.user?.id) {
      return 'Bạn cần **đăng nhập** tài khoản để mình tra cứu lịch đặt sân cá nhân nhé.';
    }
    const res = await chatTools.executeTool('getMyBookings', { limit: 5 }, { user: actor.user });
    const list = res.bookings || [];
    if (list.length === 0) {
      return 'Bạn chưa có đơn đặt sân nào gần đây. Hãy tìm sân yêu thích và đặt thử nhé!';
    }
    const lines = list.map(
      (b) =>
        `• **${b.bookingCode || `#${b.id}`}** — ${b.startTime || ''}-${b.endTime || ''} (${b.status}) — **${Number(b.totalAmount || 0).toLocaleString('vi-VN')}đ**`
    );
    return `**Lịch đặt sân gần đây của bạn:**\n${lines.join('\n')}`;
  }

  // 5. Thống kê Admin
  if (/(thong ke|tong quan he thong|bao cao|admin summary)/.test(norm)) {
    if (!isAdmin(actor?.user)) {
      return 'Chức năng xem thống kê hệ thống chỉ dành cho tài khoản **Quản trị viên (ADMIN)**.';
    }
    const summary = await chatTools.executeTool('getAdminSummary', {}, { user: actor.user });
    return (
      '**Thống kê nhanh hệ thống SportZone:**\n' +
      `• Tổng người dùng: **${summary.totalUsers}**\n` +
      `• Tổng cụm sân: **${summary.totalVenues}**\n` +
      `• Tổng đơn đặt sân: **${summary.totalBookings}**`
    );
  }

  // 6. Tìm kiếm sân theo môn / quận / từ khóa
  const matchedSport = SPORT_KEYWORDS.find((s) => s.patterns.some((p) => norm.includes(normalizeText(p))));
  const matchedDistrict = DISTRICT_LIST.find((d) => norm.includes(normalizeText(d)));

  let keyword = '';
  if (!matchedSport && !matchedDistrict) {
    const cleaned = lower
      .replace(/(tìm|tim|sân|san|ở|o|gần|gan|khu vực|khu vuc|quận|quan|cho tôi|cho minh|giúp|giup|có|co|nào|nao|không|khong|\?)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length >= 2) keyword = cleaned;
  }

  if (matchedSport || matchedDistrict || keyword || /(san|tim|gia|choi|mon)/.test(norm)) {
    const searchRes = await chatTools.executeTool(
      'searchVenues',
      {
        sport: matchedSport ? matchedSport.key : '',
        district: matchedDistrict || '',
        keyword,
      },
      { user: actor?.user || null }
    );
    const venues = searchRes.venues || [];
    if (venues.length > 0) {
      const top = venues.slice(0, 5);
      const headerParts = [];
      if (matchedSport) headerParts.push(`môn **${matchedSport.key}**`);
      if (matchedDistrict) headerParts.push(`khu vực **${matchedDistrict}**`);
      const header =
        headerParts.length > 0
          ? `Mình tìm thấy các cụm sân phù hợp (${headerParts.join(', ')}):`
          : 'Gợi ý các cụm sân nổi bật trên SportZone:';
      const lines = top.map(
        (v) =>
          `• [${v.name}](${v.link}) — ${v.district || ''}${v.ratingAvg ? ` (⭐ ${v.ratingAvg})` : ''}\n  📍 ${v.address || ''} • ⏰ ${v.openTime || '06:00'}-${v.closeTime || '23:00'}`
      );
      return `${header}\n${lines.join('\n')}\nBấm vào tên sân để xem giá và đặt khung giờ trống ngay nhé!`;
    }
    return (
      'Mình chưa tìm thấy cụm sân khớp chính xác yêu cầu của bạn (hệ thống hiện có hơn 100 cụm sân tại **Hà Nội**: Cầu Giấy, Bắc Từ Liêm, Tây Hồ, Nam Từ Liêm, Đống Đa, Long Biên, Hà Đông...).\n' +
      'Bạn thử hỏi lại như: *"Tìm sân pickleball Cầu Giấy"* hoặc *"Tìm sân bóng đá Bắc Từ Liêm"* nhé!'
    );
  }

  return (
    'Mình là trợ lý tư vấn đặt sân **SportZone**. Bạn có thể hỏi về:\n' +
    '• Tìm sân theo môn (Pickleball, Cầu lông, Bóng đá mini, Tennis, Bóng rổ) và quận tại Hà Nội\n' +
    '• Chính sách giữ chỗ, hủy sân & hoàn tiền\n' +
    '• Mã giảm giá đang áp dụng\n' +
    '• Lịch đặt sân cá nhân (khi đã đăng nhập)'
  );
}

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
      } catch (err) {
        if (err && err.code === 'MISSING_LLM_API_KEY') {
          finalReply = await buildLocalFallbackReply(text, actor, chatTools);
        } else {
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
