const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function read(relativePath) {
  return fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');
}

test('frontend không tự tính giá, cọc hay giảm giá', () => {
  const app = read('public/js/app.js');
  assert.doesNotMatch(app, /discountPercent/);
  assert.doesNotMatch(app, /\*\s*0\.3/);
  assert.doesNotMatch(app, /depositAmount/);
  assert.doesNotMatch(app, /150000/);
  assert.doesNotMatch(app, /\*\s*1\.45/);
  assert.doesNotMatch(app, /Math\.min\(\.\.\.\w+\.priceRules/);
  assert.match(app, /\/bookings\/quote/, 'phải lấy báo giá từ server');
  assert.match(app, /SZPricing/, 'giá hiển thị phải đi qua shared/pricing');
});

test('backend không nhận số tiền từ client và không có giá fallback', () => {
  const files = [
    'src/services/bookingService.js',
    'src/services/paymentService.js',
    'src/controllers/booking.controller.js',
    'src/controllers/payment.controller.js',
    'src/controllers/coupon.controller.js',
  ];
  files.forEach((file) => {
    const source = read(file);
    assert.doesNotMatch(source, /body\.(totalAmount|discountAmount|orderAmount|amount)/, file);
    assert.doesNotMatch(source, /150000/, file);
    assert.doesNotMatch(source, /\*\s*0\.3/, file);
  });
});

test('service dùng hằng số trạng thái tập trung, không hard-code chuỗi', () => {
  ['src/services/paymentService.js', 'src/services/bookingService.js'].forEach((file) => {
    const source = read(file);
    const hardCoded = source.match(
      /'(PENDING|PAID|FAILED|REFUND_PENDING|REFUNDED|CONFIRMED|CANCELLED|EXPIRED)'/g
    );
    assert.equal(hardCoded, null, `${file} còn hard-code trạng thái: ${hardCoded}`);
  });
});

test('mock api.js dùng chung shared/pricing và shared/paymentPolicy', () => {
  const source = read('public/js/api.js');
  assert.match(source, /window\.SZPricing/);
  assert.match(source, /window\.SZPaymentPolicy/);
  assert.doesNotMatch(source, /body\.orderAmount/);
  assert.doesNotMatch(source, /\*\s*0\.3/);
});

test('index.html nạp shared module trước app', () => {
  const html = read('public/index.html');
  const pricingIndex = html.indexOf('/shared/pricing.js');
  const policyIndex = html.indexOf('/shared/paymentPolicy.js');
  const appIndex = html.indexOf('/js/app.js');
  assert.ok(pricingIndex > -1 && policyIndex > -1);
  assert.ok(pricingIndex < appIndex && policyIndex < appIndex);
});
