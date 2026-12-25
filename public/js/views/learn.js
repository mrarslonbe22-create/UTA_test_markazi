import { html, useState, useLoad, useStore, go, post, put, del, api, openLink, size, day, store } from '../core.js';
import { State, Icon, Emo, Btn, Seg, Empty, Modal, Field, Switch, Pick, Paid, confirm, toast, uploadImage } from '../ui.js';

const KINDS = [['video', 'Video'], ['book', 'Kitoblar'], ['image', 'Rasmlar']];
export function Materials({ fan }) {
  const subs = useLoad('/subjects'), [sub, setSub] = useState(fan || ''), [kind, setKind] = useState('video'), [open, setOpen] = useState(null), [edit, setEdit] = useState(null);
  const load = useLoad(`/materials?kind=${kind}${sub ? `&subject=${sub}` : ''}`);
  const list = subs.data?.subjects || [];
  return html`<main class="page tabs-on"><header class="head"><h1 class="grow row" style="gap:10px"><${Emo} n="books" s=${34} />Darsliklar</h1>${load.data?.can_add && html`<${Btn} cls="quiet sm" icon="plus" onClick=${() => { setEdit({ kind, subject_id: sub || list[0]?.id }); }}>Qo'shish</${Btn}>`}</header>
    <${Field} label="Fan" value=${sub} onInput=${setSub} options=${[['', 'Hamma fanlar'], ...list.map((s) => [s.id, s.name])]} />
    <${Seg} label="Turi" value=${kind} onChange=${setKind} options=${KINDS} />
    <${State} load=${load}>${({ materials }) => (materials.length ? html`<div class="sheet">${materials.map((m) => html`<div key=${m.id} class="line"><button type="button" class="row grow" onClick=${() => (m.locked ? go('/obuna') : setOpen(m))}>
        ${m.kind === 'video' && m.youtube ? html`<img class="vthumb" src=${`https://i.ytimg.com/vi/${m.youtube}/mqdefault.jpg`} alt="" loading="lazy" />` : m.kind === 'image' && m.url ? html`<img class="vthumb" src=${m.url} alt="" loading="lazy" />` : html`<span class="tile"><${Emo} n=${m.locked ? 'lock' : m.kind === 'book' ? 'book' : m.kind === 'video' ? 'clapper' : 'picture'} s=${28} /></span>`}
        <span class="grow"><span class="title">${m.title}</span><br /><span class="small muted">${sub ? '' : `${m.subject}, `}${m.size && m.kind === 'book' ? `${size(m.size)}, ` : ''}${day(m.created_at)}</span>${m.is_paid && html`<br /><${Paid} on />`}</span></button>
        ${m.mine && html`<button type="button" class="icon-btn" aria-label=${`${m.title}: tahrirlash`} onClick=${() => setEdit(m)}><${Icon} n="pen" s /></button>`}</div>`)}</div>`
      : html`<${Empty} icon=${kind === 'video' ? 'clapper' : kind === 'book' ? 'book' : 'picture'} title=${kind === 'video' ? "Hali video yo'q" : kind === 'book' ? "Hali kitob yo'q" : "Hali rasm yo'q"}><p class="muted">Yangi darsliklar shu yerda paydo bo'ladi.</p></${Empty}>`)}</${State}>
    ${open && html`<${View} m=${open} onClose=${() => setOpen(null)} />`}
    ${edit && html`<${Edit} m=${edit} subjects=${list} onClose=${() => setEdit(null)} onDone=${() => { setEdit(null); load.reload(); }} />`}</main>`;
}
function View({ m, onClose }) {
  return html`<${Modal} title=${m.title} onClose=${onClose}>
    ${m.kind === 'video' && html`<div class="video"><iframe src=${`https://www.youtube-nocookie.com/embed/${m.youtube}?rel=0&playsinline=1`} title=${m.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`}
    ${m.kind === 'image' && html`<img src=${m.url} alt=${m.title} style="border-radius:16px;width:100%" />`}
    ${m.note && html`<p class="pre">${m.note}</p>`}<p class="small muted">${m.subject}, qo'shgan: ${m.author}</p>
    ${m.kind === 'video' && html`<${Btn} cls="quiet block" onClick=${() => openLink(`https://youtu.be/${m.youtube}`)}>YouTube'da ochish</${Btn}>`}
    ${m.kind === 'book' && html`<div class="stack">${m.sendable && html`<${Btn} cls="block" icon="send" onClick=${async () => { await post(`/materials/${m.id}/send`); toast('Kitob botdagi chatingizga yuborildi'); }}>Telegramga yuborish</${Btn}>`}${m.url && html`<${Btn} cls=${m.sendable ? 'line-btn block' : 'block'} onClick=${() => openLink(location.origin + m.url)}>Yuklab olish</${Btn}>`}</div>`}</${Modal}>`;
}
function Edit({ m, subjects, onClose, onDone }) {
  const [v, setV] = useState({ title: '', note: '', url: '', is_paid: false, ...m }), [file, setFile] = useState(null);
  const on = (k) => (x) => setV((o) => ({ ...o, [k]: x })), paid = store.user.perms.paid;
  const pick = async (f) => {
    if (v.kind === 'image') setFile({ ...(await uploadImage(f, 1800)), name: f.name });
    else { if (f.size > 45 * 1048576) throw new Error("Fayl 45 MB dan katta. Uni botga to'g'ridan-to'g'ri yuboring, bot fanini so'raydi."); setFile(await api('POST', `/files/book?name=${encodeURIComponent(f.name)}`, f, { raw: true })); }
    if (!v.title) on('title')(f.name.replace(/\.\w+$/, ''));
  };
  const save = async () => {
    const body = { ...v, file_id: file?.id };
    if (m.id) await put(`/materials/${m.id}`, body); else await post('/materials', body);
    toast('Saqlandi'); onDone();
  };
  const remove = async () => { if (await confirm({ title: "Darslikni o'chirasizmi?", text: v.title, yes: "O'chirish", danger: true })) { await del(`/materials/${m.id}`); toast("O'chirildi"); onDone(); } };
  return html`<${Modal} title=${m.id ? 'Darslikni tahrirlash' : "Darslik qo'shish"} onClose=${onClose}>
    ${!m.id && html`<${Seg} label="Turi" value=${v.kind} onChange=${(k) => { setFile(null); on('kind')(k); }} options=${KINDS.map(([a, b]) => [a, a === 'book' ? 'Kitob' : a === 'image' ? 'Rasm' : b])} />
      ${v.kind === 'video' ? html`<${Field} label="YouTube havolasi" value=${v.url} onInput=${on('url')} placeholder="https://youtu.be/..." inputmode="url" autocapitalize="none" />`
        : html`<div class="stack tight"><${Pick} accept=${v.kind === 'image' ? 'image/*' : '.pdf,.doc,.docx,.ppt,.pptx,.epub,.djvu'} icon=${v.kind === 'image' ? 'image' : 'book'} cls="quiet block" onPick=${pick}>${file ? 'Boshqa fayl tanlash' : v.kind === 'image' ? 'Rasm tanlash' : 'PDF yoki Word tanlash'}</${Pick}>${file ? html`<p class="hint ok">Yuklandi: ${file.name}</p>` : v.kind === 'book' && html`<p class="hint">45 MB dan katta kitobni botga yuboring, u fanini so'rab shu yerga qo'shadi.</p>`}</div>`}`}
    <${Field} label="Nomi" value=${v.title} onInput=${on('title')} maxlength="150" />
    <${Field} label="Fan" value=${v.subject_id} onInput=${on('subject_id')} options=${subjects.map((s) => [s.id, s.name])} />
    <${Field} area label="Izoh (ixtiyoriy)" value=${v.note} onInput=${on('note')} />
    ${paid && html`<${Switch} label="Pullik" hint="Faqat obunasi borlarga ochiladi" checked=${v.is_paid} onChange=${on('is_paid')} />`}
    <${Btn} cls="block" onClick=${save}>Saqlash</${Btn}>${m.id && html`<${Btn} cls="danger block" onClick=${remove}>O'chirish</${Btn}>`}</${Modal}>`;
}
