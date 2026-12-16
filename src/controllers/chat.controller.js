const crypto = require('node:crypto');
const { createChatService } = require('../services/chatService');

const ANON_COOKIE = 'sz_chat_anon';

function parseCookies(cookieHeader = '') {
  const out = {};
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const rawVal = part.slice(idx + 1).trim();
    try {
      out[part.slice(0, idx).trim()] = decodeURIComponent(rawVal);
    } catch {
      out[part.slice(0, idx).trim()] = rawVal;
    }
  }
  return out;
}

function resolveActor(req, res, allowCreateAnon = false) {
  if (req.user && req.user.id) {
    return { user: req.user, anonToken: null };
  }
  const cookies = parseCookies(req.headers.cookie);
  let anonToken = cookies[ANON_COOKIE] || req.headers['x-chat-anon-token'] || null;
  if (!anonToken && allowCreateAnon) {
    anonToken = crypto.randomBytes(24).toString('hex');
    if (typeof res.cookie === 'function') {
      res.cookie(ANON_COOKIE, anonToken, {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
    }
  }
  return { user: null, anonToken };
}

function createChatController(service = createChatService()) {
  return {
    async createSession(req, res, next) {
      try {
        const actor = resolveActor(req, res, true);
        const data = await service.createSession(actor, { title: req.body?.title });
        res.status(201).json({ success: true, data });
      } catch (err) {
        next(err);
      }
    },

    async listSessions(req, res, next) {
      try {
        const actor = resolveActor(req, res, false);
        const data = await service.listSessions(actor);
        res.json({ success: true, data });
      } catch (err) {
        next(err);
      }
    },

    async getSession(req, res, next) {
      try {
        const actor = resolveActor(req, res, false);
        const data = await service.getSession(req.params.id, actor);
        res.json({ success: true, data });
      } catch (err) {
        next(err);
      }
    },

    async renameSession(req, res, next) {
      try {
        const actor = resolveActor(req, res, false);
        const data = await service.renameSession(req.params.id, req.body?.title, actor);
        res.json({ success: true, data });
      } catch (err) {
        next(err);
      }
    },

    async deleteSession(req, res, next) {
      try {
        const actor = resolveActor(req, res, false);
        const data = await service.deleteSession(req.params.id, actor);
        res.json({ success: true, data });
      } catch (err) {
        next(err);
      }
    },

    async sendMessage(req, res, next) {
      try {
        const actor = resolveActor(req, res, false);
        const data = await service.sendMessage(
          req.params.id,
          { content: req.body?.content, clientMessageId: req.body?.clientMessageId },
          actor
        );
        res.json({ success: true, data });
      } catch (err) {
        next(err);
      }
    },
  };
}

module.exports = {
  createChatController,
  ...createChatController(),
};
