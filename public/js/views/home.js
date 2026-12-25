import { html, useState, useEffect, useLoad, useStore, go, LEVELS, left } from '../core.js';
import { State, Icon, Paid, Empty, Btn, Seg, Emo, SubIcon, Ava, color } from '../ui.js';

const hour = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', hour12: false }).format(new Date()));
const greet = () => { const h = hour(); return h < 5 ? 'Xayrli tun' : h < 12 ? 'Xayrli tong' : h < 18 ? 'Xayrli kun' : 'Xayrli kech'; };

export function Home() {
  const { user, config } = useStore(), load = useLoad('/subjects'), fresh = useLoad('/tests'), rank = useLoad('/ranking');
  const until = user.role === 'teacher' ? user.teacher_until : user.student_until, d = until ? left(until) : null, me = rank.data?.me;
  const toSubjects = () => document.getElementById('fanlar')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  return html`<main class="page wide tabs-on">
    ${config.announcement && html`<div class="announce"><${Emo} n="horn" /><span class="pre">${config.announcement}</span></div>`}
    <${State} load=${load}>${({ subjects, open }) => html`<div class="stack" style="gap:24px">
      <section class="welcome"><div class="row wrap" style="gap:14px"><div class="grow" style="flex-basis:230px"><h1>${greet()}, ${user.full_name.split(' ')[0]}! <${Emo} n="wave" s=${36} /></h1><p>${open ? 'Yakunlanmagan testingiz kutib turibdi.' : me ? "Har bir test sizni kuchliroq qiladi. Davom eting!" : 'Birinchi testingizni yeching va reytingga kiring!'}</p></div>
        ${open ? html`<${Btn} cls="sun" onClick=${() => { go(`/yechish/${open.id}`); }}>Testni davom ettirish</${Btn}>` : html`<${Btn} cls="sun" onClick=${toSubjects}>Test yechish</${Btn}>`}</div>
        <div class="glass">${[[me?.tests || 0, 'Testlar'], [`${me?.avg || 0}%`, "O'rtacha"], [me?.points || 0, 'Ball'], [me ? me.place : '–', "O'rin"]].map(([n, t]) => html`<div key=${t}><b class="num">${n}</b><span>${t}</span></div>`)}</div></section>
      ${d !== null && d <= 3 ? html`<button type="button" class="promo" onClick=${() => go('/obuna')}><${Emo} n="clock" s=${30} /><span class="grow"><b>Obunangiz ${d > 0 ? `${d} kundan keyin tugaydi` : 'tugadi'}</b><br /><span class="small">Uzaytirish uchun bosing</span></span><${Icon} n="next" s /></button>`
        : !user.premium && html`<button type="button" class="promo" onClick=${() => go('/obuna')}><${Emo} n="star" s=${30} /><span class="grow"><b>${user.credits ? `${user.credits} ta bir martalik testingiz bor` : 'Obuna bilan hammasi ochiladi'}</b><br /><span class="small">${user.credits ? 'Istalgan pullik testda ishlating' : 'Pullik testlar, video darslik va kitoblar'}</span></span><${Icon} n="next" s /></button>`}
      <section class="stack" id="fanlar" style="scroll-margin-top:90px"><h2>Fanlar</h2><div class="subjects">${subjects.map((s) => html`<button type="button" key=${s.id} class="subject" style=${`--c:${color(s.slug)}`} onClick=${() => go(`/fan/${s.id}`)}>
        <${SubIcon} slug=${s.slug} /><span><b>${s.name}</b><span class="small muted">${s.tests ? `${s.tests} ta test` : 'Tez orada'}${s.avg !== null && html`<span class="avg">, o'rtacha ${s.avg}%</span>`}</span></span>${s.tests > 0 && html`<span class="prog" role="img" aria-label=${`${s.tests} tadan ${Math.min(s.done, s.tests)} tasi yechilgan`}><i style=${`width:${Math.min(100, Math.round((s.done / s.tests) * 100))}%`}></i></span>`}</button>`)}</div></section>
      <div class="split stack" style="gap:24px"><section class="stack"><h2>Yangi testlar</h2><${State} load=${fresh}>${({ tests }) => (tests.length ? html`<div class="cards">${tests.slice(0, 4).map((t) => html`<${TestCard} key=${t.id} t=${t} subject />`)}</div>` : html`<${Empty} title="Hozircha testlar yo'q"><p class="muted">Tez orada o'qituvchilar qo'shadi.</p></${Empty}>`)}</${State}></section>
        <section class="stack"><div class="row"><h2 class="grow row" style="gap:8px"><${Emo} n="trophy" s=${26} />Eng kuchlilar</h2><button type="button" class="link" onClick=${() => go('/reyting')}>Hammasi</button></div>
          ${rank.data?.top.length ? html`<div class="sheet">${rank.data.top.slice(0, 5).map((x) => html`<div key=${x.user_id} class=${`line ${x.me ? 'me' : ''}`}><span class=${`place p${x.place}`}>${x.place}</span><${Ava} src=${x.avatar} name=${x.full_name} size=${36} /><span class="grow clip title">${x.full_name}</span><b class="num">${x.points}</b></div>`)}</div>` : html`<div class="sheet pad muted">Hali natijalar yo'q. Birinchi bo'ling!</div>`}</section></div>
    </div>`}</${State}></main>`;
}

export function TestCard({ t, subject }) {
  const done = t.my_attempts > 0;
  return html`<button type="button" class="tcard" style=${`--c:${color(t.slug)}`} onClick=${() => go(`/test/${t.id}`)}>
    <span class="row">${subject ? html`<span class="grow small muted" style="font-weight:600">${t.subject}</span>` : html`<span class="grow"></span>`}${done && html`<span class=${`tag ${t.best >= 50 ? 'ok' : 'bad'}`}>${t.best}%</span>`}<${Paid} on=${t.is_paid} /></span>
    <h3>${t.title}</h3><span class="meta"><span><${Icon} n="sheet" s />${t.questions} savol</span><span><${Icon} n="clock" s />${t.time_limit ? `${t.time_limit} daqiqa` : 'cheksiz'}</span><span><${Icon} n="rank" s />${LEVELS[t.level]}</span>${t.plays > 0 && html`<span><${Icon} n="people" s />${t.plays}</span>`}</span></button>`;
}

export function Subject({ id }) {
  const subs = useLoad('/subjects'), [type, setType] = useState('all'), [q, setQ] = useState(''), [s, setS] = useState('');
  useEffect(() => { const t = setTimeout(() => setS(q.trim()), 350); return () => clearTimeout(t); }, [q]);
  const load = useLoad(`/tests?subject=${id}&type=${type}&q=${encodeURIComponent(s)}`);
  const sub = subs.data?.subjects.find((x) => x.id === Number(id));
  return html`<main class="page wide tabs-on">
    <header class="head"><button type="button" class="sq" aria-label="Hamma fanlar" onClick=${() => go('/')}><${Icon} n="back" /></button>${sub && html`<${SubIcon} slug=${sub.slug} small />`}<div class="grow"><h1>${sub?.name || ''}</h1>${sub && html`<p class="muted small">${sub.tests} ta test${sub.done ? `, ${sub.done} tasi yechilgan` : ''}</p>`}</div></header>
    ${sub && (sub.videos > 0 || sub.books > 0) && html`<button type="button" class="promo" style="background:var(--pen-soft);border-color:transparent" onClick=${() => go(`/darslik?fan=${id}`)}><${Emo} n="books" s=${32} /><span class="grow"><b>Darsliklar</b><br /><span class="small muted">${[sub.videos && `${sub.videos} ta video`, sub.books && `${sub.books} ta qo'llanma`].filter(Boolean).join(', ')}</span></span><${Icon} n="next" s /></button>`}
    <div class="search"><${Icon} n="search" /><input class="input" type="search" placeholder="Test nomi yoki mavzu" aria-label="Test qidirish" value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
    <${Seg} label="Test turi" value=${type} onChange=${setType} options=${[['all', 'Hammasi'], ['new', 'Yangi'], ['free', 'Bepul'], ['paid', 'Pullik']]} />
    <${State} load=${load}>${({ tests, more }) => (tests.length ? html`<div class="stack"><div class="cards">${tests.map((t) => html`<${TestCard} key=${t.id} t=${t} />`)}</div>${more && html`<p class="muted small center">Oxirgi 30 ta test ko'rsatildi. Qolganini qidiruv orqali toping.</p>`}</div>`
      : html`<${Empty} icon=${type === 'new' && !s ? 'party' : 'mailbox'} title=${s ? 'Hech narsa topilmadi' : type === 'new' ? 'Hamma testni yechibsiz' : "Bu yerda hali test yo'q"}>${(s || type !== 'all') && html`<${Btn} cls="quiet sm" onClick=${() => { setQ(''); setType('all'); }}>Hamma testlar</${Btn}>`}</${Empty}>`)}</${State}></main>`;
}
