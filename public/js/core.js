import { html, render, useState, useEffect, useRef, useCallback, useMemo } from '/vendor/htm/standalone.module.js';
export { html, render, useState, useEffect, useRef, useCallback, useMemo };

/* ---------- Telegram ---------- */
export const tg = window.Telegram?.WebApp;
export const inTg = !!tg && !!tg.initData;
const ver = (v) => !!tg?.isVersionAtLeast?.(v);
export const haptic = (kind) => { if (inTg && ver('6.1')) kind === 'tap' ? tg.HapticFeedback.selectionChanged() : tg.HapticFeedback.notificationOccurred(kind); };
export function openLink(url) {
  if (inTg && /^https:\/\/t\.me\//.test(url)) tg.openTelegramLink(url);
  else if (inTg) tg.openLink(url); else window.open(url, '_blank', 'noopener');
}
// Test yechayotganda yoki tahrirlayotganda ilova adashib yopilib ketmasin
export function useGuard(on) {
  useEffect(() => {
    if (!on) return;
    if (inTg && ver('6.2')) tg.enableClosingConfirmation();
    if (inTg && ver('7.7')) tg.disableVerticalSwipes();
    const warn = (e) => { if (!inTg) e.preventDefault(); };
    addEventListener('beforeunload', warn);
    return () => { if (inTg && ver('6.2')) tg.disableClosingConfirmation(); if (inTg && ver('7.7')) tg.enableVerticalSwipes(); removeEventListener('beforeunload', warn); };
  }, [on]);
}

/* ---------- Umumiy holat ---------- */
const subs = new Set();
export const store = { user: null, config: { tariffs: [], contact: '' }, gate: null, account: null, tgName: '', fatal: null, ready: false };
let version = 0;
export function set(patch) { Object.assign(store, patch); version++; subs.forEach((f) => f()); }
// Chizilgandan obuna bo'lguncha o'tgan qisqa vaqtdagi o'zgarish ham o'tkazib yuborilmaydi
export function useStore() {
  const [, f] = useState(0), drawn = version;
  useEffect(() => { const g = () => f((n) => n + 1); subs.add(g); if (version !== drawn) g(); return () => subs.delete(g); }, []);
  return store;
}

/* ---------- Server ---------- */
const KEY = 'uta_token';
const mem = {};
export const local = {
  get(k) { try { return localStorage.getItem(k); } catch { return mem[k] ?? null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { mem[k] = v; } },
  del(k) { try { localStorage.removeItem(k); } catch { delete mem[k]; } }
};
export const session = { get: () => local.get(KEY), set: (t) => (t ? local.set(KEY, t) : local.del(KEY)) };
export class ApiError extends Error { constructor(m, status, data) { super(m); this.status = status; this.data = data || {}; } }

export async function api(method, path, body, { raw } = {}) {
  const t = session.get();
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers: { ...(t ? { authorization: `Bearer ${t}` } : {}), ...(raw ? { 'content-type': 'application/octet-stream' } : body ? { 'content-type': 'application/json' } : {}) }, body: raw ? body : body && JSON.stringify(body) });
  } catch { throw new ApiError("Internetga ulanib bo'lmadi. Aloqani tekshirib, qayta urinib ko'ring.", 0); }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && t && !path.startsWith('/auth/')) { session.set(null); set({ user: null }); }
    if (res.status === 428) set({ gate: data.channels });
    throw new ApiError(data?.error || (res.status >= 502 ? "Server uyg'onmoqda. Bir daqiqadan keyin qayta urinib ko'ring." : "Xato chiqdi. Qayta urinib ko'ring."), res.status, data);
  }
  return data;
}
export const get = (p) => api('GET', p), post = (p, b) => api('POST', p, b || {}), put = (p, b) => api('PUT', p, b), patch = (p, b) => api('PATCH', p, b), del = (p) => api('DELETE', p);

// Ma'lumotni yuklash: kutish, xato va qayta urinish bilan
export function useLoad(path) {
  const [s, setS] = useState({ data: null, error: null, path: null });
  const n = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const me = ++n.current;
    try { const data = await get(path); if (me === n.current) setS({ data, error: null, path }); }
    catch (e) { if (me === n.current) setS((o) => ({ data: o.path === path ? o.data : null, error: e, path })); }
  }, [path]);
  useEffect(() => { load(); return () => { n.current++; }; }, [load]);
  return { data: s.data, error: s.error, stale: s.path !== path, reload: load, mutate: (f) => setS((o) => ({ ...o, data: f(o.data) })) };
}

/* ---------- Yo'nalish ---------- */
export const ROOTS = ['/', '/darslik', '/tuzish', '/reyting', '/profil'];
const read = () => { const h = location.hash; return h.startsWith('#/') ? h.slice(1) : '/'; };
let depth = 0;
const routeSubs = new Set();
const backStack = []; // Ochiq oynalar: orqaga tugmasi avval ularni yopadi
export function go(path, { replace } = {}) {
  if (replace) history.replaceState(history.state, '', `#${path}`);
  else { depth++; history.pushState({ d: depth }, '', `#${path}`); }
  scrollTo(0, 0); routeSubs.forEach((f) => f());
}
export function back(fallback = '/') { if (depth > 0) history.back(); else go(fallback, { replace: true }); }
addEventListener('popstate', (e) => { depth = e.state?.d || 0; routeSubs.forEach((f) => f()); });
addEventListener('hashchange', () => routeSubs.forEach((f) => f()));
function syncBack() {
  if (!inTg || !ver('6.1')) return;
  const show = backStack.length || !ROOTS.includes(read().split('?')[0]);
  show ? tg.BackButton.show() : tg.BackButton.hide();
}
if (inTg && ver('6.1')) tg.BackButton.onClick(() => { const top = backStack.at(-1); top ? top() : back(); });
export function useBack(fn, on = true) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => { if (!on) return; const f = () => ref.current(); backStack.push(f); syncBack(); return () => { backStack.splice(backStack.indexOf(f), 1); syncBack(); }; }, [on]);
}
export function useRoute() {
  const [r, setR] = useState(read());
  useEffect(() => { const f = () => { setR(read()); syncBack(); }; routeSubs.add(f); f(); return () => routeSubs.delete(f); }, []);
  return r;
}
export function startPath() {
  const q = new URLSearchParams(location.search).get('open') || tg?.initDataUnsafe?.start_param || '';
  const m = /^t_(\d{1,9})$/.exec(q);
  if (location.search) history.replaceState(null, '', location.pathname + (location.hash.startsWith('#/') ? location.hash : '#/'));
  else if (!location.hash.startsWith('#/')) history.replaceState(null, '', '#/');
  if (m) go(`/test/${m[1]}`);
}

/* ---------- Yozuvlar ---------- */
const TZ = 'Asia/Tashkent', MON = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
const parts = (d) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(d)).map((p) => [p.type, p.value]));
export const day = (d) => { const p = parts(d), y = parts(Date.now()).year; return `${Number(p.day)}-${MON[p.month - 1]}${p.year === y ? '' : ` ${p.year}`}`; };
export const dayTime = (d) => { const p = parts(d); return `${day(d)}, ${p.hour}:${p.minute}`; };
export const left = (d) => Math.max(0, Math.ceil((new Date(d) - Date.now()) / 864e5));
export const clock = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
export const spent = (s) => (s < 60 ? `${s} soniya` : `${Math.floor(s / 60)} daq${s % 60 ? ` ${s % 60} s` : ''}`);
export const size = (b) => (!b ? '' : b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);
export const LEVELS = { easy: 'Oson', medium: "O'rta", hard: 'Qiyin' };
export const LETTERS = 'ABCDEFGH';
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.append(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); return ok;
  }
}
