import { html, useState, useEffect, useRef, useLoad, useStore, set, go, get, post, haptic, useGuard, useBack, LEVELS, LETTERS, clock, spent, dayTime, openLink, store } from '../core.js';
import { State, Icon, Ava, Paid, Btn, Head, Tex, Modal, Field, confirm, fail, toast, Empty, Emo } from '../ui.js';

/* ---------- Test haqida ---------- */
export function TestInfo({ id }) {
  const load = useLoad(`/tests/${id}`), { user, config } = useStore();
  const start = async (credit) => {
    const { attempt } = await post(`/tests/${id}/start`, credit ? { use_credit: true } : {});
    if (credit) set({ user: { ...store.user, credits: store.user.credits - 1 } });
    go(`/yechish/${attempt}`, { replace: false });
  };
  const begin = async (t) => {
    if (t.access === 'credit' && !(await confirm({ title: 'Bir martalik ruxsat ishlatilsinmi?', text: `Sizda ${user.credits} ta bor. Bu testni bir marta yechasiz, keyin ruxsat sarflangan bo'ladi.`, yes: 'Ishlatish va boshlash' }))) return;
    await start(t.access === 'credit');
  };
  const share = async (t) => {
    const url = `https://t.me/${config.bot}?start=t_${t.id}`;
    openLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(`${t.title}. UTA test markazida yechib ko'ring:`)}`);
  };
  return html`<main class="page bar-on"><${State} load=${load}>${({ test: t, top, attempts, open }) => {
    const spentOut = !t.mine && t.attempts_limit > 0 && attempts.length >= t.attempts_limit;
    return html`<div class="stack" style="gap:20px">
    <${Head} title=${t.title} sub=${t.subject} slug=${t.slug}>${config.bot && t.status === 'published' && html`<button type="button" class="icon-btn" aria-label="Ulashish" onClick=${() => share(t)}><${Icon} n="share" /></button>`}</${Head}>
    ${t.status !== 'published' && html`<div class="note form">${t.status === 'pending' ? 'Bu test admin tasdig\'ini kutyapti.' : 'Bu qoralama. Uni faqat siz ko\'rasiz.'}</div>`}
    <div class="stats"><div><b class="num">${t.questions}</b><span class="small muted">savol</span></div><div><b class="num">${t.time_limit || '∞'}</b><span class="small muted">${t.time_limit ? 'daqiqa' : 'vaqt cheksiz'}</span></div><div><b>${LEVELS[t.level]}</b><span class="small muted">daraja</span></div></div>
    ${t.note && html`<div class="sheet pad pre">${t.note}</div>`}
    <div class="sheet"><div class="line"><${Icon} n="check" /><span class="grow">${t.feedback === 'each' ? 'Har savoldan keyin tahlil chiqadi' : t.feedback === 'end' ? 'Tahlil test oxirida ochiladi' : 'Faqat umumiy natija ko\'rsatiladi'}</span></div>
      <div class="line"><${Icon} n="rank" /><span class="grow">Reytingga birinchi urinishingiz yoziladi${t.attempts_limit ? '. Bu testni faqat bir marta yechish mumkin.' : ''}</span></div>
      <div class="line"><${Icon} n="user" /><span class="grow">Muallif: ${t.author_name}</span><${Paid} on=${t.is_paid} /></div></div>
    ${attempts.length > 0 && html`<section class="stack"><h2>Natijalaringiz</h2><div class="sheet">${attempts.map((a) => html`<button type="button" key=${a.id} class="line" onClick=${() => go(`/natija/${a.id}`)}><b class="num" style="width:52px">${a.percent}%</b><span class="grow small muted">${dayTime(a.finished_at)}, ${spent(a.seconds)}</span><${Icon} n="next" s /></button>`)}</div></section>`}
    ${top.length > 0 && html`<section class="stack"><h2>Eng yaxshi natijalar</h2><div class="sheet">${top.map((x, i) => html`<div key=${x.id} class=${`line ${x.id === user.id ? 'me' : ''}`}><span class=${`place p${i + 1}`}>${i + 1}</span><${Ava} src=${x.avatar} name=${x.full_name} size=${36} /><span class="grow clip">${x.nick}</span><span class="right num"><b>${x.percent}%</b><br /><span class="small muted">${clock(x.seconds)}</span></span></div>`)}</div></section>`}
    <div class="bar"><div>${open ? html`<${Btn} onClick=${() => go(`/yechish/${open}`)}>Davom ettirish</${Btn}>` : spentOut ? html`<${Btn} cls="quiet" onClick=${() => go(`/natija/${attempts[0].id}`)}>Natijamni ko'rish</${Btn}>`
      : t.access ? html`<${Btn} onClick=${() => begin(t)}>${attempts.length ? 'Qayta yechish' : 'Boshlash'}</${Btn}>` : html`<${Btn} cls="sun" onClick=${() => { go('/obuna'); }}><${Emo} n="lock" s=${20} />Obuna bilan ochish</${Btn}>`}</div></div></div>`; }}</${State}></main>`;
}

/* ---------- Yechish ---------- */
export function Take({ id }) {
  const [d, setD] = useState(null), [err, setErr] = useState(null), [i, setI] = useState(0), [now, setNow] = useState(Date.now()), [draft, setDraft] = useState(''), [busy, setBusy] = useState(false);
  const skew = useRef(0), done = useRef(false), pending = useRef(new Map());
  useGuard(!!d);
  const load = async () => {
    setErr(null);
    try {
      const r = await get(`/attempts/${id}`);
      if (r.finished) return go(`/natija/${id}`, { replace: true });
      skew.current = new Date(r.now) - Date.now();
      setD(r); const n = r.questions.findIndex((q) => q.answer === null); setI(n < 0 ? 0 : n);
    } catch (e) { setErr(e); }
  };
  useEffect(() => { load(); }, [id]);
  const leftSec = d?.deadline ? (new Date(d.deadline) - now - skew.current) / 1000 : null;
  useEffect(() => { if (!d?.deadline) return; const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [d?.deadline]);
  const finish = async () => {
    if (done.current) return; done.current = true;
    try { await Promise.allSettled([...pending.current.values()]); await post(`/attempts/${id}/finish`); go(`/natija/${id}`, { replace: true }); }
    catch (e) { done.current = false; throw e; }
  };
  useEffect(() => { if (leftSec !== null && leftSec <= 0 && !done.current) { toast('Vaqt tugadi'); finish().catch(fail); } }, [leftSec !== null && leftSec <= 0]);
  const q = d?.questions[i], strip = useRef();
  useEffect(() => { const b = strip.current?.children[i]; if (b) strip.current.scrollTo({ left: b.offsetLeft - strip.current.clientWidth / 2 + b.offsetWidth / 2, behavior: 'auto' }); }, [i, !!d]);
  useEffect(() => { setDraft(q?.kind === 'open' ? q.answer ?? '' : ''); scrollTo(0, 0); }, [i, d?.test.id]);
  const leave = async () => { if (await confirm({ title: 'Testdan chiqasizmi?', text: d?.deadline ? 'Javoblaringiz saqlangan, lekin vaqt to\'xtamaydi. Bosh sahifadan davom ettirasiz.' : 'Javoblaringiz saqlangan. Bosh sahifadan davom ettirasiz.', yes: 'Chiqish', no: 'Testda qolish' })) go('/', { replace: true }); };
  useBack(leave, !!d);
  if (err) return html`<main class="page"><${Empty} title="Test ochilmadi"><p class="muted">${err.message}</p><${Btn} cls="quiet" onClick=${load}>Qayta urinish</${Btn}><button type="button" class="link" onClick=${() => go('/', { replace: true })}>Bosh sahifa</button></${Empty}></main>`;
  if (!d) return html`<div class="load"><span class="spin"></span></div>`;

  const each = d.test.feedback === 'each', shown = q.right !== undefined, last = i === d.questions.length - 1;
  const patchQ = (qid, x) => setD((o) => ({ ...o, questions: o.questions.map((y) => (y.id === qid ? { ...y, ...x } : y)) }));
  const answer = async (value) => {
    if (shown || busy) return;
    const old = q.answer, cur = q; haptic('tap'); patchQ(cur.id, { answer: value });
    if (each) setBusy(true);
    // Bitta savolga ketma-ket bosilganda javoblar tartib bilan ketsin
    const p = (pending.current.get(cur.id) || Promise.resolve()).catch(() => {}).then(() => post(`/attempts/${id}/answer`, { question: cur.id, answer: value }));
    pending.current.set(cur.id, p);
    try { const r = await p; if (each) { patchQ(cur.id, r); haptic(r.right ? 'success' : 'error'); } }
    catch (e) { if (e.data.finished) return go(`/natija/${id}`, { replace: true }); patchQ(cur.id, { answer: old }); fail(e); }
    finally { if (pending.current.get(cur.id) === p) pending.current.delete(cur.id); if (each) setBusy(false); }
  };
  const saveOpen = async () => { const v = String(draft).trim(); if (q.kind === 'open' && !shown && v && v !== q.answer) await answer(v); };
  const move = async (n) => { if (!each) await saveOpen(); setI(n); };
  const empty = d.questions.filter((x) => x.answer === null && !(x.id === q.id && String(draft).trim())).length;
  const end = async () => {
    if (!each) await saveOpen();
    if (await confirm({ title: 'Testni yakunlaysizmi?', text: empty ? `${empty} ta savolga javob bermagansiz. Ular xato hisoblanadi.` : 'Hamma savolga javob berdingiz.', yes: 'Yakunlash', no: 'Tekshirib chiqaman' })) await finish();
  };
  return html`<main class="page bar-on">
    <div class="take-top"><div class="row"><button type="button" class="icon-btn" style="margin-left:-10px" aria-label="Testdan chiqish" onClick=${leave}><${Icon} n="x" /></button><span class="grow clip" style="font-weight:550">${d.test.title}</span>
      ${leftSec !== null && html`<span class=${`timer ${leftSec < 60 ? 'low' : ''}`} role="timer"><${Icon} n="clock" s />${clock(leftSec)}</span>`}</div>
      <nav class="track" aria-label="Savollar" ref=${strip}>${d.questions.map((x, n) => html`<button type="button" key=${x.id} aria-label=${`${n + 1}-savol`} aria-current=${n === i ? 'step' : undefined} class=${`${n === i ? 'now' : ''} ${x.right === true ? 'ok' : x.right === false ? 'bad' : x.answer !== null ? 'done' : ''}`} onClick=${() => move(n)}>${n + 1}</button>`)}</nav></div>
    <section class="stack" style="gap:16px" key=${q.id}><p class="muted small num">${i + 1}-savol, jami ${d.questions.length} ta</p>
      ${q.text && html`<div class="q-text"><${Tex} text=${q.text} /></div>`}${q.image && html`<img class="q-img" src=${q.image} alt="Savol rasmi" />`}
      ${q.kind === 'choice' ? html`<div class="opts" role="radiogroup" aria-label="Variantlar">${q.options.map((o, n) => {
        const on = q.answer === n, st = shown ? (n === q.correct ? 'ok' : on ? 'bad' : '') : on ? 'on' : '';
        return html`<button type="button" key=${n} class=${`opt ${st}`} role="radio" aria-checked=${String(on)} disabled=${shown || busy} onClick=${() => answer(n)}><span class=${`bubble ${st}`}><span>${st === 'ok' ? html`<${Icon} n="check" s />` : st === 'bad' ? html`<${Icon} n="x" s />` : LETTERS[n]}</span></span><span class="grow"><${Tex} big text=${o} /></span></button>`; })}</div>`
        : html`<div class="sheet pad stack"><${Field} label="Javobingiz" value=${shown ? q.answer : draft} onInput=${setDraft} disabled=${shown} placeholder="Masalan: 12" autocomplete="off" enterkeyhint="done" onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); each ? saveOpen() : move(Math.min(i + 1, d.questions.length - 1)); } }} />${each && !shown && html`<${Btn} cls="quiet" onClick=${saveOpen} busy=${busy}>Javobni tekshirish</${Btn}>`}</div>`}
        ${shown && html`<${Explain} q=${q} />`}</section>
    <div class="bar"><div>${i > 0 && html`<${Btn} cls="line-btn" onClick=${() => move(i - 1)}>Oldingi</${Btn}>`}${last ? html`<${Btn} onClick=${end}>Yakunlash</${Btn}>` : html`<${Btn} cls=${q.answer === null && !String(draft).trim() ? 'quiet' : ''} onClick=${() => move(i + 1)}>${q.answer === null && !String(draft).trim() ? "O'tkazish" : 'Keyingi'}</${Btn}>`}</div></div></main>`;
}

const Explain = ({ q }) => html`<div class="explain"><b style=${`color:var(--${q.right ? 'ok' : 'bad'})`}>${q.right ? "To'g'ri" : q.answer === null ? 'Javob berilmagan' : "Noto'g'ri"}</b>
  ${q.kind === 'open' && !q.right && html`<p>To'g'ri javob: <b><${Tex} text=${q.answers.join(' yoki ')} /></b></p>`}
  ${q.explanation && html`<div class="pre"><${Tex} text=${q.explanation} /></div>`}${q.explanation_image && html`<img class="q-img" src=${q.explanation_image} alt="Tahlil rasmi" />`}</div>`;

/* ---------- Natija ---------- */
export function Result({ id }) {
  const load = useLoad(`/attempts/${id}/result`), [only, setOnly] = useState(false), [rep, setRep] = useState(null);
  return html`<main class="page bar-on"><${State} load=${load}>${({ test: t, attempt: a, place, previous, review }) => {
    const diff = previous === null ? null : a.percent - previous, wrong = (review || []).filter((x) => !x.right).length;
    const list = (review || []).map((x, n) => ({ ...x, n: n + 1 })).filter((x) => !only || !x.right);
    return html`<div class="stack" style="gap:20px"><${Head} title="Natija" sub=${t.title} onBack=${() => go(`/test/${t.id}`, { replace: true })} />
    <section class="sheet pad stack center" style="gap:14px;padding-block:26px"><div class="ring" style=${`--p:${a.percent};--c:var(--${a.percent >= 80 ? 'ok' : a.percent >= 50 ? 'pen' : 'sun'})`}><b class="num">${a.percent}%</b></div>
      <div><h2 class="row" style="justify-content:center;gap:8px">${a.percent >= 80 ? 'Ajoyib natija!' : a.percent >= 50 ? 'Yaxshi, yana oz qoldi' : 'Xatolarni ko\'rib chiqamiz'}<${Emo} n=${a.percent >= 80 ? 'party' : a.percent >= 50 ? 'muscle' : 'books'} s=${28} /></h2><p style="margin-top:4px"><b>${a.total} tadan ${a.correct} tasi to'g'ri</b>, ${spent(a.seconds)}${a.skipped ? `, ${a.skipped} ta savol javobsiz` : ''}</p></div>
      ${diff !== null && html`<p>${diff > 0 ? html`<span class="tag ok"><${Icon} n="up" s />+${diff}%</span> Oldingi urinishdan yaxshiroq` : diff < 0 ? html`<span class="tag bad"><${Icon} n="down" s />${diff}%</span> Oldingi urinishda ${previous}% edi` : 'Oldingi urinish bilan bir xil'}</p>`}</section>
    <div class="stats"><div><b class="num">${place.place}</b><span class="small muted">o'rin, ${place.people} kishidan</span></div><div><b class="num">${place.avg}%</b><span class="small muted">hammaning o'rtachasi</span></div><div><b class="num">${a.ranked ? `+${a.correct}` : 0}</b><span class="small muted">${a.ranked ? 'reyting bali' : 'ball, qayta urinish'}</span></div></div>
    ${review ? html`<section class="stack"><div class="row"><h2 class="grow">Savollar tahlili</h2>${wrong > 0 && wrong < review.length && html`<button type="button" class="link" aria-pressed=${String(only)} onClick=${() => setOnly(!only)}>${only ? 'Hammasi' : `Faqat xatolar (${wrong})`}</button>`}</div>
      ${list.map((x) => html`<article key=${x.id} class="sheet pad stack"><div class="stack"><div class="row"><b class="grow muted small">${x.n}-savol</b><button type="button" class="icon-btn" style="margin:-8px -10px -8px 0" aria-label="Savolda xato bor deb xabar berish" onClick=${() => setRep(x)}><${Icon} n="flag" s /></button></div>
          ${x.text && html`<div class="pre"><${Tex} text=${x.text} /></div>`}${x.image && html`<img class="q-img" src=${x.image} alt="Savol rasmi" loading="lazy" />`}</div>
        ${x.kind === 'choice' ? x.options.map((o, n) => html`<div key=${n} class=${`opt flat ${n === x.correct ? 'ok' : n === x.answer ? 'bad' : ''}`}><span class=${`bubble ${n === x.correct ? 'ok' : n === x.answer ? 'bad' : ''}`} style="width:32px;height:32px"><span>${n === x.correct ? html`<${Icon} n="check" s />` : n === x.answer ? html`<${Icon} n="x" s />` : LETTERS[n]}</span></span><span class="grow"><${Tex} big text=${o} /></span>${n === x.answer && html`<span class="small muted">sizniki</span>`}</div>`) : html`<div class="opt flat"><span class="grow">Javobingiz: <b>${x.answer ?? "yo'q"}</b></span></div>`}
        <${Explain} q=${x} /></article>`)}</section>` : html`<div class="note">Bu testda muallif tahlilni yopib qo'ygan.</div>`}
    <div class="bar"><div>${!t.attempts_limit && t.status === 'published' && html`<${Btn} cls="line-btn" onClick=${() => go(`/test/${t.id}`, { replace: true })}>Qayta yechish</${Btn}>`}<${Btn} onClick=${() => go(`/fan/${t.subject_id}`, { replace: true })}>Boshqa testlar</${Btn}></div></div></div>`; }}</${State}>
    ${rep && html`<${Report} q=${rep} onClose=${() => setRep(null)} />`}</main>`;
}
function Report({ q, onClose }) {
  const [t, setT] = useState('');
  return html`<${Modal} title=${`${q.n}-savolda xato bormi?`} onClose=${onClose}><${Field} area label="Nima xato?" value=${t} onInput=${setT} placeholder="Masalan: to'g'ri javob B bo'lishi kerak" maxlength="500" />
    <${Btn} cls="block" onClick=${async () => { await post(`/questions/${q.id}/report`, { text: t }); toast('Xabar test muallifiga yuborildi'); onClose(); }}>Yuborish</${Btn}></${Modal}>`;
}
