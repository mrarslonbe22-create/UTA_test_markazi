import crypto from 'node:crypto';
import { Router } from 'express';
import { q, one, tx, J, settings, setSetting, DEFAULTS } from '../db.js';
import { HttpError, bad, clean, id, int, limit, hashPassword } from '../util.js';
import { requireOwner, changeSub, meView } from '../auth.js';
import { notify, esc, forgetAllMembers, bot, tgOn } from '../telegram.js';
import { addChannel } from '../bot.js';
import { sendBackup, broadcast, broadcastState } from '../jobs.js';

const r = Router();
r.use('/admin', requireOwner);

r.get('/admin/stats', async (req, res) => {
  const s = await one(`SELECT
    (SELECT count(*)::int FROM users WHERE role<>'owner') AS users,
    (SELECT count(*)::int FROM users WHERE created_at > now() - interval '7 days' AND role<>'owner') AS new_users,
    (SELECT count(*)::int FROM users WHERE last_seen > now() - interval '1 day' AND role<>'owner') AS today,
    (SELECT count(*)::int FROM users WHERE student_until > now()) AS subs,
    (SELECT count(*)::int FROM users WHERE role='teacher' AND (teacher_until IS NULL OR teacher_until > now())) AS teachers,
    (SELECT count(*)::int FROM tests WHERE status='published') AS tests,
    (SELECT count(*)::int FROM tests WHERE status='pending') AS pending,
    (SELECT count(*)::int FROM attempts WHERE finished_at IS NOT NULL) AS attempts,
    (SELECT count(*)::int FROM tg_users WHERE active) AS bot_users,
    (SELECT count(*)::int FROM reports WHERE NOT done) AS reports,
    (SELECT count(*)::int FROM channels WHERE active) AS channels`);
  const size = await one('SELECT pg_database_size(current_database())::bigint AS n').catch(() => null);
  res.json({ ...s, db_mb: size ? Math.round(Number(size.n) / 1048576) : null, bot: bot.username, bot_on: tgOn() });
});

/* ---------- Foydalanuvchilar ---------- */
const userView = (u) => ({ ...meView(u), perms: u.perms, blocked: u.blocked, last_seen: u.last_seen, student_until: u.student_until, teacher_until: u.teacher_until, telegram_id: u.telegram_id });
r.get('/admin/users', async (req, res) => {
  const p = [], w = ['true'];
  const s = clean(req.query.q, 60).replace(/^@/, '');
  if (s) { p.push(`%${s.replace(/[\\%_]/g, '\\$&')}%`); w.push('(nick ILIKE $1 OR full_name ILIKE $1 OR tg_username ILIKE $1)'); }
  const f = { teacher: "role='teacher'", paid: 'student_until > now()', ending: "(student_until BETWEEN now() AND now() + interval '3 days' OR teacher_until BETWEEN now() AND now() + interval '3 days')", blocked: 'blocked' }[req.query.filter];
  if (f) w.push(f);
  const page = Math.min(Math.max(Math.trunc(Number(req.query.page)) || 0, 0), 5000);
  const rows = await q(`SELECT * FROM users WHERE ${w.join(' AND ')} ORDER BY (role='owner') DESC, id DESC LIMIT 41 OFFSET ${page * 40}`, p);
  res.json({ users: rows.slice(0, 40).map(userView), more: rows.length > 40 });
});
const target = async (req) => {
  const u = await one('SELECT * FROM users WHERE id=$1', [id(req.params.id)]);
  if (!u) throw new HttpError(404, 'Foydalanuvchi topilmadi');
  return u;
};
const editable = async (req) => {
  const u = await target(req);
  if (u.role === 'owner') throw bad("Bosh adminni bu yerdan o'zgartirib bo'lmaydi");
  return u;
};
r.get('/admin/users/:id', async (req, res) => {
  const u = await target(req);
  const stat = await one('SELECT count(*)::int AS n, COALESCE(round(avg(percent)),0)::int AS avg FROM attempts WHERE user_id=$1 AND finished_at IS NOT NULL', [u.id]);
  const log = await q('SELECT l.*, b.nick AS by FROM sub_log l LEFT JOIN users b ON b.id=l.by_id WHERE l.user_id=$1 ORDER BY l.id DESC LIMIT 30', [u.id]);
  res.json({ user: userView(u), stat, log });
});
r.post('/admin/users/:id/subscription', async (req, res) => {
  const u = await editable(req), t = req.body.target === 'teacher' ? 'teacher' : 'student';
  const days = int(req.body.days, 0, 3650, -1);
  if (days < 0) throw bad('Necha kun ekanini yozing');
  await tx((run) => changeSub(run, { userId: u.id, target: t, days, byId: req.user.id, note: clean(req.body.note, 200) }));
  const f = await one('SELECT * FROM users WHERE id=$1', [u.id]);
  const until = t === 'teacher' ? f.teacher_until : f.student_until;
  const what = t === 'teacher' ? "O'qituvchi obunangiz" : 'Obunangiz';
  notify(u.telegram_id, days > 0 ? `${what} ${days} kunga uzaytirildi. Amal qiladi: <b>${uzDate(until)}</b> gacha.` : `${what} bekor qilindi. Savol bo'lsa, adminga yozing.`);
  res.json({ user: userView(f) });
});
const uzDate = (d) => new Date(d).toLocaleDateString('ru-RU', { timeZone: 'Asia/Tashkent' });
r.patch('/admin/users/:id', async (req, res) => {
  const u = await editable(req), b = req.body || {};
  if (b.role !== undefined) {
    if (!['student', 'teacher'].includes(b.role)) throw bad("Rol noto'g'ri");
    const s = await settings();
    // Qo'lda o'qituvchi qilinsa muddat qo'yilmaydi; muddat kerak bo'lsa obuna beriladi
    await q(`UPDATE users SET role=$2, teacher_until=NULL, perms=CASE WHEN $2='teacher' AND role<>'teacher' THEN $3::jsonb ELSE perms END WHERE id=$1`, [u.id, b.role, J(s.teacher_perms)]);
    if (b.role === 'teacher' && u.role !== 'teacher') notify(u.telegram_id, "Sizga o'qituvchi huquqi berildi. Ilovada «Tuzish» bo'limi ochildi.");
  }
  if (b.perms) await q('UPDATE users SET perms=$2 WHERE id=$1', [u.id, J(Object.fromEntries(['manual', 'ai', 'paid', 'materials'].map((k) => [k, !!b.perms[k]])))]);
  if (b.credits !== undefined) await q('UPDATE users SET credits=$2 WHERE id=$1', [u.id, int(b.credits, 0, 1000, u.credits)]);
  if (b.blocked !== undefined) {
    await q('UPDATE users SET blocked=$2 WHERE id=$1', [u.id, !!b.blocked]);
    if (b.blocked) await q('DELETE FROM sessions WHERE user_id=$1', [u.id]);
  }
  if (b.password) {
    if (String(b.password).length < 6) throw bad('Parol kamida 6 ta belgi');
    await q('UPDATE users SET password_hash=$2 WHERE id=$1', [u.id, await hashPassword(String(b.password))]);
    await q('DELETE FROM sessions WHERE user_id=$1', [u.id]);
  }
  if (b.unlink_telegram) { await q('UPDATE users SET telegram_id=NULL, tg_username=NULL WHERE id=$1', [u.id]); await q('DELETE FROM sessions WHERE user_id=$1', [u.id]); }
  res.json({ user: userView(await one('SELECT * FROM users WHERE id=$1', [u.id])) });
});

/* ---------- Promokodlar ---------- */
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // O'xshash belgilar (0/O, 1/I/L) yo'q
const code = () => 'UTA-' + [0, 1].map(() => Array.from({ length: 4 }, () => ABC[crypto.randomInt(ABC.length)]).join('')).join('-');
r.get('/admin/promos', async (req, res) => {
  const rows = await q(`SELECT p.*, (SELECT string_agg(u.nick, ', ') FROM promo_uses x JOIN users u ON u.id=x.user_id WHERE x.code_id=p.id) AS users
    FROM promo_codes p ORDER BY p.id DESC LIMIT 300`);
  res.json({ promos: rows });
});
r.post('/admin/promos', async (req, res) => {
  const b = req.body || {}, kind = b.kind === 'once' ? 'once' : 'days';
  const v = { target: kind === 'days' && b.target === 'teacher' ? 'teacher' : 'student', days: int(b.days, 1, 3650, 30), credits: kind === 'once' ? int(b.credits, 1, 100, 1) : 0,
    max_uses: int(b.max_uses, 1, 10_000, 1), count: int(b.count, 1, 100, 1), valid: int(b.valid_days, 0, 3650, 0), note: clean(b.note, 200) };
  const out = [];
  while (out.length < v.count) {
    const row = await one(`INSERT INTO promo_codes(code,target,kind,days,credits,max_uses,note,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7, CASE WHEN $8::int > 0 THEN now() + make_interval(days => $8::int) END) ON CONFLICT DO NOTHING RETURNING *`,
    [code(), v.target, kind, v.days, v.credits, v.max_uses, v.note, v.valid]);
    if (row) out.push(row);
  }
  res.status(201).json({ promos: out });
});
r.patch('/admin/promos/:id', async (req, res) => {
  const p = await one('UPDATE promo_codes SET active=$2 WHERE id=$1 RETURNING *', [id(req.params.id), !!req.body.active]);
  if (!p) throw new HttpError(404, 'Topilmadi');
  res.json({ promo: p });
});

/* ---------- Majburiy kanallar ---------- */
r.get('/admin/channels', async (req, res) => res.json({ channels: await q('SELECT * FROM channels ORDER BY id'), bot: bot.username, bot_on: tgOn() }));
r.post('/admin/channels', async (req, res) => {
  if (!tgOn()) throw bad('Avval bot tokenini ulang');
  try { res.status(201).json({ channel: await addChannel(req.body.ref) }); } catch (e) { throw bad(e.message); }
});
r.patch('/admin/channels/:id', async (req, res) => {
  await q('UPDATE channels SET active=$2 WHERE id=$1', [id(req.params.id), !!req.body.active]); forgetAllMembers(); res.json({ ok: true });
});
r.delete('/admin/channels/:id', async (req, res) => { await q('DELETE FROM channels WHERE id=$1', [id(req.params.id)]); forgetAllMembers(); res.json({ ok: true }); });

/* ---------- Sozlamalar ---------- */
r.get('/admin/settings', async (req, res) => res.json({ settings: await settings() }));
r.put('/admin/settings', async (req, res) => {
  const b = req.body || {};
  if (b.contact !== undefined) {
    const c = clean(b.contact, 40).replace(/^@|^https?:\/\/t\.me\//i, '');
    if (!/^[a-zA-Z]\w{3,31}$/.test(c)) throw bad("Telegram nomi noto'g'ri");
    await setSetting('contact', c);
  }
  if (b.announcement !== undefined) await setSetting('announcement', clean(b.announcement, 500));
  for (const k of ['moderation', 'auto_backup']) if (b[k] !== undefined) await setSetting(k, !!b[k]);
  if (b.teacher_perms) await setSetting('teacher_perms', Object.fromEntries(Object.keys(DEFAULTS.teacher_perms).map((k) => [k, !!b.teacher_perms[k]])));
  if (Array.isArray(b.tariffs)) {
    const t = b.tariffs.slice(0, 10).map((x) => ({ name: clean(x.name, 60), target: x.target === 'teacher' ? 'teacher' : 'student', price: clean(x.price, 60), note: clean(x.note, 200) })).filter((x) => x.name);
    await setSetting('tariffs', t);
  }
  res.json({ settings: await settings() });
});

/* ---------- Tasdiqlash, xabarnoma, zaxira ---------- */
r.post('/admin/tests/:id/review', async (req, res) => {
  const ok = !!req.body.approve;
  const t = await one("UPDATE tests SET status=$2, updated_at=now() WHERE id=$1 AND status='pending' RETURNING *", [id(req.params.id), ok ? 'published' : 'draft']);
  if (!t) throw new HttpError(404, 'Test topilmadi');
  const a = await one('SELECT telegram_id FROM users WHERE id=$1', [t.author_id]);
  const why = clean(req.body.reason, 300);
  notify(a?.telegram_id, ok ? `«${esc(t.title)}» testingiz tasdiqlandi va e'lon qilindi.` : `«${esc(t.title)}» testingiz qaytarildi.${why ? `\nSabab: ${esc(why)}` : ''}`);
  res.json({ ok: true });
});
r.get('/admin/broadcast', (req, res) => res.json(broadcastState()));
r.post('/admin/broadcast', async (req, res) => {
  if (!tgOn()) throw bad('Bot ulanmagan');
  const text = clean(req.body.text, 3500);
  if (text.length < 3) throw bad('Xabar matnini yozing');
  res.status(202).json(await broadcast(text));
});
r.post('/admin/backup', async (req, res) => {
  limit('backup', 10, 3_600_000);
  if (!tgOn() || !req.user.telegram_id) throw bad('Zaxira nusxa Telegramingizga yuboriladi. Avval bot ulangan bo\'lishi kerak.');
  const out = await sendBackup(req.user.telegram_id);
  res.json(out);
});
export default r;
