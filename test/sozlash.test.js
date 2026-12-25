import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { dbProblem } from '../server/setup.js';
import { databaseUrl } from '../server/config.js';

const TOKEN = '1234567890:AAE-sinov_tokeni_haqiqiy_emas_000000000';
async function boot(port, env, look) {
  const p = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, NODE_ENV: 'production', PORT: String(port), BOT_TOKEN: '', DATABASE_URL: '', ADMIN_PASSWORD: '', APP_SECRET: '', TG_API_ROOT: 'http://127.0.0.1:9', PUBLIC_URL: '', RENDER_EXTERNAL_URL: '', ...env }, stdio: 'pipe' });
  try {
    for (let i = 0; i < 100; i++) {
      const r = await fetch(`http://127.0.0.1:${port}/`).catch(() => null);
      if (r) { const t = await r.text(); if (r.status === 503 && look(t)) return t; }
      await new Promise((ok) => setTimeout(ok, 100));
    }
    throw new Error('Sozlash sahifasi chiqmadi');
  } finally { p.kill(); }
}
test('yetishmagan qiymatlar aytiladi, ilova bazasiz ishga tushmaydi', async () => {
  const t = await boot(39171, {}, () => true);
  for (const k of ['BOT_TOKEN', 'DATABASE_URL', 'ADMIN_PASSWORD']) assert.ok(t.includes(k));
  const half = await boot(39172, { BOT_TOKEN: TOKEN, ADMIN_PASSWORD: 'maxfiy-parol', DATABASE_URL: 'postgresql://postgres.abc:[YOUR-PASSWORD]@x.pooler.supabase.com:5432/postgres' }, () => true);
  assert.ok(half.includes('<b>DATABASE_PASSWORD')); assert.ok(!half.includes('<b>BOT_TOKEN')); assert.ok(!half.includes('maxfiy-parol') && !half.includes(TOKEN), 'maxfiy qiymat sahifada chiqmaydi');
});
test('baza paroli alohida beriladi, maxsus belgilar buzilmaydi', () => {
  const want = 'p@ss/w#r?d:1', host = 'x.pooler.supabase.com:5432/postgres';
  for (const u of [`postgresql://postgres.abc@${host}`, `postgresql://postgres.abc:[YOUR-DATABASE-PASSWORD]@${host}`, `postgresql://postgres.abc:eski@parol@${host}`]) {
    const r = new URL(databaseUrl(u, want));
    assert.deepEqual([decodeURIComponent(r.password), r.username, r.host + r.pathname], [want, 'postgres.abc', host]);
  }
  assert.equal(databaseUrl(`postgresql://a:b@${host}`, ''), `postgresql://a:b@${host}`);
});
test("bazaga ulanib bo'lmasa sababi ko'rinadi", async () => {
  const t = await boot(39173, { BOT_TOKEN: TOKEN, ADMIN_PASSWORD: 'maxfiy-parol', DATABASE_URL: 'postgresql://u:sirli123@127.0.0.1:9/x' }, (x) => /javob bermayapti/.test(x));
  assert.ok(!t.includes('sirli123'));
  assert.match(dbProblem({ code: '28P01' }), /paroli noto'g'ri/); assert.match(dbProblem({ code: 'ENETUNREACH' }), /Session pooler/);
});
