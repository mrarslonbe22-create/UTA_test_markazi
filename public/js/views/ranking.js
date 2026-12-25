import { html, useState, useLoad } from '../core.js';
import { State, Ava, Seg, Field, Empty, Icon } from '../ui.js';

export function Ranking() {
  const [p, setP] = useState('all'), [s, setS] = useState(''), subs = useLoad('/subjects');
  const load = useLoad(`/ranking?period=${p}${s ? `&subject=${s}` : ''}`);
  const Line = ({ x }) => html`<div class=${`line ${x.me ? 'me' : ''}`}><span class=${`place num ${x.place <= 3 ? 'top' : ''}`}>${x.place}</span><${Ava} src=${x.avatar} name=${x.full_name} size=${40} /><span class="grow"><span class="title clip" style="display:block">${x.full_name}</span><span class="small muted">${x.nick}, ${x.tests} ta test, o'rtacha ${x.avg}%</span></span><b class="num" style="font-size:1.125rem">${x.points}</b></div>`;
  return html`<main class="page tabs-on"><header class="stack tight"><h1>Reyting</h1><p class="muted small">Har bir to'g'ri javob 1 ball. Har testning birinchi urinishi hisoblanadi.</p></header>
    <${Seg} label="Davr" value=${p} onChange=${setP} options=${[['week', 'Shu hafta'], ['month', 'Shu oy'], ['all', 'Umumiy']]} />
    <${Field} label="Fan" value=${s} onInput=${setS} options=${[['', 'Hamma fanlar'], ...(subs.data?.subjects || []).map((x) => [x.id, x.name])]} />
    <${State} load=${load}>${({ top, me, people }) => (top.length ? html`<div class="stack" style="gap:20px">${me && html`<section class="stack"><h2>Sizning o'rningiz</h2><div class="sheet"><${Line} x=${me} /></div></section>`}
      <section class="stack"><div class="row"><h2 class="grow">Eng kuchlilar</h2><span class="muted small row" style="gap:4px"><${Icon} n="people" s />${people} kishi</span></div><div class="sheet form">${top.map((x) => html`<${Line} key=${x.user_id} x=${x} />`)}</div></section></div>`
      : html`<${Empty} title="Hali natija yo'q"><p class="muted">Birinchi bo'lib test yeching va reytingni boshlab bering.</p></${Empty}>`)}</${State}></main>`;
}
