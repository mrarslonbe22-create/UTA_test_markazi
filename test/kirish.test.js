import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { api, initData, student, owner, OWNER_PASS, OWNER_TG, shutdown, db, PNG, URL_, calls } from './lib/helper.js';
after(shutdown);

test("soxta yoki eski Telegram ma'lumoti qabul qilinmaydi", async () => {
  const tg = { id: 1, first_name: 'X' }, base = { nick: 'soxta', full_name: 'Soxta', password: 'parol123' };
  for (const bad of ['', 'a=b', initData(tg, { token: '1:boshqa' }), initData(tg, { age: 90_000 }), initData(tg).replace('%22id%22%3A1', '%22id%22%3A2')]) {
    assert.equal((await api('POST', '/auth/register', { body: { ...base, initData: bad } })).status, 403);
  }
});

test("nik bitta bo'ladi, katta-kichik harf farq qilmaydi", async () => {
  const a = await student('Ali_01');
  assert.equal(a.user.role, 'student');
  assert.equal((await api('GET', '/auth/nick/ali_01')).free, false);
  const r = await api('POST', '/auth/register', { body: { nick: 'ALI_01', full_name: 'Boshqa', password: 'parol123', initData: initData({ id: 99, first_name: 'B' }) } });
  assert.equal(r.status, 409);
  const again = await api('POST', '/auth/register', { body: { nick: 'ali_02', full_name: 'Ali yana', password: 'parol123', initData: initData(a.tg) } });
  assert.equal(again.status, 409, 'bitta Telegramda bitta akkaunt');
  const b = await student('Vali_01');
  assert.equal((await api('PUT', '/me', { token: b.token, body: { nick: 'ali_01', full_name: 'Vali' } })).status, 409);
  const ok = await api('PUT', '/me', { token: b.token, body: { nick: 'Vali.Yangi', full_name: 'Vali Karimov' } });
  assert.equal(ok.user.nick, 'Vali.Yangi');
});

test('eslab qolish, chiqish va parolni tiklash', async () => {
  const s = await student('eslab');
  const auto = await api('POST', '/auth/telegram', { body: { initData: initData(s.tg) } });
  assert.ok(auto.token, "keyingi safar parolsiz kiradi");
  assert.equal((await api('GET', '/me', { token: auto.token })).user.nick, 'eslab');
  await api('POST', '/auth/logout', { token: auto.token });
  assert.equal((await api('GET', '/me', { token: auto.token })).status, 401);
  const after_ = await api('POST', '/auth/telegram', { body: { initData: initData(s.tg) } });
  assert.equal(after_.token, undefined); assert.equal(after_.account, 'eslab');
  assert.equal((await api('POST', '/auth/login', { body: { nick: 'eslab', password: 'xato', initData: initData(s.tg) } })).status, 401);
  const reset = await api('POST', '/auth/reset', { body: { password: 'yangi-parol', initData: initData(s.tg) } });
  assert.ok(reset.token);
  assert.equal((await api('GET', '/me', { token: s.token })).status, 401, 'eski kirishlar yopiladi');
  assert.ok((await api('POST', '/auth/login', { body: { nick: 'ESLAB', password: 'yangi-parol', initData: initData(s.tg) } })).token);
  const ch = await api('PUT', '/me/password', { token: reset.token, body: { old: 'xato', password: 'boshqa12' } });
  assert.equal(ch.status, 400);
});

test("bosh admin faqat o'z Telegramidan kiradi va unga ulanadi", async () => {
  const thief = await api('POST', '/auth/login', { body: { nick: 'maxsudali_00', password: OWNER_PASS, initData: initData({ id: 13, first_name: 'Begona', username: 'begona' }) } });
  assert.equal(thief.status, 403);
  const t = await owner();
  assert.ok(t);
  assert.equal((await db.one("SELECT telegram_id FROM users WHERE role='owner'")).telegram_id, OWNER_TG.id);
  assert.ok((await api('POST', '/auth/telegram', { body: { initData: initData({ ...OWNER_TG, username: 'nomi_ozgardi' }) } })).token);
  const s = await student('oddiy');
  assert.equal((await api('GET', '/admin/stats', { token: s.token })).status, 403);
  assert.equal((await api('GET', '/teacher/tests', { token: s.token })).status, 403);
  assert.equal((await api('GET', '/admin/stats', { token: t })).status, 200);
});

test("ko'p noto'g'ri parol bloklanadi", async () => {
  const s = await student('bruta'); let last;
  for (let i = 0; i < 12; i++) last = await api('POST', '/auth/login', { body: { nick: 'bruta', password: 'x' + i, initData: initData(s.tg) } });
  assert.equal(last.status, 429);
});

test('ko\'pi bilan 3 ta qurilma', async () => {
  const s = await student('qurilma'); const tk = [s.token];
  for (let i = 0; i < 3; i++) tk.push((await api('POST', '/auth/login', { body: { nick: 'qurilma', password: 'parol123', initData: initData(s.tg) } })).token);
  assert.equal((await api('GET', '/me', { token: tk[0] })).status, 401);
  assert.equal((await api('GET', '/me', { token: tk[3] })).status, 200);
});

test('profil rasmi va fayl manzili himoyasi', async () => {
  const s = await student('rasmli');
  assert.equal((await api('POST', '/files/image', { token: s.token, raw: Buffer.from('<svg onload=alert(1)>') })).status, 400);
  const f = await api('POST', '/files/image', { token: s.token, raw: PNG });
  assert.equal(f.status, 201);
  const a = await api('PUT', '/me/avatar', { token: s.token, body: { file_id: f.id } });
  const img = await fetch(URL_ + a.avatar);
  assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/png');
  assert.equal((await fetch(`${URL_}/f/${f.id}-xatoimzo`)).status, 404);
  const o = await student('boshqa_rasm');
  assert.equal((await api('PUT', '/me/avatar', { token: o.token, body: { file_id: f.id } })).status, 400, "birovning rasmini qo'yib bo'lmaydi");
});
test('parol va token ochiq saqlanmaydi', async () => {
  const s = await student('maxfiy');
  const u = await db.one("SELECT password_hash FROM users WHERE nick='maxfiy'");
  assert.ok(!u.password_hash.includes('parol123'));
  assert.equal(await db.one('SELECT 1 FROM sessions WHERE token_hash=$1', [s.token]), null);
  assert.ok(calls.length > 0);
});
test("hostingda ADMIN_PASSWORD almashsa admin paroli yangilanadi, ilovadagisi bekorga bosilmaydi", async () => {
  const { config } = await import('../server/config.js'), { ensureOwner } = await import('../server/auth.js');
  const login = async (password) => (await api('POST', '/auth/login', { body: { nick: 'maxsudali_00', password, initData: initData(OWNER_TG) } })).status;
  const t = await owner();
  assert.equal((await api('PUT', '/me/password', { token: t, body: { old: OWNER_PASS, password: 'ilovada-qoyilgan' } })).ok, true);
  await ensureOwner();
  assert.equal(await login('ilovada-qoyilgan'), 200, 'server qayta yonganda ilovadagi parol qoladi');
  config.ownerPassword = 'renderda-yangi'; await ensureOwner();
  assert.equal(await login('renderda-yangi'), 200); assert.equal(await login('ilovada-qoyilgan'), 401);
  config.ownerPassword = OWNER_PASS; await ensureOwner(); assert.equal(await login(OWNER_PASS), 200);
});
