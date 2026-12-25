import { Router } from 'express';
import { q, one } from '../db.js';
import { HttpError, bad, clean, id, limit, fileUrl } from '../util.js';
import { can, hasPremium, isOwner } from '../auth.js';
import { tg, tgOn, esc } from '../telegram.js';
import { loadFile } from './files.js';

const r = Router();
const MB = 1024 * 1024;
export function youtubeId(url) {
  const s = clean(url, 300);
  const m = /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})(?![\w-])/.exec(s);
  return m ? m[1] : null;
}
const LIST = `SELECT m.*, s.name AS subject, s.slug, u.nick AS author, f.size, f.name AS file_name, f.mime, (f.data IS NOT NULL) AS stored
  FROM materials m JOIN subjects s ON s.id=m.subject_id JOIN users u ON u.id=m.author_id LEFT JOIN files f ON f.id=m.file_id`;
const view = (m, u) => {
  const mine = m.author_id === u.id || isOwner(u), open = !m.is_paid || mine || hasPremium(u);
  return { id: m.id, kind: m.kind, title: m.title, note: m.note, subject_id: m.subject_id, subject: m.subject, slug: m.slug, author: m.author, is_paid: m.is_paid, mine, locked: !open, created_at: m.created_at,
    size: m.size, file_name: m.file_name, youtube: open ? m.youtube : null, file_id: mine ? m.file_id : null,
    url: open && m.file_id && (m.kind === 'image' || m.stored || m.size <= 20 * MB) ? fileUrl(m.file_id) : null, sendable: m.kind === 'book' && tgOn() };
};

r.get('/materials', async (req, res) => {
  const p = [], w = [];
  if (req.query.subject) { p.push(id(req.query.subject)); w.push(`m.subject_id=$${p.length}`); }
  if (['video', 'book', 'image'].includes(req.query.kind)) { p.push(req.query.kind); w.push(`m.kind=$${p.length}`); }
  if (req.query.mine) { p.push(req.user.id); w.push(`m.author_id=$${p.length}`); }
  const rows = await q(`${LIST} ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY m.id DESC LIMIT 200`, p);
  res.json({ materials: rows.map((m) => view(m, req.user)), can_add: can(req.user, 'materials') });
});

async function read(req) {
  if (!can(req.user, 'materials')) throw new HttpError(403, "Darslik qo'shishga ruxsatingiz yo'q");
  const b = req.body || {};
  const title = clean(b.title, 150);
  if (title.length < 2) throw bad('Nomini yozing');
  if (!(await one('SELECT 1 FROM subjects WHERE id=$1', [Number(b.subject_id) || 0]))) throw bad('Fanni tanlang');
  if (b.is_paid && !can(req.user, 'paid')) throw new HttpError(403, "Pullik darslik qo'yishga ruxsatingiz yo'q");
  return { title, note: clean(b.note, 1000), subject_id: Number(b.subject_id), is_paid: !!b.is_paid };
}
r.post('/materials', async (req, res) => {
  const v = await read(req), kind = req.body.kind;
  let yt = null, fid = null;
  if (kind === 'video') { yt = youtubeId(req.body.url); if (!yt) throw bad("YouTube havolasini to'liq qo'ying, masalan https://youtu.be/..."); }
  else if (kind === 'book' || kind === 'image') {
    const f = await one('SELECT * FROM files WHERE id=$1 AND owner_id=$2', [Number(req.body.file_id) || 0, req.user.id]);
    if (!f || (kind === 'image') !== /^image\/(jpeg|png|webp|gif)$/.test(f.mime)) throw bad('Avval faylni yuklang');
    fid = f.id;
  } else throw bad('Turini tanlang');
  const m = await one('INSERT INTO materials(subject_id,author_id,kind,title,note,youtube,file_id,is_paid) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
    [v.subject_id, req.user.id, kind, v.title, v.note, yt, fid, v.is_paid]);
  res.status(201).json({ id: m.id });
});
const own = async (req) => {
  const m = await one('SELECT * FROM materials WHERE id=$1', [id(req.params.id)]);
  if (!m || (m.author_id !== req.user.id && !isOwner(req.user))) throw new HttpError(404, 'Topilmadi');
  return m;
};
r.put('/materials/:id', async (req, res) => {
  const m = await own(req), v = await read(req);
  await q('UPDATE materials SET title=$2,note=$3,subject_id=$4,is_paid=$5 WHERE id=$1', [m.id, v.title, v.note, v.subject_id, v.is_paid]);
  res.json({ ok: true });
});
r.delete('/materials/:id', async (req, res) => {
  const m = await own(req);
  await q('DELETE FROM materials WHERE id=$1', [m.id]);
  res.json({ ok: true });
});
// Kitobni bot orqali shaxsiy chatga yuborish: hajm cheklovi yo'q, telefonda saqlanib qoladi
r.post('/materials/:id/send', async (req, res) => {
  const row = await one(`${LIST} WHERE m.id=$1`, [id(req.params.id)]);
  if (!row || !row.file_id) throw new HttpError(404, 'Topilmadi');
  if (view(row, req.user).locked) throw new HttpError(402, 'Bu kitob obuna bilan ochiladi');
  const chat = req.user.session_tg || req.user.telegram_id;
  if (!tgOn() || !chat) throw bad('Telegram ulanmagan');
  limit(`send:${req.user.id}`, 40, 3_600_000);
  const f = await one('SELECT * FROM files WHERE id=$1', [row.file_id]);
  const caption = `<b>${esc(row.title)}</b>\n${esc(row.subject)}, UTA test markazi`;
  try {
    if (f.tg_file_id) await tg('sendDocument', { chat_id: chat, document: f.tg_file_id, caption, parse_mode: 'HTML' });
    else {
      const form = new FormData();
      form.set('chat_id', String(chat)); form.set('caption', caption); form.set('parse_mode', 'HTML');
      form.set('document', new Blob([await loadFile(f)], { type: f.mime }), f.name);
      await tg('sendDocument', form, { timeout: 90_000 });
    }
  } catch (e) {
    if (e.code === 403) throw bad('Bot sizga yoza olmayapti. Botni ochib «Start» bosing.');
    console.error('Kitob yuborilmadi:', e.message);
    throw new HttpError(502, "Kitob yuborilmadi. Birozdan keyin qayta urinib ko'ring.");
  }
  res.json({ ok: true });
});
export default r;
