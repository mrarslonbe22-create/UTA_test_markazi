import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { config } from './config.js';
import { q, one, settings, setSetting, rawSetting, TABLE_NAMES, J } from './db.js';
import { tg, tgOn, notify, esc } from './telegram.js';
import { finish } from './routes/tests.js';
import { cleanFiles } from './routes/files.js';
import { sweepSources } from './ai.js';
import { HttpError } from './util.js';

const gzip = promisify(zlib.gzip);
const uz = (d) => new Date(d).toLocaleDateString('ru-RU', { timeZone: 'Asia/Tashkent' });

/* ---------- Obuna tugashi haqida ogohlantirish ---------- */
export async function remind() {
  const s = await settings();
  for (const [col, what] of [['student_until', 'Obunangiz'], ['teacher_until', "O'qituvchi obunangiz"]]) {
    const rows = await q(`SELECT id, telegram_id, reminded, ${col} AS until FROM users WHERE NOT blocked AND telegram_id IS NOT NULL
      AND ${col} BETWEEN now() - interval '1 day' AND now() + interval '3 days'`);
    for (const u of rows) {
      const left = (new Date(u.until) - Date.now()) / 86_400_000;
      const stage = `${col[0]}${left <= 0 ? 0 : left <= 1 ? 1 : 3}`;
      if (u.reminded.includes(stage)) continue;
      const cancelled = left <= 0 && await one("SELECT 1 FROM sub_log WHERE user_id=$1 AND action='cancel' AND created_at > now() - interval '2 days'", [u.id]);
      if (!cancelled) await notify(u.telegram_id, left <= 0 ? `${what} tugadi. Uzaytirish uchun adminga yozing.` : `${what} ${uz(u.until)} kuni tugaydi. Uzaytirish uchun adminga yozing.`,
        { reply_markup: { inline_keyboard: [[{ text: 'Adminga yozish', url: `https://t.me/${s.contact}` }]] } });
      await q('UPDATE users SET reminded=reminded || $2 WHERE id=$1', [u.id, `${stage},`]);
    }
  }
}

/* ---------- Zaxira nusxa: bosh adminning Telegramiga ---------- */
const SKIP = new Set(['sessions', 'ai_jobs', 'ai_keys']); // Kirish kalitlari va AI kalitlari nusxaga tushmaydi
export async function makeBackup({ withFiles = true } = {}) {
  const out = { app: 'uta-test-markazi', version: 1, created_at: new Date().toISOString(), tables: {} };
  for (const t of TABLE_NAMES) {
    if (SKIP.has(t)) continue;
    const rows = await q(`SELECT * FROM ${t}`);
    out.tables[t] = t !== 'files' ? rows : rows.map((r) => ({ ...r, data: r.data && withFiles ? Buffer.from(r.data).toString('base64') : null }));
  }
  return gzip(Buffer.from(J(out)));
}
export async function sendBackup(chatId) {
  const size = await one('SELECT COALESCE(sum(length(data)),0)::bigint AS n FROM files');
  const withFiles = Number(size.n) < 45 * 1024 * 1024; // Bot 50 MB gacha yubora oladi
  const buf = await makeBackup({ withFiles });
  const f = new FormData(), name = `uta-zaxira-${new Date().toISOString().slice(0, 10)}.json.gz`;
  f.set('chat_id', String(chatId)); f.set('disable_notification', 'true');
  f.set('caption', `Zaxira nusxa. Hech kimga bermang: ichida foydalanuvchilar ma'lumoti bor.${withFiles ? '' : '\nRasmlar hajmi katta bo\'lgani uchun kirmadi.'}`);
  f.set('document', new Blob([buf], { type: 'application/gzip' }), name);
  try { await tg('sendDocument', f, { timeout: 120_000 }); } catch (e) { throw new HttpError(502, `Zaxira yuborilmadi: ${e.message}`); }
  await setSetting('_last_backup', new Date().toISOString());
  return { ok: true, kb: Math.round(buf.length / 1024), with_files: withFiles };
}
async function dailyBackup() {
  if (!tgOn() || !(await settings()).auto_backup) return;
  const last = await rawSetting('_last_backup');
  if (last && Date.now() - new Date(last) < 23 * 3_600_000) return;
  const owner = await one("SELECT telegram_id FROM users WHERE role='owner' AND telegram_id IS NOT NULL");
  if (owner) await sendBackup(owner.telegram_id);
}

/* ---------- Hammaga xabar ---------- */
let bc = { running: false, total: 0, sent: 0, failed: 0 };
export const broadcastState = () => bc;
export async function broadcast(text) {
  if (bc.running) throw new HttpError(409, 'Oldingi xabar hali yuborilyapti');
  bc = { running: true, total: 0, sent: 0, failed: 0 };
  const list = await q('SELECT telegram_id FROM tg_users WHERE active').catch((e) => { bc.running = false; throw e; });
  bc.total = list.length;
  (async () => {
    for (const { telegram_id } of list) {
      (await notify(telegram_id, esc(text))) ? bc.sent++ : bc.failed++;
      await new Promise((r) => setTimeout(r, 45)); // Telegram sekundiga 30 tadan ortig'iga ruxsat bermaydi
    }
  })().catch((e) => console.error('Xabar yuborish:', e.message)).finally(() => { bc.running = false; });
  return bc;
}

/* ---------- Soatlik ishlar ---------- */
// Oylik bepul soat (750) boshqa xizmatlarga ham yetishi uchun tungi 2 dan 5 gacha server dam oladi. Bu paytda kim kirsa, bir daqiqada uyg'onadi.
export const awakeNow = (now = Date.now()) => { const h = new Date(now + 5 * 3_600_000).getUTCHours(); return config.keepAwake === 'always' || (config.keepAwake === 'true' && !(h >= 2 && h < 5)); };
export async function hourly() {
  const jobs = {
    'muddati tugagan testlar': async () => { for (const a of await q("SELECT * FROM attempts WHERE finished_at IS NULL AND deadline < now() - interval '1 minute' LIMIT 500")) await finish(a); },
    'eski urinishlar': () => q("DELETE FROM attempts WHERE finished_at IS NULL AND deadline IS NULL AND answers='{}' AND started_at < now() - interval '7 days' AND access<>'credit'"),
    'eski sessiyalar': () => q("DELETE FROM sessions WHERE last_used < now() - interval '180 days'"),
    'AI vazifalari': () => q("DELETE FROM ai_jobs WHERE created_at < now() - interval '7 days'"),
    'ishlatilmagan rasmlar': cleanFiles, 'vaqtinchalik fayllar': sweepSources, eslatmalar: remind, 'zaxira nusxa': dailyBackup
  };
  for (const [name, fn] of Object.entries(jobs)) try { await fn(); } catch (e) { console.error(`Soatlik ish (${name}):`, e.message); }
}
export async function startJobs() {
  await q("UPDATE ai_jobs SET status='failed', error='Server qayta ishga tushdi. Qayta urinib ko''ring.' WHERE status='running'");
  setTimeout(hourly, 60_000).unref();
  setInterval(hourly, 3_600_000).unref();
  // Bepul hostingda 15 daqiqa so'rov bo'lmasa server uxlab qoladi
  if (config.keepAwake && config.publicUrl) setInterval(() => { if (awakeNow()) fetch(`${config.publicUrl}/health`).catch(() => {}); }, 10 * 60_000).unref();
}
