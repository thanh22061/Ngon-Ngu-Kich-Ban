const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFallbackApi } = require('./helpers/loadFallbackApi');

const TOMORROW = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

async function login(api, email, password = 'password123') {
  const challenge = await api.handleFallback('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  const result = challenge.requiresTwoFactor
    ? await api.handleFallback('/auth/2fa/verify-login', {
        method: 'POST',
        body: JSON.stringify({ tempToken: challenge.tempToken, otp: challenge.devOtp }),
      })
    : challenge;
  api.setAuth(result.token, result.user);
  return result.user;
}

async function findCourtAndRange(api) {
  const { venue } = await api.handleFallback('/venues/1', { method: 'GET' });
  const court = (venue.courts || []).find((c) => (c.priceRules || []).length > 0);
  assert.ok(court, 'seed phải có sân con kèm bảng giá');
  const rule = court.priceRules[0];
  const [hours, minutes] = rule.startTime.split(':').map(Number);
  const startTime = rule.startTime;
  const endTime = `${String(hours + 1).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  return { court, startTime, endTime };
}

test('mock quote dùng shared/pricing và bỏ qua số tiền client gửi', async () => {
  const { api } = loadFallbackApi();
  await login(api, 'son.nguyen@gmail.com');
  const { court, startTime, endTime } = await findCourtAndRange(api);

  const { quote } = await api.handleFallback('/bookings/quote', {
    method: 'POST',
    body: JSON.stringify({
      courtId: court.id,
      bookingDate: TOMORROW,
      startTime,
      endTime,
      totalAmount: 1,
      discountAmount: 999999,
    }),
  });

  assert.equal(quote.totalAmount, quote.subtotal);
  assert.ok(quote.totalAmount > 0);
  assert.equal(quote.holdMinutes, 10);

  const { booking, payment } = await api.handleFallback('/bookings', {
    method: 'POST',
    body: JSON.stringify({
      courtId: court.id,
      bookingDate: TOMORROW,
      startTime,
      endTime,
      paymentMethod: 'VIETQR',
      totalAmount: 1,
    }),
  });
  assert.equal(payment.amount, quote.totalAmount);
  assert.equal(payment.status, 'PENDING');
  assert.equal(booking.status, 'PENDING');
});

test('mock VNPay trả URL và đánh dấu PAID/CONFIRMED', async () => {
  const { api } = loadFallbackApi();
  await login(api, 'son.nguyen@gmail.com');
  const { court, startTime, endTime } = await findCourtAndRange(api);
  const { booking } = await api.handleFallback('/bookings', {
    method: 'POST',
    body: JSON.stringify({
      courtId: court.id,
      bookingDate: TOMORROW,
      startTime,
      endTime,
      paymentMethod: 'VNPAY',
    }),
  });

  const result = await api.handleFallback(`/payments/${booking.id}/vnpay`, { method: 'POST' });
  assert.match(result.paymentUrl, /payment=success/);
  const detail = await api.handleFallback(`/bookings/${booking.id}`, { method: 'GET' });
  assert.equal(detail.booking.status, 'CONFIRMED');
  assert.equal(detail.booking.payment.status, 'PAID');
});

test('mock chỉ ADMIN được xác nhận thanh toán VietQR', async () => {
  const { api } = loadFallbackApi();
  await login(api, 'son.nguyen@gmail.com');
  const { court, startTime, endTime } = await findCourtAndRange(api);
  const { booking } = await api.handleFallback('/bookings', {
    method: 'POST',
    body: JSON.stringify({
      courtId: court.id,
      bookingDate: TOMORROW,
      startTime,
      endTime,
      paymentMethod: 'VIETQR',
    }),
  });

  await assert.rejects(
    () => api.handleFallback(`/payments/${booking.id}/confirm`, { method: 'POST' }),
    /Chỉ ADMIN/
  );

  await login(api, 'thanh220906@gmail.com', '123456');
  const confirmed = await api.handleFallback(`/payments/${booking.id}/confirm`, { method: 'POST' });
  assert.equal(confirmed.payment.status, 'PAID');
  assert.equal(confirmed.booking.status, 'CONFIRMED');
});
