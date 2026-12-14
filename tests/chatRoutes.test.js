const test = require('node:test');
const assert = require('node:assert/strict');
const { createChatController } = require('../src/controllers/chat.controller');

function makeRes() {
  const res = {
    statusCode: 200,
    body: null,
    cookies: [],
    status(code) { this.statusCode = code; return this; },
    json(data) { this.body = data; return this; },
    cookie(name, val, opts) { this.cookies.push({ name, val, opts }); return this; },
  };
  return res;
}

test('createSession tự cấp cookie httpOnly sz_chat_anon cho khách vãng lai', async () => {
  const mockService = {
    createSession: async (actor) => ({ id: 's1', title: 'Mới', owner: actor.anonToken }),
  };
  const ctrl = createChatController(mockService);
  const req = { user: null, headers: {}, body: {} };
  const res = makeRes();

  await ctrl.createSession(req, res, (err) => { throw err; });

  assert.equal(res.statusCode, 201);
  assert.equal(res.cookies.length, 1);
  assert.equal(res.cookies[0].name, 'sz_chat_anon');
  assert.equal(res.cookies[0].opts.httpOnly, true);
});
