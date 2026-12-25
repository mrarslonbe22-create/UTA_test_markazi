import express, { Router } from 'express';
import { q, one } from '../db.js';
import { HttpError, bad, clean, sign, safeEqual, fileUrl, limit } from '../util.js';
import { requireAuth, can } from '../auth.js';
import { storeDocument, downloadTg, tgOn } from '../telegram.js';

const MB = 1024 * 1024;
export function sniffImage(b) {
  if (b.length > 12) {
    if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
    if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
    if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
    if (b.toString('latin1', 0, 4) === 'GIF8') return 'image/gif';
  }
  return null;
}
const BOOKS = {
  pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  epub: 'application/epub+zip', djvu: 'image/vnd.djvu'
};
export const saveImage = async (ownerId, buf, name = '') => {
  const mime = sniffImage(buf);
  if (!mime) throw bad('Faqat JPG, PNG, WEBP yoki GIF rasm yuklanadi');
  if (buf.length > 4 * MB) throw bad('Rasm 4 MB dan katta');
  return one('INSERT INTO files(owner_id,mime,name,size,data) VALUES($1,$2,$3,$4,$5) RETURNING id', [ownerId, mime, name, buf.length, buf]);
};

export const upload = Router();
upload.post('/files/image', requireAuth, express.raw({ type: () => true, limit: '5mb' }), async (req, res) => {
  limit(`img:${req.user.id}`, 200, 3_600_000);
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw bad('Rasm kelmadi');
  const f = await saveImage(req.user.id, req.body);
  res.status(201).json({ id: f.id, url: fileUrl(f.id) });
});

// Kitoblar Telegram xotirasida turadi: baza to'lib qolmaydi va joy cheksiz
upload.post('/files/book', requireAuth, express.raw({ type: () => true, limit: '46mb' }), async (req, res) => {
  const u = req.user;
  if (!can(u, 'materials')) throw new HttpError(403, "Darslik qo'shishga ruxsat yo'q");
  limit(`book:${u.id}`, 40, 3_600_000);
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw bad('Fayl kelmadi');
  const name = clean(req.query.name, 150) || 'kitob.pdf';
  const ext = name.split('.').pop().toLowerCase();
  const mime = BOOKS[ext];
  if (!mime) throw bad(`Bu fayl turi mos emas. Mumkin: ${Object.keys(BOOKS).join(', ')}`);
  let tgId = null, data = null;
  if (tgOn() && u.telegram_id) {
    try { tgId = await storeDocument(u.telegram_id, req.body, name, mime, 'Darslik sifatida saqlandi. Bu xabarni o\'chirsangiz ham kitob ilovada qoladi.'); }
    catch (e) { console.error('Kitob Telegramga saqlanmadi:', e.message); }
  }
  if (!tgId) {
    if (req.body.length > 10 * MB) throw bad("Fayl 10 MB dan katta. Uni botga to'g'ridan-to'g'ri yuboring, bot fanini so'raydi.");
    data = req.body;
  }
  const f = await one('INSERT INTO files(owner_id,mime,name,size,data,tg_file_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id', [u.id, mime, name, req.body.length, data, tgId]);
  res.status(201).json({ id: f.id, name });
});

/* ---------- Ko'rsatish: rasm xotirada saqlanib, bazani kam bezovta qiladi ---------- */
const cache = new Map(); let cacheSize = 0;
const remember = (k, v) => {
  if (v.data.length > 2 * MB || cache.has(k)) return;
  cache.set(k, v); cacheSize += v.data.length;
  for (const [k2, v2] of cache) { if (cacheSize <= 40 * MB) break; cache.delete(k2); cacheSize -= v2.data.length; }
};
export const loadFile = async (f) => (f.data ? Buffer.from(f.data) : f.tg_file_id ? downloadTg(f.tg_file_id) : null);

export const serve = Router();
serve.get('/f/:key', async (req, res) => {
  const [fid, sig] = [req.params.key.split('-')[0], req.params.key.slice(req.params.key.indexOf('-') + 1)];
  if (!/^\d{1,9}$/.test(fid) || !safeEqual(sig, sign('file:' + Number(fid)))) throw new HttpError(404, 'Topilmadi');
  let f = cache.get(fid);
  if (!f) {
    const row = await one('SELECT * FROM files WHERE id=$1', [Number(fid)]);
    if (!row) throw new HttpError(404, 'Topilmadi');
    if (!row.data && row.size > 20 * MB) throw new HttpError(413, "Bu kitob katta. Uni «Telegramga yuborish» tugmasi bilan oling.");
    const data = await loadFile(row);
    if (!data) throw new HttpError(404, 'Topilmadi');
    f = { data, mime: row.mime, name: row.name };
    if (f.mime.startsWith('image/')) remember(fid, f);
  }
  const image = /^image\/(jpeg|png|webp|gif)$/.test(f.mime);
  res.set({
    'Content-Type': f.mime, 'Cache-Control': 'private, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'; sandbox",
    'Content-Disposition': `${image ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name || 'fayl')}`
  });
  res.send(f.data);
});

// Hech qayerda ishlatilmagan rasmlarni tozalash (7 kundan keyin)
export const cleanFiles = () => q(`DELETE FROM files f WHERE created_at < now() - interval '7 days'
  AND NOT EXISTS (SELECT 1 FROM users WHERE avatar_id=f.id) AND NOT EXISTS (SELECT 1 FROM materials WHERE file_id=f.id)
  AND NOT EXISTS (SELECT 1 FROM questions WHERE image_id=f.id OR explanation_image_id=f.id)`);
