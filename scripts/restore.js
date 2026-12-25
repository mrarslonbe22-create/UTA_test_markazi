// Zaxira nusxadan tiklash:  npm run restore -- uta-zaxira-2026-12-25.json.gz
// Bazada ma'lumot bo'lsa to'xtaydi. Ustidan yozish uchun oxiriga --almashtir qo'shing (eski ma'lumot o'chadi).
import fs from 'node:fs';
import zlib from 'node:zlib';
import { migrate, one, tx, closeDb, TABLE_NAMES } from '../server/db.js';

const file = process.argv[2], force = process.argv.includes('--almashtir');
if (!file) { console.error('Fayl nomini yozing: npm run restore -- uta-zaxira-....json.gz'); process.exit(1); }
const dump = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
if (dump.app !== 'uta-test-markazi') { console.error('Bu UTA test markazi zaxira fayli emas'); process.exit(1); }

await migrate();
const n = await one("SELECT (SELECT count(*)::int FROM users WHERE role<>'owner') + (SELECT count(*)::int FROM attempts) AS n");
if (n.n > 0 && !force) { console.error(`Bazada ma'lumot bor (${n.n} ta yozuv). Almashtirish uchun oxiriga --almashtir qo'shing.`); await closeDb(); process.exit(1); }

await tx(async (run, first) => {
  await run(`TRUNCATE ${TABLE_NAMES.join(', ')} RESTART IDENTITY CASCADE`);
  for (const t of TABLE_NAMES) {
    const rows = dump.tables[t] || [];
    const cols = await run("SELECT column_name AS c, data_type AS t FROM information_schema.columns WHERE table_name=$1 AND table_schema=current_schema()", [t]);
    const type = new Map(cols.map((x) => [x.c, x.t]));
    for (const r of rows) {
      const keys = Object.keys(r).filter((k) => type.has(k));
      const vals = keys.map((k) => (r[k] === null ? null : type.get(k) === 'jsonb' ? JSON.stringify(r[k]) : type.get(k) === 'bytea' ? Buffer.from(r[k], 'base64') : r[k]));
      await run(`INSERT INTO ${t}(${keys.map((k) => `"${k}"`).join(',')}) VALUES(${keys.map((_, i) => `$${i + 1}`).join(',')})`, vals);
    }
    if (type.has('id')) await first(`SELECT setval(pg_get_serial_sequence('${t}','id'), GREATEST((SELECT COALESCE(max(id),0) FROM ${t}), 1), (SELECT count(*) FROM ${t}) > 0)`);
    console.log(`${t}: ${rows.length}`);
  }
});
console.log(`Tiklandi. Nusxa sanasi: ${dump.created_at}`);
await closeDb();
