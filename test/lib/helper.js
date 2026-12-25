import http from 'node:http';
import crypto from 'node:crypto';

export const TOKEN = '100200300:SINOV-tokeni-haqiqiy-emas';
export const OWNER_PASS = 'sinov-parol-1';
export const calls = [];              // Botdan ketgan so'rovlar
export const joined = new Set();      // `${kanal}:${user}` a'zolar
export const ai = { reply: null, seen: [] };

const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
const listen = (h) => new Promise((ok) => { const s = http.createServer((req, res) => { const b = []; req.on('data', (c) => b.push(c)).on('end', () => h(req, res, Buffer.concat(b))); }); s.listen(0, '127.0.0.1', () => ok([s, `http://127.0.0.1:${s.address().port}`])); });

const [tgServer, tgUrl] = await listen((req, res, body) => {
  if (req.url.startsWith('/file/')) { res.writeHead(200); return res.end(Buffer.from('%PDF-1.4 telegramdan')); }
  const method = req.url.split('/').pop();
  const isJson = (req.headers['content-type'] || '').includes('json');
  const p = isJson && body.length ? JSON.parse(body) : { raw: body.toString('latin1') };
  calls.push({ method, ...p });
  const ok = (result) => json(res, 200, { ok: true, result });
  if (method === 'getMe') return ok({ id: 777, username: 'uta_sinov_bot' });
  if (method === 'getChat') {
    if (p.chat_id === '@yoq_kanal') return json(res, 400, { ok: false, error_code: 400, description: 'Bad Request: chat not found' });
    return ok({ id: p.chat_id === '@uta_kanal' ? -1001 : -1002, type: 'channel', title: 'UTA kanal', username: 'uta_kanal' });
  }
  if (method === 'getChatMember') {
    if (p.user_id === 777) return ok({ status: String(p.chat_id) === '-1002' ? 'member' : 'administrator' });
    return ok({ status: joined.has(`${p.chat_id}:${p.user_id}`) ? 'member' : 'left' });
  }
  if (method === 'sendDocument') return ok({ message_id: 5, document: { file_id: 'TGFILE1' } });
  if (method === 'getFile') return ok({ file_path: 'documents/a.pdf' });
  return ok(true);
});
const [aiServer, aiUrl] = await listen((req, res, body) => {
  const b = body.length ? JSON.parse(body) : null;
  const key = req.headers['x-api-key'] || req.headers['x-goog-api-key'] || (req.headers.authorization || '').replace('Bearer ', '');
  ai.seen.push({ url: req.url, body: b, key, headers: req.headers });
  if (key.includes('yomon')) return json(res, 401, { type: 'error', error: { type: 'authentication_error', message: 'invalid key' } });
  if (req.url.includes('/v1/models')) return json(res, 200, { data: [{ id: 'claude-opus-5-6', type: 'model' }, { id: 'claude-haiku-5-5', type: 'model' }], has_more: false });
  if (req.url.startsWith('/gemini/models?')) return json(res, 200, { models: [{ name: 'models/gemini-flash-latest', supportedGenerationMethods: ['generateContent'] }, { name: 'models/text-embedding', supportedGenerationMethods: ['embedContent'] }] });
  if (req.url.endsWith('/models')) return json(res, 200, { data: [{ id: 'gpt-4.1', created: 1 }, { id: 'gpt-7', created: 9 }, { id: 'gpt-7-realtime', created: 10 }, { id: 'deepseek-chat', created: 2 }] });
  const text = typeof ai.reply === 'string' ? ai.reply : JSON.stringify(ai.reply);
  if (req.url.includes('/v1/messages')) {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const ev = (type, d) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
    ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: b.model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } });
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text } });
    ev('content_block_stop', { index: 0 });
    ev('message_delta', { delta: { stop_reason: ai.stop || 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } });
    ev('message_stop', {});
    return res.end();
  }
  if (req.url.includes(':generateContent')) return json(res, 200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] });
  return json(res, 200, { choices: [{ finish_reason: 'stop', message: { content: text } }] });
});

Object.assign(process.env, { NODE_ENV: 'test', DATA_DIR: 'memory', DATABASE_URL: process.env.TEST_DATABASE_URL || '', BOT_TOKEN: process.env.NO_BOT ? '' : TOKEN, TG_API_ROOT: tgUrl, PUBLIC_URL: 'https://uta.example', ADMIN_PASSWORD: OWNER_PASS,
  APP_SECRET: 'sinov-uchun-uzun-maxfiy-kalit-0123456789', AI_BASE_CLAUDE: `${aiUrl}`, AI_BASE_GEMINI: `${aiUrl}/gemini`, AI_BASE_OPENAI: `${aiUrl}/openai`, AI_BASE_DEEPSEEK: `${aiUrl}/deepseek` });

export const db = await import('../../server/db.js');
const { ensureOwner } = await import('../../server/auth.js');
const { seed } = await import('../../server/seed.js');
const { createApp } = await import('../../server/app.js');
export const botMod = await import('../../server/bot.js');
await db.migrate(); await ensureOwner(); await seed();
if (!process.env.NO_BOT) await botMod.startBot();
const server = await new Promise((ok) => { const s = createApp().listen(0, '127.0.0.1', () => ok(s)); });
export const URL_ = `http://127.0.0.1:${server.address().port}`;

export function initData(user, { token = TOKEN, age = 0, extra = {} } = {}) {
  const f = { auth_date: String(Math.floor(Date.now() / 1000) - age), query_id: 'q1', signature: 'abc', user: JSON.stringify(user), ...extra };
  const check = Object.entries(f).map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const key = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  return new URLSearchParams({ ...f, hash: crypto.createHmac('sha256', key).update(check).digest('hex') }).toString();
}
export async function api(method, path, { token, body, raw } = {}) {
  const res = await fetch(`${URL_}/api${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(raw ? { 'content-type': 'application/octet-stream' } : body ? { 'content-type': 'application/json' } : {}) }, body: raw || (body && JSON.stringify(body)) });
  const data = await res.json().catch(() => ({}));
  return { ...data, state: data.status, status: res.status }; // state: javob ichidagi holat
}
let n = 5000;
export async function student(nick, tg = { id: ++n, first_name: nick, username: `${nick}_tg` }) {
  const r = await api('POST', '/auth/register', { body: { nick, full_name: `${nick} Sinov`, password: 'parol123', initData: initData(tg) } });
  if (r.status !== 201) throw new Error(JSON.stringify(r));
  return { ...r, tg };
}
export const OWNER_TG = { id: 4242, first_name: 'Admin', username: 'Maxsudali_00' };
export const owner = async () => (await api('POST', '/auth/login', { body: { nick: 'maxsudali_00', password: OWNER_PASS, initData: initData(OWNER_TG) } })).token;
export async function until(fn, ms = 15000) { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('Kutish vaqti tugadi'); await new Promise((r) => setTimeout(r, 60)); } }
export async function shutdown() { botMod.stopBot(); server.closeAllConnections(); server.close(); tgServer.closeAllConnections(); tgServer.close(); aiServer.closeAllConnections(); aiServer.close(); await db.closeDb(); }
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
