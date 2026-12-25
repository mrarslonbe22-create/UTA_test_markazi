import { Router } from 'express';
import { config, telegramRequired } from '../config.js';
import { q, one, tx, settings } from '../db.js';
import { HttpError, bad, clean, limit, unlimit, hashPassword, checkPassword, fileUrl } from '../util.js';
import { verifyInitData, missingChannels, bot, notify, esc } from '../telegram.js';
import { requireAuth, openSession, meView, isOwner, changeSub } from '../auth.js';

const r = Router();
const NICK = /^[a-zA-Z0-9_.]{3,24}$/;
const nickOf = (v) => {
  const n = clean(v, 40).replace(/^@/, '');
  if (!NICK.test(n)) throw bad("Nik 3–24 ta belgi: lotin harflari, raqam, _ yoki nuqta");
  return n;
};
const passOf = (v) => {
  const p = String(v ?? '');
  if (p.length < 6 || p.length > 100) throw bad("Parol kamida 6 ta belgidan iborat bo'lsin");
  return p;
};
const nameOf = (v) => {
  const n = clean(v, 60).replace(/\s+/g, ' ');
  if (n.length < 2) throw bad('Ism va familiyangizni yozing');
  return n;
};

// Telegram ulangan bo'lsa, kim ekanini Telegram imzosi tasdiqlaydi
function tgOf(req) {
  const t = verifyInitData(String(req.body?.initData || ''));
  if (!t && telegramRequired()) throw new HttpError(403, "Ilovani Telegramdagi bot orqali qayta oching", { reopen: true });
  return t;
}

r.get('/config', async (req, res) => {
  const s = await settings();
  res.json({ bot: bot.username, contact: s.contact, tariffs: s.tariffs, announcement: s.announcement, telegram_required: telegramRequired() });
});

// Ilova ochilganda: eslab qolingan akkauntga parolsiz kiritish
r.post('/auth/telegram', async (req, res) => {
  const t = tgOf(req);
  if (!t) return res.json({ account: null });
  limit(`tg:${t.id}`, 60, 600_000);
  const u = await one('SELECT * FROM users WHERE telegram_id=$1', [t.id]);
  if (!u) return res.json({ account: null, name: t.first_name });
  if (u.blocked) throw new HttpError(403, 'Akkauntingiz bloklangan. Adminga yozing.');
  if (t.username !== (u.tg_username || '')) await q('UPDATE users SET tg_username=$2 WHERE id=$1', [u.id, t.username || null]);
  if (!u.remember) return res.json({ account: u.nick });
  res.json({ token: await openSession(u.id, t.id), user: meView(u) });
});

r.get('/auth/nick/:nick', async (req, res) => {
  limit(`nick:${req.ip}`, 1000, 600_000);
  const n = nickOf(req.params.nick);
  res.json({ free: !(await one('SELECT 1 FROM users WHERE nick_key=$1', [n.toLowerCase()])) });
});

r.post('/auth/register', async (req, res) => {
  // Bitta maktab yoki mobil operator ortida ko'p o'quvchi bir xil manzildan kirishi mumkin
  limit(`reg:${req.ip}`, 200, 3_600_000);
  const t = tgOf(req);
  const nick = nickOf(req.body.nick), name = nameOf(req.body.full_name), pass = passOf(req.body.password);
  if (t) {
    const old = await one('SELECT nick FROM users WHERE telegram_id=$1', [t.id]);
    if (old) throw new HttpError(409, `Bu Telegram akkauntda allaqachon «${old.nick}» niki bor. Shu nik bilan kiring.`);
  }
  const hash = await hashPassword(pass);
  const u = await one(`INSERT INTO users(nick,nick_key,full_name,password_hash,telegram_id,tg_username) VALUES($1,$2,$3,$4,$5,$6)
    ON CONFLICT DO NOTHING RETURNING *`, [nick, nick.toLowerCase(), name, hash, t?.id || null, t?.username || null]);
  if (!u) throw new HttpError(409, 'Bu nik band. Boshqasini tanlang.');
  res.status(201).json({ token: await openSession(u.id, t?.id), user: meView(u) });
});

r.post('/auth/login', async (req, res) => {
  const t = tgOf(req);
  const nick = clean(req.body.nick, 40).replace(/^@/, '').toLowerCase();
  const key = `login:${nick}:${req.ip}`;
  limit(key, 10, 900_000); limit(`login:${req.ip}`, 400, 900_000);
  let u = await one('SELECT * FROM users WHERE nick_key=$1', [nick]);
  // Nik bor-yo'qligi javob vaqtidan bilinmasin
  const ok = await checkPassword(String(req.body.password || ''), u?.password_hash || 's1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
  if (!u || !ok) throw new HttpError(401, "Nik yoki parol noto'g'ri");
  if (u.blocked) throw new HttpError(403, 'Akkauntingiz bloklangan. Adminga yozing.');
  if (isOwner(u) && t) {
    // Bosh admin faqat o'z Telegramidan kiradi: parolni bilib olgan begona ham kira olmaydi
    const mine = t.id === u.telegram_id || t.username.toLowerCase() === config.ownerTg.toLowerCase();
    if (!mine) throw new HttpError(403, `Bosh admin akkaunti faqat @${config.ownerTg} Telegramidan ochiladi`);
    if (t.id !== u.telegram_id) {
      await tx(async (run) => {
        await run('UPDATE users SET telegram_id=NULL WHERE telegram_id=$1', [t.id]);
        await run('UPDATE users SET telegram_id=$2, tg_username=$3 WHERE id=$1', [u.id, t.id, t.username || null]);
      });
      notify(t.id, 'Bosh admin akkaunti shu Telegramga ulandi.');
    }
  } else if (t && !u.telegram_id && !(await one('SELECT 1 FROM users WHERE telegram_id=$1', [t.id]))) {
    await q('UPDATE users SET telegram_id=$2, tg_username=$3 WHERE id=$1', [u.id, t.id, t.username || null]);
  } else if (t && u.telegram_id && u.telegram_id !== t.id) {
    notify(u.telegram_id, `Akkauntingizga (<b>${esc(u.nick)}</b>) boshqa Telegramdan kirildi${t.username ? `: @${esc(t.username)}` : ''}. Bu siz bo'lmasangiz, parolni almashtiring.`);
  }
  unlimit(key);
  u = await one('SELECT * FROM users WHERE id=$1', [u.id]);
  res.json({ token: await openSession(u.id, t?.id), user: meView(u) });
});

// Parol esdan chiqsa: egaligini Telegram akkaunti tasdiqlaydi
r.post('/auth/reset', async (req, res) => {
  const t = tgOf(req);
  if (!t) throw bad('Parolni tiklash faqat Telegram orqali ishlaydi');
  limit(`reset:${t.id}`, 10, 3_600_000);
  const u = await one('SELECT * FROM users WHERE telegram_id=$1', [t.id]);
  if (!u) throw new HttpError(404, "Bu Telegram akkauntga ulangan nik yo'q");
  if (u.blocked) throw new HttpError(403, 'Akkauntingiz bloklangan. Adminga yozing.');
  await q('UPDATE users SET password_hash=$2 WHERE id=$1', [u.id, await hashPassword(passOf(req.body.password))]);
  await q('DELETE FROM sessions WHERE user_id=$1', [u.id]);
  res.json({ token: await openSession(u.id, t.id), user: meView(u) });
});

/* ---------- Kirgan foydalanuvchi ---------- */
r.get('/me', requireAuth, async (req, res) => {
  const u = req.user;
  const channels = isOwner(u) ? [] : await missingChannels(u.session_tg || u.telegram_id);
  res.json({ user: meView(u), channels });
});
r.post('/gate/check', requireAuth, async (req, res) => {
  limit(`gate:${req.user.id}`, 40, 600_000);
  res.json({ channels: await missingChannels(req.user.session_tg || req.user.telegram_id, { fresh: true }) });
});
r.post('/auth/logout', requireAuth, async (req, res) => {
  await q('DELETE FROM sessions WHERE token_hash=$1', [req.user.token_hash]);
  await q('UPDATE users SET remember=false WHERE id=$1', [req.user.id]);
  res.json({ ok: true });
});

r.put('/me', requireAuth, async (req, res) => {
  const u = req.user, nick = nickOf(req.body.nick), name = nameOf(req.body.full_name);
  if (nick.toLowerCase() !== u.nick_key) limit(`nickchange:${u.id}`, 5, 86_400_000);
  try { await q('UPDATE users SET nick=$2, nick_key=$3, full_name=$4 WHERE id=$1', [u.id, nick, nick.toLowerCase(), name]); }
  catch (e) { if (e.code === '23505') throw new HttpError(409, 'Bu nik band. Boshqasini tanlang.'); throw e; }
  res.json({ user: meView(await one('SELECT * FROM users WHERE id=$1', [u.id])) });
});
r.put('/me/password', requireAuth, async (req, res) => {
  limit(`pass:${req.user.id}`, 10, 900_000);
  if (!(await checkPassword(String(req.body.old || ''), req.user.password_hash))) throw bad("Hozirgi parol noto'g'ri");
  await q('UPDATE users SET password_hash=$2 WHERE id=$1', [req.user.id, await hashPassword(passOf(req.body.password))]);
  await q('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2', [req.user.id, req.user.token_hash]);
  res.json({ ok: true });
});
r.put('/me/avatar', requireAuth, async (req, res) => {
  const fid = Number(req.body.file_id) || null;
  if (fid && !(await one("SELECT 1 FROM files WHERE id=$1 AND owner_id=$2 AND mime LIKE 'image/%'", [fid, req.user.id]))) throw bad('Rasm topilmadi');
  await q('UPDATE users SET avatar_id=$2 WHERE id=$1', [req.user.id, fid]);
  if (req.user.avatar_id && req.user.avatar_id !== fid) await q('DELETE FROM files WHERE id=$1 AND owner_id=$2', [req.user.avatar_id, req.user.id]);
  res.json({ avatar: fileUrl(fid) });
});

/* ---------- Promokod va obuna ---------- */
r.post('/promo', requireAuth, async (req, res) => {
  const u = req.user;
  limit(`promo:${u.id}`, 12, 900_000);
  const code = clean(req.body.code, 40).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!code) throw bad('Promokodni yozing');
  if (isOwner(u)) throw bad('Sizga hamma narsa ochiq, promokod kerak emas');
  const out = await tx(async (run, first) => {
    const p = await first("SELECT * FROM promo_codes WHERE replace(code,'-','')=$1 FOR UPDATE", [code]);
    if (!p || !p.active) throw bad("Bunday promokod yo'q. Adashmaganingizni tekshiring.");
    if (p.expires_at && new Date(p.expires_at) < new Date()) throw bad('Bu promokodning muddati tugagan');
    if (await first('SELECT 1 FROM promo_uses WHERE code_id=$1 AND user_id=$2', [p.id, u.id])) throw bad('Siz bu promokodni ishlatgansiz');
    if (p.kind === 'days' && p.target === 'teacher' && u.role === 'teacher' && !u.teacher_until) throw bad("Sizda muddatsiz o'qituvchi huquqi bor, promokod kerak emas");
    if (p.used >= p.max_uses) throw bad('Bu promokod allaqachon ishlatilgan');
    await run('UPDATE promo_codes SET used=used+1 WHERE id=$1', [p.id]);
    await run('INSERT INTO promo_uses(code_id,user_id) VALUES($1,$2)', [p.id, u.id]);
    if (p.kind === 'once') {
      await run('UPDATE users SET credits=credits+$2 WHERE id=$1', [u.id, p.credits]);
      await run("INSERT INTO sub_log(user_id,target,action,amount,note) VALUES($1,'student','credit',$2,$3)", [u.id, p.credits, p.code]);
    } else await changeSub(run, { userId: u.id, target: p.target, days: p.days, note: p.code });
    return p;
  });
  const fresh = await one('SELECT * FROM users WHERE id=$1', [u.id]);
  const owner = await one("SELECT telegram_id FROM users WHERE role='owner'");
  notify(owner?.telegram_id, `Promokod ishlatildi: <code>${esc(out.code)}</code>\n${esc(u.full_name)} (${esc(u.nick)})`);
  res.json({ user: meView(fresh), message: out.kind === 'once'
    ? `${out.credits} ta pullik testni bir martadan yechishingiz mumkin`
    : out.target === 'teacher' ? `O'qituvchi obunasi ${out.days} kunga ochildi` : `Obuna ${out.days} kunga ochildi` });
});
r.get('/me/subscription', requireAuth, async (req, res) => {
  res.json({ log: await q('SELECT target,action,amount,note,created_at FROM sub_log WHERE user_id=$1 ORDER BY id DESC LIMIT 20', [req.user.id]) });
});
r.post('/me/subscription/cancel', requireAuth, async (req, res) => {
  const target = req.body.target === 'teacher' ? 'teacher' : 'student';
  if (target === 'teacher' && req.user.role !== 'teacher') throw bad("O'qituvchi obunangiz yo'q");
  await tx((run) => changeSub(run, { userId: req.user.id, target, days: 0, byId: req.user.id, note: "O'zi bekor qildi" }));
  res.json({ user: meView(await one('SELECT * FROM users WHERE id=$1', [req.user.id])) });
});

export default r;
