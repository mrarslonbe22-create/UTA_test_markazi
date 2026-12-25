import { html, useState, useEffect, useLoad, useStore, go, LEVELS, left } from '../core.js';
import { State, Icon, Logo, Ava, Paid, Empty, Btn, Seg } from '../ui.js';

const Dots = ({ avg }) => html`<span class="dots" aria-hidden="true">${[1, 2, 3, 4, 5].map((n) => html`<i key=${n} class=${avg !== null && avg >= n * 20 - 10 ? 'on' : ''}></i>`)}</span>`;

export function Home() {
  const { user, config } = useStore(), load = useLoad('/subjects');
  const until = user.role === 'teacher' ? user.teacher_until : user.student_until, d = until && left(until);
  return html`<main class="page tabs-on">
    <header class="head"><${Logo} sm /><b class="grow" style="font-family:var(--display)">test markazi</b><a href="#/profil" aria-label="Profil" onClick=${(e) => { e.preventDefault(); go('/profil'); }}><${Ava} src=${user.avatar} name=${user.full_name} size=${40} /></a></header>
    <h1>Salom, ${user.full_name.split(' ')[0]}</h1>
    ${config.announcement && html`<div class="note form pre">${config.announcement}</div>`}
    ${d !== null && d !== false && until && d <= 3 && html`<button type="button" class="note bad row" onClick=${() => go('/obuna')}><${Icon} n="clock" /><span class="grow">Obunangiz ${d > 0 ? `${d} kundan keyin tugaydi` : 'tugadi'}</span><${Icon} n="next" s /></button>`}
    <${State} load=${load}>${({ subjects, open }) => html`<div class="stack" style="gap:20px">
      ${open && html`<button type="button" class="note row" onClick=${() => go(`/yechish/${open.id}`)}><${Icon} n="pen" /><span class="grow"><b>Yakunlanmagan test</b><br /><span class="small">${open.title}</span></span><span class="link">Davom etish</span></button>`}
      <section class="stack"><h2>Fanlar</h2><div class="sheet form marks">${subjects.map((s) => html`<button type="button" key=${s.id} class="line" onClick=${() => go(`/fan/${s.id}`)}>
        <span class="glyph" aria-hidden="true">${s.glyph}</span><span class="grow"><span class="title">${s.name}</span><br /><span class="small muted">${s.tests ? `${s.tests} ta test${s.done ? `, ${s.done} tasi yechilgan` : ''}` : "Test hali yo'q"}</span></span>
        <span class="right" style="flex:none">${s.avg !== null ? html`<${Dots} avg=${s.avg} /><br /><span class="small muted num">o'rtacha ${s.avg}%</span>` : html`<${Dots} avg=${null} />`}</span></button>`)}</div></section>
    </div>`}</${State}></main>`;
}

export function TestRow({ t, subject }) {
  const done = t.my_attempts > 0;
  return html`<button type="button" class="line" onClick=${() => go(`/test/${t.id}`)}>
    <span class=${`bubble ${done ? 'on' : ''}`} aria-hidden="true"><span style="font-size:.75rem" class="num">${done ? t.best : t.questions}</span></span>
    <span class="grow"><span class="title">${t.title}</span><br /><span class="small muted">${subject ? `${t.subject}, ` : ''}${t.questions} savol${t.time_limit ? `, ${t.time_limit} daqiqa` : ''}, ${LEVELS[t.level].toLowerCase()}${done ? `. Natijangiz ${t.best}%` : ''}</span></span><${Paid} on=${t.is_paid} /></button>`;
}

export function Subject({ id }) {
  const subs = useLoad('/subjects'), [type, setType] = useState('all'), [q, setQ] = useState(''), [s, setS] = useState('');
  useEffect(() => { const t = setTimeout(() => setS(q.trim()), 350); return () => clearTimeout(t); }, [q]);
  const load = useLoad(`/tests?subject=${id}&type=${type}&q=${encodeURIComponent(s)}`);
  const sub = subs.data?.subjects.find((x) => x.id === Number(id));
  return html`<main class="page tabs-on">
    <header class="head"><button type="button" class="icon-btn" style="margin-left:-10px" aria-label="Orqaga" onClick=${() => go('/')}><${Icon} n="back" /></button><h1 class="grow">${sub?.name || ''}</h1><span class="glyph right" aria-hidden="true">${sub?.glyph}</span></header>
    ${sub && (sub.videos > 0 || sub.books > 0) && html`<button type="button" class="sheet pad row" onClick=${() => go(`/darslik?fan=${id}`)}><${Icon} n="book" /><span class="grow title">Darsliklar<br /><span class="small muted">${[sub.videos && `${sub.videos} ta video`, sub.books && `${sub.books} ta qo'llanma`].filter(Boolean).join(', ')}</span></span><${Icon} n="next" s /></button>`}
    <div class="search"><${Icon} n="search" /><input class="input" type="search" placeholder="Test nomi yoki mavzu" aria-label="Test qidirish" value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
    <${Seg} label="Test turi" value=${type} onChange=${setType} options=${[['all', 'Hammasi'], ['new', 'Yechilmagan'], ['free', 'Bepul'], ['paid', 'Pullik']]} />
    <${State} load=${load}>${({ tests, more }) => (tests.length ? html`<div class="sheet form">${tests.map((t) => html`<${TestRow} key=${t.id} t=${t} />`)}</div>${more && html`<p class="muted small center">Oxirgi 30 ta test ko'rsatildi. Qolganini qidiruv orqali toping.</p>`}`
      : html`<${Empty} title=${s ? 'Hech narsa topilmadi' : type === 'new' ? 'Hamma testni yechibsiz' : "Bu yerda hali test yo'q"}>${(s || type !== 'all') && html`<${Btn} cls="quiet sm" onClick=${() => { setQ(''); setType('all'); }}>Hamma testlar</${Btn}>`}</${Empty}>`)}</${State}></main>`;
}
