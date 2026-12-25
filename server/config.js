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

// Parolni manzil ichiga qo'lda yozish shart emas: DATABASE_PASSWORD alohida berilsa, o'zimiz joyiga qo'yamiz (maxsus belgilari bilan)
export function databaseUrl(url, password) {
  if (!url || !password) return url;
  return url.replace(/^(postgres(?:ql)?:\/\/[^:@/]+)(?::.*)?@([^@]*)$/, (_, user, rest) => `${user}:${encodeURIComponent(password)}@${rest}`);
}

export const config = {
  port: Number(str('PORT', '3000')),
  production: env.NODE_ENV === 'production',
  databaseUrl: databaseUrl(str('DATABASE_URL'), str('DATABASE_PASSWORD')),
  dataDir: str('DATA_DIR', path.join(ROOT, 'data', 'pg')),
  botToken: str('BOT_TOKEN'),
  tgApi: str('TG_API_ROOT', 'https://api.telegram.org'),
  publicUrl: str('PUBLIC_URL', str('RENDER_EXTERNAL_URL')).replace(/\/+$/, ''),
  ownerNick: str('ADMIN_LOGIN', 'maxsudali_00'),
  ownerPassword: str('ADMIN_PASSWORD'),
  ownerTg: str('ADMIN_TELEGRAM', 'Maxsudali_00').replace(/^@|^https?:\/\/t\.me\//i, ''),
  keepAwake: str('KEEP_AWAKE'), // true: kunduzi uyg'oq, always: kechayu kunduz
  seedDemo: str('SEED_DEMO', 'true') !== 'false',
  secret: str('APP_SECRET')
};

if (!config.secret) {
  // Alohida kalit berilmasa, u bot tokenidan hosil qilinadi: token ham maxfiy va bazada turmaydi
  config.secret = config.botToken ? crypto.createHash('sha256').update('uta-app-secret:' + config.botToken).digest('hex') : 'faqat-kompyuterda-sinash-uchun-kalit';
}

// Serverda nima yetishmayotgani. Bo'sh bo'lmasa ilova ishga tushmaydi, o'rniga sozlash sahifasi ko'rinadi (qiymatlarning o'zi ko'rsatilmaydi).
export const problems = [];
if (config.production) {
  // Botsiz foydalanuvchi kimligini Telegram tasdiqlay olmaydi, bosh admin ham faqat parol bilan himoyalangan bo'lib qoladi
  if (!config.botToken) problems.push(['BOT_TOKEN', 'Telegramda @BotFather bergan token']);
  else if (!/^\d{6,}:[\w-]{30,}$/.test(config.botToken)) problems.push(['BOT_TOKEN', "Token to'liq nusxalanmagan. U shunday ko'rinadi: 1234567890:AAE..."]);
  // Hosting diski vaqtinchalik: bazasiz ishga tushsa, hamma ma'lumot har qayta yurganda o'chib ketadi
  if (!config.databaseUrl) problems.push(['DATABASE_URL', "Supabase'dagi Session pooler manzili"]);
  else if (!/^postgres(ql)?:\/\/.+@.+/.test(config.databaseUrl)) problems.push(['DATABASE_URL', 'Manzil postgresql:// bilan boshlanishi kerak']);
  else if (/:\[[^@]*\]@/.test(config.databaseUrl) || !/^postgres(ql)?:\/\/[^:@/]+:[^@]+@/.test(config.databaseUrl)) problems.push(['DATABASE_PASSWORD', "Supabase loyihasini ochganda qo'ygan baza parolingiz. Esingizda bo'lmasa: Supabase → Connect → Reset database password"]);
  if (config.ownerPassword.length < 6) problems.push(['ADMIN_PASSWORD', 'Bosh admin paroli, kamida 6 ta belgi']);
  if (config.secret.length < 32) problems.push(['APP_SECRET', "Kamida 32 belgi bo'lsin yoki umuman o'chirib tashlang"]);
}

// Telegram ulangan bo'lsa, ilovaga faqat Telegram orqali kiriladi
export const telegramRequired = () => !!config.botToken;
export const webhookSecret = () => crypto.createHmac('sha256', config.secret).update('webhook').digest('hex').slice(0, 48);
