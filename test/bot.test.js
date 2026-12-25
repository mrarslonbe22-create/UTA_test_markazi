import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { api, student, owner, joined, calls, botMod, shutdown, URL_, db, OWNER_TG } from './lib/helper.js';
after(shutdown);
const msg = (from, text, extra = {}) => botMod.handleUpdate({ message: { chat: { id: from.id, type: 'private' }, from, text, ...extra } });
const last = (m) => calls.filter((c) => c.method === m).at(-1);
const A = { id: 9001, first_name: '<b>Ali', username: 'ali' };

test('webhook faqat maxfiy kalit bilan ishlaydi', async () => {
  assert.equal(last('setWebhook').url, 'https://uta.example/tg/webhook');
  const send = (h) => fetch(`${URL_}/tg/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: '{}' });
  assert.equal((await send({})).status, 403);
  assert.equal((await send({ 'x-telegram-bot-api-secret-token': last('setWebhook').secret_token })).status, 200);
});
test("kanalsiz /start ilova tugmasini beradi", async () => {
  await msg(A, '/start');
  const m = last('sendMessage');
  assert.equal(m.reply_markup.inline_keyboard[0][0].web_app.url, 'https://uta.example/');
  assert.ok(m.text.includes('&lt;b&gt;Ali'), 'ism xavfsiz chiqadi');
});
test('majburiy kanal: bot, ilova va tekshirish', async () => {
  const t = await owner();
  assert.equal((await api('POST', '/admin/channels', { token: t, body: { ref: '@yoq_kanal' } })).status, 400);
  assert.match((await api('POST', '/admin/channels', { token: t, body: { ref: '@admin_emas' } })).error, /admin qiling/);
  const c = await api('POST', '/admin/channels', { token: t, body: { ref: 'https://t.me/uta_kanal' } });
  assert.equal(c.status, 201);
  await msg(A, '/start t_3');
  let kb = last('sendMessage').reply_markup.inline_keyboard;
  assert.equal(kb[0][0].url, 'https://t.me/uta_kanal'); assert.equal(kb[1][0].callback_data, 'chk:t_3');

  const s = await student('azosiz');
  const me = await api('GET', '/me', { token: s.token });
  assert.equal(me.channels.length, 1);
  assert.equal((await api('GET', '/subjects', { token: s.token })).status, 428, "a'zo bo'lmasa ilova ham ochilmaydi");
  const press = (from) => botMod.handleUpdate({ callback_query: { id: 'x', from, data: 'chk:t_3', message: { chat: { id: from.id }, message_id: 1 } } });
  await press(A); assert.equal(last('answerCallbackQuery').show_alert, true);
  joined.add(`-1001:${A.id}`); await press(A);
  assert.equal(last('sendMessage').reply_markup.inline_keyboard[0][0].web_app.url, 'https://uta.example/?open=t_3');
  joined.add(`-1001:${s.tg.id}`);
  assert.equal((await api('POST', '/gate/check', { token: s.token })).channels.length, 0);
  assert.equal((await api('GET', '/subjects', { token: s.token })).status, 200);
  joined.delete(`-1001:${s.tg.id}`);
  await botMod.handleUpdate({ chat_member: { new_chat_member: { status: 'left', user: { id: s.tg.id } } } });
  assert.equal((await api('GET', '/subjects', { token: s.token })).status, 428, 'kanaldan chiqsa yana yopiladi');
  assert.equal((await api('GET', '/subjects', { token: t })).status, 200, 'adminga majburiy emas');
});
test("kanalga admin qilinganda bosh adminga taklif boradi", async () => {
  await botMod.handleUpdate({ my_chat_member: { chat: { id: -1001, type: 'channel', title: 'UTA kanal' }, from: { id: OWNER_TG.id }, old_chat_member: { status: 'left' }, new_chat_member: { status: 'administrator' } } });
  assert.equal(last('sendMessage').reply_markup.inline_keyboard[0][0].callback_data, 'addch:-1001');
  const n = calls.length;
  await botMod.handleUpdate({ callback_query: { id: 'x', from: A, data: 'addch:-1001', message: { chat: { id: 1 }, message_id: 1 } } });
  assert.equal(calls.slice(n).find((c) => c.method === 'answerCallbackQuery').show_alert, true, 'begona kanal qo\'sha olmaydi');
});
test("botga tashlangan kitob darslikka aylanadi, o'quvchiniki emas", async () => {
  await owner();
  const doc = { document: { file_id: 'BIG', file_name: 'Algebra 9.pdf', file_size: 90_000_000, mime_type: 'application/pdf' } };
  await msg(A, undefined, doc);
  assert.ok(!JSON.stringify(last('sendMessage').reply_markup).includes('mat:'));
  await msg(OWNER_TG, undefined, doc);
  const btn = last('sendMessage').reply_markup.inline_keyboard[0][0].callback_data;
  await botMod.handleUpdate({ callback_query: { id: 'x', from: OWNER_TG, data: btn, message: { chat: { id: OWNER_TG.id }, message_id: 1 } } });
  const m = await db.one("SELECT * FROM materials WHERE kind='book'");
  assert.equal(m.title, 'Algebra 9');
  const s = await student('kitobxon'); joined.add(`-1001:${s.tg.id}`);
  assert.equal((await api('POST', `/materials/${m.id}/send`, { token: s.token })).ok, true);
  assert.equal(last('sendDocument').document, 'BIG'); assert.equal(last('sendDocument').chat_id, s.tg.id);
});
