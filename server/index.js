import { config } from './config.js';
import { migrate, closeDb } from './db.js';
import { ensureOwner } from './auth.js';
import { seed } from './seed.js';
import { createApp } from './app.js';
import { startBot, stopBot } from './bot.js';
import { startJobs } from './jobs.js';

await migrate();
await ensureOwner();
await seed();
await startJobs();

const server = createApp().listen(config.port, () => console.log(`UTA test markazi ishga tushdi: http://localhost:${config.port}`));

// Telegram vaqtincha javob bermasa ham ilova ishlayveradi, bot qayta ulanadi
(async function connect(wait = 5000) {
  try { await startBot(); } catch (e) {
    console.error(e.code === 401 || e.code === 404 ? "BOT_TOKEN noto'g'ri. BotFather bergan tokenni qayta tekshiring." : `Bot ulanmadi: ${e.message}`);
    setTimeout(() => connect(Math.min(wait * 2, 300_000)), wait).unref();
  }
})();

let closing = false;
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => {
  if (closing) return;
  closing = true; stopBot();
  server.close(async () => { await closeDb().catch(() => {}); process.exit(0); });
  setTimeout(() => process.exit(0), 8000).unref();
});
