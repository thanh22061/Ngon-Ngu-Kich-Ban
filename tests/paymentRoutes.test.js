const test = require('node:test');
const assert = require('node:assert/strict');

const bookingRouter = require('../src/routes/booking.routes');
const paymentRouter = require('../src/routes/payment.routes');
const adminRouter = require('../src/routes/admin.routes');
const { ROLES } = require('../src/config/roles');

function routesOf(router) {
  return router.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods),
      handlers: layer.route.stack,
    }));
}

function findRoute(router, method, path) {
  return routesOf(router).find(
    (route) => route.path === path && route.methods.includes(method)
  );
}

function fakeRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('booking router có quote và không còn PATCH đổi trạng thái tuỳ ý', () => {
  assert.ok(findRoute(bookingRouter, 'post', '/quote'), 'thiếu POST /bookings/quote');
  assert.ok(findRoute(bookingRouter, 'post', '/'), 'thiếu POST /bookings');
  assert.ok(findRoute(bookingRouter, 'post', '/:id/cancel'), 'thiếu POST /bookings/:id/cancel');
  assert.equal(findRoute(bookingRouter, 'patch', '/:id/status'), undefined);
});

test('payment router tách rõ endpoint công khai của VNPay và endpoint ADMIN', () => {
  assert.equal(findRoute(paymentRouter, 'get', '/vnpay-ipn').handlers.length, 1);
  assert.equal(findRoute(paymentRouter, 'get', '/vnpay-return').handlers.length, 1);
  assert.ok(findRoute(paymentRouter, 'post', '/:bookingId/vnpay'));
  assert.ok(findRoute(paymentRouter, 'post', '/:bookingId/transfer-notice'));

  const confirm = findRoute(paymentRouter, 'post', '/:bookingId/confirm');
  const refund = findRoute(paymentRouter, 'post', '/:bookingId/refund/confirm');
  // authenticate + authorize(ADMIN) + controller
  assert.equal(confirm.handlers.length, 3);
  assert.equal(refund.handlers.length, 3);
});

test('middleware ADMIN của endpoint xác nhận thanh toán chặn CUSTOMER', () => {
  const confirm = findRoute(paymentRouter, 'post', '/:bookingId/confirm');
  const authorizeAdmin = confirm.handlers[1].handle;
  const customerRes = fakeRes();
  let customerError = null;
  authorizeAdmin(
    { user: { id: 7, role: ROLES.CUSTOMER } },
    customerRes,
    (error) => {
      customerError = error || 'next';
    }
  );
  assert.ok(customerError instanceof Error, 'CUSTOMER phải nhận lỗi phân quyền');
  assert.equal(customerError.statusCode, 403);

  const adminRes = fakeRes();
  let adminNext = null;
  authorizeAdmin({ user: { id: 1, role: ROLES.ADMIN } }, adminRes, (error) => {
    adminNext = error || 'next';
  });
  assert.equal(adminNext, 'next');
});

test('admin router có endpoint quét đơn hết hạn giữ chỗ', () => {
  assert.ok(findRoute(adminRouter, 'post', '/bookings/expire'));
});
