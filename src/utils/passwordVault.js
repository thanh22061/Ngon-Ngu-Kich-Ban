const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const VAULT_PATH = path.join(__dirname, '../data/password_vault.json');

const DEFAULT_VAULT = {
  mode: 'BCRYPT',
  passwords: {
    'admin@sportzone.vn': 'password123',
    'epu.arena@gmail.com': 'password123',
    'hotungmau.badminton@gmail.com': 'password123',
    'son.nguyen@gmail.com': 'password123',
    'quang.nguyen@gmail.com': 'password123',
  },
};

const COMMON_CANDIDATES = [
  'password123',
  '123456',
  '12345678',
  '123456789',
  'thanh220906',
  '220906',
  '22092006',
  'thanh123',
  'admin123',
  '111111',
  '000000',
];

function readVault() {
  try {
    if (fs.existsSync(VAULT_PATH)) {
      const raw = fs.readFileSync(VAULT_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      return {
        mode: parsed.mode === 'PLAIN' ? 'PLAIN' : 'BCRYPT',
        passwords: { ...DEFAULT_VAULT.passwords, ...(parsed.passwords || {}) },
      };
    }
  } catch (_) {}
  return { mode: DEFAULT_VAULT.mode, passwords: { ...DEFAULT_VAULT.passwords } };
}

function writeVault(vault) {
  try {
    const dir = path.dirname(VAULT_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(VAULT_PATH, JSON.stringify(vault, null, 2), 'utf8');
  } catch (_) {}
}

function getMode() {
  return readVault().mode;
}

function setMode(mode) {
  const vault = readVault();
  vault.mode = mode === 'BCRYPT' ? 'BCRYPT' : 'PLAIN';
  writeVault(vault);
  return vault.mode;
}

function savePlainPassword(email, plainPassword) {
  if (!email || !plainPassword || String(plainPassword).startsWith('$2')) return;
  const key = String(email).trim().toLowerCase();
  const val = String(plainPassword);
  const vault = readVault();
  if (vault.passwords[key] === val) return;
  vault.passwords[key] = val;
  writeVault(vault);
}

function resolvePlainPassword(user) {
  if (!user) return 'password123';
  const emailKey = String(user.email || '').trim().toLowerCase();
  const currentPwd = String(user.password || '');

  // Nếu mật khẩu trong DB đang là chữ rõ -> lưu lại vào vault và trả về luôn
  if (currentPwd && !currentPwd.startsWith('$2')) {
    savePlainPassword(emailKey, currentPwd);
    return currentPwd;
  }

  const vault = readVault();
  if (emailKey && vault.passwords[emailKey]) {
    return vault.passwords[emailKey];
  }

  // Nếu là tài khoản Google OAuth
  if (user.avatar && String(user.avatar).includes('ui-avatars') && Number(user.id) >= 7) {
    savePlainPassword(emailKey, 'google_oauth');
    return 'google_oauth';
  }

  // Thử dò với các mật khẩu phổ biến nếu đang ở dạng hash $2a$
  if (currentPwd.startsWith('$2')) {
    for (const candidate of COMMON_CANDIDATES) {
      try {
        if (bcrypt.compareSync(candidate, currentPwd)) {
          savePlainPassword(emailKey, candidate);
          return candidate;
        }
      } catch (_) {}
    }
  }

  savePlainPassword(emailKey, 'password123');
  return 'password123';
}

function formatPasswordForStorage(email, plainPassword) {
  savePlainPassword(email, plainPassword);
  const mode = getMode();
  if (mode === 'BCRYPT') {
    return bcrypt.hashSync(String(plainPassword), 10);
  }
  return String(plainPassword);
}

module.exports = {
  getMode,
  setMode,
  savePlainPassword,
  resolvePlainPassword,
  formatPasswordForStorage,
};

