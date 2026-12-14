const test = require('node:test');
const assert = require('node:assert/strict');
const { renderSafeMessage } = require('../public/js/chatWidget');

test('renderSafeMessage escape toàn bộ thẻ <script> và HTML độc hại', () => {
  const input = 'Xin chào <script>alert("xss")</script> <img src=x onerror=alert(1)>';
  const html = renderSafeMessage(input);
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;script&gt;'));
});

test('renderSafeMessage chỉ cho phép bold và link nội bộ, chặn javascript: URL', () => {
  const safe = renderSafeMessage('Xem **Sân A** tại [đây](/#venue/san-a)');
  assert.ok(safe.includes('<strong>Sân A</strong>'));
  assert.ok(safe.includes('href="/#venue/san-a"'));

  const evil = renderSafeMessage('Click [x](javascript:alert(1))');
  assert.ok(!evil.includes('<a '));
});
