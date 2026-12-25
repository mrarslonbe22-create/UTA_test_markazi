// Brauzerda Telegram rejimini sinash: soxta Telegram serveri bilan ilovani 3001-portda ochadi.
// Ishga tushirish: node test/lib/tg-preview.js   (chiqqan havolani brauzerda oching)
import http from 'node:http';
import { api, initData, owner, joined, calls, URL_ } from './helper.js';
const t = await owner();
await api('POST', '/admin/channels', { token: t, body: { ref: '@uta_kanal' } });
const front = http.createServer((req, res) => {
  if (req.url === '/qoshil') { joined.add('-1001:7001'); return res.end('ok'); }
  if (req.url === '/bot') return res.end(JSON.stringify(calls.slice(-5)));
  if (req.url.startsWith('/ochish')) {
    const start = new URL(req.url, 'http://x').searchParams.get('open');
    const data = initData({ id: 7001, first_name: 'Aziz', username: 'aziz_uz', language_code: 'uz' });
    res.writeHead(302, { location: `/${start ? `?open=${start}` : ''}#tgWebAppData=${encodeURIComponent(data)}&tgWebAppVersion=9.1&tgWebAppPlatform=android&tgWebAppThemeParams=${encodeURIComponent(JSON.stringify({ bg_color: '#17212b', text_color: '#ffffff' }))}` });
    return res.end();
  }
  req.pipe(http.request(URL_ + req.url, { method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); }));
});
front.listen(3001, '127.0.0.1', () => console.log('http://127.0.0.1:3001/ochish'));
