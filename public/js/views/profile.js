import { html, useState, useRef, useLoad, useStore, set, store, go, session, post, put, day, left, spent, openLink, haptic, useEffect } from '../core.js';
import { State, Icon, Emo, Btn, Field, Head, Ava, Pick, Empty, confirm, toast, uploadImage } from '../ui.js';

const ROLE = { student: "O'quvchi", teacher: "O'qituvchi", owner: 'Bosh admin' };
export function Profile() {
  const { user } = useStore(), load = useLoad('/me/progress');
  const Row = ({ icon, title, sub, to, onClick, bad }) => html`<button type="button" class="line" onClick=${onClick || (() => go(to))} style=${bad ? 'color:var(--bad)' : ''}><span class="tile s" style=${bad ? '--c:var(--bad)' : ''}>${icon === 'out' ? html`<${Icon} n="out" />` : html`<${Emo} n=${icon} s=${24} />`}</span><span class="grow"><span class="title">${title}</span>${sub && html`<br /><span class="small muted">${sub}</span>`}</span><${Icon} n="next" s /></button>`;
  const until = user.role === 'teacher' ? user.teacher_until : user.student_until;
  const subText = user.role === 'owner' ? null : user.role === 'teacher' && user.teacher_active && !until ? "O'qituvchi, muddatsiz" : until && left(until) > 0 ? `${day(until)} gacha, ${left(until)} kun qoldi` : user.credits ? `${user.credits} ta bir martalik test` : 'Obuna yo\'q';
  const logout = async () => { if (await confirm({ title: 'Akkauntdan chiqasizmi?', text: 'Keyingi safar nik va parol so\'raladi.', yes: 'Chiqish' })) { await post('/auth/logout').catch(() => {}); session.set(null); set({ user: null, account: user.nick }); } };
  return html`<main class="page tabs-on"><header class="sheet pad row" style="gap:16px"><${Ava} src=${user.avatar} name=${user.full_name} size=${72} /><div class="grow"><h1 style="font-size:1.5rem">${user.full_name}</h1><p class="muted">${user.nick}</p><span class=${`tag ${user.role === 'owner' ? 'paid' : user.premium ? 'ok' : ''}`} style="margin-top:6px">${user.role === 'owner' && html`<${Emo} n="crown" s=${15} />`}${user.role === 'student' && user.premium ? "O'quvchi, obuna faol" : ROLE[user.role]}</span></div></header>
    ${user.role === 'owner' && html`<div class="sheet"><${Row} icon="gear" title="Boshqaruv" sub="Odamlar, promokodlar, kanallar, sozlamalar" to="/admin" /></div>`}
    <${State} load=${load}>${(d) => html`<${Growth} d=${d} />`}</${State}>
    <div class="sheet">${user.role !== 'owner' && html`<${Row} icon="ticket" title="Obuna va promokod" sub=${subText} to="/obuna" />`}
      <${Row} icon="pencil" title="Profilni tahrirlash" sub="Rasm, ism, nik" to="/profil/tahrir" /><${Row} icon="key" title="Parolni o'zgartirish" to="/profil/parol" />
      <${Row} icon="chat" title="Adminga yozish" sub=${`@${store.config.contact}`} onClick=${() => openLink(`https://t.me/${store.config.contact}`)} /><${Row} icon="out" title="Chiqish" onClick=${logout} bad /></div></main>`;
}

/* ---------- O'sish jadvali ---------- */
function Growth({ d }) {
  const [sub, setSub] = useState(''), [table, setTable] = useState(false), list = d.history.filter((x) => !sub || x.subject_id === Number(sub));
  if (!d.history.length) return html`<${Empty} icon="up" title="O'sish jadvalingiz shu yerda chiqadi"><p class="muted">Birinchi testni yeching, har natija grafikka qo'shiladi.</p><${Btn} cls="quiet sm" onClick=${() => go('/')}>Test tanlash</${Btn}></${Empty}>`;
  return html`<section class="stack"><h2 class="row" style="gap:8px"><${Emo} n="up" s=${26} />O'sishim</h2>
    <div class="stats"><div><b class="num">${d.total.n}</b><span class="small muted">test yechilgan</span></div><div><b class="num">${d.total.avg}%</b><span class="small muted">o'rtacha natija</span></div><div><b class="num">${d.streak} <${Emo} n="fire" s=${20} /></b><span class="small muted">kun ketma-ket</span></div></div>
    <div class="sheet pad stack">${d.subjects.length > 1 && html`<${Field} label="Fan" value=${sub} onInput=${setSub} options=${[['', 'Hamma fanlar'], ...d.subjects.map((s) => [s.id, s.name])]} />`}
      <div class="row"><b class="grow small">Natijalar, foizda</b><button type="button" class="link small" onClick=${() => setTable(!table)}>${table ? 'Grafik' : 'Jadval'}</button></div>
      ${table ? html`<div style="max-height:320px;overflow:auto"><table class="t"><thead><tr><th>Sana</th><th>Test</th><th class="right">Natija</th></tr></thead><tbody>${[...list].reverse().map((x) => html`<tr key=${x.id}><td class="num" style="white-space:nowrap">${day(x.finished_at)}</td><td><a href=${`#/natija/${x.id}`} onClick=${(e) => { e.preventDefault(); go(`/natija/${x.id}`); }}>${x.title}</a></td><td class="right num">${x.percent}%</td></tr>`)}</tbody></table></div>` : html`<${Line} data=${list.slice(-40)} />`}</div>
    <div class="sheet pad stack"><b class="small">Fanlar bo'yicha o'rtacha</b>${d.subjects.map((s) => html`<div key=${s.id} class="stack tight"><div class="row"><span class="grow">${s.name}</span><b class="num">${s.avg}%</b></div><div class="meter"><i style=${`width:${s.avg}%`}></i></div></div>`)}</div></section>`;
}
export function Line({ data }) {
  const [hit, setHit] = useState(null), box = useRef(), [w, setW] = useState(320);
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.max(220, e.contentRect.width))); o.observe(box.current); return () => o.disconnect(); }, []);
  const H = 170, L = 30, R = 14, T = 14, B = 22, n = data.length, x = (i) => (n === 1 ? (L + w - R) / 2 : L + (i * (w - L - R)) / (n - 1)), y = (v) => T + ((100 - v) * (H - T - B)) / 100;
  const pts = data.map((p, i) => `${x(i).toFixed(1)},${y(p.percent).toFixed(1)}`), cur = hit !== null && data[hit];
  const move = (e) => { const r = box.current.getBoundingClientRect(), px = ((e.clientX - r.left) * w) / r.width; setHit(n === 1 ? 0 : Math.min(n - 1, Math.max(0, Math.round(((px - L) / (w - L - R)) * (n - 1))))); };
  const same = n > 1 && day(data[0].finished_at) === day(data[n - 1].finished_at);
  return html`<div class="chart" ref=${box} onPointerMove=${move} onPointerDown=${move} onPointerLeave=${() => setHit(null)}><svg viewBox=${`0 0 ${w} ${H}`} role="img" aria-label=${`Oxirgi ${n} ta natija. Oxirgisi ${data[n - 1].percent} foiz.`}>
    ${[0, 50, 100].map((v) => html`<g key=${v}><line x1=${L} x2=${w - R} y1=${y(v)} y2=${y(v)} stroke="var(--rule)" /><text x=${L - 6} y=${y(v) + 4} text-anchor="end">${v}</text></g>`)}
    ${n > 1 && html`<polygon points=${`${x(0)},${y(0)} ${pts.join(' ')} ${x(n - 1)},${y(0)}`} fill="var(--pen)" opacity=".1" /><polyline points=${pts.join(' ')} fill="none" stroke="var(--pen)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />`}
    ${cur && html`<line x1=${x(hit)} x2=${x(hit)} y1=${T} y2=${y(0)} stroke="var(--ink-2)" />`}
    ${[...new Set([n - 1, ...(cur ? [hit] : [])])].map((i) => html`<circle key=${i} cx=${x(i)} cy=${y(data[i].percent)} r="5" fill="var(--pen)" stroke="var(--sheet)" stroke-width="2" />`)}
    ${!cur && html`<text x=${Math.min(x(n - 1), w - 4)} y=${y(data[n - 1].percent) < 32 ? y(data[n - 1].percent) + 20 : y(data[n - 1].percent) - 11} text-anchor=${n === 1 ? 'middle' : 'end'} style="font-weight:650;font-size:13px;fill:var(--ink)">${data[n - 1].percent}%</text>`}
    <text x=${n === 1 ? x(0) : L} y=${H - 4} text-anchor=${n === 1 ? 'middle' : 'start'}>${day(data[0].finished_at)}</text>${n > 1 && !same && html`<text x=${w - R} y=${H - 4} text-anchor="end">${day(data[n - 1].finished_at)}</text>`}</svg>
    ${cur && html`<div class="tip" style=${`left:${Math.min(w - 95, Math.max(95, x(hit)))}px;${y(cur.percent) < 85 ? 'top:auto;bottom:28px' : ''}`}><b>${cur.percent}%</b>, ${cur.total} tadan ${cur.correct} ta<br />${cur.title}<br />${day(cur.finished_at)}, ${spent(cur.seconds)}</div>`}</div>`;
}

export function EditProfile() {
  const { user } = useStore(), [v, setV] = useState({ full_name: user.full_name, nick: user.nick }), [err, setErr] = useState('');
  const avatar = async (fid) => { const r = await put('/me/avatar', { file_id: fid }); set({ user: { ...store.user, avatar: r.avatar } }); toast(fid ? 'Rasm yangilandi' : 'Rasm olib tashlandi'); };
  const save = async () => {
    try { const r = await put('/me', v); set({ user: r.user }); haptic('success'); toast('Saqlandi'); go('/profil', { replace: true }); }
    catch (e) { if ([400, 409].includes(e.status)) { haptic('error'); setErr(e.message); } else throw e; }
  };
  return html`<main class="page"><${Head} title="Profilni tahrirlash" />
    <div class="row wrap" style="gap:16px"><${Ava} src=${user.avatar} name=${user.full_name} size=${88} /><div class="row wrap"><${Pick} onPick=${async (f) => avatar((await uploadImage(f, 400, true)).id)}>${user.avatar ? 'Rasmni almashtirish' : "Rasm qo'yish"}</${Pick}>${user.avatar && html`<button type="button" class="link bad" onClick=${() => avatar(null).catch((e) => toast(e.message, true))}>Olib tashlash</button>`}</div></div>
    <${Field} label="Ism va familiya" value=${v.full_name} onInput=${(x) => setV({ ...v, full_name: x })} maxlength="60" />
    <${Field} label="Nik" value=${v.nick} onInput=${(x) => { setErr(''); setV({ ...v, nick: x.replace(/\s/g, '') }); }} error=${err} hint="Kirishda ham shu nikni yozasiz. Bir nik faqat bitta odamda bo'ladi." autocapitalize="none" spellcheck="false" maxlength="24" />
    <${Btn} cls="block" onClick=${save}>Saqlash</${Btn}></main>`;
}
export function EditPassword() {
  const [v, setV] = useState({ old: '', password: '' });
  const save = async () => { if (v.password.length < 6) throw new Error('Yangi parol kamida 6 ta belgi'); await put('/me/password', v); haptic('success'); toast('Parol yangilandi. Boshqa qurilmalar chiqarildi.'); go('/profil', { replace: true }); };
  return html`<main class="page"><${Head} title="Parolni o'zgartirish" /><${Field} label="Hozirgi parol" type="password" value=${v.old} onInput=${(x) => setV({ ...v, old: x })} autocomplete="current-password" />
    <${Field} label="Yangi parol" type="password" value=${v.password} onInput=${(x) => setV({ ...v, password: x })} hint="Kamida 6 ta belgi" autocomplete="new-password" /><${Btn} cls="block" onClick=${save}>Saqlash</${Btn}></main>`;
}

/* ---------- Obuna ---------- */
const ACT = (l) => (l.action === 'credit' ? `${l.amount} ta bir martalik test qo'shildi` : l.action === 'use' ? `Bir martalik ruxsat ishlatildi` : l.action === 'cancel' ? 'Bekor qilindi' : `${l.amount} kun qo'shildi`);
export function Subscription() {
  const { user, config } = useStore(), [code, setCode] = useState(''), [err, setErr] = useState(''), log = useLoad('/me/subscription');
  const redeem = async () => {
    setErr('');
    try { const r = await post('/promo', { code }); set({ user: r.user }); setCode(''); haptic('success'); toast(r.message); log.reload(); } catch (e) { haptic('error'); setErr(e.message); }
  };
  const order = (t) => { const text = `Assalomu alaykum! UTA test markazi: «${t.name}» olmoqchiman. Nikim: ${user.nick}`; openLink(`https://t.me/${config.contact}?text=${encodeURIComponent(text)}`); };
  const cancel = async (target) => { if (await confirm({ title: 'Obunani bekor qilasizmi?', text: 'Qolgan kunlar ham kuyadi va pullik testlar darhol yopiladi. Buni qaytarib bo\'lmaydi.', yes: 'Bekor qilish', no: 'Obunani saqlash', danger: true })) { const r = await post('/me/subscription/cancel', { target }); set({ user: r.user }); log.reload(); toast('Obuna bekor qilindi'); } };
  const Card = ({ title, until, target }) => html`<div class="sheet pad row wrap"><span class="grow"><b>${title}</b><br /><span class="muted small">${day(until)} gacha, ${left(until)} kun qoldi</span></span><button type="button" class="link bad small" onClick=${() => cancel(target).catch((e) => toast(e.message, true))}>Bekor qilish</button></div>`;
  const teach = user.role === 'teacher';
  return html`<main class="page"><${Head} title="Obuna va promokod" />
    ${teach && user.teacher_active && user.teacher_until && html`<${Card} title="O'qituvchi obunasi" until=${user.teacher_until} target="teacher" />`}${teach && !user.teacher_active && html`<div class="note bad">O'qituvchi obunangiz tugagan. Testlaringiz joyida, yangi test tuzish uchun uzaytiring.</div>`}
    ${user.student_until && html`<${Card} title="O'quvchi obunasi" until=${user.student_until} target="student" />`}
    ${user.credits > 0 && html`<div class="sheet pad"><b>${user.credits} ta bir martalik test</b><br /><span class="muted small">Istalgan pullik testni bir martadan yechasiz</span></div>`}
    ${!user.premium && !user.credits && html`<p class="muted">Bepul testlar hammaga ochiq. Pullik test va darsliklar obuna bilan ochiladi.</p>`}
    <section class="sheet pad stack"><h2 class="row" style="gap:8px"><${Emo} n="ticket" s=${26} />Promokod</h2><div class="stack tight"><input class="input code" aria-label="Promokod" placeholder="UTA-XXXX-XXXX" value=${code} onInput=${(e) => { setErr(''); setCode(e.target.value.toUpperCase()); }} autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" />${err && html`<span class="hint bad" role="alert">${err}</span>`}</div><${Btn} cls="block" onClick=${redeem} disabled=${!code.trim()}>Faollashtirish</${Btn}></section>
    <section class="stack"><h2>Promokodni qanday olaman?</h2><p class="muted">Kerakli turini tanlang, admin bilan chat ochiladi. To'lovdan keyin admin promokod yuboradi.</p>
      ${config.tariffs.map((t, n) => html`<div key=${n} class=${`plan ${n === 0 ? 'gold' : ''}`}><div class="row"><${Emo} n=${t.target === 'teacher' ? 'write' : n === 0 ? 'star' : 'ticket'} s=${28} /><h3 class="grow">${t.name}</h3></div><p class="price">${t.price}</p><p class="small muted">${t.note}</p><${Btn} cls=${n === 0 ? 'sun' : 'quiet'} icon="send" onClick=${() => { order(t); }}>Adminga yozish</${Btn}></div>`)}</section>
    ${log.data?.log.length > 0 && html`<section class="stack"><h2>Tarix</h2><div class="sheet">${log.data.log.map((l, n) => html`<div key=${n} class="line" style="min-height:48px"><span class="grow">${ACT(l)}<br /><span class="small muted">${l.target === 'teacher' ? "O'qituvchi obunasi" : l.note || 'Obuna'}</span></span><span class="small muted">${day(l.created_at)}</span></div>`)}</div></section>`}</main>`;
}
