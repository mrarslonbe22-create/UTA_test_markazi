import { config, telegramRequired } from './config.js';
import { q, one, settings, rawSetting, setSetting } from './db.js';
import { HttpError, sha, sign, token, fileUrl, hashPassword } from './util.js';
import { missingChannels } from './telegram.js';

const SESSION_DAYS = 180;
const MAX_DEVICES = 3; // Bitta obunani ko'pchilik bo'lib ishlatmasligi uchun

export const active = (d) => !!d && new Date(d) > new Date();
export const isOwner = (u) => u.role === 'owner';
export const isTeacher = (u) => u.role === 'teacher' && (!u.teacher_until || active(u.teacher_until));
export const isStaff = (u) => isOwner(u) || isTeacher(u);
export const hasPremium = (u) => isStaff(u) || active(u.student_until);
export const can = (u, perm) => isOwner(u) || (isTeacher(u) && !!u.perms?.[perm]);

export const meView = (u) => ({
  id: u.id, nick: u.nick, full_name: u.full_name, role: u.role, avatar: fileUrl(u.avatar_id),
  telegram: !!u.telegram_id, tg_username: u.tg_username,
  premium: hasPremium(u), staff: isStaff(u), student_until: active(u.student_until) ? u.student_until : null,
  teacher_until: u.role === 'teacher' ? u.teacher_until : null, teacher_active: isTeacher(u),
  credits: u.credits, perms: isOwner(u) ? { manual: true, ai: true, paid: true, materials: true } : isTeacher(u) ? u.perms : {},
  created_at: u.created_at
});

export async function openSession(userId, tgId) {
  const t = token();
  await q('INSERT INTO sessions(token_hash,user_id,tg_id) VALUES($1,$2,$3)', [sha(t), userId, tgId || null]);
  await q(`DELETE FROM sessions WHERE user_id=$1 AND token_hash NOT IN
    (SELECT token_hash FROM sessions WHERE user_id=$1 ORDER BY last_used DESC, created_at DESC LIMIT ${MAX_DEVICES})`, [userId]);
  await q('UPDATE users SET remember=true, last_seen=now() WHERE id=$1', [userId]);
  return t;
}

// Har so'rovda foydalanuvchi bazadan olinadi: bloklash yoki obunani bekor qilish darhol kuchga kiradi
export async function loadUser(req) {
  const m = /^Bearer ([\w-]{20,100})$/.exec(req.get('authorization') || '');
  if (!m) return null;
  const u = await one(`SELECT u.*, s.token_hash, s.tg_id AS session_tg, s.last_used FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=$1 AND s.last_used > now() - interval '${SESSION_DAYS} days'`, [sha(m[1])]);
  if (!u) return null;
  if (Date.now() - new Date(u.last_used) > 600_000) {
    await q('UPDATE sessions SET last_used=now() WHERE token_hash=$1', [u.token_hash]);
    await q('UPDATE users SET last_seen=now() WHERE id=$1', [u.id]);
  }
  return u;
}

export async function requireAuth(req, res, next) {
  const u = await loadUser(req);
  if (!u) throw new HttpError(401, 'Avval tizimga kiring');
  if (u.blocked) throw new HttpError(403, 'Akkauntingiz bloklangan. Adminga yozing.');
  req.user = u;
  next();
}

export async function requireMember(req, res, next) {
  const u = req.user;
  if (!isOwner(u) && telegramRequired()) {
    const missing = await missingChannels(u.session_tg || u.telegram_id);
    if (missing.length) throw new HttpError(428, "Avval kanallarga qo'shiling", { channels: missing });
  }
  next();
}
export const requireOwner = (req, res, next) => {
  if (!isOwner(req.user)) throw new HttpError(403, 'Bu bo\'lim faqat bosh admin uchun');
  next();
};
export const requireStaff = (req, res, next) => {
  if (req.user.role === 'teacher' && !isTeacher(req.user)) throw new HttpError(402, "O'qituvchi obunangiz tugagan. Uzaytirish uchun adminga yozing.");
  if (!isStaff(req.user)) throw new HttpError(403, "Bu bo'lim o'qituvchilar uchun");
  next();
};

/* ---------- Obunani o'zgartirish: bitta joydan, tarixi bilan ---------- */
export async function changeSub(run, { userId, target, days, byId, note = '' }) {
  const perms = (await settings()).teacher_perms;
  const col = target === 'teacher' ? 'teacher_until' : 'student_until';
  if (days > 0) {
    // Faol obunaga qo'shiladi, tugaganiga bugundan boshlab beriladi
    await run(`UPDATE users SET ${col}=GREATEST(COALESCE(${col}, now()), now()) + make_interval(days => $2::int), reminded=''
      ${target === 'teacher' ? ", perms=CASE WHEN role='student' THEN $3::jsonb ELSE perms END, role=CASE WHEN role='student' THEN 'teacher' ELSE role END" : ''} WHERE id=$1`,
    target === 'teacher' ? [userId, days, JSON.stringify(perms)] : [userId, days]);
  } else {
    await run(`UPDATE users SET ${col}=now(), reminded='' WHERE id=$1`, [userId]);
  }
  await run('INSERT INTO sub_log(user_id,by_id,target,action,amount,note) VALUES($1,$2,$3,$4,$5,$6)',
    [userId, byId || null, target, days > 0 ? 'extend' : 'cancel', Math.max(days, 0), note]);
}

/* ---------- Bosh admin akkaunti ---------- */
export async function ensureOwner() {
  const exists = await one("SELECT id, telegram_id FROM users WHERE role='owner'");
  const mark = config.ownerPassword && sign('owner-password:' + config.ownerPassword), seen = await rawSetting('_owner_password');
  if (exists) {
    if (!mark || seen === mark) return;
    // ADMIN_PASSWORD hostingda almashtirilsa, admin paroli ham yangilanadi. Almashtirilmagan bo'lsa, ilovada qo'yilgan parolga tegilmaydi.
    if (seen || !exists.telegram_id) {
      await q('UPDATE users SET password_hash=$2 WHERE id=$1', [exists.id, await hashPassword(config.ownerPassword)]);
      await q('DELETE FROM sessions WHERE user_id=$1', [exists.id]);
      console.log("Bosh admin paroli ADMIN_PASSWORD bo'yicha yangilandi");
    }
    return setSetting('_owner_password', mark);
  }
  if (!config.ownerPassword) {
    if (config.production) throw new Error('ADMIN_PASSWORD sozlanmagan. Bosh admin paroli hosting sozlamasida berilishi kerak.');
    console.warn('ADMIN_PASSWORD berilmagan, bosh admin yaratilmadi (.env faylini to\'ldiring).');
    return;
  }
  const hash = await hashPassword(config.ownerPassword);
  await q(`INSERT INTO users(nick,nick_key,full_name,password_hash,role) VALUES($1,$2,'Bosh admin',$3,'owner')
    ON CONFLICT(nick_key) DO UPDATE SET role='owner', password_hash=excluded.password_hash`,
  [config.ownerNick, config.ownerNick.toLowerCase(), hash]);
  await setSetting('_owner_password', mark);
  console.log(`Bosh admin yaratildi: ${config.ownerNick}`);
}
