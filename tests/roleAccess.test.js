const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const jwt = require('jsonwebtoken');

const { ROLES, isAdmin } = require('../src/config/roles');
const { MIGRATION_STATEMENTS } = require('../src/config/migrations');

const ROOT = path.join(__dirname, '..');

// Mock DB trước khi middleware auth được require
const dbPath = require.resolve('../src/config/db');
const dbUsers = {
  1: { id: 1, fullName: 'Customer', email: 'customer@example.com', phone: '0900000001', status: 'ACTIVE', role: { id: 1, name: ROLES.CUSTOMER } },
  2: { id: 2, fullName: 'Admin', email: 'admin@example.com', phone: '0900000002', status: 'ACTIVE', role: { id: 3, name: ROLES.ADMIN } },
};
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    user: {
      async findUnique({ where }) {
        return dbUsers[where.id] || null;
      },
    },
  },
};

const { JWT_SECRET } = require('../src/config/environment');
const authenticate = require('../src/middleware/auth.middleware');
const authorize = require('../src/middleware/role.middleware');
const errorHandler = require('../src/middleware/error.middleware');
const { validateRegister } = require('../src/validators/auth.validator');

async function listen(app) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function signToken(userId) {
  return jwt.sign({ userId }, JWT_SECRET, { expiresIn: '5m' });
}

test('ROLES chỉ còn CUSTOMER và ADMIN', () => {
  assert.deepEqual(Object.keys(ROLES).sort(), ['ADMIN', 'CUSTOMER']);
  assert.equal(isAdmin({ role: ROLES.ADMIN }), true);
  assert.equal(isAdmin({ role: ROLES.CUSTOMER }), false);
  assert.equal(isAdmin(null), false);
});

test('route nhóm ADMIN: CUSTOMER bị 403, ADMIN truy cập được', async () => {
  const app = express();
  app.get('/api/v1/admin/probe', authenticate, authorize(ROLES.ADMIN), (req, res) => {
    res.json({ success: true, role: req.user.role });
  });
  app.use(errorHandler);

  const server = await listen(app);
  try {
    const customerRes = await fetch(`${server.baseUrl}/api/v1/admin/probe`, {
      headers: { Authorization: `Bearer ${signToken(1)}` },
    });
    assert.equal(customerRes.status, 403);

    const adminRes = await fetch(`${server.baseUrl}/api/v1/admin/probe`, {
      headers: { Authorization: `Bearer ${signToken(2)}` },
    });
    assert.equal(adminRes.status, 200);
    const body = await adminRes.json();
    assert.equal(body.role, ROLES.ADMIN);
  } finally {
    await server.close();
  }
});

test('admin.routes chỉ dùng authorize(ROLES.ADMIN)', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src/routes/admin.routes.js'), 'utf8');
  assert.match(source, /authorize\(ROLES\.ADMIN\)/);
  assert.doesNotMatch(source, /'OWNER'|"OWNER"/);
});

test('seed SQL không còn role OWNER và users trỏ tới role CUSTOMER/ADMIN', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'prisma/sportzone_sqlserver.sql'), 'utf8');
  assert.doesNotMatch(sql, /'OWNER'/);
  assert.match(sql, /\('CUSTOMER', N'Khách hàng đặt sân'\)/);
  assert.match(sql, /\('ADMIN', N'Quản trị viên hệ thống'\)/);
});

test('migration xóa OWNER có bước chuyển user sang ADMIN và idempotent', () => {
  const sql = MIGRATION_STATEMENTS.join('\n');
  assert.match(sql, /UPDATE dbo\.users SET role_id = @adminRoleId WHERE role_id = @ownerRoleId/);
  assert.match(sql, /DELETE FROM dbo\.roles WHERE id = @ownerRoleId/);
  assert.match(sql, /IF @ownerRoleId IS NOT NULL/);
  assert.match(sql, /two_factor_enabled/);
});

test('đăng ký không cho gán role ADMIN/OWNER', () => {
  for (const role of ['ADMIN', 'OWNER']) {
    let error = null;
    validateRegister(
      {
        body: {
          fullName: 'Người Dùng',
          email: 'user@example.com',
          phone: '0900000000',
          password: '123456',
          role,
        },
      },
      {},
      (err) => {
        error = err;
      }
    );
    assert.equal(error?.statusCode, 400);
  }
});

test('frontend không còn chức năng Admin cụm sân tách riêng khỏi Admin', () => {
  const appJs = fs.readFileSync(path.join(ROOT, 'public/js/app.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');

  assert.doesNotMatch(appJs, /Admin cụm sân/);
  assert.doesNotMatch(appJs, /renderOwnerDashboard/);
  assert.doesNotMatch(appJs, /navigate\(['"]owner['"]\)/);
  assert.doesNotMatch(appJs, /handlePartnerClick/);
  assert.doesNotMatch(indexHtml, /handlePartnerClick|nav-partner-link|Dành cho đối tác/);
});
