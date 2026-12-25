import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { config } from './config.js';

export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
export const bad = (m) => new HttpError(400, m);

export const DAY = 86_400_000;
export const clean = (v, max = 200) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
export const int = (v, min, max, dflt) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return dflt;
  return Math.min(max, Math.max(min, n));
};
export const id = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 2_147_483_647) throw new HttpError(404, 'Topilmadi');
  return n;
};
export const oneOf = (v, list, dflt) => (list.includes(v) ? v : dflt);

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* ---------- Parol va kalitlar ---------- */
const scrypt = promisify(crypto.scrypt);
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password.normalize('NFKC'), salt, 32);
  return `s1$${salt.toString('base64url')}$${key.toString('base64url')}`;
}
export async function checkPassword(password, stored) {
  const [v, s, k] = String(stored || '').split('$');
  if (v !== 's1' || !s || !k) return false;
  const want = Buffer.from(k, 'base64url');
  const got = await scrypt(String(password).normalize('NFKC'), Buffer.from(s, 'base64url'), 32);
  return crypto.timingSafeEqual(want, got);
}

const aesKey = () => crypto.createHash('sha256').update('ai-key:' + config.secret).digest();
export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', aesKey(), iv);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url');
}
export function decrypt(blob) {
  const b = Buffer.from(blob, 'base64url');
  const d = crypto.createDecipheriv('aes-256-gcm', aesKey(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
export const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const token = () => crypto.randomBytes(32).toString('base64url');
export const sign = (s) => crypto.createHmac('sha256', config.secret).update(s).digest('base64url').slice(0, 24);
export const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/* ---------- Urinishlar soni cheklovi (xotirada) ---------- */
const buckets = new Map();
export function limit(key, max, windowMs) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.until < now) { buckets.set(key, { n: 1, until: now + windowMs }); return; }
  if (++b.n > max) throw new HttpError(429, `Juda ko'p urinish. ${Math.ceil((b.until - now) / 60000)} daqiqadan keyin qayta urinib ko'ring.`);
}
export const unlimit = (key) => buckets.delete(key);
setInterval(() => { const t = Date.now(); for (const [k, b] of buckets) if (b.until < t) buckets.delete(k); }, 300_000).unref();

/* ---------- Fayl manzili: raqam + imzo, taxmin qilib bo'lmaydi ---------- */
export const fileUrl = (fid) => (fid ? `/f/${fid}-${sign('file:' + fid)}` : null);
