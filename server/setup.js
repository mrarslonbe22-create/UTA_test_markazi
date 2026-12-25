// Sozlash tugamagan bo'lsa ko'rinadigan sahifa: nima yetishmayotganini aytadi, qiymatlarni ko'rsatmaydi
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const page = (list) => `<!doctype html><html lang="uz"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="20"><title>UTA test markazi: sozlash</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1020;color:#edf0fb;font:17px/1.5 system-ui,sans-serif}main{max-width:560px;padding:24px}h1{font-size:28px;margin:0 0 8px}p{color:#98a1c0;margin:0 0 18px}li{background:#141b33;border:1px solid #252f52;border-radius:16px;padding:14px 16px;margin:0 0 10px;list-style:none}ul{padding:0;margin:0 0 18px}b{color:#ffc247}</style>
<main>${!list.length ? '<h1>Ilova ishga tushyapti</h1><p>Bir necha soniya kuting, sahifa o\'zi yangilanadi.</p>' : `<h1>Ozgina qoldi</h1><p>Ilova ishga tushishi uchun Render'da xizmatning <b>Environment</b> bo'limiga quyidagilarni kiriting va saqlang.</p><ul>${list.map(([k, v]) => `<li><b>${esc(k)}</b><br>${esc(v)}</li>`).join('')}</ul><p>Saqlagach server o'zi qayta yonadi. Bu sahifa o'zi yangilanadi.</p>`}</main></html>`;

export const setupHandler = (list) => (req, res) => {
  if (req.url === '/health') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true,"setup":true}'); }
  res.writeHead(503, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(page(list()));
};

export function dbProblem(e) {
  const c = e.code || '', m = String(e.message || '');
  if (c === '28P01' || /password authentication|SASL/i.test(m)) return "Baza paroli noto'g'ri. Supabase → Connect → Reset database password orqali yangilang va DATABASE_PASSWORD ga qo'ying.";
  if (['ENOTFOUND', 'ENETUNREACH', 'EHOSTUNREACH', 'EAI_AGAIN'].includes(c) || e.errors?.some((x) => x.code === 'ENETUNREACH')) return "Bazaga yo'l topilmadi. Direct connection emas, Session pooler manzilini qo'ying.";
  if (/tenant|user not found/i.test(m)) return "Supabase bu loyihani tanimadi. Session pooler manzilini boshidan oxirigacha qayta nusxalang.";
  if (['ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET'].includes(c) || /timeout/i.test(m)) return "Baza javob bermayapti. Supabase loyihasi to'xtab qolmaganini tekshiring. Har 30 soniyada qayta urinyapman.";
  if (c === 'ERR_INVALID_URL') return "Manzil noto'g'ri yozilgan. Session pooler manzilini qayta nusxalang.";
  return `Bazaga ulanib bo'lmadi (${c || e.name}). Manzilni tekshiring.`;
}
