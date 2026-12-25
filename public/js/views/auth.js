import { html, useState, useEffect, store, set, session, get, post, inTg, tg, haptic, openLink } from '../core.js';
import { Btn, Field, Logo, Theme, Emo, Seg, fail, toast } from '../ui.js';

const initData = () => tg?.initData || '';
export function enter(r) { session.set(r.token); set({ user: r.user, gate: null }); haptic('success'); }

export function Auth() {
  const [mode, setMode] = useState(store.account ? 'login' : 'register');
  if (store.config.telegram_required && !inTg) return html`<main class="page" style="min-height:100vh;align-content:center;justify-items:center;text-align:center"><${Logo} /><h1>Ilova Telegram ichida ochiladi</h1><p class="muted">Botga kiring va «Start» tugmasini bosing.</p>${store.config.bot && html`<${Btn} icon="send" onClick=${() => openLink(`https://t.me/${store.config.bot}`)}>Botni ochish</${Btn}>`}</main>`;
  const V = { register: Register, login: Login, reset: Reset }[mode];
  return html`<header class="topbar"><div><span class="brand"><${Logo} s=${38} />UTA test markazi</span><span class="grow"></span><${Theme} /></div></header>
    <main class="page wide" style="gap:26px"><section class="hero"><div class="stack" style="gap:14px"><h1>Bilimingni <em>sinab ko'r</em>, reytingda yuksal.</h1><p class="muted" style="font-size:1.0625rem;max-width:34em">Testlar, video darsliklar va kitoblar bitta ilovada. Har xatoingizni tahlili bilan ko'rasiz.</p></div>
      <div class="sheet auth stack" style="gap:18px">${mode !== 'reset' && html`<${Seg} label="Kirish usuli" value=${mode} onChange=${setMode} options=${[['login', 'Kirish'], ['register', "Ro'yxatdan o'tish"]]} />`}<${V} setMode=${setMode} /></div></section>
      <div class="pills" aria-label="Fanlar">${PILLS.map(([n, t]) => html`<span key=${n} class="pill"><${Emo} n=${n} s=${20} />${t}</span>`)}</div>
      <section class="feats">${FEATS.map(([n, t, d]) => html`<div key=${n} class="sheet feat"><span class="tile s"><${Emo} n=${n} s=${24} /></span><h3>${t}</h3><p class="small muted">${d}</p></div>`)}</section></main>`;
}
const PILLS = [['ruler', 'Matematika'], ['magnet', 'Fizika'], ['flask', 'Kimyo'], ['dna', 'Biologiya'], ['temple', 'Tarix'], ['scale', 'Huquq'], ['book', 'Ona tili'], ['dolls', 'Rus tili'], ['uk', 'Ingliz tili']];
const FEATS = [['clipboard', 'Bepul va pullik testlar', "Bepullarini cheklovsiz yeching, qolganini obuna yoki promokod bilan oching."], ['trophy', 'Umumiy reyting', "Haftalik, oylik va fanlar bo'yicha o'rningizni ko'ring."], ['up', "Shaxsiy o'sish", 'Har natija saqlanadi va grafikda ko\'rinadi.'], ['clapper', 'Darsliklar', "Video darslar, kitoblar va qo'llanmalar."]];

function Register({ setMode }) {
  const [v, setV] = useState({ full_name: '', nick: '', password: '' }), [nick, setNick] = useState(null), [err, setErr] = useState({});
  const on = (k) => (x) => { setV((o) => ({ ...o, [k]: x })); setErr((o) => ({ ...o, [k]: null })); };
  const good = /^[a-zA-Z0-9_.]{3,24}$/.test(v.nick);
  useEffect(() => {
    setNick(null); if (!good) return;
    const t = setTimeout(async () => { try { setNick((await get(`/auth/nick/${v.nick}`)).free); } catch { /* server ro'yxatdan o'tishda baribir tekshiradi */ } }, 400);
    return () => clearTimeout(t);
  }, [v.nick]);
  const submit = async () => {
    const e = {};
    if (v.full_name.trim().length < 2) e.full_name = 'Ism va familiyangizni yozing';
    if (!good) e.nick = 'Lotin harflari, raqam, _ yoki nuqta. 3–24 ta belgi.';
    if (v.password.length < 6) e.password = 'Kamida 6 ta belgi';
    setErr(e); if (Object.keys(e).length) return haptic('error');
    try { enter(await post('/auth/register', { ...v, initData: initData() })); toast('Xush kelibsiz!'); }
    catch (x) { x.status === 409 && /band/.test(x.message) ? setErr({ nick: x.message }) : fail(x); }
  };
  return html`<form class="stack" style="gap:16px" onSubmit=${(e) => { e.preventDefault(); submit(); }} novalidate>
    <${Field} label="Ism va familiya" value=${v.full_name} onInput=${on('full_name')} error=${err.full_name} autocomplete="name" maxlength="60" />
    <${Field} label="Nik" value=${v.nick} onInput=${(x) => on('nick')(x.replace(/\s/g, ''))} error=${err.nick || (nick === false ? 'Bu nik band. Boshqasini tanlang.' : '')} hint=${nick ? "Bu nik bo'sh, olishingiz mumkin" : 'Shu nik bilan kirasiz. Reytingda ham shu ko\'rinadi.'} autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="24" />
    <${Field} label="Parol" type="password" value=${v.password} onInput=${on('password')} error=${err.password} hint="Kamida 6 ta belgi" autocomplete="new-password" />
    <${Btn} cls="block" type="submit" onClick=${(e) => { e.preventDefault(); return submit(); }}>Ro'yxatdan o'tish</${Btn}></form>`;
}
function Login({ setMode }) {
  const [v, setV] = useState({ nick: store.account || '', password: '' }), [err, setErr] = useState('');
  const submit = async () => {
    if (!v.nick || !v.password) return setErr('Nik va parolni yozing');
    try { enter(await post('/auth/login', { ...v, initData: initData() })); }
    catch (x) { haptic('error'); setErr(x.message); }
  };
  return html`<form class="stack" style="gap:16px" onSubmit=${(e) => { e.preventDefault(); submit(); }} novalidate>
    <${Field} label="Nik" value=${v.nick} onInput=${(x) => { setErr(''); setV((o) => ({ ...o, nick: x.trim() })); }} autocomplete="username" autocapitalize="none" spellcheck="false" />
    <${Field} label="Parol" type="password" value=${v.password} onInput=${(x) => { setErr(''); setV((o) => ({ ...o, password: x })); }} error=${err} autocomplete="current-password" />
    <${Btn} cls="block" type="submit" onClick=${(e) => { e.preventDefault(); return submit(); }}>Kirish</${Btn}>
    ${store.account && html`<button type="button" class="link" style="justify-self:center" onClick=${() => setMode('reset')}>Parol esimda yo'q</button>`}</form>`;
}
function Reset({ setMode }) {
  const [p, setP] = useState('');
  const submit = async () => { if (p.length < 6) throw new Error('Parol kamida 6 ta belgi'); enter(await post('/auth/reset', { password: p, initData: initData() })); toast('Yangi parol saqlandi'); };
  return html`<div class="stack" style="gap:16px"><h2>Yangi parol</h2><p>Bu Telegram akkaunt <b>${store.account}</b> nikiga ulangan, shuning uchun eski parolsiz yangilay olasiz.</p>
    <${Field} label="Yangi parol" type="password" value=${p} onInput=${setP} hint="Kamida 6 ta belgi" autocomplete="new-password" />
    <${Btn} cls="block" onClick=${submit}>Saqlash va kirish</${Btn}><button type="button" class="link" style="justify-self:center" onClick=${() => setMode('login')}>Ortga</button></div>`;
}

// Majburiy kanallar
export function Gate() {
  const list = store.gate || [];
  const check = async () => {
    const { channels } = await post('/gate/check');
    if (!channels.length) { haptic('success'); return set({ gate: null }); }
    set({ gate: channels }); haptic('error'); toast(`Hali qo'shilmagansiz: ${channels.map((c) => c.title).join(', ')}`, true);
  };
  useEffect(() => { const f = () => { if (!document.hidden) post('/gate/check').then((r) => { if (!r.channels.length) set({ gate: null }); }).catch(() => {}); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  return html`<main class="page" style="gap:24px;padding-top:calc(40px + var(--top))"><${Logo} /><div class="stack tight"><h1>Avval kanallarga qo'shiling</h1><p class="muted">Qo'shilgach shu yerga qayting va «Tekshirish»ni bosing.</p></div>
    <div class="sheet">${list.map((c) => html`<button type="button" key=${c.id} class="line" onClick=${() => openLink(c.url)}><span class="tile s"><${Emo} n="horn" s=${24} /></span><span class="grow title">${c.title}</span><span class="link">Qo'shilish</span></button>`)}</div>
    <${Btn} cls="block" onClick=${check}>Tekshirish</${Btn}></main>`;
}
