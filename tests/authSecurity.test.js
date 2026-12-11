const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'development';
delete process.env.GOOGLE_CLIENT_ID;

const dbPath = require.resolve('../src/config/db');

let createdUser = null;

const mockDb = {
  user: {
    async findUnique() {
      return null;
    },
    async create({ data, include }) {
      createdUser = { id: 99, ...data, role: { id: 1, name: 'CUSTOMER' } };
      return createdUser;
    },
    async update() {
      return null;
    },
  },
  role: {
    async findUnique() {
      return { id: 1, name: 'CUSTOMER' };
    },
  },
};

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: mockDb,
};

const { googleLogin } = require('../src/controllers/auth.controller');

test('googleLogin rejects an unverified credential payload', async () => {
  process.env.GOOGLE_CLIENT_ID = '';

  const forgedPayload = Buffer.from(
    JSON.stringify({ email: 'victim@example.com', name: 'Victim' })
  ).toString('base64url');
  const forgedCredential = `aaa.${forgedPayload}.ccc`;

  let error = null;
  const res = {
    status() {
      return this;
    },
    json() {
      return this;
    },
  };

  await googleLogin(
    { body: { credential: forgedCredential, email: 'victim@example.com' } },
    res,
    (err) => {
      error = err;
    }
  );

  assert.ok(error);
  assert.equal(error.statusCode, 400);
  assert.equal(createdUser, null);
});
