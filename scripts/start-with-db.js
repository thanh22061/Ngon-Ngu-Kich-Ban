const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT_DIR, '.env');
const ENV_EXAMPLE_PATH = path.join(ROOT_DIR, '.env.example');
const DEFAULT_DEV_SQL_PASSWORD = 'SportZone@2026!';

function ensureEnvFile() {
  if (fs.existsSync(ENV_PATH)) return;
  if (!fs.existsSync(ENV_EXAMPLE_PATH)) {
    throw new Error('Không tìm thấy file .env.example để tạo .env');
  }
  let content = fs.readFileSync(ENV_EXAMPLE_PATH, 'utf8');
  content = content.replace(/^SQL_PASSWORD=""$/m, `SQL_PASSWORD="${DEFAULT_DEV_SQL_PASSWORD}"`);
  fs.writeFileSync(ENV_PATH, content, 'utf8');
  console.log('📝 Đã tự tạo file .env từ .env.example (cấu hình dev Docker SQL Server).');
}

function assertDockerRunning() {
  try {
    execFileSync('docker', ['info'], { stdio: 'ignore' });
  } catch {
    console.error('❌ Docker chưa chạy. Vui lòng mở Docker Desktop rồi chạy lại lệnh này.');
    process.exit(1);
  }
}

async function ensureDatabaseReady() {
  require('dotenv').config({ path: ENV_PATH });

  console.log('🐳 Đang khởi động SQL Server trong Docker (chờ sẵn sàng)...');
  execFileSync('docker', ['compose', 'up', '-d', '--wait'], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });

  const db = require('../src/config/db');
  let needsSeed = false;
  try {
    await db.$connect();
    if (!db.tables.users || db.tables.users.length === 0) {
      needsSeed = true;
    }
  } catch {
    needsSeed = true;
  }

  if (needsSeed) {
    console.log('🌱 Chưa có dữ liệu [sportzone_db], đang tự động seed...');
    execFileSync(process.execPath, [path.join(ROOT_DIR, 'src/prisma/seed.js')], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
    });
  } else {
    console.log('✅ Database [sportzone_db] đã sẵn sàng.');
  }
}

async function main() {
  const isDev = process.argv.includes('--dev');
  ensureEnvFile();
  assertDockerRunning();
  await ensureDatabaseReady();

  console.log(`🚀 Đang khởi động SportZone (${isDev ? 'dev' : 'start'})...`);
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const child = spawn(npmCmd, ['run', isDev ? 'dev' : 'start'], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });

  child.on('exit', (code) => process.exit(code ?? 0));
  process.on('SIGINT', () => child.kill('SIGINT'));
  process.on('SIGTERM', () => child.kill('SIGTERM'));
}

main().catch((err) => {
  console.error('❌ Lỗi khởi động:', err.message);
  process.exit(1);
});
