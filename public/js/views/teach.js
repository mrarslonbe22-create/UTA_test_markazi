import { html, useState, useEffect, useRef, useLoad, useStore, go, get, post, put, patch, del, api, local, useGuard, useBack, haptic, openLink, LEVELS, LETTERS, clock, dayTime, size } from '../core.js';
import { State, Icon, Emo, SubIcon, Btn, Field, Head, Seg, Switch, Tex, Modal, Pick, Empty, Ava, Paid, confirm, toast, fail, shrink, uploadImage } from '../ui.js';
import { parseText } from '../parse.js';

const STATUS = { draft: ['Qoralama', ''], pending: ['Tasdiq kutmoqda', 'paid'], published: ["E'lon qilingan", 'ok'] };

/* ---------- Testlarim ---------- */
export function Teach() {
  const { user } = useStore(), [all, setAll] = useState(false), load = useLoad(user.staff ? `/teacher/tests${all ? '?all=1' : ''}` : null);
  if (!user.staff) return html`<main class="page tabs-on"><h1>Test tuzish</h1><${Empty} title="O'qituvchi obunangiz tugagan"><p class="muted">Tuzgan testlaringiz saqlanib turibdi. Uzaytirilgach yana ochiladi.</p><${Btn} onClick=${() => go('/obuna')}>Uzaytirish</${Btn}></${Empty}></main>`;
  return html`<main class="page tabs-on"><header class="head"><h1 class="grow row" style="gap:10px"><${Emo} n="write" s=${34} />Test tuzish</h1>${user.perms.ai && html`<button type="button" class="link" onClick=${() => go('/ai')}><${Icon} n="key" s />AI kalitlarim</button>`}</header>
    <${Btn} cls="block" icon="plus" onClick=${() => go('/yangi')}>Yangi test</${Btn}>
    ${user.role === 'owner' && html`<${Seg} label="Kimning testlari" value=${all} onChange=${setAll} options=${[[false, 'Meniki'], [true, 'Hammaniki']]} />`}
    <${State} load=${load}>${({ tests }) => (tests.length ? html`<div class="sheet">${tests.map((t) => html`<div key=${t.id} class="line"><${SubIcon} slug=${t.slug} small /><button type="button" class="grow" onClick=${() => go(`/tahrir/${t.id}`)}><span class="title">${t.title}</span><br /><span class="small muted">${t.subject}, ${t.questions} savol${all ? `, ${t.author}` : ''}</span><br /><span class="row wrap" style="gap:6px;margin-top:4px"><span class=${`tag ${STATUS[t.status][1]}`}>${STATUS[t.status][0]}</span>${t.is_paid && html`<${Paid} on />`}${t.reports > 0 && html`<span class="tag bad">${t.reports} ta xato xabari</span>`}</span></button>
        ${t.status !== 'draft' && html`<button type="button" class="link small" onClick=${() => go(`/natijalar/${t.id}`)}><${Icon} n="rank" s />${t.plays}</button>`}</div>`)}</div>` : html`<${Empty} icon="memo" title="Hali test tuzmagansiz"><p class="muted">Savollarni qo'lda yozing, matndan qo'ying yoki AI'ga kitob va rasm bering.</p></${Empty}>`)}</${State}></main>`;
}
export function NewTest() {
  const { user } = useStore(), saved = local.get('draft:new');
  const C = ({ icon, title, text, to, ai }) => html`<button type="button" class=${`sheet choice ${ai ? 'ai' : ''}`} onClick=${() => go(to)}><span class="tile"><${Emo} n=${icon} s=${30} /></span><span><span class="title" style="font-size:1.125rem">${title}</span><br /><span class="small muted">${text}</span></span><${Icon} n="next" s /></button>`;
  return html`<main class="page"><${Head} title="Yangi test" />${saved && html`<button type="button" class="note row" onClick=${() => go('/tahrir/new')}><${Icon} n="pen" /><span class="grow">Saqlanmagan testingiz bor</span><span class="link">Davom etish</span></button>`}
    <div class="stack">${user.perms.ai && html`<${C} ai icon="robot" title="AI bilan" text="Mavzu yozing yoki kitob, rasm, PDF, Word yuklang" to="/ai/tuz" />`}<${C} icon="pencil" title="Qo'lda" text="Savol, variant, rasm va formulani o'zingiz kiritasiz" to="/tahrir/new?toza=1" /><${C} icon="clipboard" title="Tayyor matndan" text="Word yoki Telegramdagi testni nusxalab qo'ying" to="/matndan" /></div></main>`;
}
export function FromText() {
  const [t, setT] = useState(''), list = t.trim() ? parseText(t) : [], bad = list.filter((q) => (q.kind === 'choice' ? q.correct < 0 || q.options.length < 2 : false)).length;
  return html`<main class="page bar-on"><${Head} title="Tayyor matndan" /><${Field} area label="Test matni" value=${t} onInput=${setT} style="min-height:280px" placeholder=${"1. 2+2 nechaga teng?\nA) 3\n*B) 4\nC) 5\nIzoh: 2 va 2 ning yig'indisi 4\n\n2. Poytaxtimiz qaysi shahar?\nA) Toshkent\nB) Buxoro\nJavob: A"} hint="To'g'ri variant oldiga * qo'ying yoki «Javob: B» deb yozing. Formulani $ belgisi ichida yozing: $x^2$" />
    ${list.length > 0 && html`<div class="note ${bad ? 'form' : 'ok'}"><b>${list.length} ta savol topildi.</b>${bad ? ` ${bad} tasida to'g'ri javob belgilanmagan, keyingi oynada belgilaysiz.` : ''}</div>`}
    <div class="bar"><div><${Btn} disabled=${!list.length} onClick=${() => { local.set('import', JSON.stringify({ questions: list })); go('/tahrir/new?import=1', { replace: true }); }}>Davom etish</${Btn}></div></div></main>`;
}

/* ---------- Tahrirlash ---------- */
let k = 0;
const newQ = (kind = 'choice') => ({ _k: `n${++k}`, kind, text: '', options: ['', '', '', ''], correct: -1, answers: [''], explanation: '', image: null, image_id: null, explanation_image: null, explanation_image_id: null });
const adopt = (q) => ({ ...newQ(q.kind), ...q, options: q.options?.length ? q.options : ['', '', '', ''], answers: q.answers?.length ? q.answers : [''], _k: `n${++k}` });
const ready = (q) => (!!q.text.trim() || !!q.image_id) && (q.kind === 'open' ? q.answers.some((a) => a.trim()) : q.options.length > 1 && q.options.every((o) => o.trim()) && new Set(q.options.map((o) => o.trim())).size === q.options.length && q.correct >= 0);
const BLANK = { title: '', subject_id: '', note: '', level: 'medium', is_paid: false, time_limit: 20, feedback: 'end', attempts_limit: 0, shuffle: true, status: 'draft' };

export function Editor({ id, q: query }) {
  const isNew = id === 'new', key = `draft:${id}`, subs = useLoad('/subjects'), { user } = useStore();
  const [t, setT] = useState(null), [qs, setQs] = useState([]), [open, setOpen] = useState(null), [dirty, setDirty] = useState(false), [err, setErr] = useState(null);
  useGuard(dirty);
  useEffect(() => { (async () => {
    try {
      let base = { ...BLANK }, list = [], touched = false;
      const imp = query.import && local.get('import'), draft = !query.toza && !imp && local.get(key);
      if (draft) { const d = JSON.parse(draft); base = d.t; list = d.qs; touched = true; if (!isNew) toast('Saqlanmagan o\'zgarishlar tiklandi'); }
      else if (!isNew) { const r = await get(`/teacher/tests/${id}`); base = r.test; list = r.questions; }
      if (imp) { const d = JSON.parse(imp); base = { ...base, title: d.title || '', subject_id: d.subject_id || '', level: d.level || base.level }; list = d.questions; touched = true; local.del('import'); }
      setT(base); setQs(list.map(adopt)); setDirty(touched);
    } catch (e) { setErr(e); }
  })(); }, [id]);
  // Internet uzilsa yoki ilova yopilsa ham yozganlaringiz telefonda qoladi
  useEffect(() => { if (!dirty || !t) return; const x = setTimeout(() => { try { local.set(key, JSON.stringify({ t, qs })); } catch { /* xotira to'la */ } }, 500); return () => clearTimeout(x); }, [t, qs, dirty]);
  const leave = async () => { if (!dirty || await confirm({ title: 'Saqlamasdan chiqasizmi?', text: 'O\'zgarishlar shu telefonda qoladi, keyin davom ettirasiz.', yes: 'Chiqish', no: 'Tahrirda qolish' })) go('/tuzish', { replace: true }); };
  useBack(leave);
  if (err) return html`<main class="page"><${Head} title="Test" /><${Empty} title="Ochilmadi"><p class="muted">${err.message}</p></${Empty}></main>`;
  if (!t) return html`<div class="load"><span class="spin"></span></div>`;
  const on = (f) => (v) => { setDirty(true); setT((o) => ({ ...o, [f]: v })); }, edit = (f) => { setDirty(true); setQs(f); };
  const save = async (publish) => {
    const missing = qs.findIndex((q) => !ready(q));
    if (t.title.trim().length < 3) throw new Error('Test nomini yozing');
    if (!t.subject_id) throw new Error('Fanni tanlang');
    if (publish && !qs.length) throw new Error("Kamida bitta savol qo'shing");
    if (publish && missing >= 0) { setOpen(missing); throw new Error(`${missing + 1}-savol to'liq emas`); }
    const body = { ...t, publish, questions: qs.map(({ _k, image, explanation_image, ...q }) => q) };
    const r = isNew ? await post('/teacher/tests', body) : await put(`/teacher/tests/${id}`, body);
    local.del(key); setDirty(false); haptic('success');
    toast(r.status === 'published' ? "E'lon qilindi" : r.status === 'pending' ? 'Admin tasdig\'iga yuborildi' : 'Qoralama saqlandi');
    go('/tuzish', { replace: true });
  };
  const remove = async () => { if (await confirm({ title: "Testni o'chirasizmi?", text: "Test o'quvchilarga ko'rinmaydi. Ularning natijasi va reytingi saqlanib qoladi.", yes: "O'chirish", danger: true })) { await del(`/teacher/tests/${id}`); local.del(key); toast("O'chirildi"); go('/tuzish', { replace: true }); } };
  const swap = (a, b) => edit((l) => { const x = [...l]; [x[a], x[b]] = [x[b], x[a]]; return x; });
  return html`<main class="page bar-on"><${Head} title=${isNew ? 'Yangi test' : 'Testni tahrirlash'} onBack=${leave} />
    <section class="stack" style="gap:16px"><${Field} label="Test nomi" value=${t.title} onInput=${on('title')} maxlength="120" placeholder="Masalan: Kvadrat tenglamalar" />
      <${Field} label="Fan" value=${t.subject_id} onInput=${(v) => on('subject_id')(Number(v) || '')} options=${[['', 'Tanlang'], ...(subs.data?.subjects || []).map((s) => [s.id, s.name])]} />
      <${Field} area label="Izoh (ixtiyoriy)" value=${t.note} onInput=${on('note')} placeholder="O'quvchi testdan oldin o'qiydi" maxlength="1000" />
      <div class="two"><${Field} label="Vaqt, daqiqa" type="number" inputmode="numeric" min="0" max="600" value=${t.time_limit} onInput=${(v) => on('time_limit')(v === '' ? '' : Number(v))} hint="0 bo'lsa cheksiz" /><${Field} label="Daraja" value=${t.level} onInput=${on('level')} options=${Object.entries(LEVELS)} /></div>
      <${Field} label="Tahlil qachon ko'rinadi" value=${t.feedback} onInput=${on('feedback')} options=${[['each', 'Har savoldan keyin'], ['end', 'Test oxirida'], ['none', "Ko'rsatilmaydi, faqat natija"]]} />
      <div class="sheet" style="padding:4px 16px">${user.perms.paid && html`<${Switch} label="Pullik test" hint="Obuna yoki bir martalik ruxsat bilan ochiladi" checked=${t.is_paid} onChange=${on('is_paid')} />`}<${Switch} label="Faqat bir marta yechiladi" checked=${t.attempts_limit > 0} onChange=${(v) => on('attempts_limit')(v ? 1 : 0)} /><${Switch} label="Savol va variantlarni aralashtirish" checked=${t.shuffle} onChange=${on('shuffle')} /></div></section>
    <section class="stack"><div class="row"><h2 class="grow">Savollar${qs.length ? `: ${qs.length} ta` : ''}</h2>${user.perms.ai && html`<button type="button" class="link" onClick=${() => { local.set(key, JSON.stringify({ t, qs })); go(`/ai/tuz?test=${id}`); }}><${Icon} n="spark" s />AI bilan qo'shish</button>`}</div>
      ${qs.length > 0 && html`<div class="sheet">${qs.map((q, i) => html`<div key=${q._k} class="line"><button type="button" class="row grow" onClick=${() => setOpen(i)}><span class=${`bubble ${ready(q) ? 'on' : ''}`}><span>${i + 1}</span></span><span class="grow"><span style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${q.text ? html`<${Tex} text=${q.text} />` : q.image ? 'Rasmli savol' : "Bo'sh savol"}</span>${!ready(q) && html`<span class="small" style="color:var(--bad)">To'ldirilmagan</span>`}${q.image && html` <span class="small muted">Rasm bor</span>`}</span></button>
        <button type="button" class="icon-btn" aria-label=${`${i + 1}-savolni yuqoriga surish`} disabled=${!i} style=${i ? '' : 'visibility:hidden'} onClick=${() => swap(i, i - 1)}><${Icon} n="up" s /></button></div>`)}</div>`}
      <${Btn} cls="quiet block" icon="plus" onClick=${() => { edit((l) => [...l, newQ()]); setOpen(qs.length); }}>Savol qo'shish</${Btn}></section>
    ${!isNew && html`<${Btn} cls="danger block" onClick=${remove}>Testni o'chirish</${Btn}>`}
    ${open !== null && qs[open] && html`<${Question} key=${qs[open]._k} q=${qs[open]} n=${open + 1} total=${qs.length} set=${(p) => edit((l) => l.map((x, i) => (i === open ? { ...x, ...p } : x)))} onClose=${() => setOpen(null)}
      onNext=${() => { if (open === qs.length - 1) edit((l) => [...l, newQ(qs[open].kind)]); setOpen(open + 1); }} onRemove=${() => { edit((l) => l.filter((_, i) => i !== open)); setOpen(null); }} />`}
    <div class="bar"><div><${Btn} cls="line-btn" onClick=${() => save(false)}>${t.status === 'published' ? "Yopib qo'yish" : 'Qoralama'}</${Btn}><${Btn} onClick=${() => save(true)}>${t.status === 'published' ? 'Saqlash' : "E'lon qilish"}</${Btn}></div></div></main>`;
}

/* Formula tugmalari: o'qituvchi LaTeX bilmasa ham kasr va ildiz yoza oladi */
const TEX = [['a/b', '\\frac{a}{b}', 'kasr'], ['x²', 'x^{2}', 'daraja'], ['√x', '\\sqrt{x}', 'ildiz'], ['H₂O', 'H_{2}O', 'pastki indeks'], ['·', ' \\cdot ', "ko'paytirish"], ['÷', ' \\div ', "bo'lish"], ['≤', ' \\leq ', 'kichik yoki teng'], ['≥', ' \\geq ', 'katta yoki teng'], ['≠', ' \\neq ', 'teng emas'], ['π', '\\pi ', 'pi'], ['∠', '\\angle ', 'burchak'], ['90°', '90^{\\circ}', 'gradus'], ['→', ' \\rightarrow ', 'reaksiya'], ['∫', '\\int_{a}^{b} ', 'integral'], ['log', '\\log_{a} b', 'logarifm'], ['Δ', '\\Delta ', 'delta'], ['{', '\\begin{cases} x+y=1 \\\\ x-y=0 \\end{cases}', 'tenglamalar sistemasi']];
function TexField({ value, onInput, area, label, ...p }) {
  const box = useRef(), [bar, setBar] = useState(false);
  const insert = (tex) => {
    const el = box.current.querySelector('textarea,input'), a = el.selectionStart ?? value.length, b = el.selectionEnd ?? a, before = value.slice(0, a);
    const inside = (before.match(/\$/g) || []).length % 2 === 1, add = inside ? tex : `$${tex.trim()}$`;
    onInput(before + add + value.slice(b)); haptic('tap');
    const pos = a + add.length - (inside ? 0 : 1);
    setTimeout(() => { el.focus(); el.setSelectionRange(pos, pos); }, 0);
  };
  return html`<div class="stack" style="gap:8px" ref=${box}><${Field} label=${label} area=${area} value=${value} onInput=${onInput} ...${p} />
    <div class="tex-bar"><button type="button" aria-expanded=${String(bar)} onClick=${() => setBar(!bar)} style="color:var(--pen)">${bar ? 'Yopish' : 'Formula'}</button>${bar && TEX.map(([s, tex, name]) => html`<button type="button" key=${s} aria-label=${name} onMouseDown=${(e) => e.preventDefault()} onClick=${() => insert(tex)}>${s}</button>`)}</div>
    ${value.includes('$') && html`<div class="preview" aria-label="Ko'rinishi"><${Tex} text=${value} /></div>`}</div>`;
}
const Photo = ({ src, onPick, onRemove, label }) => (src ? html`<div class="thumb"><img class="q-img" src=${src} alt=${label} /><button type="button" class="icon-btn" aria-label="Rasmni olib tashlash" onClick=${onRemove}><${Icon} n="trash" s /></button></div>` : html`<div><${Pick} onPick=${onPick}>${label}</${Pick}></div>`);

function Question({ q, n, total, set: put_, onClose, onNext, onRemove }) {
  const pic = (a, b) => async (f) => { const r = await uploadImage(f); put_({ [a]: r.id, [b]: r.url }); };
  const opt = (i, v) => put_({ options: q.options.map((o, j) => (j === i ? v : o)) });
  const drop = (i) => put_({ options: q.options.filter((_, j) => j !== i), correct: q.correct === i ? -1 : q.correct > i ? q.correct - 1 : q.correct });
  return html`<${Modal} title=${`${n}-savol`} onClose=${onClose}>
    <${TexField} area label="Savol" value=${q.text} onInput=${(v) => put_({ text: v })} placeholder=${q.image ? "Masalan: Rasmdagi misolni yeching" : 'Savol matni'} />
    <${Photo} src=${q.image} label="Savolga rasm qo'yish" onPick=${pic('image_id', 'image')} onRemove=${() => put_({ image_id: null, image: null })} />
    <${Seg} label="Savol turi" value=${q.kind} onChange=${(v) => put_({ kind: v })} options=${[['choice', 'Variantli'], ['open', 'Javobi yoziladi']]} />
    ${q.kind === 'choice' ? html`<div class="stack"><p class="label">Variantlar <span class="hint" style="font-weight:400">To'g'risining harfini bosing</span></p><div class="sheet">${q.options.map((o, i) => html`<div key=${i} class="line" style="padding:8px 8px 8px 12px"><button type="button" class=${`bubble ${q.correct === i ? 'on' : ''}`} aria-label=${`${LETTERS[i]} to'g'ri javob`} aria-pressed=${String(q.correct === i)} onClick=${() => { haptic('tap'); put_({ correct: i }); }}><span>${LETTERS[i]}</span></button>
        <span class="grow"><input class="input" aria-label=${`${LETTERS[i]} variant`} value=${o} onInput=${(e) => opt(i, e.target.value)} />${o.includes('$') && html`<span style="display:block;padding:6px 14px 0"><${Tex} text=${o} /></span>`}</span>${q.options.length > 2 && html`<button type="button" class="icon-btn" aria-label=${`${LETTERS[i]} variantni olib tashlash`} onClick=${() => drop(i)}><${Icon} n="x" s /></button>`}</div>`)}</div>
        ${q.options.length < 6 && html`<button type="button" class="link" onClick=${() => put_({ options: [...q.options, ''] })}><${Icon} n="plus" s />Variant qo'shish</button>`}</div>`
      : html`<div class="stack"><p class="label">Qabul qilinadigan javoblar</p>${q.answers.map((a, i) => html`<input key=${i} class="input" aria-label=${`${i + 1}-javob`} placeholder=${i ? 'Boshqa yozilishi' : 'Masalan: 12'} value=${a} onInput=${(e) => put_({ answers: q.answers.map((x, j) => (j === i ? e.target.value : x)) })} />`)}<p class="hint">Katta-kichik harf, bo'sh joy, 3,5 va 3.5 farq qilmaydi.</p>${q.answers.length < 6 && html`<button type="button" class="link" onClick=${() => put_({ answers: [...q.answers, ''] })}><${Icon} n="plus" s />Yana bir yozilishi</button>`}</div>`}
    <${TexField} area label="Tahlil: qanday yechiladi?" value=${q.explanation} onInput=${(v) => put_({ explanation: v })} placeholder="O'quvchi javobdan keyin o'qiydi" />
    <${Photo} src=${q.explanation_image} label="Tahlilga rasm qo'yish" onPick=${pic('explanation_image_id', 'explanation_image')} onRemove=${() => put_({ explanation_image_id: null, explanation_image: null })} />
    <div class="stack"><${Btn} cls="block" onClick=${() => { onNext(); }}>${n === total ? 'Saqlash va yangi savol' : 'Keyingi savol'}</${Btn}><div class="row"><${Btn} cls="line-btn grow" onClick=${() => { onClose(); }}>Tayyor</${Btn}><${Btn} cls="danger" icon="trash" onClick=${async () => { if (await confirm({ title: `${n}-savolni o'chirasizmi?`, yes: "O'chirish", danger: true })) onRemove(); }}>O'chirish</${Btn}></div></div></${Modal}>`;
}

/* ---------- AI kalitlari ---------- */
export function AiKeys() {
  const load = useLoad('/teacher/ai/keys'), [add, setAdd] = useState(null), [val, setVal] = useState('');
  return html`<main class="page"><${Head} title="AI kalitlarim" sub="Kalitlar shifrlab saqlanadi, ularni boshqa hech kim ishlata olmaydi" />
    <${State} load=${load}>${({ keys, providers }) => html`<div class="sheet">${providers.map((p) => { const key = keys.find((x) => x.provider === p.id); return html`<div key=${p.id} class="line wrap"><span class=${`bubble ${key ? 'on' : ''}`} aria-hidden="true"><span>${key ? html`<${Icon} n="check" s />` : p.name[0]}</span></span><span class="grow"><span class="title">${p.name}</span><br /><span class="small muted">${key ? `Ulangan, oxiri ${key.tail}` : p.hint}</span></span>
        ${key ? html`<button type="button" class="link bad small" onClick=${async () => { if (await confirm({ title: `${p.name} kalitini o'chirasizmi?`, yes: "O'chirish", danger: true })) { await del(`/teacher/ai/keys/${p.id}`).catch(fail); load.reload(); } }}>O'chirish</button>` : html`<${Btn} cls="quiet sm" onClick=${() => { setVal(''); setAdd(p); }}>Ulash</${Btn}>`}
        ${key && html`<div style="flex:1 0 100%"><${Field} label="Model" value=${key.model} onInput=${async (m) => { try { await patch(`/teacher/ai/keys/${p.id}`, { model: m }); toast('Model almashtirildi'); load.reload(); } catch (e) { fail(e); } }} options=${key.models.map((m) => [m, m])} /></div>`}</div>`; })}</div>`}</${State}>
    ${add && html`<${Modal} title=${`${add.name} kalitini ulash`} onClose=${() => setAdd(null)}><ol style="margin:0;padding-left:20px" class="stack tight"><li>Saytga kirib yangi API kalit yarating.</li><li>Kalitni nusxalab shu yerga qo'ying.</li></ol><${Btn} cls="quiet" onClick=${() => openLink(add.link)}>Kalit olish sayti</${Btn}>
      <${Field} label="API kalit" type="password" value=${val} onInput=${(v) => setVal(v.trim())} autocomplete="off" hint="Kalit ishlashi shu zahoti tekshiriladi. AI xarajati shu kalit egasidan olinadi." /><${Btn} cls="block" disabled=${val.length < 10} onClick=${async () => { await put(`/teacher/ai/keys/${add.id}`, { key: val }); haptic('success'); toast('Kalit ulandi'); setAdd(null); load.reload(); }}>Tekshirish va ulash</${Btn}></${Modal}>`}</main>`;
}

/* ---------- AI bilan tuzish ---------- */
const LANGS = ["o'zbek tili (lotin)", 'rus tili', 'ingliz tili'];
export function AiMake({ q: query }) {
  const keys = useLoad('/teacher/ai/keys'), subs = useLoad('/subjects'), last = useRef(JSON.parse(local.get('ai') || '{}')).current;
  const [v, setV] = useState({ provider: '', mode: 'create', topic: '', subject_id: '', level: 'medium', count: 10, options: 4, open: false, pages: '', language: LANGS[0], material_id: '', ...last }), [files, setFiles] = useState([]), [job, setJob] = useState(null), [sec, setSec] = useState(0);
  const on = (f) => (x) => setV((o) => ({ ...o, [f]: x })), books = useLoad(v.subject_id ? `/materials?kind=book&subject=${v.subject_id}` : null);
  
  useEffect(() => { if (keys.data?.keys.length && !keys.data.keys.some((x) => x.provider === v.provider)) on('provider')(keys.data.keys[0].provider); }, [keys.data]);
  useEffect(() => {
    if (query.test) { const d = JSON.parse(local.get(`draft:${query.test}`) || 'null'); if (d) setV((o) => ({ ...o, subject_id: d.t.subject_id || o.subject_id, level: d.t.level })); }
  }, []);
  // Ilova yopilib qolgan bo'lsa, tuzilayotgan test shu yerdan davom etadi
  const target = useRef(query.test);
  useEffect(() => { const old = JSON.parse(local.get('aijob') || 'null'); if (old && Date.now() - old.at < 3_600_000) { target.current = old.test; setJob({ id: old.id, step: 'AI savollar tuzyapti' }); } else local.del('aijob'); }, []);
  useEffect(() => {
    if (!job?.id) return; let stop = false; const t0 = Date.now();
    const tick = setInterval(() => setSec(Math.round((Date.now() - t0) / 1000)), 1000);
    (async () => {
      while (!stop) {
        await new Promise((r) => setTimeout(r, 2000)); if (stop) return;
        let j; try { j = await get(`/teacher/ai/jobs/${job.id}`); } catch (e) { if (e.status === 0 || e.status >= 500) continue; local.del('aijob'); fail(e); return setJob(null); }
        if (stop) return;
        if (j.status === 'running') { setJob((o) => ({ ...o, step: j.step })); continue; }
        local.del('aijob');
        if (j.status === 'failed') { haptic('error'); return setJob({ error: j.error }); }
        finish(j.result); return;
      }
    })();
    return () => { stop = true; clearInterval(tick); };
  }, [job?.id]);
  const finish = (r) => {
    haptic('success'); toast(`${r.questions.length} ta savol tayyor. Tekshirib chiqing.`);
    const to = target.current, d = to && JSON.parse(local.get(`draft:${to}`) || 'null');
    if (d) { local.set(`draft:${to}`, JSON.stringify({ t: { ...d.t, title: d.t.title || r.title }, qs: [...d.qs, ...r.questions] })); go(`/tahrir/${to}`, { replace: true }); }
    else { local.set('import', JSON.stringify({ ...r, subject_id: Number(v.subject_id), level: v.level })); go('/tahrir/new?import=1', { replace: true }); }
  };
  const add = async (list) => { for (const f of list.slice(0, 8 - files.length)) {
    if (f.size > 25 * 1048576 && !f.type.startsWith('image/')) throw new Error(`${f.name} 25 MB dan katta. Kerakli sahifalarini ajratib yuklang.`);
    const blob = f.type.startsWith('image/') ? await shrink(f, 2000) : f, r = await api('POST', `/teacher/ai/source?name=${encodeURIComponent(f.name)}`, blob, { raw: true }); setFiles((o) => [...o, { ...r, size: f.size }]); } };
  const start = async () => {
    if (!v.subject_id) throw new Error('Fanni tanlang');
    if (!v.topic.trim() && !files.length && !v.material_id) throw new Error('Mavzuni yozing yoki fayl yuklang');
    const { provider, level, count, options, language, subject_id } = v; local.set('ai', JSON.stringify({ provider, level, count, options, language, subject_id }));
    const r = await post('/teacher/ai/jobs', { ...v, material_id: v.material_id || undefined, sources: files.map((f) => f.key) }); local.set('aijob', JSON.stringify({ id: r.job, at: Date.now(), test: query.test })); target.current = query.test; setSec(0); setJob({ id: r.job, step: "Manba o'qilyapti" });
  };
  if (keys.data && !keys.data.keys.length) return html`<main class="page"><${Head} title="AI bilan tuzish" /><${Empty} icon="robot" title="Avval AI kalitingizni ulang"><p class="muted">Har bir o'qituvchi o'z kalitidan foydalanadi. Gemini kalitini bepul olsa bo'ladi.</p><${Btn} onClick=${() => go('/ai')}>Kalit ulash</${Btn}></${Empty}></main>`;
  if (job?.id) return html`<main class="page" style="min-height:90vh;align-content:center;justify-items:center;text-align:center"><span style="color:var(--pen)"><span class="spin" style="display:block;width:44px;height:44px"></span></span><h1>${job.step}</h1><p class="muted num">${clock(sec)}. Odatda 1–2 daqiqa ketadi. Ilovani yopsangiz ham davom etadi, «AI bilan» bo'limiga qaytsangiz bo'ldi.</p></main>`;
  const paged = files.some((f) => f.pages) || v.material_id;
  return html`<main class="page bar-on"><${Head} title="AI bilan tuzish" /><${State} load=${keys}>${({ keys: list, providers }) => html`<div class="stack" style="gap:20px">
    ${job?.error && html`<div class="note bad" role="alert"><b>Test tuzilmadi.</b> ${job.error}</div>`}
    <div class="two"><${Field} label="AI" value=${v.provider} onInput=${on('provider')} options=${list.map((x) => [x.provider, providers.find((p) => p.id === x.provider).name])} /><${Field} label="Fan" value=${v.subject_id} onInput=${(x) => setV((o) => ({ ...o, subject_id: x, material_id: '' }))} options=${[['', 'Tanlang'], ...(subs.data?.subjects || []).map((s) => [s.id, s.name])]} /></div>
    <div class="stack tight"><${Seg} label="Vazifa" value=${v.mode} onChange=${on('mode')} options=${[['create', 'Yangi tuzish'], ['extract', "Tayyorini ko'chirish"]]} /><p class="hint">${v.mode === 'create' ? "Mavzu yoki berilgan manba bo'yicha yangi savollar tuziladi." : "Rasm yoki fayldagi savollar o'zgarishsiz ko'chiriladi, tahlili qo'shiladi."}</p></div>
    <${Field} area label=${v.mode === 'create' ? "Mavzu va ko'rsatma" : "Ko'rsatma (ixtiyoriy)"} value=${v.topic} onInput=${on('topic')} maxlength="2000" placeholder=${v.mode === 'create' ? "Masalan: Kvadrat tenglamalar, diskriminantga oid masalalar bilan" : 'Masalan: faqat 1-variantni ko\'chir'} />
    <section class="stack"><h2>Manba</h2>${files.length > 0 && html`<div class="sheet">${files.map((f) => html`<div key=${f.key} class="line" style="min-height:48px;padding-block:4px"><${Icon} n=${f.type === 'image' ? 'image' : 'book'} /><span class="grow clip">${f.name}<br /><span class="small muted">${f.pages ? `${f.pages} sahifa` : size(f.size)}</span></span><button type="button" class="icon-btn" aria-label=${`${f.name}: olib tashlash`} onClick=${() => setFiles((o) => o.filter((x) => x !== f))}><${Icon} n="x" s /></button></div>`)}</div>`}
      <${Pick} multiple accept="image/*,.pdf,.docx,.txt" cls="quiet block" icon="plus" onPick=${add}>Rasm, PDF yoki Word yuklash</${Pick}><p class="hint">Formulasi bor Word faylni PDF qilib yuklang, shunda aniqroq o'qiladi.</p>
      ${books.data?.materials.some((m) => !m.locked) && html`<${Field} label="Yoki kutubxonadagi kitob" value=${v.material_id} onInput=${on('material_id')} options=${[['', 'Tanlanmagan'], ...books.data.materials.filter((m) => !m.locked).map((m) => [m.id, m.title])]} />`}
      ${paged && html`<${Field} label="Sahifalar" value=${v.pages} onInput=${on('pages')} placeholder="Masalan: 34-48" hint="Bo'sh qolsa, katta kitobdan mavzuga mos sahifalarni o'zi topadi. Ko'pi bilan 40 sahifa." />`}</section>
    <div class="two"><${Field} label="Savollar soni" type="number" inputmode="numeric" min="1" max="40" value=${v.count} onInput=${on('count')} hint="Ko'pi bilan 40" />${v.mode === 'create' && html`<${Field} label="Daraja" value=${v.level} onInput=${on('level')} options=${Object.entries(LEVELS)} />`}${v.mode === 'create' && html`<${Field} label="Variantlar" value=${v.options} onInput=${on('options')} options=${[[3, '3 ta'], [4, '4 ta'], [5, '5 ta']]} />`}<${Field} label="Savollar tili" value=${v.language} onInput=${on('language')} options=${LANGS.map((l) => [l, l])} /></div>
    ${v.mode === 'create' && html`<${Switch} label="Javobi yoziladigan savollar ham bo'lsin" checked=${v.open} onChange=${on('open')} />`}
    <div class="note">AI adashishi mumkin. Savollar avval sizga ko'rsatiladi, tekshirib keyin e'lon qilasiz.</div></div>`}</${State}><div class="bar"><div><${Btn} icon="spark" onClick=${start}>Test tuzish</${Btn}></div></div></main>`;
}

/* ---------- Test natijalari (o'qituvchi uchun) ---------- */
export function TestStats({ id }) {
  const load = useLoad(`/teacher/tests/${id}/results`);
  return html`<main class="page"><${State} load=${load}>${({ test, people, questions, reports }) => { const avg = people.length ? Math.round(people.reduce((s, p) => s + p.percent, 0) / people.length) : 0; return html`<div class="stack" style="gap:20px"><${Head} title="Natijalar" sub=${test.title} />
    <div class="stats"><div><b class="num">${people.length}</b><span class="small muted">marta yechilgan</span></div><div><b class="num">${avg}%</b><span class="small muted">o'rtacha natija</span></div></div>
    ${reports.length > 0 && html`<section class="stack"><h2>Xato haqida xabarlar</h2><div class="sheet">${reports.map((r) => html`<div key=${r.id} class="line"><span class="grow"><b>${r.pos}-savol:</b> ${r.text}<br /><span class="small muted">${r.nick}, ${dayTime(r.created_at)}</span></span><button type="button" class="link small" onClick=${async () => { await post(`/teacher/reports/${r.id}/done`).catch(fail); load.reload(); }}>Ko'rildi</button></div>`)}</div></section>`}
    ${people.length > 0 ? html`<section class="stack"><h2>Savollar bo'yicha</h2><p class="muted small">Foiz qancha past bo'lsa, savol shuncha qiyin.</p><div class="sheet pad stack">${questions.map((q) => { const p = q.tried ? Math.round((q.right / q.tried) * 100) : 0; return html`<div key=${q.n} class="stack tight"><div class="row"><span class="grow clip">${q.n}. ${q.text ? html`<${Tex} text=${q.text} />` : 'Rasmli savol'}</span><b class="num">${p}%</b></div><div class="meter"><i style=${`width:${p}%`}></i></div></div>`; })}</div></section>
      <section class="stack"><h2>O'quvchilar</h2><div class="sheet">${people.map((p) => html`<div key=${p.id} class="line"><${Ava} src=${p.avatar} name=${p.full_name} size=${36} /><span class="grow"><span class="title">${p.full_name}</span><br /><span class="small muted">${p.nick}, ${dayTime(p.finished_at)}</span></span><span class="right num"><b>${p.percent}%</b><br /><span class="small muted">${clock(p.seconds)}</span></span></div>`)}</div></section>` : html`<${Empty} title="Hali hech kim yechmagan" />`}</div>`; }}</${State}></main>`;
}
