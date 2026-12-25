import { Router } from 'express';
import { q, one, tx, J } from '../db.js';
import { HttpError, bad, clean, id, shuffle, fileUrl, limit, oneOf } from '../util.js';
import { hasPremium, isOwner } from '../auth.js';
import { notify, esc } from '../telegram.js';

const r = Router();
const GRACE = 15_000; // Internet sekinligi uchun qo'shimcha soniyalar

/* ---------- Fanlar ---------- */
r.get('/subjects', async (req, res) => {
  const rows = await q(`SELECT s.id, s.slug, s.name, s.glyph,
      (SELECT count(*)::int FROM tests t WHERE t.subject_id=s.id AND t.status='published') AS tests,
      (SELECT count(*)::int FROM materials m WHERE m.subject_id=s.id AND m.kind='video') AS videos,
      (SELECT count(*)::int FROM materials m WHERE m.subject_id=s.id AND m.kind<>'video') AS books,
      me.done, me.avg
    FROM subjects s LEFT JOIN (
      SELECT t.subject_id, count(DISTINCT a.test_id)::int AS done, round(avg(a.percent))::int AS avg
      FROM attempts a JOIN tests t ON t.id=a.test_id WHERE a.user_id=$1 AND a.finished_at IS NOT NULL GROUP BY 1
    ) me ON me.subject_id=s.id ORDER BY s.sort, s.id`, [req.user.id]);
  const open = await one(`SELECT a.id, t.title, a.deadline FROM attempts a JOIN tests t ON t.id=a.test_id
    WHERE a.user_id=$1 AND a.finished_at IS NULL AND (a.deadline IS NULL OR a.deadline > now()) ORDER BY a.id DESC LIMIT 1`, [req.user.id]);
  res.json({ subjects: rows.map((s) => ({ ...s, done: s.done || 0 })), open });
});

/* ---------- Testlar ro'yxati ---------- */
const LIST = `SELECT t.id, t.title, t.note, t.level, t.is_paid, t.time_limit, t.feedback, t.attempts_limit, t.shuffle, t.status, t.author_id, t.created_at,
    s.id AS subject_id, s.name AS subject, s.slug, u.nick AS author, u.full_name AS author_name,
    (SELECT count(*)::int FROM questions x WHERE x.test_id=t.id AND NOT x.removed) AS questions,
    (SELECT count(*)::int FROM attempts a WHERE a.test_id=t.id AND a.finished_at IS NOT NULL) AS plays,
    mine.best, mine.n::int AS my_attempts
  FROM tests t JOIN subjects s ON s.id=t.subject_id JOIN users u ON u.id=t.author_id
  LEFT JOIN LATERAL (SELECT max(percent)::int AS best, count(*) AS n FROM attempts a WHERE a.test_id=t.id AND a.user_id=$1 AND a.finished_at IS NOT NULL) mine ON true`;

r.get('/tests', async (req, res) => {
  const p = [req.user.id], w = ["t.status='published'"];
  if (req.query.subject) { p.push(id(req.query.subject)); w.push(`t.subject_id=$${p.length}`); }
  if (req.query.type === 'free') w.push('NOT t.is_paid');
  if (req.query.type === 'paid') w.push('t.is_paid');
  if (req.query.type === 'new') w.push('mine.n=0');
  const s = clean(req.query.q, 60);
  if (s) { p.push(`%${s.replace(/[\\%_]/g, '\\$&')}%`); w.push(`(t.title ILIKE $${p.length} OR t.note ILIKE $${p.length})`); }
  const page = Math.min(Math.max(Number(req.query.page) || 0, 0), 500);
  const rows = await q(`${LIST} WHERE ${w.join(' AND ')} ORDER BY t.created_at DESC, t.id DESC LIMIT 31 OFFSET ${Math.trunc(page) * 30}`, p);
  res.json({ tests: rows.slice(0, 30), more: rows.length > 30 });
});

const full = async (tid, user) => {
  const t = await one(`${LIST} WHERE t.id=$2`, [user.id, tid]);
  const mine = t && (t.author_id === user.id || isOwner(user));
  if (!t || (t.status !== 'published' && !mine)) throw new HttpError(404, "Bu test topilmadi yoki yopilgan");
  return { ...t, mine };
};
// Testga kirish yo'li: bepul, obuna, bir martalik yoki yopiq
const accessOf = (t, u) => (!t.is_paid ? 'free' : t.mine || hasPremium(u) ? 'sub' : u.credits > 0 ? 'credit' : null);

r.get('/tests/:id', async (req, res) => {
  const t = await full(id(req.params.id), req.user);
  const top = await q(`SELECT * FROM (SELECT DISTINCT ON (a.user_id) u.id, u.nick, u.full_name, u.avatar_id, a.percent, a.correct, a.total, a.seconds
      FROM attempts a JOIN users u ON u.id=a.user_id WHERE a.test_id=$1 AND a.ranked AND NOT u.blocked ORDER BY a.user_id, a.id) x
    ORDER BY percent DESC, seconds LIMIT 10`, [t.id]);
  const attempts = await q('SELECT id, percent, correct, total, seconds, finished_at FROM attempts WHERE test_id=$1 AND user_id=$2 AND finished_at IS NOT NULL ORDER BY id DESC LIMIT 10', [t.id, req.user.id]);
  const open = await one('SELECT id FROM attempts WHERE test_id=$1 AND user_id=$2 AND finished_at IS NULL AND (deadline IS NULL OR deadline > now())', [t.id, req.user.id]);
  res.json({ test: { ...t, access: accessOf(t, req.user) }, top: top.map(({ avatar_id, ...x }) => ({ ...x, avatar: fileUrl(avatar_id) })), attempts, open: open?.id || null });
});

/* ---------- Test yechish ---------- */
r.post('/tests/:id/start', async (req, res) => {
  const u = req.user, t = await full(id(req.params.id), u);
  limit(`start:${u.id}`, 60, 3_600_000);
  const old = await one('SELECT * FROM attempts WHERE test_id=$1 AND user_id=$2 AND finished_at IS NULL', [t.id, u.id]);
  if (old) {
    if (!old.deadline || new Date(old.deadline) > new Date()) return res.json({ attempt: old.id });
    await finish(old);
  }
  const done = await one('SELECT count(*)::int AS n FROM attempts WHERE test_id=$1 AND user_id=$2 AND finished_at IS NOT NULL', [t.id, u.id]);
  if (!t.mine && t.attempts_limit && done.n >= t.attempts_limit) throw new HttpError(409, 'Bu testni faqat bir marta yechish mumkin edi');
  const access = accessOf(t, u);
  if (!access) throw new HttpError(402, 'Bu test pullik. Obuna oling yoki promokod kiriting.');
  if (access === 'credit' && !req.body?.use_credit) throw new HttpError(409, 'Bir martalik ruxsatni ishlatishni tasdiqlang');
  const qs = await q('SELECT id, kind, options FROM questions WHERE test_id=$1 AND NOT removed ORDER BY pos, id', [t.id]);
  if (!qs.length) throw new HttpError(409, "Bu testda hali savol yo'q");
  const order = t.shuffle ? shuffle(qs) : qs;
  const plan = order.map((x) => ({ q: x.id, o: x.kind === 'choice' ? (t.shuffle ? shuffle(x.options.map((_, i) => i)) : x.options.map((_, i) => i)) : [] }));
  try {
    const a = await tx(async (run, first) => {
      if (access === 'credit' && !(await first('UPDATE users SET credits=credits-1 WHERE id=$1 AND credits>0 RETURNING id', [u.id]))) throw new HttpError(402, 'Bir martalik ruxsat qolmagan');
      if (access === 'credit') await run("INSERT INTO sub_log(user_id,target,action,amount,note) VALUES($1,'student','use',1,$2)", [u.id, t.title]);
      return first(`INSERT INTO attempts(user_id,test_id,plan,access,total,deadline) VALUES($1,$2,$3,$4,$5,
        CASE WHEN $6::int > 0 THEN now() + make_interval(mins => $6::int) END) RETURNING id`, [u.id, t.id, J(plan), access, plan.length, t.time_limit]);
    });
    res.status(201).json({ attempt: a.id });
  } catch (e) {
    if (e.code !== '23505') throw e; // Tugma ikki marta bosilgan: birinchi urinish ochiq
    res.json({ attempt: (await one('SELECT id FROM attempts WHERE test_id=$1 AND user_id=$2 AND finished_at IS NULL', [t.id, u.id])).id });
  }
});

const norm = (s) => clean(s, 200).toLowerCase().replace(/[‘’ʻʼ`´]/g, "'").replace(/−/g, '-').replace(/(\d),(\d)/g, '$1.$2').replace(/\s+/g, ' ').replace(/\s*([=+\-*/^(){}<>])\s*/g, '$1');
export function isRight(qu, v) {
  if (v === null || v === undefined || v === '') return false;
  if (qu.kind === 'choice') return Number(v) === qu.correct;
  const a = norm(v);
  return qu.answers.some((x) => { const b = norm(x); return a === b || (a !== '' && b !== '' && !Number.isNaN(Number(a)) && Number(a) === Number(b)); });
}

const own = async (aid, user) => {
  const a = await one('SELECT * FROM attempts WHERE id=$1 AND user_id=$2', [id(aid), user.id]);
  if (!a) throw new HttpError(404, 'Urinish topilmadi');
  return a;
};
const over = (a) => a.deadline && Date.now() > new Date(a.deadline).getTime() + GRACE;
const questionsOf = async (a) => new Map((await q('SELECT * FROM questions WHERE id = ANY($1::int[])', [a.plan.map((x) => x.q)])).map((x) => [x.id, x]));

export async function finish(a) {
  const qs = await questionsOf(a);
  const correct = a.plan.filter((p) => { const qu = qs.get(p.q); return qu && isRight(qu, a.answers[p.q]); }).length;
  const total = a.plan.length;
  return tx(async (run, first) => {
    // Reytingga har testning faqat birinchi urinishi kiradi, muallif va admin qatnashmaydi
    const done = await first(`UPDATE attempts a SET finished_at=LEAST(now(), COALESCE(deadline, now())),
        seconds=GREATEST(0, extract(epoch FROM LEAST(now(), COALESCE(deadline, now())) - started_at)::int),
        correct=$2, total=$3, percent=$4,
        ranked = NOT EXISTS (SELECT 1 FROM attempts b WHERE b.user_id=a.user_id AND b.test_id=a.test_id AND b.finished_at IS NOT NULL)
          AND NOT EXISTS (SELECT 1 FROM tests t JOIN users u ON u.id=a.user_id WHERE t.id=a.test_id AND (t.author_id=a.user_id OR u.role='owner'))
      WHERE a.id=$1 AND a.finished_at IS NULL RETURNING *`, [a.id, correct, total, total ? Math.round((correct / total) * 100) : 0]);
    return done || first('SELECT * FROM attempts WHERE id=$1', [a.id]);
  });
}

const reveal = (qu, p) => ({
  correct: qu.kind === 'choice' ? p.o.indexOf(qu.correct) : null, answers: qu.kind === 'open' ? qu.answers : null,
  explanation: qu.explanation, explanation_image: fileUrl(qu.explanation_image_id)
});
const shown = (qu, p, ans) => ({
  id: qu.id, kind: qu.kind, text: qu.text, image: fileUrl(qu.image_id), options: p.o.map((i) => qu.options[i] ?? ''),
  // O'quvchiga variantlar aralashtirilgan tartibda ko'rinadi, bazada asl tartib saqlanadi
  answer: ans === undefined ? null : qu.kind === 'choice' ? p.o.indexOf(Number(ans)) : ans
});

r.get('/attempts/:id', async (req, res) => {
  let a = await own(req.params.id, req.user);
  if (!a.finished_at && over(a)) a = await finish(a);
  const t = await one('SELECT id, title, note, feedback, time_limit FROM tests WHERE id=$1', [a.test_id]);
  if (a.finished_at) return res.json({ finished: true });
  const qs = await questionsOf(a);
  res.json({
    test: t, deadline: a.deadline, now: new Date(),
    questions: a.plan.filter((p) => qs.has(p.q)).map((p) => {
      const qu = qs.get(p.q), ans = a.answers[p.q];
      return { ...shown(qu, p, ans), ...(t.feedback === 'each' && ans !== undefined ? { ...reveal(qu, p), right: isRight(qu, ans) } : {}) };
    })
  });
});

r.post('/attempts/:id/answer', async (req, res) => {
  const a = await own(req.params.id, req.user);
  if (a.finished_at) throw new HttpError(409, 'Test yakunlangan', { finished: true });
  if (over(a)) { await finish(a); throw new HttpError(409, 'Vaqt tugadi', { finished: true }); }
  const p = a.plan.find((x) => x.q === Number(req.body.question));
  const qu = p && (await one('SELECT * FROM questions WHERE id=$1', [p.q]));
  if (!qu) throw bad('Savol topilmadi');
  let v;
  if (qu.kind === 'choice') {
    v = p.o[Number(req.body.answer)];
    if (v === undefined) throw bad('Variantni tanlang');
  } else { v = clean(req.body.answer, 200); if (!v) throw bad('Javobni yozing'); }
  const { feedback } = await one('SELECT feedback FROM tests WHERE id=$1', [a.test_id]);
  const each = feedback === 'each';
  const saved = await one(`UPDATE attempts SET answers = answers || jsonb_build_object($2::text, $3::jsonb)
    WHERE id=$1 AND finished_at IS NULL ${each ? 'AND NOT jsonb_exists(answers, $2::text)' : ''} RETURNING id`, [a.id, String(qu.id), J(v)]);
  if (!saved && each) throw new HttpError(409, 'Bu savolga javob berilgan');
  if (!saved) throw new HttpError(409, 'Test yakunlangan', { finished: true });
  res.json(each ? { ...reveal(qu, p), right: isRight(qu, v) } : { ok: true });
});

r.post('/attempts/:id/finish', async (req, res) => {
  const a = await own(req.params.id, req.user);
  if (!a.finished_at) await finish(a);
  res.json({ ok: true });
});

r.get('/attempts/:id/result', async (req, res) => {
  let a = await own(req.params.id, req.user);
  if (!a.finished_at) { if (!over(a)) throw new HttpError(409, 'Test hali yakunlanmagan'); a = await finish(a); }
  const t = await one(`SELECT t.id, t.title, t.feedback, t.attempts_limit, t.status, t.is_paid, s.name AS subject, s.id AS subject_id FROM tests t JOIN subjects s ON s.id=t.subject_id WHERE t.id=$1`, [a.test_id]);
  const place = await one(`WITH f AS (SELECT DISTINCT ON (user_id) user_id, percent, seconds FROM attempts WHERE test_id=$1 AND finished_at IS NOT NULL ORDER BY user_id, percent DESC, seconds)
    SELECT count(*)::int AS people, 1 + count(*) FILTER (WHERE percent > $2 OR (percent = $2 AND seconds < $3))::int AS place, round(avg(percent))::int AS avg FROM f`, [t.id, a.percent, a.seconds]);
  const prev = await one('SELECT percent FROM attempts WHERE test_id=$1 AND user_id=$2 AND finished_at IS NOT NULL AND id<$3 ORDER BY id DESC LIMIT 1', [t.id, a.user_id, a.id]);
  const qs = t.feedback === 'none' ? null : await questionsOf(a);
  res.json({
    test: t, attempt: { id: a.id, correct: a.correct, total: a.total, percent: a.percent, seconds: a.seconds, finished_at: a.finished_at, ranked: a.ranked, skipped: a.plan.filter((p) => a.answers[p.q] === undefined).length },
    place, previous: prev?.percent ?? null,
    review: qs && a.plan.filter((p) => qs.has(p.q)).map((p) => { const qu = qs.get(p.q), ans = a.answers[p.q]; return { ...shown(qu, p, ans), ...reveal(qu, p), right: isRight(qu, ans) }; })
  });
});

r.post('/questions/:id/report', async (req, res) => {
  limit(`report:${req.user.id}`, 20, 3_600_000);
  const text = clean(req.body.text, 500);
  if (text.length < 3) throw bad('Xatoni qisqacha yozing');
  const qu = await one('SELECT x.id, x.text, t.title, t.author_id FROM questions x JOIN tests t ON t.id=x.test_id WHERE x.id=$1', [id(req.params.id)]);
  if (!qu || !(await one('SELECT 1 FROM attempts WHERE user_id=$1 AND plan @> $2::jsonb', [req.user.id, J([{ q: qu.id }])]))) throw new HttpError(404, 'Savol topilmadi');
  await q('INSERT INTO reports(question_id,user_id,text) VALUES($1,$2,$3)', [qu.id, req.user.id, text]);
  const author = await one('SELECT telegram_id FROM users WHERE id=$1', [qu.author_id]);
  notify(author?.telegram_id, `Savolda xato haqida xabar\nTest: <b>${esc(qu.title)}</b>\nSavol: ${esc(qu.text.slice(0, 200))}\n\n${esc(text)}`);
  res.json({ ok: true });
});

/* ---------- Shaxsiy o'sish ---------- */
r.get('/me/progress', async (req, res) => {
  const uid = req.user.id;
  const history = await q(`SELECT a.id, a.percent, a.correct, a.total, a.seconds, a.finished_at, t.title, t.subject_id, s.name AS subject
    FROM attempts a JOIN tests t ON t.id=a.test_id JOIN subjects s ON s.id=t.subject_id
    WHERE a.user_id=$1 AND a.finished_at IS NOT NULL ORDER BY a.finished_at DESC, a.id DESC LIMIT 200`, [uid]);
  const subjects = await q(`SELECT s.id, s.slug, s.name, count(*)::int AS n, round(avg(a.percent))::int AS avg, sum(a.correct)::int AS correct, sum(a.total)::int AS total
    FROM attempts a JOIN tests t ON t.id=a.test_id JOIN subjects s ON s.id=t.subject_id WHERE a.user_id=$1 AND a.finished_at IS NOT NULL GROUP BY s.id ORDER BY s.sort`, [uid]);
  const days = await q(`SELECT DISTINCT (finished_at AT TIME ZONE 'Asia/Tashkent')::date::text AS d FROM attempts WHERE user_id=$1 AND finished_at > now() - interval '90 days' ORDER BY d DESC`, [uid]);
  const today = (n) => new Date(Date.now() + 5 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10);
  let streak = 0; const set = new Set(days.map((x) => x.d));
  for (let i = set.has(today(0)) ? 0 : 1; set.has(today(i)); i++) streak++;
  const all = await one('SELECT count(*)::int AS n, COALESCE(round(avg(percent)),0)::int AS avg, COALESCE(sum(correct),0)::int AS correct FROM attempts WHERE user_id=$1 AND finished_at IS NOT NULL', [uid]);
  res.json({ history: history.reverse(), subjects, streak, total: all });
});

/* ---------- Reyting ---------- */
r.get('/ranking', async (req, res) => {
  const period = oneOf(req.query.period, ['week', 'month', 'all'], 'all');
  const p = [req.user.id], w = ['a.ranked', 'NOT u.blocked'];
  if (period !== 'all') w.push(`a.finished_at >= date_trunc('${period}', now() AT TIME ZONE 'Asia/Tashkent') AT TIME ZONE 'Asia/Tashkent'`);
  if (req.query.subject) { p.push(id(req.query.subject)); w.push(`t.subject_id=$${p.length}`); }
  const rows = await q(`WITH s AS (
      SELECT a.user_id, sum(a.correct)::int AS points, count(*)::int AS tests, round(avg(a.percent))::int AS avg
      FROM attempts a JOIN tests t ON t.id=a.test_id JOIN users u ON u.id=a.user_id WHERE ${w.join(' AND ')} GROUP BY a.user_id HAVING sum(a.correct) > 0
    ), r AS (SELECT *, (rank() OVER (ORDER BY points DESC, avg DESC))::int AS place, (count(*) OVER ())::int AS people FROM s)
    SELECT r.*, u.nick, u.full_name, u.avatar_id, u.role FROM r JOIN users u ON u.id=r.user_id WHERE place <= 100 OR user_id=$1 ORDER BY place, user_id LIMIT 130`, p);
  const view = rows.map(({ avatar_id, ...x }) => ({ ...x, avatar: fileUrl(avatar_id), me: x.user_id === req.user.id }));
  res.json({ top: view.filter((x) => x.place <= 100), me: view.find((x) => x.me) || null, people: rows[0]?.people || 0 });
});

export default r;
