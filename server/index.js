import http from 'node:http';
import { config, problems } from './config.js';
import { setupHandler, dbProblem } from './setup.js';

let missing = problems, stopAll = async () => {};
let handler = setupHandler(() => missing);
const server = http.createServer((req, res) => handler(req, res));
server.listen(config.port, () => console.log(`Port ${config.port} ochildi`));

async function start() {
  let db;
  try {
    db = await import('./db.js');
    await db.migrate();
  } catch (e) {
    if (!config.production) throw e;
    missing = [['DATABASE_URL', dbProblem(e)]];
    console.error('Baza ulanmadi:', e.code || e.name, dbProblem(e));
    return void setTimeout(start, 30_000).unref();
  }
  const [{ ensureOwner }, { seed }, { startJobs }, { createApp }, { startBot, stopBot }] = await Promise.all([import('./auth.js'), import('./seed.js'), import('./jobs.js'), import('./app.js'), import('./bot.js')]);
  await ensureOwner();
  await seed();
  await startJobs();
  handler = createApp();
  stopAll = async () => { stopBot(); await db.closeDb(); };
  console.log(`UTA test markazi ishga tushdi: ${config.publicUrl || `http://localhost:${config.port}`}`);
  // Telegram vaqtincha javob bermasa ham ilova ishlayveradi, bot qayta ulanadi
  (async function connect(wait = 5000) {
    try { await startBot(); } catch (e) {
      console.error(e.code === 401 || e.code === 404 ? "BOT_TOKEN noto'g'ri. BotFather bergan tokenni qayta tekshiring." : `Bot ulanmadi: ${e.message}`);
      setTimeout(() => connect(Math.min(wait * 2, 300_000)), wait).unref();
    }
  })();
}

if (problems.length) console.error(`Sozlash kerak: ${problems.map(([k, v]) => `${k} (${v})`).join('; ')}`);
else start().catch((e) => { console.error('Ishga tushmadi:', e); process.exit(1); });

let closing = false;
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => {
  if (closing) return;
  closing = true;
  server.close(async () => { await stopAll().catch(() => {}); process.exit(0); });
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 8000).unref();
});
