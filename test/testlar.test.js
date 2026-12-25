import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { api, student, owner, db, shutdown, PNG, calls } from './lib/helper.js';
after(shutdown);
const t = await owner();
const mk = (over = {}) => ({ title: 'Sinov testi', subject_id: 1, publish: true, feedback: 'end', questions: [
  { kind: 'choice', text: '2+2?', options: ['3', '4', '5'], correct: 1, explanation: 'Ikki qo\'shuv ikki' },
  { kind: 'choice', text: '3+3?', options: ['6', '7'], correct: 0 },
  { kind: 'open', text: 'Pi (2 xona)', answers: ['3,14'] }], ...over });
const create = async (o, token = t) => { const r = await api('POST', '/teacher/tests', { token, body: mk(o) }); assert.equal(r.status, 201, JSON.stringify(r)); return r.id; };
const run = async (token, id, wrong = 0, body) => {
  const s = await api('POST', `/tests/${id}/start`, { token, body });
  if (!s.attempt) return s;
  const a = await api('GET', `/attempts/${s.attempt}`, { token });
  for (const q of a.questions) {
    const right = { '2+2?': '4', '3+3?': '6' }[q.text];
    const answer = q.kind === 'open' ? (wrong-- > 0 ? '9' : ' 3.140 ') : wrong-- > 0 ? q.options.findIndex((x) => x !== right) : q.options.indexOf(right);
    await api('POST', `/attempts/${s.attempt}/answer`, { token, body: { question: q.id, answer } });
  }
  await api('POST', `/attempts/${s.attempt}/finish`, { token });
  return { id: s.attempt, view: a, ...(await api('GET', `/attempts/${s.attempt}/result`, { token })) };
};

test("javob oldindan ko'rinmaydi, natija va tahlil to'g'ri", async () => {
  const id = await create(), s = await student('yechuvchi'), r = await run(s.token, id, 1);
  assert.ok(!JSON.stringify(r.view).match(/correct|explanation|3,14/), "to'g'ri javob yechish paytida yuborilmaydi");
  assert.equal(r.attempt.correct, 2); assert.equal(r.attempt.percent, 67); assert.equal(r.review.length, 3);
  for (const q of r.review) if (q.kind === 'choice') assert.equal(q.options[q.correct], { '2+2?': '4', '3+3?': '6' }[q.text]);
  const other = await student('begona');
  assert.equal((await api('GET', `/attempts/${r.id}/result`, { token: other.token })).status, 404);
});
test("har savoldan keyin tahlil: javob bir marta beriladi", async () => {
  const id = await create({ feedback: 'each' }), s = await student('har_savol');
  const { attempt } = await api('POST', `/tests/${id}/start`, { token: s.token });
  const { questions } = await api('GET', `/attempts/${attempt}`, { token: s.token });
  const q = questions.find((x) => x.text === '2+2?');
  const a = await api('POST', `/attempts/${attempt}/answer`, { token: s.token, body: { question: q.id, answer: q.options.indexOf('5') } });
  assert.equal(a.right, false); assert.equal(q.options[a.correct], '4'); assert.match(a.explanation, /Ikki/);
  assert.equal((await api('POST', `/attempts/${attempt}/answer`, { token: s.token, body: { question: q.id, answer: a.correct } })).status, 409);
  const again = await api('GET', `/attempts/${attempt}`, { token: s.token });
  assert.equal(again.questions.filter((x) => x.explanation !== undefined).length, 1, 'davom ettirganda faqat javob berilgani ochiq');
});
test('vaqt tugasa server yakunlaydi', async () => {
  const id = await create({ time_limit: 1 }), s = await student('kechikkan');
  const { attempt } = await api('POST', `/tests/${id}/start`, { token: s.token });
  const { questions } = await api('GET', `/attempts/${attempt}`, { token: s.token });
  await db.q("UPDATE attempts SET started_at=now()-interval '5 minutes', deadline=now()-interval '4 minutes' WHERE id=$1", [attempt]);
  const r = await api('POST', `/attempts/${attempt}/answer`, { token: s.token, body: { question: questions[0].id, answer: '0' } });
  assert.equal(r.status, 409); assert.equal(r.finished, true);
  const res = await api('GET', `/attempts/${attempt}/result`, { token: s.token });
  assert.equal(res.attempt.seconds, 60); assert.equal(res.attempt.skipped, 3);
});
test('bir marta yechiladigan test va ikki marta bosish', async () => {
  const id = await create({ attempts_limit: 1 }), s = await student('birmarta');
  const two = await Promise.all([1, 2].map(() => api('POST', `/tests/${id}/start`, { token: s.token })));
  assert.equal(two[0].attempt, two[1].attempt);
  await run(s.token, id);
  assert.equal((await api('POST', `/tests/${id}/start`, { token: s.token })).status, 409);
});
test('pullik test: yopiq, bir martalik va oylik', async () => {
  const id = await create({ is_paid: true, title: 'Pullik sinov' }), s = await student('xaridor');
  assert.equal((await run(s.token, id)).status, 402);
  const once = (await api('POST', '/admin/promos', { token: t, body: { kind: 'once', credits: 1, count: 1 } })).promos[0].code;
  assert.equal((await api('POST', '/promo', { token: s.token, body: { code: once.toLowerCase().replaceAll('-', ' ') } })).user.credits, 1);
  assert.equal((await api('POST', '/promo', { token: s.token, body: { code: once } })).status, 400);
  assert.equal((await run(s.token, id)).status, 409, 'tasdiqsiz ruxsat sarflanmaydi');
  assert.equal((await run(s.token, id, 0, { use_credit: true })).attempt.percent, 100);
  assert.equal((await run(s.token, id, 0, { use_credit: true })).status, 402, 'bir marta ishlaydi');
  const month = (await api('POST', '/admin/promos', { token: t, body: { kind: 'days', days: 30 } })).promos[0];
  const u = (await api('POST', '/promo', { token: s.token, body: { code: month.code } })).user;
  const days = (d) => Math.round((new Date(d) - Date.now()) / 864e5);
  assert.equal(days(u.student_until), 30);
  assert.equal((await run(s.token, id)).attempt.percent, 100);
  const o = await student('kech_qolgan');
  assert.equal((await api('POST', '/promo', { token: o.token, body: { code: month.code } })).status, 400, 'bitta kod bitta odamga');
  const ext = await api('POST', `/admin/users/${s.user.id}/subscription`, { token: t, body: { target: 'student', days: 7 } });
  assert.equal(days(ext.user.student_until), 37, 'admin uzaytiradi');
  await api('POST', `/admin/users/${s.user.id}/subscription`, { token: t, body: { target: 'student', days: 0 } });
  assert.equal((await run(s.token, id)).status, 402, 'bekor qilinsa darhol yopiladi');
});
test("bir promokodni bir vaqtda ko'p odam ishlata olmaydi", async () => {
  const c = (await api('POST', '/admin/promos', { token: t, body: { kind: 'days', days: 5, max_uses: 2 } })).promos[0].code;
  const us = await Promise.all([1, 2, 3, 4, 5].map((i) => student(`poyga_${i}`)));
  const r = await Promise.all(us.map((u) => api('POST', '/promo', { token: u.token, body: { code: c } })));
  assert.equal(r.filter((x) => x.status === 200).length, 2);
});
test("o'qituvchi: ruxsatlar, o'z testlari, obuna tugashi, tasdiqlash", async () => {
  const a = await student('ustoz_a'), b = await student('ustoz_b');
  assert.equal((await api('POST', '/teacher/tests', { token: a.token, body: mk() })).status, 403);
  await api('PUT', '/admin/settings', { token: t, body: { teacher_perms: { manual: true, ai: false, paid: false, materials: true } } });
  const c = (await api('POST', '/admin/promos', { token: t, body: { kind: 'days', target: 'teacher', days: 30 } })).promos[0].code;
  const ua = (await api('POST', '/promo', { token: a.token, body: { code: c } })).user;
  assert.equal(ua.role, 'teacher'); assert.equal(ua.perms.ai, false);
  assert.equal((await api('POST', '/teacher/tests', { token: a.token, body: mk({ is_paid: true }) })).status, 403, "pullik test uchun ruxsat kerak");
  assert.equal((await api('GET', '/teacher/ai/keys', { token: a.token })).status, 403);
  const id = await create({}, a.token);
  await api('PATCH', `/admin/users/${b.user.id}`, { token: t, body: { role: 'teacher' } });
  assert.equal((await api('PUT', `/teacher/tests/${id}`, { token: b.token, body: mk() })).status, 403, "birovning testini o'zgartira olmaydi");
  await api('PUT', '/admin/settings', { token: t, body: { moderation: true } });
  const p = await api('POST', '/teacher/tests', { token: a.token, body: mk({ title: 'Kutmoqda' }) });
  assert.equal(p.status, 201);
  assert.equal((await db.one('SELECT status FROM tests WHERE id=$1', [p.id])).status, 'pending');
  const s = await student('korolmaydi');
  assert.equal((await api('GET', `/tests/${p.id}`, { token: s.token })).status, 404);
  await api('POST', `/admin/tests/${p.id}/review`, { token: t, body: { approve: true } });
  assert.equal((await api('GET', `/tests/${p.id}`, { token: s.token })).status, 200);
  await api('PUT', '/admin/settings', { token: t, body: { moderation: false } });
  await db.q("UPDATE users SET teacher_until=now()-interval '1 day' WHERE id=$1", [a.user.id]);
  assert.equal((await api('GET', '/teacher/tests', { token: a.token })).status, 402);
});
test("testni tahrirlash eski natijani buzmaydi, o'chirish reytingni saqlaydi", async () => {
  const id = await create({ title: 'Tahrir' }), s = await student('tarixchi'), r = await run(s.token, id);
  const cur = await api('GET', `/teacher/tests/${id}`, { token: t });
  const qs = cur.questions; qs[0].text = '2 + 2 = ?'; qs[1].options = ['7', '6']; qs[1].correct = 1; qs.pop();
  assert.equal((await api('PUT', `/teacher/tests/${id}`, { token: t, body: mk({ title: 'Tahrir', questions: qs }) })).status, 200);
  const old = await api('GET', `/attempts/${r.id}/result`, { token: s.token });
  assert.equal(old.review.length, 3); assert.ok(old.review.every((x) => x.right));
  assert.equal((await api('GET', `/teacher/tests/${id}`, { token: t })).questions.length, 2);
  const before = (await api('GET', '/ranking', { token: s.token })).me.points;
  await api('DELETE', `/teacher/tests/${id}`, { token: t });
  assert.equal((await api('GET', '/ranking', { token: s.token })).me.points, before);
  assert.equal((await api('GET', `/attempts/${r.id}/result`, { token: s.token })).status, 200);
});
test("reytingga faqat birinchi urinish kiradi, muallif qatnashmaydi", async () => {
  const id = await create({ title: 'Reyting', subject_id: 5 }), a = await student('reyt_a'), b = await student('reyt_b');
  await run(a.token, id, 2); await run(a.token, id, 0); await run(b.token, id, 1); await run(t, id, 0);
  const r = await api('GET', '/ranking?period=week&subject=5', { token: a.token });
  assert.deepEqual(r.top.map((x) => [x.nick, x.points, x.place]), [['reyt_b', 2, 1], ['reyt_a', 1, 2]]);
  assert.equal(r.me.place, 2);
  const p = await api('GET', '/me/progress', { token: a.token });
  assert.deepEqual(p.history.map((x) => x.percent), [33, 100]); assert.equal(p.streak, 1);
  const res = await api('GET', `/teacher/tests/${id}/results`, { token: t });
  assert.equal(res.people.length, 4); assert.equal(res.questions[2].tried, 4);
});
test("noto'g'ri test e'lon qilinmaydi, qoralama saqlanadi, rasm va xato xabari", async () => {
  const bad = async (q) => (await api('POST', '/teacher/tests', { token: t, body: mk({ questions: [q] }) })).status;
  assert.equal(await bad({ kind: 'choice', text: 'x', options: ['a', 'a'], correct: 0 }), 400);
  assert.equal(await bad({ kind: 'choice', text: 'x', options: ['a', 'b'], correct: -1 }), 400);
  assert.equal(await bad({ kind: 'choice', text: '', options: ['a', 'b'], correct: 0 }), 400);
  assert.equal(await bad({ kind: 'open', text: 'x', answers: [] }), 400);
  assert.equal((await api('POST', '/teacher/tests', { token: t, body: mk({ publish: false, questions: [{ text: '', options: ['', ''] }] }) })).status, 201);
  const f = await api('POST', '/files/image', { token: t, raw: PNG });
  const id = await create({ questions: [{ kind: 'choice', text: '', image_id: f.id, options: ['1', '2'], correct: 0 }] });
  const s = await student('xabarchi'), st = await api('POST', `/tests/${id}/start`, { token: s.token });
  const { questions } = await api('GET', `/attempts/${st.attempt}`, { token: s.token });
  assert.match(questions[0].image, /^\/f\//);
  assert.equal((await api('POST', `/questions/${questions[0].id}/report`, { token: s.token, body: { text: 'Javob xato' } })).ok, true);
  assert.equal((await api('GET', `/teacher/tests/${id}/results`, { token: t })).reports.length, 1);
  assert.equal((await api('POST', `/questions/1/report`, { token: s.token, body: { text: 'Javob xato' } })).status, 404);
});
test('darsliklar: YouTube, pullik kitob, ruxsat', async () => {
  const s = await student('darsxon');
  const add = (body, token = t) => api('POST', '/materials', { token, body: { subject_id: 1, title: 'Dars', ...body } });
  assert.equal((await add({ kind: 'video', url: 'https://evil.com/watch?v=dQw4w9WgXcQ' })).status, 400);
  for (const url of ['https://youtu.be/dQw4w9WgXcQ?si=1', 'https://www.youtube.com/watch?app=desktop&v=dQw4w9WgXcQ', 'https://m.youtube.com/shorts/dQw4w9WgXcQ']) assert.equal((await add({ kind: 'video', url })).status, 201);
  assert.equal((await add({ kind: 'video', url: 'https://youtu.be/dQw4w9WgXcQ' }, s.token)).status, 403);
  const up = await api('POST', '/files/book?name=Fizika.pdf', { token: t, raw: Buffer.from('%PDF-1.4') });
  assert.equal(up.status, 201);
  assert.equal((await api('POST', '/files/book?name=virus.exe', { token: t, raw: Buffer.from('MZ') })).status, 400);
  const b = await add({ kind: 'book', file_id: up.id, is_paid: true });
  const seen = (await api('GET', '/materials?subject=1&kind=book', { token: s.token })).materials[0];
  assert.equal(seen.locked, true); assert.equal(seen.url, null);
  assert.equal((await api('POST', `/materials/${b.id}/send`, { token: s.token })).status, 402);
  assert.equal((await api('DELETE', `/materials/${b.id}`, { token: s.token })).status, 404);
});
test('bloklash va xabarnoma', async () => {
  const s = await student('bloklangan');
  await api('PATCH', `/admin/users/${s.user.id}`, { token: t, body: { blocked: true } });
  assert.equal((await api('GET', '/me', { token: s.token })).status, 401);
  const me = (await api('GET', '/admin/users?q=maxsudali', { token: t })).users[0];
  assert.equal((await api('PATCH', `/admin/users/${me.id}`, { token: t, body: { blocked: true } })).status, 400);
  assert.ok(calls.some((c) => c.method === 'sendMessage' && /uzaytirildi/.test(c.text)));
});
test("aralashtirish yoqilgan bo'lsa aralashadi, o'chiq bo'lsa asl tartib", async () => {
  const options = ['a', 'b', 'c', 'd', 'e', 'f'], questions = Array.from({ length: 12 }, (_, i) => ({ kind: 'choice', text: `S${i}`, options, correct: 0 }));
  const s = await student('aralash');
  const order = async (shuffle) => { const id = await create({ questions, shuffle }); const { attempt } = await api('POST', `/tests/${id}/start`, { token: s.token }); return (await api('GET', `/attempts/${attempt}`, { token: s.token })).questions; };
  const plain = await order(false), mixed = await order(true);
  assert.deepEqual(plain.map((q) => q.text), questions.map((q) => q.text)); assert.deepEqual(plain[0].options, options);
  assert.notDeepEqual(mixed.map((q) => q.text), questions.map((q) => q.text)); assert.ok(mixed.some((q) => q.options[0] !== 'a'));
});
