import { html, useState, useEffect, useRef, useMemo, useBack, haptic, api, back } from './core.js';

/* ---------- Belgilar ---------- */
const P = {
  sheet: 'M6 3h9l4 4v14H6zM9 11h2M9 15h2M14 11h2M14 15h2', book: 'M4 5c3-1.5 6-1 8 .8V20c-2-1.8-5-2.3-8-.8zM20 5c-3-1.5-6-1-8 .8V20c2-1.8 5-2.3 8-.8z',
  pen: 'M4 20l1-4L16.5 4.500a2 2 0 0 1 3 3L8 19zM14 7l3 3', rank: 'M5 20v-7h4v7M10 20V5h4v15M15 20v-10h4v10M3 20h18', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.5-6 8-6s8 2 8 6',
  plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', check: 'M5 12.500l4.5 4.500L19 7.5', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.500h.01', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', send: 'M21 4L3 11l6 2.500L20 5 11.5 15 11 20l3-3.5 4 3z', play: 'M8 5.500v13l10-6.500z', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5',
  spark: 'M12 3l1.8 5.200L19 10l-5.2 1.800L12 17l-1.8-5.200L5 10l5.2-1.800zM18.5 16l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z', gear: 'M12 15.500a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM12 2.500v3M12 18.500v3M2.5 12h3M18.5 12h3M5.3 5.300l2.1 2.100M16.6 16.600l2.1 2.100M18.7 5.300l-2.1 2.100M7.4 16.600l-2.1 2.1',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5', share: 'M12 15V4M8 7.500L12 3.500l4 4M5 12v8h14v-8', flag: 'M6 21V4h11l-2 4 2 4H6', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 14.500a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', up: 'M12 19V6M6 11l6-6 6 6', down: 'M12 5v13M6 13l6 6 6-6', bell: 'M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4', key: 'M15 13a4.5 4.5 0 1 0-4.3-3.200L4 16.500V20h3.500v-2.500H10V15l1.7-1.700c.9.5 2 .7 3.3-.3zM15.5 8.500h.01', text: 'M5 6h14M5 11h14M5 16h9', people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.5 3-5 6.5-5s6.5 1.5 6.5 5M16 4.500a3.5 3.5 0 0 1 0 6.300M18 15.300c2.2.6 3.5 2.1 3.5 4.7', out: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4', ticket: 'M4 7h16v4a1.5 1.5 0 0 0 0 3v4H4v-4a1.5 1.5 0 0 0 0-3zM14 7v11'
};
export const Icon = ({ n, s }) => html`<svg class=${`i ${s ? 's' : ''}`} viewBox="0 0 24 24" aria-hidden="true"><path d=${P[n]} /></svg>`;
export const Emo = ({ n, s = 24 }) => html`<img class="emo" src=${`/img/e/${n}.svg`} alt="" width=${s} height=${s} />`;
export const Logo = ({ s = 60 }) => html`<span class="logo" style=${`width:${s}px;height:${s}px`} aria-hidden="true"><${Emo} n="cap" s=${Math.round(s * 0.6)} /></span>`;
// Har fanning o'z belgisi va rangi bor
const SUBJ = { matematika: ['ruler', '#5b57f0'], fizika: ['magnet', '#e0453f'], kimyo: ['flask', '#0d9488'], biologiya: ['dna', '#16a34a'], tarix: ['temple', '#c2660c'], huquq: ['scale', '#8b45ef'], 'ona-tili': ['book', '#0284c7'], 'rus-tili': ['dolls', '#db2777'], 'ingliz-tili': ['uk', '#3157d5'] };
export const color = (slug) => SUBJ[slug]?.[1] || '#5b57f0';
export const SubIcon = ({ slug, small }) => html`<span class=${`tile ${small ? 's' : ''}`} style=${`--c:${color(slug)}`} aria-hidden="true"><${Emo} n=${SUBJ[slug]?.[0] || 'books'} s=${small ? 24 : 29} /></span>`;
export const Theme = () => { const [t, setT] = useState(document.documentElement.dataset.theme); return html`<button type="button" class="sq" aria-label=${t === 'dark' ? 'Kunduzgi rejim' : 'Tungi rejim'} onClick=${() => setT(window.utaTheme())}><${Emo} n=${t === 'dark' ? 'sun' : 'moon'} s=${22} /></button>`; };

/* ---------- Xabarchalar ---------- */
let push = () => {};
export const toast = (text, bad) => push({ text, bad, id: Math.random() });
export const fail = (e) => { haptic('error'); toast(e.message || 'Xato chiqdi', true); };
export function Toasts() {
  const [list, setList] = useState([]);
  push = (t) => { setList((l) => [...l.slice(-1), t]); setTimeout(() => setList((l) => l.filter((x) => x.id !== t.id)), t.bad ? 5000 : 3000); };
  return html`<div class="toasts" role="status" aria-live="polite">${list.map((t) => html`<div key=${t.id} class=${`toast ${t.bad ? 'bad' : ''}`}>${t.text}</div>`)}</div>`;
}

/* ---------- Formulalar ---------- */
let katex = null; const waiters = new Set();
const needKatex = () => { if (katex === null) { katex = false; import('/vendor/katex/katex.mjs').then((m) => { katex = m.default; waiters.forEach((f) => f()); }).catch(() => { katex = null; }); } };
const cache = new Map();
const texHtml = (src, block) => {
  const k = (block ? 'b' : 'i') + src;
  if (!cache.has(k)) { if (cache.size > 1500) cache.clear(); cache.set(k, katex.renderToString(src, { displayMode: block, throwOnError: false, trust: false, strict: false, maxSize: 20, maxExpand: 200, errorColor: 'currentColor' })); }
  return cache.get(k);
};
export function Tex({ text, big }) {
  const src = String(text ?? ''), has = src.includes('$');
  const [, f] = useState(0);
  useEffect(() => { if (!has || katex) return; needKatex(); const g = () => f((n) => n + 1); waiters.add(g); return () => waiters.delete(g); }, [has]);
  if (!has) return src;
  return src.split(/(\$\$[^$]+\$\$|\$[^$\n]+\$)/g).map((p) => {
    const block = p.startsWith('$$') && p.length > 4, m = block ? p.slice(2, -2) : /^\$[^$\n]+\$$/.test(p) ? p.slice(1, -1) : null;
    // Formuladan keyingi nuqta yangi qatorga tushib qolmasin
    return m === null || !katex ? (m ?? p.replace(/^(?=[.,;:!?)%])/, '\u2060')) : html`<span dangerouslySetInnerHTML=${{ __html: texHtml(big ? `\\displaystyle ${m}` : m, block) }} />`;
  });
}

/* ---------- Qismlar ---------- */
export const Spin = () => html`<span class="spin" role="status" aria-label="Yuklanmoqda"></span>`;
export function Btn({ onClick, busy, cls = '', icon, children, ...p }) {
  const [wait, setWait] = useState(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const run = async (e) => { if (!onClick || wait) return; const r = onClick(e); if (r?.then) { setWait(true); try { await r; } catch (x) { fail(x); } finally { if (alive.current) setWait(false); } } };
  return html`<button type="button" class=${`btn ${cls}`} onClick=${run} disabled=${wait || busy} aria-busy=${wait || busy} ...${p}>${wait || busy ? html`<${Spin} />` : icon && html`<${Icon} n=${icon} />`}${children}</button>`;
}
export function Ava({ src, name, size = 44 }) {
  const st = `width:${size}px;height:${size}px;font-size:${size * 0.4}px`;
  return src ? html`<img class="ava" style=${st} src=${src} alt="" loading="lazy" />` : html`<span class="ava" style=${st} aria-hidden="true">${(name || '?').trim().charAt(0).toUpperCase()}</span>`;
}
export const Seg = ({ value, options, onChange, label }) => html`<div class="seg" role="group" aria-label=${label}>${options.map(([v, t]) => html`<button type="button" key=${v} aria-pressed=${String(v === value)} onClick=${() => { haptic('tap'); onChange(v); }}>${t}</button>`)}</div>`;
export const Switch = ({ checked, onChange, label, hint }) => html`<label class="switch"><span class="grow"><span style="font-weight:550">${label}</span>${hint && html`<span class="hint" style="display:block">${hint}</span>`}</span><input type="checkbox" role="switch" checked=${!!checked} onChange=${(e) => onChange(e.target.checked)} /></label>`;
let uid = 0;
export function Field({ label, hint, error, area, type = 'text', value, onInput, options, ...p }) {
  const id = useMemo(() => `f${++uid}`, []), d = hint || error ? `${id}h` : undefined;
  const c = { id, class: 'input', value: value ?? '', 'aria-describedby': d, 'aria-invalid': error ? 'true' : undefined, ...p };
  const on = (e) => onInput(e.target.value);
  return html`<div class="field"><label for=${id}>${label}</label>
    ${options ? html`<select ...${c} onChange=${on}>${options.map(([v, t]) => html`<option key=${v} value=${v} selected=${String(v) === String(value)}>${t}</option>`)}</select>`
      : area ? html`<textarea ...${c} onInput=${on}></textarea>` : type === 'password' ? html`<${Pass} c=${c} on=${on} />` : html`<input type=${type} ...${c} onInput=${on} />`}
    ${(error || hint) && html`<span id=${d} class=${`hint ${error ? 'bad' : ''}`}>${error || hint}</span>`}</div>`;
}
function Pass({ c, on }) {
  const [show, setShow] = useState(false);
  return html`<div class="pass"><input type=${show ? 'text' : 'password'} ...${c} onInput=${on} autocapitalize="none" autocorrect="off" /><button type="button" class="icon-btn" aria-label=${show ? 'Parolni yashirish' : "Parolni ko'rsatish"} aria-pressed=${String(show)} onClick=${() => setShow(!show)}><${Icon} n="eye" /></button></div>`;
}
export const Empty = ({ title, icon = 'mailbox', children }) => html`<div class="sheet empty"><${Emo} n=${icon} s=${56} /><h3>${title}</h3>${children}</div>`;
export function State({ load, children }) {
  if (load.data && !load.stale) return children(load.data);
  if (load.error && !load.stale) return html`<${Empty} title=${load.error.status === 0 ? 'Internet yo\'q' : 'Ochilmadi'}><p class="muted">${load.error.message}</p><${Btn} cls="quiet" onClick=${load.reload}>Qayta urinish</${Btn}><button type="button" class="link" onClick=${() => back()}>Orqaga</button></${Empty}>`;
  return html`<div class="load"><${Spin} /></div>`;
}
export const Head = ({ title, sub, slug, onBack, children }) => html`<header class="head"><button type="button" class="sq" aria-label="Orqaga" onClick=${() => (onBack ? onBack() : back())}><${Icon} n="back" /></button>${slug && html`<${SubIcon} slug=${slug} small />`}<div class="grow"><h1 style="font-size:1.4375rem">${title}</h1>${sub && html`<p class="muted small">${sub}</p>`}</div>${children}</header>`;

export function Modal({ title, onClose, children }) {
  const ref = useRef();
  useBack(onClose);
  useEffect(() => {
    const prev = document.activeElement, o = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; ref.current.focus();
    const key = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key !== 'Tab') return;
      const f = [...ref.current.querySelectorAll('button,input,select,textarea,a[href]')].filter((x) => !x.disabled && x.offsetParent);
      if (!f.length) return;
      if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === ref.current)) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
    };
    const el = ref.current; el.addEventListener('keydown', key);
    return () => { el.removeEventListener('keydown', key); document.body.style.overflow = o; prev?.focus?.(); };
  }, []);
  return html`<div class="shade" onClick=${(e) => e.target === e.currentTarget && onClose()}><div class="modal" role="dialog" aria-modal="true" aria-label=${title} tabindex="-1" ref=${ref} style="outline:0">
    <div class="head"><h2 class="grow">${title}</h2><button type="button" class="icon-btn" aria-label="Yopish" onClick=${onClose}><${Icon} n="x" /></button></div>${children}</div></div>`;
}
let ask = () => Promise.resolve(false);
export const confirm = (o) => ask(o);
export function Confirms() {
  const [c, setC] = useState(null);
  ask = (o) => new Promise((ok) => setC({ ...o, ok }));
  if (!c) return null;
  const end = (v) => { setC(null); c.ok(v); };
  return html`<${Modal} title=${c.title} onClose=${() => end(false)}>${c.text && html`<p>${c.text}</p>`}<div class="stack"><${Btn} cls=${c.danger ? 'danger block' : 'block'} onClick=${() => { end(true); }}>${c.yes || 'Ha'}</${Btn}><${Btn} cls="line-btn block" onClick=${() => { end(false); }}>${c.no || 'Bekor qilish'}</${Btn}></div></${Modal}>`;
}

/* ---------- Rasm: telefonda kichraytirib yuklanadi ---------- */
export async function shrink(file, max = 1400, square = false) {
  if (!file.type.startsWith('image/')) throw new Error('Rasm tanlang');
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Error("Bu rasm turi ochilmadi. JPG yoki PNG qilib ko'ring."); }
  const side = Math.min(bmp.width, bmp.height), sw = square ? side : bmp.width, sh = square ? side : bmp.height, k = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Rasm tayyorlanmadi'))), 'image/jpeg', 0.86));
}
export const uploadImage = async (file, max, square) => api('POST', '/files/image', await shrink(file, max, square), { raw: true });
export function Pick({ accept = 'image/*', multiple, onPick, cls = 'quiet sm', icon = 'image', children, busy }) {
  const ref = useRef(), [wait, setWait] = useState(false);
  const on = async (e) => { const f = [...e.target.files]; e.target.value = ''; if (!f.length) return; setWait(true); try { await onPick(multiple ? f : f[0]); } catch (x) { fail(x); } finally { setWait(false); } };
  return html`<${Btn} cls=${cls} icon=${icon} busy=${wait || busy} onClick=${() => { ref.current.click(); }}>${children}</${Btn}><input ref=${ref} type="file" accept=${accept} multiple=${multiple} hidden onChange=${on} />`;
}
export const Paid = ({ on }) => (on ? html`<span class="tag paid"><${Emo} n="star" s=${14} />Pullik</span>` : html`<span class="tag free">Bepul</span>`);
