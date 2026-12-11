const test = require('node:test');
const assert = require('node:assert/strict');

const { parseTrustProxy } = require('../src/config/trustProxy');

test('parseTrustProxy defaults to false', () => {
  assert.equal(parseTrustProxy(undefined), false);
  assert.equal(parseTrustProxy(''), false);
  assert.equal(parseTrustProxy('false'), false);
});

test('parseTrustProxy treats "true" as one trusted proxy hop', () => {
  assert.equal(parseTrustProxy('true'), 1);
});

test('parseTrustProxy accepts a numeric hop count', () => {
  assert.equal(parseTrustProxy('2'), 2);
});

test('parseTrustProxy rejects invalid values', () => {
  assert.equal(parseTrustProxy('abc'), false);
  assert.equal(parseTrustProxy('-1'), false);
});
