import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { api, student, owner, db, shutdown, calls, PNG, OWNER_TG } from './lib/helper.js';
import { parseText } from '../public/js/parse.js';
const { makeBackup, sendBackup, remind, hourly, awakeNow } = await import('../server/jobs.js');
const { config } = await import('../server/config.js');
after(shutdown);
const t = await owner();

test('zaxira nusxa olinadi va toza bazaga tiklanadi', async () => {
  const s = await student('saqlanuvchi');
  const { attempt } = await api('POST', '/tests/1/start', { token: s.token }); await api('POST', `/attempts/${attempt}/finish`, { token: s.token });
  const f = await api('POST', '/files/image', { token: s.token, raw: PNG }); await api('PUT', '/me/avatar', { token: s.token, body: { file_id: f.id } });
  await api('PUT', '/teacher/ai/keys/claude', { token: t, body: { key: 'sk-ant-maxfiy-kalit' } });
  const buf = await makeBackup(), text = zlib.gunzipSync(buf).toString();
  assert.ok(!/key_enc|token_hash|parol123/.test(text), 'kirish va AI kalitlari nusxada yo\'q');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uta-')), file = path.join(dir, 'z.json.gz'); fs.writeFileSync(file, buf);
  const env = { ...process.env, DATA_DIR: path.join(dir, 'pg'), DATABASE_URL: process.env.TEST_RESTORE_URL || '' }, run = (...a) => execFileSync(process.execPath, ['scripts/restore.js', file, ...a], { env, encoding: 'utf8', stdio: 'pipe' });
  assert.match(run(), /Tiklandi/);
  assert.throws(() => run(), /Command failed/, "ma'lumot bor bazani so'ramasdan o'chirmaydi");
  const check = `const d=await import('./server/db.js');const u=await d.one("SELECT * FROM users WHERE nick='saqlanuvchi'");const f=await d.one('SELECT * FROM files WHERE id=$1',[u.avatar_id]);const n=await d.one("INSERT INTO users(nick,nick_key,full_name,password_hash) VALUES('yangi','yangi','Y','x') RETURNING id");const a=await d.one('SELECT count(*)::int n FROM attempts');console.log(JSON.stringify({size:Buffer.from(f.data).length,keyin:n.id>u.id,a:a.n}));await d.closeDb();`;
  const out = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', check], { env, encoding: 'utf8' }).trim().split('\n').at(-1));
  assert.deepEqual(out, { size: PNG.length, keyin: true, a: 1 });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal((await sendBackup(OWNER_TG.id)).ok, true);
});
test('obuna tugashi haqida bir marta ogohlantiradi', async () => {
  const s = await student('tugayapti');
  await db.q("UPDATE users SET student_until=now()+interval '2 days' WHERE id=$1", [s.user.id]);
  const n = () => calls.filter((c) => c.method === 'sendMessage' && c.chat_id === s.tg.id).length;
  await remind(); await remind(); assert.equal(n(), 1);
  await db.q("UPDATE users SET student_until=now()+interval '5 hours' WHERE id=$1", [s.user.id]); await remind(); await remind(); assert.equal(n(), 2);
  await db.q("UPDATE users SET student_until=now()-interval '1 hour' WHERE id=$1", [s.user.id]); await remind(); await remind(); assert.equal(n(), 3);
});
test('soatlik ish muddati tugagan testni yakunlaydi', async () => {
  const s = await student('unutgan'), { attempt } = await api('POST', '/tests/2/start', { token: s.token });
  await db.q("UPDATE attempts SET started_at=now()-interval '3 hours', deadline=now()-interval '2 hours' WHERE id=$1", [attempt]);
  await hourly();
  assert.ok((await db.one('SELECT finished_at FROM attempts WHERE id=$1', [attempt])).finished_at);
});
test('server tungi soatlardan tashqari uyg\'oq turadi', () => {
  const at = (utc) => awakeNow(Date.UTC(2026, 11, 25, utc)); // Toshkent vaqti = UTC + 5
  config.keepAwake = 'true'; assert.deepEqual([20, 21, 23, 0, 7].map(at), [true, false, false, true, true]);
  config.keepAwake = 'always'; assert.equal(at(22), true); config.keepAwake = ''; assert.equal(at(7), false);
});
test('matndan test ajratish', () => {
  const q = parseText(`1. 2+2 nechaga teng?\nA) 3\n*B) 4\nC) 5\nIzoh: oson\n\n2) Poytaxt?\nA. Toshkent\nB. Buxoro\nJavob: A\n3. Yozing\nJavob: 12; 12 sm\n4. Необходимо\nА) да\nБ) нет\nОтвет: Б\n5. Javobsiz\nA) x\nB) y`);
  assert.equal(q.length, 5);
  assert.deepEqual([q[0].correct, q[0].options, q[0].explanation], [1, ['3', '4', '5'], 'oson']);
  assert.equal(q[1].correct, 0); assert.deepEqual([q[2].kind, q[2].answers], ['open', ['12', '12 sm']]);
  assert.equal(q[3].correct, 1); assert.equal(q[4].correct, -1);
  assert.equal(parseText('1. 3.5 + 1.5 = ?\nA) 5\nB) 4+')[0].text, '3.5 + 1.5 = ?');
});
