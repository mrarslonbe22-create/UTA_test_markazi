import { html, render, useEffect, useStore, useRoute, set, store, session, get, post, go, tg, inTg, startPath, ROOTS, ApiError } from './core.js';
import { Icon, Logo, Toasts, Confirms, Btn, Ava, Theme } from './ui.js';
import { Auth, Gate } from './views/auth.js';
import { Home, Subject } from './views/home.js';
import { TestInfo, Take, Result } from './views/test.js';
import { Materials } from './views/learn.js';
import { Ranking } from './views/ranking.js';
import { Profile, EditProfile, EditPassword, Subscription } from './views/profile.js';
import { Teach, NewTest, FromText, Editor, AiKeys, AiMake, TestStats } from './views/teach.js';
import { Admin, Users, Promos, Channels, AllTests, Broadcast, Settings } from './views/admin.js';

const ROUTES = [
  ['/', Home], ['/fan/:id', Subject], ['/test/:id', TestInfo], ['/yechish/:id', Take], ['/natija/:id', Result], ['/darslik', Materials], ['/reyting', Ranking],
  ['/profil', Profile], ['/profil/tahrir', EditProfile], ['/profil/parol', EditPassword], ['/obuna', Subscription],
  ['/tuzish', Teach, 'teach'], ['/yangi', NewTest, 'staff'], ['/matndan', FromText, 'staff'], ['/tahrir/:id', Editor, 'staff'], ['/natijalar/:id', TestStats, 'staff'], ['/ai', AiKeys, 'staff'], ['/ai/tuz', AiMake, 'staff'],
  ['/admin', Admin, 'owner'], ['/admin/odamlar', Users, 'owner'], ['/admin/promo', Promos, 'owner'], ['/admin/kanallar', Channels, 'owner'], ['/admin/testlar', AllTests, 'owner'], ['/admin/xabar', Broadcast, 'owner'], ['/admin/sozlama', Settings, 'owner']
].map(([p, V, need]) => ({ re: new RegExp(`^${p.replace(/:(\w+)/g, '(?<$1>[\\w-]+)')}$`), V, need }));

const allowed = (need, u) => !need || (need === 'owner' ? u.role === 'owner' : need === 'staff' ? u.staff : u.role !== 'student');

const menu = (user) => [['/', 'Bosh sahifa', 'sheet'], ['/darslik', 'Darsliklar', 'book'], ...(user.role !== 'student' ? [['/tuzish', 'Tuzish', 'pen']] : []), ['/reyting', 'Reyting', 'rank'], ['/profil', 'Profil', 'user']];
const current = (path) => (path.startsWith('/fan') ? '/' : path);
const nav = (p) => (e) => { e.preventDefault(); go(p); };
// Kompyuterda hamma sahifada, telefonda faqat asosiy bo'limlarda ko'rinadi
function Top({ path, all }) {
  const { user } = useStore(), list = [...menu(user).filter(([p]) => p !== '/profil'), ...(user.role === 'student' ? [['/obuna', 'Obuna']] : []), ...(user.role === 'owner' ? [['/admin', 'Boshqaruv']] : [])];
  const cur = path.startsWith('/admin') ? '/admin' : current(path);
  return html`<header class=${`topbar ${all ? '' : 'desk'}`}><div><a class="brand" href="#/" onClick=${nav('/')}><${Logo} s=${38} />UTA test markazi</a>
    <nav aria-label="Yuqori menyu">${list.map(([p, t]) => html`<a key=${p} href=${`#${p}`} aria-current=${cur === p ? 'page' : undefined} onClick=${nav(p)}>${t}</a>`)}</nav><span class="grow"></span><${Theme} /><a href="#/profil" aria-label="Profil" onClick=${nav('/profil')}><${Ava} src=${user.avatar} name=${user.full_name} size=${42} /></a></div></header>`;
}
function Tabs({ path }) {
  const { user } = useStore(), list = menu(user), cur = current(path);
  return html`<nav class="tabs" aria-label="Asosiy bo'limlar">${list.map(([p, t, i]) => html`<a key=${p} href=${`#${p}`} aria-current=${cur === p ? 'page' : undefined} onClick=${(e) => { e.preventDefault(); if (path !== p) go(p); }}><span><${Icon} n=${i} /></span>${p === '/' ? 'Testlar' : t}</a>`)}</nav>`;
}
function App() {
  const s = useStore(), route = useRoute(), [path, qs] = route.split('?');
  useEffect(() => { document.title = 'UTA test markazi'; }, []);
  let body, tabs = false;
  if (s.fatal) body = html`<main class="page" style="min-height:100vh;align-content:center;justify-items:center;text-align:center"><${Logo} /><h1>Ilova ochilmadi</h1><p class="muted">${s.fatal}</p><${Btn} onClick=${boot}>Qayta urinish</${Btn}></main>`;
  else if (!s.ready) body = html`<div class="boot"><${Logo} /></div>`;
  else if (!s.user) body = html`<${Auth} />`;
  else if (s.gate?.length) body = html`<${Gate} />`;
  else {
    const q = Object.fromEntries(new URLSearchParams(qs || ''));
    let hit = null;
    for (const r of ROUTES) { const m = r.re.exec(path); if (m) { hit = { ...r, p: m.groups || {} }; break; } }
    if (!hit || !allowed(hit.need, s.user)) hit = { V: Home, p: {} };
    tabs = ROOTS.includes(path) || path.startsWith('/fan/') || hit.V === Home;
    body = html`${hit.V !== Take && html`<${Top} path=${path} all=${tabs} />`}<${hit.V} key=${path} ...${hit.p} q=${q} fan=${q.fan} />`;
  }
  return html`${body}${tabs && html`<${Tabs} path=${path} />`}<${Toasts} /><${Confirms} />`;
}

async function boot() {
  set({ fatal: null, ready: false });
  try {
    const config = await get('/config'); set({ config });
    if (session.get()) {
      try { const r = await get('/me'); set({ user: r.user, gate: r.channels.length ? r.channels : null, ready: true }); return; }
      catch (e) { if (e.status === 0 || e.status >= 500) throw e; session.set(null); if (e.status === 403) throw e; }
    }
    if (inTg) {
      const r = await post('/auth/telegram', { initData: tg.initData });
      if (r.token) { session.set(r.token); const me = await get('/me'); set({ user: me.user, gate: me.channels.length ? me.channels : null }); } else set({ account: r.account, tgName: r.name });
    }
    set({ ready: true });
  } catch (e) { set({ fatal: e instanceof ApiError ? e.message : "Kutilmagan xato. Qayta urinib ko'ring.", ready: true }); if (!(e instanceof ApiError)) console.error(e); }
}
if (inTg) { tg.ready(); tg.expand(); }
startPath();
document.getElementById('app').textContent = '';
render(html`<${App} />`, document.getElementById('app'));
boot();
// Uzoq vaqt yopiq turgan ilova qaytib ochilganda obuna va kanal holati yangilanadi
let seen = Date.now();
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { seen = Date.now(); return; }
  if (store.user && Date.now() - seen > 300_000) try { const r = await get('/me'); set({ user: r.user, gate: r.channels.length ? r.channels : null }); } catch { /* keyingi so'rovda bilinadi */ }
});
