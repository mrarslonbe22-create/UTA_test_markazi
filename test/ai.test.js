import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import PDFKit from 'pdfkit';
import { PDFDocument } from 'pdf-lib';
import { api, student, owner, ai, until, db, shutdown, PNG } from './lib/helper.js';
const { parseAnswer, parsePages } = await import('../server/ai.js');
after(shutdown);
const t = await owner();
const REPLY = { title: 'Kasrlar', questions: [{ kind: 'choice', text: 'Hisobla: $\\frac{1}{2}+\\frac{1}{2}$', options: ['A) 1', 'B) 2', 'C) 3', 'D) 4'], correct_index: 0, answers: [], explanation: 'Yig\'indi 1', image_ref: 1 }] };
const pdf = (pages) => new Promise((ok) => { const d = new PDFKit({ autoFirstPage: false }), b = []; d.on('data', (x) => b.push(x)).on('end', () => ok(Buffer.concat(b))); for (const p of pages) d.addPage().text(p); d.end(); });
const job = async (body) => {
  const r = await api('POST', '/teacher/ai/jobs', { token: t, body: { subject_id: 1, count: 5, provider: 'claude', ...body } });
  if (!r.job) return r;
  return until(async () => { const j = await api('GET', `/teacher/ai/jobs/${r.job}`, { token: t }); return j.state !== 'running' ? j : null; });
};
const src = async (name, raw) => (await api('POST', `/teacher/ai/source?name=${encodeURIComponent(name)}`, { token: t, raw })).key;

test("AI kaliti tekshiriladi, shifrlanadi va faqat egasiga ko'rinadi", async () => {
  assert.equal((await api('PUT', '/teacher/ai/keys/claude', { token: t, body: { key: 'yomon-kalit-123' } })).status, 502);
  const r = await api('PUT', '/teacher/ai/keys/claude', { token: t, body: { key: 'sk-ant-sinov-ABCD' } });
  assert.equal(r.key.model, 'claude-opus-5-6'); assert.equal(r.key.tail, 'ABCD');
  assert.ok(!JSON.stringify(r).includes('sk-ant'));
  const row = await db.one('SELECT key_enc FROM ai_keys'); assert.ok(!row.key_enc.includes('sinov'));
  const s = await student('ustoz_ai'); await api('PATCH', `/admin/users/${s.user.id}`, { token: t, body: { role: 'teacher' } });
  assert.equal((await api('GET', '/teacher/ai/keys', { token: s.token })).keys.length, 0, 'har kimniki alohida');
  assert.equal((await api('POST', '/teacher/ai/jobs', { token: s.token, body: { provider: 'claude', subject_id: 1, topic: 'x' } })).status, 400);
  assert.equal((await api('PUT', '/teacher/ai/keys/openai', { token: t, body: { key: 'sk-openai-12345' } })).key.model, 'gpt-7');
  assert.equal((await api('PUT', '/teacher/ai/keys/gemini', { token: t, body: { key: 'gem-12345678' } })).key.model, 'gemini-flash-latest');
  await api('PUT', '/teacher/ai/keys/deepseek', { token: t, body: { key: 'deep-12345678' } });
});
test("Claude: rasmdan test, rasm savolga biriktiriladi", async () => {
  ai.reply = REPLY; ai.seen.length = 0;
  const j = await job({ topic: 'Kasrlar', sources: [await src('misol.png', PNG)] });
  assert.equal(j.state, 'done', j.error);
  const q = j.result.questions[0];
  assert.deepEqual([...q.options].sort(), ['1', '2', '3', '4']); assert.equal(q.options[q.correct], '1'); assert.match(q.image, /^\/f\//);
  const req = ai.seen.find((x) => x.url.includes('/v1/messages'));
  assert.equal(req.key, 'sk-ant-sinov-ABCD'); assert.equal(req.body.fallbacks, 'default'); assert.equal(req.body.output_config.format.type, 'json_schema');
  assert.ok(req.body.messages[0].content.some((c) => c.type === 'image'));
});
test('PDF: sahifa oralig\'i va mavzu bo\'yicha topish', async () => {
  const book = await pdf(Array.from({ length: 60 }, (_, i) => (i === 41 ? 'Kvadrat tenglama mavzusi. Kvadrat tenglama diskriminanti.' : `Boshqa mavzu ${i + 1}`)));
  const key = await src('kitob.pdf', book); ai.reply = { ...REPLY, questions: [{ ...REPLY.questions[0], image_ref: 0 }] };
  ai.seen.length = 0;
  let j = await job({ sources: [key], pages: '10-12, 20' });
  assert.equal(j.state, 'done', j.error); assert.match(j.result.info[0], /10–12, 20/);
  const doc = ai.seen.find((x) => x.url.includes('/v1/messages')).body.messages[0].content.find((c) => c.type === 'document');
  assert.equal((await PDFDocument.load(Buffer.from(doc.source.data, 'base64'))).getPageCount(), 4);
  j = await job({ sources: [key], topic: 'kvadrat tenglamalar' });
  assert.match(j.result.info[0], /42–43/);
  j = await job({ sources: [key], mode: 'create', topic: 'kosmos raketalari' });
  assert.equal(j.state, 'failed'); assert.match(j.error, /60 sahifa/);
  j = await job({ sources: [key], pages: '42', provider: 'deepseek' });
  assert.equal(j.state, 'done', j.error); assert.match(JSON.stringify(ai.seen.at(-1).body), /diskriminanti/);
});
test('Gemini va ChatGPT shakli, rasm o\'qimaydigan AI', async () => {
  const key = await src('misol.png', PNG); ai.reply = REPLY;
  assert.equal((await job({ provider: 'gemini', sources: [key] })).state, 'done');
  assert.ok(ai.seen.at(-1).body.contents[0].parts.some((p) => p.inlineData?.mimeType === 'image/png'));
  ai.reply = '```json\n' + JSON.stringify(REPLY) + '\n```';
  assert.equal((await job({ provider: 'openai', sources: [key] })).state, 'done');
  assert.ok(ai.seen.at(-1).body.messages[1].content.some((p) => p.type === 'image_url'));
  assert.match((await job({ provider: 'deepseek', sources: [key] })).error, /rasm o'qiy olmaydi/);
  assert.equal((await job({ mode: 'extract' })).status, 400);
});
test('AI rad etsa yoki buzuq javob bersa tushunarli xato', async () => {
  ai.stop = 'refusal'; assert.match((await job({ topic: 'x' })).error, /rad etdi/); ai.stop = null;
  ai.reply = 'bilmayman'; assert.match((await job({ topic: 'x' })).error, /tushunarsiz/);
});
test('LaTeX va javoblarni tozalash', () => {
  const one = (s) => parseAnswer(`{"title":"","questions":[{"text":"${s}","options":["1","2"],"correct_index":1}]}`).questions[0].text;
  assert.equal(one('$\\frac{1}{2} \\times 3$'), '$\\frac{1}{2} \\times 3$');
  assert.equal(one('$\\sqrt{2}$'), '$\\sqrt{2}$'); assert.equal(one('$\\\\sin x$'), '$\\sin x$');
  assert.throws(() => parseAnswer('{"title":"","questions":[{"text":"a","options":["1","1"],"correct_index":0}]}'));
  assert.deepEqual(parsePages('3, 7-9', 100), [3, 7, 8, 9]); assert.throws(() => parsePages('1-90', 100)); assert.throws(() => parsePages('abc', 9));
});
