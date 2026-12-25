import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// .env faylini o'qish (faqat kompyuterda; serverda qiymatlar hosting sozlamasidan keladi)
const envFile = path.join(ROOT, '.env');
if (process.env.NODE_ENV !== 'test' && fs.existsSync(envFile)) process.loadEnvFile(envFile);

const env = process.env;
const str = (k, d = '') => (env[k] ?? '').trim() || d;

export const config = {
  port: Number(str('PORT', '3000')),
  production: env.NODE_ENV === 'production',
  databaseUrl: str('DATABASE_URL'),
  dataDir: str('DATA_DIR', path.join(ROOT, 'data', 'pg')),
  botToken: str('BOT_TOKEN'),
  tgApi: str('TG_API_ROOT', 'https://api.telegram.org'),
  publicUrl: str('PUBLIC_URL', str('RENDER_EXTERNAL_URL')).replace(/\/+$/, ''),
  ownerNick: str('ADMIN_LOGIN', 'maxsudali_00'),
  ownerPassword: str('ADMIN_PASSWORD'),
  ownerTg: str('ADMIN_TELEGRAM', 'Maxsudali_00').replace(/^@|^https?:\/\/t\.me\//i, ''),
  keepAwake: str('KEEP_AWAKE') === 'true',
  seedDemo: str('SEED_DEMO', 'true') !== 'false',
  secret: str('APP_SECRET')
};

if (!config.secret) {
  if (config.production) throw new Error("APP_SECRET sozlanmagan. Hosting sozlamalarida uzun tasodifiy qiymat bering (kamida 32 belgi).");
  config.secret = 'faqat-kompyuterda-sinash-uchun-kalit';
}
if (config.production && config.secret.length < 32) throw new Error('APP_SECRET kamida 32 belgi bo\'lsin.');
if (config.production && !config.databaseUrl) {
  // Hosting diski vaqtinchalik: bazasiz ishga tushsa, hamma ma'lumot har qayta yurganda o'chib ketadi.
  throw new Error("DATABASE_URL sozlanmagan. Doimiy PostgreSQL manzilini bering, aks holda ma'lumotlar saqlanmaydi.");
}
if (config.production && !config.botToken) {
  // Botsiz foydalanuvchi kimligini Telegram tasdiqlay olmaydi, bosh admin ham faqat parol bilan himoyalangan bo'lib qoladi
  throw new Error('BOT_TOKEN sozlanmagan. BotFather bergan tokenni hosting sozlamasiga qo\'shing.');
}

// Telegram ulangan bo'lsa, ilovaga faqat Telegram orqali kiriladi
export const telegramRequired = () => !!config.botToken;
export const webhookSecret = () => crypto.createHmac('sha256', config.secret).update('webhook').digest('hex').slice(0, 48);
