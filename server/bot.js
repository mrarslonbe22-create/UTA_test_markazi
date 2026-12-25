import { config, webhookSecret } from './config.js';
import { q, one, settings } from './db.js';
import { tg, bot, tgOn, missingChannels, forgetMember, forgetAllMembers, notify, appButton, esc } from './telegram.js';
import { can, isOwner } from './auth.js';
import { clean } from './util.js';

const kb = (...rows) => ({ reply_markup: { inline_keyboard: rows.map((r) => r.filter(Boolean)).filter((r) => r.length) } });
const send = (chat_id, text, extra) => tg('sendMessage', { chat_id, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...extra });
const userByTg = (tgId) => one('SELECT * FROM users WHERE telegram_id=$1 AND NOT blocked', [tgId]);

async function remember(from) {
  await q(`INSERT INTO tg_users(telegram_id,first_name,username) VALUES($1,$2,$3)
    ON CONFLICT(telegram_id) DO UPDATE SET first_name=excluded.first_name, username=excluded.username, active=true`,
  [from.id, clean(from.first_name, 100), from.username || null]);
}

// `t_12` ko'rinishidagi havola aniq testga olib boradi
const pathOf = (payload) => (/^t_\d{1,9}$/.test(payload || '') ? `?open=${payload}` : '');

async function welcome(chatId, from, payload = '') {
  const missing = await missingChannels(from.id, { fresh: true });
  if (missing.length) {
    return send(chatId, `Assalomu alaykum, <b>${esc(from.first_name)}</b>!\n\nIlovadan foydalanish uchun quyidagi ${missing.length > 1 ? 'kanallarga' : 'kanalga'} qo'shiling, keyin «Tekshirish» tugmasini bosing.`,
      kb(...missing.map((c) => [{ text: c.title, url: c.url }]), [{ text: 'Tekshirish', callback_data: `chk:${payload}`.slice(0, 64) }]));
  }
  const btn = appButton(payload ? 'Testni ochish' : 'Ilovani ochish', pathOf(payload));
  return send(chatId, payload
    ? 'Sizga test yuborildi. Ochish uchun tugmani bosing.'
    : `<b>UTA test markazi</b>ga xush kelibsiz, ${esc(from.first_name)}!\n\nTestlar, video darsliklar va qo'llanmalar ilova ichida. Ro'yxatdan o'tish ham shu yerda.`,
  btn ? kb([btn]) : {});
}

async function onMessage(m) {
  if (m.chat.type !== 'private' || !m.from || m.from.is_bot) return;
  await remember(m.from);
  const text = m.text || '';
  const start = /^\/start(?:@\w+)?(?:\s+(\S+))?/.exec(text);
  if (start) return welcome(m.chat.id, m.from, pathOf(start[1]) ? start[1] : '');

  // O'qituvchi yoki admin botga kitob tashlasa, uni darslikka aylantirish
  if (m.document) {
    const u = await userByTg(m.from.id);
    if (u && can(u, 'materials')) {
      const f = await one(`INSERT INTO files(owner_id,mime,name,size,tg_file_id) VALUES($1,$2,$3,$4,$5) RETURNING id`,
        [u.id, m.document.mime_type || 'application/octet-stream', clean(m.caption || m.document.file_name || 'Kitob', 150), Math.min(m.document.file_size || 0, 2_147_483_647), m.document.file_id]);
      const subs = await q('SELECT id,name FROM subjects ORDER BY sort');
      const rows = [];
      subs.forEach((s, i) => { if (i % 2 === 0) rows.push([]); rows.at(-1).push({ text: s.name, callback_data: `mat:${f.id}:${s.id}` }); });
      return send(m.chat.id, `«${esc(clean(m.caption || m.document.file_name || 'Kitob', 150))}» qaysi fanga qo'shilsin?`, kb(...rows, [{ text: 'Qo\'shilmasin', callback_data: `mat:${f.id}:0` }]));
    }
  }
  const btn = appButton();
  const s = await settings();
  return send(m.chat.id, "Hamma narsa ilova ichida. Savolingiz bo'lsa, adminga yozing.", kb([btn], [{ text: 'Adminga yozish', url: `https://t.me/${s.contact}` }]));
}

async function onCallback(c) {
  const answer = (text, alert) => tg('answerCallbackQuery', { callback_query_id: c.id, text, show_alert: !!alert }).catch(() => {});
  const edit = (text, extra) => tg('editMessageText', { chat_id: c.message.chat.id, message_id: c.message.message_id, text, parse_mode: 'HTML', ...extra }).catch(() => {});
  const [cmd, a, b] = String(c.data || '').split(':');

  if (cmd === 'chk') {
    const missing = await missingChannels(c.from.id, { fresh: true });
    if (missing.length) return answer(`Hali qo'shilmagansiz: ${missing.map((x) => x.title).join(', ')}`.slice(0, 190), true);
    await answer("Rahmat, qo'shildingiz!");
    await tg('deleteMessage', { chat_id: c.message.chat.id, message_id: c.message.message_id }).catch(() => {});
    return welcome(c.message.chat.id, c.from, pathOf(a) ? a : '');
  }
  const u = await userByTg(c.from.id);
  if (cmd === 'mat') {
    if (!u || !can(u, 'materials')) return answer('Ruxsat yo\'q', true);
    const f = await one('SELECT * FROM files WHERE id=$1 AND owner_id=$2', [Number(a) || 0, u.id]);
    if (!f) return answer('Fayl topilmadi', true);
    const sub = await one('SELECT * FROM subjects WHERE id=$1', [Number(b) || 0]);
    if (!sub) { await q('DELETE FROM files WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM materials WHERE file_id=$1)', [f.id]); await answer(); return edit("Kitob qo'shilmadi."); }
    if (await one('SELECT 1 FROM materials WHERE file_id=$1', [f.id])) return answer("Bu kitob allaqachon qo'shilgan");
    await q("INSERT INTO materials(subject_id,author_id,kind,title,file_id) VALUES($1,$2,'book',$3,$4)",
      [sub.id, u.id, f.name.replace(/\.(pdf|docx?|pptx?|epub|djvu)$/i, ''), f.id]);
    await answer("Qo'shildi");
    return edit(`«${esc(f.name)}» ${esc(sub.name)} faniga qo'shildi. Nomi va pullik/bepulligini ilovada o'zgartirasiz.`);
  }
  if (cmd === 'addch') {
    if (!u || !isOwner(u)) return answer('Faqat bosh admin uchun', true);
    try { const ch = await addChannel(a); await answer('Tayyor'); return edit(`«${esc(ch.title)}» majburiy kanallarga qo'shildi.`); }
    catch (e) { return answer(e.message.slice(0, 190), true); }
  }
  return answer();
}

// Kanalni qo'shish: bot u yerda admin bo'lishi shart
export async function addChannel(ref) {
  let chatId = clean(ref, 200).replace(/^https?:\/\/(www\.)?t\.me\//i, '').replace(/^@/, '').replace(/\/.*$/, '');
  if (!/^-?\d+$/.test(chatId)) {
    if (!/^[a-z]\w{3,31}$/i.test(chatId)) throw new Error("Ochiq kanal uchun @nom yozing. Yopiq kanal bo'lsa, botni o'sha kanalga admin qiling, u o'zi taklif qiladi.");
    chatId = '@' + chatId;
  }
  let chat;
  try { chat = await tg('getChat', { chat_id: chatId }); } catch { throw new Error('Kanal topilmadi. Bot kanalga admin qilinganini tekshiring.'); }
  if (chat.type === 'private') throw new Error('Bu kanal yoki guruh emas');
  let me;
  try { me = await tg('getChatMember', { chat_id: chat.id, user_id: bot.id }); } catch { me = null; }
  if (!me || !['administrator', 'creator'].includes(me.status)) throw new Error(`Avval botni «${chat.title}» kanaliga admin qiling, keyin qayta qo'shing.`);
  let url = chat.username ? `https://t.me/${chat.username}` : chat.invite_link;
  if (!url) {
    try { url = (await tg('createChatInviteLink', { chat_id: chat.id, name: 'UTA test markazi' })).invite_link; }
    catch { throw new Error("Yopiq kanalga taklif havolasi olinmadi. Botga «Foydalanuvchi qo'shish» huquqini bering."); }
  }
  forgetAllMembers();
  return one(`INSERT INTO channels(chat_id,title,url) VALUES($1,$2,$3)
    ON CONFLICT(chat_id) DO UPDATE SET title=excluded.title, url=excluded.url, active=true, error=NULL RETURNING *`,
  [String(chat.id), clean(chat.title, 100), url]);
}

async function onBotMember(m) {
  if (m.chat.type === 'private') return;
  const status = m.new_chat_member.status;
  const owner = await one("SELECT * FROM users WHERE role='owner' AND telegram_id IS NOT NULL");
  if (status === 'administrator' && m.old_chat_member.status !== 'administrator') {
    if (owner && m.from.id === owner.telegram_id) {
      await notify(owner.telegram_id, `Bot «${esc(m.chat.title)}» kanaliga admin qilindi. Uni majburiy kanal qilaymi?`, kb([{ text: 'Majburiy qilish', callback_data: `addch:${m.chat.id}` }]));
    }
  } else if (['left', 'kicked', 'member'].includes(status)) {
    await q('UPDATE channels SET error=$2 WHERE chat_id=$1', [String(m.chat.id), 'Bot bu kanalda admin emas']);
  }
}

export async function handleUpdate(u) {
  try {
    if (u.message) await onMessage(u.message);
    else if (u.callback_query) await onCallback(u.callback_query);
    else if (u.my_chat_member) await onBotMember(u.my_chat_member);
    else if (u.chat_member) forgetMember(u.chat_member.new_chat_member.user.id);
  } catch (e) { console.error('Bot xatosi:', e.message); }
}

const UPDATES = ['message', 'callback_query', 'my_chat_member', 'chat_member'];

export async function startBot() {
  if (!tgOn()) { console.log("BOT_TOKEN berilmagan: bot o'chiq, ilova brauzerda sinov rejimida ishlaydi."); return; }
  const me = await tg('getMe');
  Object.assign(bot, { username: me.username, id: me.id, ready: true });
  await tg('setMyCommands', { commands: [{ command: 'start', description: 'Ilovani ochish' }] }).catch(() => {});
  await tg('setMyShortDescription', { short_description: "Matematika, kimyo, biologiya, tarix va boshqa fanlardan testlar, video darsliklar, qo'llanmalar." }).catch(() => {});
  const btn = appButton('UTA test');
  if (btn) await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: btn.text, web_app: btn.web_app } }).catch(() => {});
  if (btn) {
    await tg('setWebhook', { url: `${config.publicUrl}/tg/webhook`, secret_token: webhookSecret(), allowed_updates: UPDATES, max_connections: 20 });
    console.log(`Bot @${me.username} ishga tushdi (webhook).`);
  } else {
    await tg('deleteWebhook');
    console.log(`Bot @${me.username} ishga tushdi (kompyuterda, https manzilsiz: ilova tugmasi ko'rinmaydi).`);
    poll();
  }
}
let polling = true;
export const stopBot = () => { polling = false; };
async function poll() {
  let offset = 0;
  while (polling) {
    try {
      for (const u of await tg('getUpdates', { offset, timeout: 25, allowed_updates: UPDATES }, { timeout: 35_000 })) { offset = u.update_id + 1; await handleUpdate(u); }
    } catch { await new Promise((r) => setTimeout(r, 3000)); }
  }
}
