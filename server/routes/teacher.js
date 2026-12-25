import express, { Router } from 'express';
import { q, one, tx, J, settings } from '../db.js';
import { HttpError, bad, clean, id, int, oneOf, fileUrl, limit, encrypt } from '../util.js';
import { can, isOwner, requireStaff } from '../auth.js';
import { notify, esc } from '../telegram.js';
import { isRight } from './tests.js';
import { PROVIDERS, listModels, addSource, startJob } from '../ai.js';

const r = Router();
r.use('/teacher', requireStaff);

const ownTest = async (req) => {
  const t = await one('SELECT * FROM tests WHERE id=$1', [id(req.params.id)]);
  if (!t || t.status === 'archived') throw new HttpError(404, 'Test topilmadi');
  if (t.author_id !== req.user.id && !isOwner(req.user)) throw new HttpError(403, "Bu test boshqa o'qituvchiniki");
  return t;
};

r.get('/teacher/tests', async (req, res) => {
  const all = isOwner(req.user) && req.query.all === '1';
  const rows = await q(`SELECT t.id, t.title, t.status, t.is_paid, t.updated_at, t.author_id, s.name AS subject, s.glyph, u.nick AS author,
      (SELECT count(*)::int FROM questions x WHERE x.test_id=t.id AND NOT x.removed) AS questions,
      (SELECT count(*)::int FROM attempts a WHERE a.test_id=t.id AND a.finished_at IS NOT NULL) AS plays,
      (SELECT count(*)::int FROM reports p JOIN questions x ON x.id=p.question_id WHERE x.test_id=t.id AND NOT p.done) AS reports
    FROM tests t JOIN subjects s ON s.id=t.subject_id JOIN users u ON u.id=t.author_id
    WHERE t.status<>'archived' ${all ? '' : 'AND t.author_id=$1'} ORDER BY (t.status='pending') DESC, t.updated_at DESC LIMIT 300`, all ? [] : [req.user.id]);
  res.json({ tests: rows });
});

r.get('/teacher/tests/:id', async (req, res) => {
  const t = await ownTest(req);
  const qs = await q('SELECT * FROM questions WHERE test_id=$1 AND NOT removed ORDER BY pos, id', [t.id]);
  res.json({ test: t, questions: qs.map((x) => ({ id: x.id, kind: x.kind, text: x.text, image_id: x.image_id, image: fileUrl(x.image_id), options: x.options, correct: x.correct, answers: x.answers,
    explanation: x.explanation, explanation_image_id: x.explanation_image_id, explanation_image: fileUrl(x.explanation_image_id) })) });
});

async function readTest(req) {
  const b = req.body || {}, u = req.user, s = await settings();
  const title = clean(b.title, 120);
  if (title.length < 3) throw bad('Test nomini yozing (kamida 3 ta belgi)');
  const subject = await one('SELECT id FROM subjects WHERE id=$1', [Number(b.subject_id) || 0]);
  if (!subject) throw bad('Fanni tanlang');
  if (b.is_paid && !can(u, 'paid')) throw new HttpError(403, "Pullik test qo'yishga ruxsatingiz yo'q");
  const publish = !!b.publish;
  const list = Array.isArray(b.questions) ? b.questions : [];
  if (list.length > 200) throw bad("Bitta testda 200 tadan ko'p savol bo'lmasin");
  if (publish && !list.length) throw bad("Kamida bitta savol qo'shing");
  const files = [...new Set(list.flatMap((x) => [Number(x.image_id) || 0, Number(x.explanation_image_id) || 0]).filter(Boolean))];
  const known = new Set((await q("SELECT id FROM files WHERE id = ANY($1::int[]) AND mime LIKE 'image/%'", [files])).map((f) => f.id));
  const questions = list.map((x, i) => {
    const n = `${i + 1}-savol`;
    const image_id = known.has(Number(x.image_id)) ? Number(x.image_id) : null;
    const v = { id: Number(x.id) || 0, kind: x.kind === 'open' ? 'open' : 'choice', text: clean(x.text, 4000), image_id, options: [], correct: 0, answers: [],
      explanation: clean(x.explanation, 4000), explanation_image_id: known.has(Number(x.explanation_image_id)) ? Number(x.explanation_image_id) : null };
    if (!v.text && !image_id && publish) throw bad(`${n}: matn yozing yoki rasm qo'ying`);
    if (v.kind === 'choice') {
      v.options = (Array.isArray(x.options) ? x.options : []).slice(0, 8).map((o) => clean(o, 1000));
      v.correct = int(x.correct, -1, 7, -1);
      if (publish) {
        if (v.options.length < 2) throw bad(`${n}: kamida 2 ta variant kerak`);
        if (v.options.some((o) => !o)) throw bad(`${n}: bo'sh variant bor`);
        if (new Set(v.options).size !== v.options.length) throw bad(`${n}: bir xil variantlar bor`);
        if (v.correct < 0 || v.correct >= v.options.length) throw bad(`${n}: to'g'ri javobni belgilang`);
      }
    } else {
      v.answers = (Array.isArray(x.answers) ? x.answers : []).map((o) => clean(o, 200)).filter(Boolean).slice(0, 10);
      if (publish && !v.answers.length) throw bad(`${n}: to'g'ri javobni yozing`);
    }
    return v;
  });
  const status = !publish ? 'draft' : s.moderation && !isOwner(u) ? 'pending' : 'published';
  return { title, subject_id: subject.id, note: clean(b.note, 1000), level: oneOf(b.level, ['easy', 'medium', 'hard'], 'medium'), is_paid: !!b.is_paid,
    time_limit: int(b.time_limit, 0, 600, 0), feedback: oneOf(b.feedback, ['each', 'end', 'none'], 'end'), attempts_limit: b.attempts_limit ? 1 : 0, shuffle: b.shuffle !== false, status, questions };
}

// Matndagi xatoni tuzatish mumkin, lekin variantlar joyi almashgan bo'lsa bu boshqa savol
const moved = (a, b) => J(a) !== J(b) && a.some((x, i) => x !== b[i] && b.includes(x));
async function saveQuestions(run, testId, list) {
  const old = new Map((await run('SELECT * FROM questions WHERE test_id=$1 AND NOT removed', [testId])).map((x) => [x.id, x]));
  const used = new Set((await run(`SELECT DISTINCT (p->>'q')::int AS q FROM attempts a, jsonb_array_elements(a.plan) p WHERE a.test_id=$1`, [testId])).map((x) => x.q));
  let pos = 0;
  for (const x of list) {
    pos++;
    const o = old.get(x.id);
    const vals = [testId, pos, x.kind, x.text, x.image_id, J(x.options), x.correct, J(x.answers), x.explanation, x.explanation_image_id];
    // Yechilgan savolning variantlari o'zgarsa, eski natijalar buzilmasligi uchun yangi nusxa ochiladi
    const keep = o && (!used.has(o.id) || (o.kind === x.kind && o.options.length === x.options.length && o.correct === x.correct && !moved(o.options, x.options)));
    if (keep) {
      old.delete(x.id);
      await run('UPDATE questions SET pos=$2,kind=$3,text=$4,image_id=$5,options=$6,correct=$7,answers=$8,explanation=$9,explanation_image_id=$10 WHERE id=$11 AND test_id=$1', [...vals, o.id]);
    } else {
      await run('INSERT INTO questions(test_id,pos,kind,text,image_id,options,correct,answers,explanation,explanation_image_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', vals);
    }
  }
  for (const o of old.keys()) await run(used.has(o) ? 'UPDATE questions SET removed=true WHERE id=$1' : 'DELETE FROM questions WHERE id=$1', [o]);
}
async function askOwner(t, user) {
  if (t.status !== 'pending') return;
  const owner = await one("SELECT telegram_id FROM users WHERE role='owner'");
  notify(owner?.telegram_id, `Tasdiqlash kerak: <b>${esc(t.title)}</b>\nMuallif: ${esc(user.full_name)} (${esc(user.nick)})\n\nIlova → Boshqaruv → Testlar`);
}

r.post('/teacher/tests', async (req, res) => {
  if (!can(req.user, 'manual') && !can(req.user, 'ai')) throw new HttpError(403, "Test tuzishga ruxsatingiz yo'q");
  const v = await readTest(req);
  const t = await tx(async (run, first) => {
    const row = await first(`INSERT INTO tests(subject_id,author_id,title,note,level,is_paid,time_limit,feedback,attempts_limit,shuffle,status)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`, [v.subject_id, req.user.id, v.title, v.note, v.level, v.is_paid, v.time_limit, v.feedback, v.attempts_limit, v.shuffle, v.status]);
    await saveQuestions(run, row.id, v.questions);
    return row;
  });
  askOwner(t, req.user);
  res.status(201).json({ id: t.id, status: t.status });
});
r.put('/teacher/tests/:id', async (req, res) => {
  const old = await ownTest(req), v = await readTest(req);
  const t = await tx(async (run, first) => {
    await first('SELECT id FROM tests WHERE id=$1 FOR UPDATE', [old.id]);
    const row = await first(`UPDATE tests SET subject_id=$2,title=$3,note=$4,level=$5,is_paid=$6,time_limit=$7,feedback=$8,attempts_limit=$9,shuffle=$10,status=$11,updated_at=now() WHERE id=$1 RETURNING *`,
      [old.id, v.subject_id, v.title, v.note, v.level, v.is_paid, v.time_limit, v.feedback, v.attempts_limit, v.shuffle, v.status]);
    await saveQuestions(run, old.id, v.questions);
    return row;
  });
  if (old.status !== 'pending') askOwner(t, req.user);
  res.json({ id: t.id, status: t.status });
});
// O'chirilgan test yashiriladi, natija va reyting saqlanib qoladi
r.delete('/teacher/tests/:id', async (req, res) => {
  const t = await ownTest(req);
  await q("UPDATE tests SET status='archived', updated_at=now() WHERE id=$1", [t.id]);
  res.json({ ok: true });
});

r.get('/teacher/tests/:id/results', async (req, res) => {
  const t = await ownTest(req);
  const people = await q(`SELECT a.id, u.nick, u.full_name, u.avatar_id, a.percent, a.correct, a.total, a.seconds, a.finished_at FROM attempts a JOIN users u ON u.id=a.user_id
    WHERE a.test_id=$1 AND a.finished_at IS NOT NULL ORDER BY a.finished_at DESC LIMIT 300`, [t.id]);
  const qs = await q('SELECT id, kind, text, image_id, correct, answers, options FROM questions WHERE test_id=$1 AND NOT removed ORDER BY pos, id', [t.id]);
  const full = new Map(qs.map((x) => [x.id, x])), by = new Map(qs.map((x) => [x.id, { tried: 0, right: 0 }]));
  for (const a of await q('SELECT plan, answers FROM attempts WHERE test_id=$1 AND finished_at IS NOT NULL ORDER BY id DESC LIMIT 1000', [t.id])) {
    for (const p of a.plan) { const c = by.get(p.q); if (c) { c.tried++; if (isRight(full.get(p.q), a.answers[p.q])) c.right++; } }
  }
  const reports = await q(`SELECT p.id, p.text, p.created_at, u.nick, x.text AS question, x.pos FROM reports p JOIN questions x ON x.id=p.question_id JOIN users u ON u.id=p.user_id
    WHERE x.test_id=$1 AND NOT p.done ORDER BY p.id DESC LIMIT 50`, [t.id]);
  res.json({ test: t, people: people.map(({ avatar_id, ...x }) => ({ ...x, avatar: fileUrl(avatar_id) })),
    questions: qs.map((x, i) => ({ n: i + 1, text: x.text, kind: x.kind, image: !!x.image_id, ...by.get(x.id) })), reports });
});
r.post('/teacher/reports/:id/done', async (req, res) => {
  const p = await one('SELECT p.id, t.author_id FROM reports p JOIN questions x ON x.id=p.question_id JOIN tests t ON t.id=x.test_id WHERE p.id=$1', [id(req.params.id)]);
  if (!p || (p.author_id !== req.user.id && !isOwner(req.user))) throw new HttpError(404, 'Topilmadi');
  await q('UPDATE reports SET done=true WHERE id=$1', [p.id]);
  res.json({ ok: true });
});

/* ---------- Shaxsiy AI kalitlari: har kimniki alohida va shifrlangan ---------- */
const needAi = (req, res, next) => { if (!can(req.user, 'ai')) throw new HttpError(403, "AI bilan test tuzishga ruxsatingiz yo'q"); next(); };
r.use('/teacher/ai', needAi);
const keyView = (k) => ({ provider: k.provider, tail: k.tail, model: k.model, models: k.models });
r.get('/teacher/ai/keys', async (req, res) => {
  const rows = await q('SELECT * FROM ai_keys WHERE user_id=$1 ORDER BY id', [req.user.id]);
  res.json({ keys: rows.map(keyView), providers: Object.entries(PROVIDERS).map(([k, p]) => ({ id: k, name: p.name, link: p.link, hint: p.hint, sees: p.images })) });
});
r.put('/teacher/ai/keys/:provider', async (req, res) => {
  const p = PROVIDERS[req.params.provider];
  if (!p) throw bad('Bunday AI xizmati yo\'q');
  limit(`aikey:${req.user.id}`, 30, 3_600_000);
  const key = clean(req.body.key, 400);
  if (!/^[\x21-\x7e]{10,400}$/.test(key)) throw bad("Kalit noto'g'ri ko'rinishda. Uni to'liq nusxalang.");
  const models = await listModels(req.params.provider, key); // Kalit ishlashini shu yerda bilamiz
  const model = p.pick(models);
  await q(`INSERT INTO ai_keys(user_id,provider,key_enc,tail,model,models) VALUES($1,$2,$3,$4,$5,$6)
    ON CONFLICT(user_id,provider) DO UPDATE SET key_enc=excluded.key_enc, tail=excluded.tail, model=excluded.model, models=excluded.models`,
  [req.user.id, req.params.provider, encrypt(key), key.slice(-4), model, J(models.slice(0, 200))]);
  res.json({ key: keyView(await one('SELECT * FROM ai_keys WHERE user_id=$1 AND provider=$2', [req.user.id, req.params.provider])) });
});
r.patch('/teacher/ai/keys/:provider', async (req, res) => {
  const k = await one('SELECT * FROM ai_keys WHERE user_id=$1 AND provider=$2', [req.user.id, req.params.provider]);
  if (!k || !k.models.includes(req.body.model)) throw bad('Model topilmadi');
  await q('UPDATE ai_keys SET model=$2 WHERE id=$1', [k.id, req.body.model]);
  res.json({ ok: true });
});
r.delete('/teacher/ai/keys/:provider', async (req, res) => {
  await q('DELETE FROM ai_keys WHERE user_id=$1 AND provider=$2', [req.user.id, req.params.provider]);
  res.json({ ok: true });
});
r.post('/teacher/ai/source', express.raw({ type: () => true, limit: '26mb' }), async (req, res) => {
  limit(`aisrc:${req.user.id}`, 100, 3_600_000);
  res.status(201).json(await addSource(req.user.id, clean(req.query.name, 150), req.body));
});
r.post('/teacher/ai/jobs', async (req, res) => {
  limit(`aijob:${req.user.id}`, 40, 3_600_000);
  res.status(202).json({ job: await startJob(req.user, req.body || {}) });
});
r.get('/teacher/ai/jobs/:id', async (req, res) => {
  const j = await one('SELECT * FROM ai_jobs WHERE id=$1 AND user_id=$2', [id(req.params.id), req.user.id]);
  if (!j) throw new HttpError(404, 'Topilmadi');
  const result = j.result && { ...j.result, questions: j.result.questions.map((x) => ({ ...x, image: fileUrl(x.image_id) })) };
  res.json({ status: j.status, step: j.step, error: j.error, result });
});
export default r;
