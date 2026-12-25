import crypto from 'node:crypto';
import { config } from './config.js';
import { q } from './db.js';

export const tgOn = () => !!config.botToken;
export const bot = { username: '', id: 0, ready: false };

export class TgError extends Error {
  constructor(d) { super(d.description || 'Telegram xatosi'); this.code = d.error_code; this.retry = d.parameters?.retry_after; }
}

export async function tg(method, params = {}, { timeout = 20_000 } = {}) {
  if (!tgOn()) throw new TgError({ description: 'Bot tokeni ulanmagan', error_code: 0 });
  const form = params instanceof FormData;
  let res;
  try {
    res = await fetch(`${config.tgApi}/bot${config.botToken}/${method}`, {
      method: 'POST',
      headers: form ? undefined : { 'content-type': 'application/json' },
      body: form ? params : JSON.stringify(params),
      signal: AbortSignal.timeout(timeout)
    });
  } catch (e) {
    // Xato matnida bot tokenli manzil ko'rinib qolmasin
    throw new TgError({ description: `Telegramga ulanib bo'lmadi (${e.name})`, error_code: 0 });
  }
  const data = await res.json().catch(() => ({ ok: false, description: 'Javob o\'qilmadi', error_code: res.status }));
  if (!data.ok) throw new TgError(data);
  return data.result;
}

/* ---------- Mini ilovadan kelgan ma'lumotni tekshirish ---------- */
export function verifyInitData(raw, maxAgeSec = 86_400) {
  if (!raw || !tgOn()) return null;
  const p = new URLSearchParams(raw);
  const hash = p.get('hash') || '';
  p.delete('hash');
  const check = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const key = crypto.createHmac('sha256', 'WebAppData').update(config.botToken).digest();
  const want = crypto.createHmac('sha256', key).update(check).digest();
  const got = Buffer.from(hash, 'hex');
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  const age = Date.now() / 1000 - Number(p.get('auth_date'));
  if (!(age < maxAgeSec && age > -300)) return null;
  try {
    const u = JSON.parse(p.get('user'));
    return Number.isSafeInteger(u?.id) ? { id: u.id, username: u.username || '', first_name: u.first_name || '', start: p.get('start_param') || '' } : null;
  } catch { return null; }
}

/* ---------- Majburiy kanallar ---------- */
const member = new Map(); // `${tgId}` -> muddat
export const forgetMember = (tgId) => member.delete(Number(tgId));
export const forgetAllMembers = () => member.clear();

export async function missingChannels(tgId, { fresh = false } = {}) {
  if (!tgOn() || !tgId) return [];
  if (!fresh && (member.get(Number(tgId)) || 0) > Date.now()) return [];
  const list = await q('SELECT * FROM channels WHERE active ORDER BY id');
  const checked = await Promise.all(list.map(async (c) => {
    try {
      const m = await tg('getChatMember', { chat_id: c.chat_id, user_id: Number(tgId) }, { timeout: 8000 });
      if (c.error) await q('UPDATE channels SET error=NULL WHERE id=$1', [c.id]);
      const joined = ['creator', 'administrator', 'member'].includes(m.status) || (m.status === 'restricted' && m.is_member);
      return joined ? null : c;
    } catch (e) {
      // Bot kanalda admin bo'lmasa a'zolikni bilib bo'lmaydi. O'quvchini to'sib qo'ymaymiz, xatoni adminga ko'rsatamiz.
      if (e.code === 400 && /user not found|participant_id_invalid/i.test(e.message)) return c;
      if (e.code === 400 || e.code === 403) await q('UPDATE channels SET error=$2 WHERE id=$1', [c.id, e.message.slice(0, 200)]);
      return null;
    }
  }));
  const missing = checked.filter(Boolean).map(({ id, title, url }) => ({ id, title, url }));
  if (!missing.length) member.set(Number(tgId), Date.now() + 10 * 60_000);
  if (member.size > 50_000) member.clear();
  return missing;
}

/* ---------- Fayllar Telegram xotirasida ---------- */
export async function storeDocument(chatId, buf, name, mime, caption) {
  const f = new FormData();
  f.set('chat_id', String(chatId));
  f.set('document', new Blob([buf], { type: mime }), name);
  f.set('disable_notification', 'true');
  f.set('disable_content_type_detection', 'true');
  if (caption) f.set('caption', caption);
  const m = await tg('sendDocument', f, { timeout: 120_000 });
  return m.document?.file_id || null;
}
export async function downloadTg(fileId) {
  const f = await tg('getFile', { file_id: fileId }); // Telegram bu yo'l bilan 20 MB gacha beradi
  const res = await fetch(`${config.tgApi}/file/bot${config.botToken}/${f.file_path}`, { signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new TgError({ description: 'Fayl yuklanmadi', error_code: res.status });
  return Buffer.from(await res.arrayBuffer());
}

export const esc = (s) => String(s ?? '').replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
export async function notify(tgId, text, extra = {}) {
  if (!tgOn() || !tgId) return false;
  try { await tg('sendMessage', { chat_id: tgId, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...extra }); return true; }
  catch (e) {
    if (e.code === 403) await q('UPDATE tg_users SET active=false WHERE telegram_id=$1', [tgId]);
    return false;
  }
}
export const appButton = (text = 'Ilovani ochish', path = '') =>
  config.publicUrl.startsWith('https://') ? { text, web_app: { url: `${config.publicUrl}/${path}` } } : null;
