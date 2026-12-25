import express from 'express';
import compression from 'compression';
import path from 'node:path';
import { ROOT, webhookSecret } from './config.js';
import { HttpError, safeEqual } from './util.js';
import { requireAuth, requireMember } from './auth.js';
import { handleUpdate } from './bot.js';
import { upload, serve } from './routes/files.js';
import authRoutes from './routes/auth.js';
import testRoutes from './routes/tests.js';
import teacherRoutes from './routes/teacher.js';
import materialRoutes from './routes/materials.js';
import adminRoutes from './routes/admin.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.get('/health', (req, res) => res.json({ ok: true })); // Bazaga tegmaydi: tez-tez so'rasa ham bo'ladi

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'geolocation=(), microphone=(), camera=()',
      'Content-Security-Policy': [
        "default-src 'self'", "script-src 'self' https://telegram.org", "style-src 'self' 'unsafe-inline'", "font-src 'self'",
        "img-src 'self' data: blob: https://i.ytimg.com", "frame-src https://www.youtube-nocookie.com https://www.youtube.com", "connect-src 'self'",
        "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org", "base-uri 'none'", "form-action 'self'"
      ].join('; ')
    });
    next();
  });

  app.post('/tg/webhook', express.json({ limit: '1mb' }), (req, res) => {
    if (!safeEqual(req.get('x-telegram-bot-api-secret-token') || '', webhookSecret())) return res.sendStatus(403);
    res.sendStatus(200); // Telegram kutib qolmasin
    handleUpdate(req.body);
  });

  app.use(serve);
  app.use(compression()); // Telefon internetida ilova 3-4 barobar tez ochiladi
  const api = express.Router();
  api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.use(upload);
  api.use(express.json({ limit: '3mb' }));
  api.use((req, res, next) => { req.body ??= {}; next(); });
  api.use(authRoutes);
  api.use(requireAuth, requireMember);
  api.use(testRoutes, materialRoutes, teacherRoutes, adminRoutes);
  api.use((req, res) => res.status(404).json({ error: 'Topilmadi' }));
  app.use('/api', api);

  const nm = (...p) => express.static(path.join(ROOT, 'node_modules', ...p), { maxAge: '30d', index: false });
  app.use('/vendor/katex', nm('katex', 'dist'));
  app.use('/vendor/htm', nm('htm', 'preact'));
  app.use('/vendor/bricolage', nm('@fontsource-variable', 'bricolage-grotesque', 'files'));
  app.use('/vendor/onest', nm('@fontsource-variable', 'onest', 'files'));
  app.use('/img', express.static(path.join(ROOT, 'public', 'img'), { maxAge: '7d', index: false }));
  app.use(express.static(path.join(ROOT, 'public'), { maxAge: 0, etag: true, index: 'index.html' }));
  app.use((req, res) => (req.method === 'GET' && req.accepts('html') ? res.sendFile(path.join(ROOT, 'public', 'index.html')) : res.sendStatus(404)));

  app.use((err, req, res, next) => {
    if (res.headersSent) return;
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.extra });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Fayl juda katta' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: "Noto'g'ri so'rov" });
    if (err.status && err.status < 500) return res.sendStatus(err.status);
    console.error(req.method, req.path, err);
    res.status(500).json({ error: "Serverda xato chiqdi. Birozdan keyin qayta urinib ko'ring." });
  });
  return app;
}
