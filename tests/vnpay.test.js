const test = require('node:test');
const assert = require('node:assert/strict');

const vnpay = require('../src/utils/vnpay');

const SECRET = 'test-secret-123';

test('build URL VNPay có đủ tham số và amount nhân 100', () => {
  const url = vnpay.buildPaymentUrl({
    amount: 440000,
    txnRef: 'SZ1-1',
    tmnCode: 'SPORTZ01',
    secret: SECRET,
    ipAddr: '127.0.0.1',
    createdAt: new Date('2026-12-13T10:00:00+07:00'),
  });
  assert.match(url, /vnp_Amount=44000000/);
  assert.match(url, /vnp_TxnRef=SZ1-1/);
  assert.match(url, /vnp_SecureHash=[a-f0-9]{128}/);
});

test('chữ ký do util tạo phải verify được', () => {
  const url = vnpay.buildPaymentUrl({
    amount: 440000,
    txnRef: 'SZ1-1',
    tmnCode: 'SPORTZ01',
    secret: SECRET,
  });
  const query = Object.fromEntries(new URL(url).searchParams.entries());
  assert.equal(vnpay.verifySignature(query, SECRET), true);
});

test('sửa bất kỳ tham số nào đều làm chữ ký sai', () => {
  const url = vnpay.buildPaymentUrl({
    amount: 440000,
    txnRef: 'SZ1-1',
    tmnCode: 'SPORTZ01',
    secret: SECRET,
  });
  const query = Object.fromEntries(new URL(url).searchParams.entries());
  query.vnp_Amount = '100';
  assert.equal(vnpay.verifySignature(query, SECRET), false);
});

test('thiếu vnp_SecureHash bị coi là không hợp lệ', () => {
  const url = vnpay.buildPaymentUrl({
    amount: 440000,
    txnRef: 'SZ1-1',
    tmnCode: 'SPORTZ01',
    secret: SECRET,
  });
  const query = Object.fromEntries(new URL(url).searchParams.entries());
  delete query.vnp_SecureHash;
  assert.equal(vnpay.verifySignature(query, SECRET), false);
});
