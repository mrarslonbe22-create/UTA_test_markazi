import { html, useState, useLoad } from '../core.js';
import { State, Ava, Seg, Field, Empty, Icon, Emo } from '../ui.js';

export function Ranking() {
  const [p, setP] = useState('all'), [s, setS] = useState(''), subs = useLoad('/subjects');
  const load = useLoad(`/ranking?period=${p}${s ? `&subject=${s}` : ''}`);
  const Line = ({ x }) => html`<div class=${`line ${x.me ? 'me' : ''}`}><span class=${`place num p${x.place}`}>${x.place}</span><${Ava} src=${x.avatar} name=${x.full_name} size=${40} /><span class="grow"><span class="title clip" style="display:block">${x.full_name}</span><span class="small muted">${x.nick}, ${x.tests} ta test, o'rtacha ${x.avg}%</span></span><b class="num" style="font-size:1.125rem">${x.points}</b></div>`;
  const Step = ({ x, n }) => html`<div class=${`s${n}`}><${Emo} n=${`m${n}`} s=${n === 1 ? 40 : 32} /><${Ava} src=${x.avatar} name=${x.full_name} size=${n === 1 ? 68 : 54} /><div class="step"><span class="clip">${x.full_name.split(' ')[0]}</span><b class="num">${x.points}</b><span class="small muted">ball</span></div></div>`;
  return html`<main class="page tabs-on"><header class="stack tight"><h1 class="row" style="gap:10px"><${Emo} n="trophy" s=${34} />Reyting</h1><p class="muted small">Har bir to'g'ri javob 1 ball. Har testning birinchi urinishi hisoblanadi.</p></header>
    <${Seg} label="Davr" value=${p} onChange=${setP} options=${[['week', 'Shu hafta'], ['month', 'Shu oy'], ['all', 'Umumiy']]} />
    <${Field} label="Fan" value=${s} onInput=${setS} options=${[['', 'Hamma fanlar'], ...(subs.data?.subjects || []).map((x) => [x.id, x.name])]} />
    <${State} load=${load}>${({ top, me, people }) => (top.length ? html`<div class="stack" style="gap:20px">${me && html`<section class="stack"><h2>Sizning o'rningiz</h2><div class="sheet"><${Line} x=${me} /></div></section>`}
      <section class="stack"><div class="row"><h2 class="grow">Eng kuchlilar</h2><span class="muted small row" style="gap:4px"><${Icon} n="people" s />${people} kishi</span></div>${top.length > 2 && html`<div class="podium">${[1, 0, 2].map((i) => html`<${Step} key=${top[i].user_id} x=${top[i]} n=${i + 1} />`)}</div>`}<div class="sheet" hidden=${top.length === 3}>${(top.length > 2 ? top.slice(3) : top).map((x) => html`<${Line} key=${x.user_id} x=${x} />`)}</div></section></div>`
      : html`<${Empty} icon="trophy" title="Hali natija yo'q"><p class="muted">Birinchi bo'lib test yeching va reytingni boshlab bering.</p></${Empty}>`)}</${State}></main>`;
}
