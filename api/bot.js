// Бот Мастерконта в Telegram. Telegram присылает сюда сообщения; адрес защищён секретным словом BOT_SECRET.
// Тот же адрес с кодом доступа (заголовок x-mk-code) один раз настраивает бота: адрес, команды, кнопку меню.
import crypto from 'node:crypto';
import { askAI, loadStyle, loadWho } from './_ai.js';
import { loadCases } from './_cases.js';
import { transcribe } from './_stt.js';
import { tg, isOwner, owners, esc, readJSON, writeJSON, remove, PAGES, chanPath, channelUsers, saveDraft, draftUrl } from './_tg.js';

const NAMES = { steps: 'Пошагово', errors: 'Ошибки', myth: 'Миф и правда', story: 'Моя история', answer: 'Ответ на вопрос', before: 'Было и стало' };
const HOUR = 30, hits = [];
let me = null; // сам бот: имя подсказываем при подключении канала, номер нужен для проверки прав
const botMe = async () => (me ||= await tg('getMe', {}));
const botName = async () => (await botMe()).username;
const say = (chat_id, text, keyboard) => tg('sendMessage', { chat_id, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}) });
const OPEN = [[{ text: 'Открыть Мастерконт', web_app: { url: PAGES } }]];

async function howToChannel(uid) {
  const ch = await readJSON(chanPath(uid));
  if (ch) return `Ролики выходят в канале «${esc(ch.title)}». Чтобы выбрать другой канал, сделай меня администратором в нём.`;
  let name = ''; try { name = ` @${await botName()}`; } catch {}
  return `Канал пока не подключён. Как подключить:
1. Открой свой канал и его настройки.
2. «Администраторы» → «Добавить администратора».
3. Найди меня${name} и оставь право публиковать сообщения.
Когда добавишь, я напишу сюда.

Если я уже администратор, а сообщения «Канал подключён» не было:
• у открытого канала просто напиши мне его адрес, например @moy_kanal или https://t.me/moy_kanal;
• или перешли мне любой пост из канала кнопкой «Переслать», не скрывая отправителя. Скопированный текст не подойдёт: по нему не видно, из какого он канала.`;
}

async function welcome(chat) {
  await say(chat, `Привет! Я Мастерконт, помогаю делать Reels.

1. Напиши мне идею ролика или пришли голосовое. Я предложу первую фразу и текст для слайдов твоим языковым стилем.
2. Нажми «Открыть в Мастерконте», добавь фото и видео и собери ролик.
3. Нажми «Опубликовать в канал», и ролик выйдет в твоём канале.

${await howToChannel(chat)}`, OPEN);
}

async function script(chat, src) {
  const now = Date.now(); while (hits.length && now - hits[0] > 36e5) hits.shift();
  if (hits.length >= HOUR) return say(chat, 'За этот час уже много запросов. Попробуй чуть позже.');
  hits.push(now);
  tg('sendChatAction', { chat_id: chat, action: 'typing' }).catch(() => {});
  const first = src.split(/(?<=[.!?])\s+|\n/)[0].slice(0, 120);
  let x;
  const [style, me, box] = await Promise.all([loadStyle(String(chat)), loadWho(String(chat)).catch(() => null), loadCases(String(chat)).catch(() => null)]); // в личном чате номер чата совпадает с номером человека
  try { [x] = await askAI({ mode: 'text', topic: first, said: src.length > first.length + 5 ? src : '', format: 'auto', style, who: me, cases: box?.use ? box.items : [] }); }
  catch (e) { console.error('ai', e.name, e.message); return say(chat, 'ИИ сейчас не ответил. Попробуй ещё раз через минуту.'); }
  const id = await saveDraft({ src: src.slice(0, 3000), idea: x });
  const lines = x.body.split('\n').map((l, i) => `${i + 1}. ${esc(l)}`).join('\n');
  await say(chat, `<b>${esc(x.topic)}</b>
${NAMES[x.format] || ''}

Первая фраза: ${esc(x.hook)}

${lines}

Призыв: ${esc(x.cta)}${x.body.includes('…') ? '\n\nВместо многоточий впиши своё в Мастерконте.' : ''}${x.check?.length ? `\n\nПроверь перед публикацией, подтверждения я не нашёл:\n${x.check.map(c => `• ${esc(c)}`).join('\n')}` : ''}${x.sources?.length ? `\n\nИсточники:\n${x.sources.map(s => `• ${esc(s.title)} (${esc(s.year)}) https://pubmed.ncbi.nlm.nih.gov/${s.pmid}/`).join('\n')}` : ''}`,
  [[{ text: 'Открыть в Мастерконте', web_app: { url: draftUrl(id) } }], [{ text: 'Другой вариант', callback_data: `again:${id}` }]]);
  // скопированный из канала текст бот видит как идею: если канала ещё нет, коротко напоминаем, как его подключить
  if (!(await readJSON(chanPath(chat)))) await say(chat, 'Канал пока не подключён. Если ты хочешь подключить его, а это была не идея ролика, нажми /channel: там простые способы.').catch(() => {});
}

// Запомнить канал, куда публиковать, и сообщить владельцу.
async function connect(ch, by) {
  const saved = await readJSON(chanPath(by));
  await writeJSON(chanPath(by), { id: ch.id, title: ch.title || 'канал', username: ch.username || null, by, at: new Date().toISOString() });
  const was = saved && saved.id !== ch.id ? ` Раньше ролики уходили в «${esc(saved.title)}».` : '';
  return say(by, `Канал «${esc(ch.title)}» подключён. Ролики из Мастерконта будут выходить в нём.${was}`, OPEN).catch(() => {});
}
const NO_POST = t => `Я администратор канала «${esc(t)}», но без права публиковать сообщения. Включи это право в настройках администраторов канала.`;

// Бота сделали администратором канала или убрали оттуда.
async function channelEvent(m) {
  if (m.chat?.type !== 'channel') return;
  const st = m.new_chat_member?.status, ch = m.chat;
  if (st === 'administrator') {
    if (!isOwner(m.from?.id)) { console.log('канал добавил не владелец', m.from?.id); return say(m.from.id, `Меня добавили в канал «${esc(ch.title)}», но этот бот пока работает только для автора, поэтому публиковать туда я не буду.`).catch(() => {}); }
    if (m.new_chat_member.can_post_messages === false) return say(m.from.id, NO_POST(ch.title)).catch(() => {});
    return connect(ch, m.from.id);
  }
  for (const uid of await channelUsers(ch.id)) {
    await remove(chanPath(uid));
    await say(uid, `Меня убрали из администраторов канала «${esc(ch.title)}». Публиковать в него больше не могу.`).catch(() => {});
  }
}

// Второй и третий способы: владелец пересылает боту пост из канала или пишет адрес открытого канала (@имя, t.me/имя).
// Нужны, если событие о назначении не дошло, например бота сделали администратором до того, как его настроили.
async function channelByForward(chat, from, ch) {
  let bot = null, mine = false;
  try { bot = await tg('getChatMember', { chat_id: ch.id, user_id: (await botMe()).id }); } catch (e) { console.log('канал по пересылке', e.message); }
  if (bot?.status !== 'administrator') return say(chat, `Я пока не администратор канала «${esc(ch.title)}», поэтому подключить его не могу.\n\n${await howToChannel(chat)}`);
  if (bot.can_post_messages === false) return say(chat, NO_POST(ch.title));
  try { mine = ['creator', 'administrator'].includes((await tg('getChatMember', { chat_id: ch.id, user_id: from })).status); } catch {}
  if (!mine) return say(chat, `Ты не администратор канала «${esc(ch.title)}», поэтому подключить его нельзя.`);
  return connect(ch, from);
}

async function channelByName(chat, from, name) {
  let ch = null;
  try { ch = await tg('getChat', { chat_id: '@' + name }); } catch (e) { console.log('канал по имени', e.message); }
  if (!ch) return say(chat, `Канал @${esc(name)} не нашёлся. Проверь адрес. Если канал закрытый (без @имени), сделай меня администратором в нём.\n\n${await howToChannel(chat)}`);
  if (ch.type !== 'channel') return say(chat, `@${esc(name)} это не канал. Напиши адрес своего канала.`);
  return channelByForward(chat, from, ch);
}

async function message(msg) {
  if (msg.chat?.type !== 'private') return;
  const chat = msg.chat.id;
  if (!isOwner(msg.from?.id)) { console.log('чужой пользователь', msg.from?.id); return say(chat, `Этот бот пока работает только для автора.\nТвой номер в Telegram: <code>${msg.from?.id}</code>`); }
  const text = (msg.text || '').trim();
  if (/^\/(start|help)\b/.test(text)) return welcome(chat);
  // адрес открытого канала: «@имя», «t.me/имя» или «/channel @имя»
  const at = /^(?:\/channel\s+)?(?:@|(?:https?:\/\/)?t(?:elegram)?\.me\/)([A-Za-z][\w]{3,31})\/?$/i.exec(text)?.[1];
  if (at) return channelByName(chat, msg.from.id, at);
  if (/^\/channel\b/.test(text)) return say(chat, await howToChannel(chat));
  const fwd = msg.forward_origin?.type === 'channel' ? msg.forward_origin.chat : msg.forward_from_chat?.type === 'channel' ? msg.forward_from_chat : null;
  if (fwd) return channelByForward(chat, msg.from.id, fwd);
  // пересылка, но не из канала (или отправитель скрыт): Telegram не говорит, откуда пост, поэтому подсказываем, а не пишем идею
  if (msg.forward_origin || msg.forward_date) return say(chat, `Это пересланное сообщение, но Telegram не показал мне, из какого оно канала (так бывает, если отправитель скрыт или пост переслан не из канала).

${await howToChannel(chat)}`);
  if (msg.photo || msg.video || msg.document || msg.animation || msg.video_note) return say(chat, 'Фото и видео загружай в Мастерконте, там из них соберётся ролик. Сюда их отправлять не нужно: Telegram не отдаёт боту файлы больше 20 МБ.', OPEN);
  if (msg.voice || msg.audio) return voice(chat, msg.voice || msg.audio, !!msg.voice);
  if (text.length < 4 || text.startsWith('/')) return welcome(chat);
  return script(chat, text);
}

// Голосовое: Telegram отдаёт боту файлы до 20 МБ, распознаёт Gemini, дальше как обычная идея.
async function voice(chat, f, isVoice) {
  if (!process.env.GEMINI_KEY) return say(chat, 'Голосовые пока не распознаю. Нажми микрофон на клавиатуре и надиктуй, тогда придёт текст.');
  if ((f.duration || 0) > 300 || (f.file_size || 0) > 19e6) return say(chat, 'Голосовое длинное, я распознаю до 5 минут. Раздели мысль на части покороче.');
  const type = isVoice ? 'audio/ogg' : String(f.mime_type || '').split(';')[0];
  if (!['audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/flac', 'audio/m4a', 'audio/x-m4a'].includes(type)) return say(chat, 'Такой аудиофайл я не открою. Пришли голосовое сообщение.');
  tg('sendChatAction', { chat_id: chat, action: 'typing' }).catch(() => {});
  let lines;
  try {
    const { file_path } = await tg('getFile', { file_id: f.file_id });
    const r = await fetch(`${process.env.TG_API || 'https://api.telegram.org'}/file/bot${process.env.BOT_TOKEN}/${file_path}`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`file ${r.status}`);
    lines = await transcribe(Buffer.from(await r.arrayBuffer()), { 'audio/x-wav': 'audio/wav', 'audio/m4a': 'audio/mp4', 'audio/x-m4a': 'audio/mp4' }[type] || type);
  } catch (e) { console.error('voice', e.message); return say(chat, e.code === 'limit' ? 'Распознавание сейчас занято. Попробуй через минуту.' : 'Не получилось распознать голосовое. Попробуй ещё раз или напиши текстом.'); }
  if (!lines.length) return say(chat, 'В голосовом не слышно речи. Попробуй ещё раз, чуть ближе к микрофону.');
  const text = lines.join('\n');
  await say(chat, `Распознал:\n<i>${esc(text.slice(0, 1500))}</i>`);
  if (text.length < 4) return;
  return script(chat, text);
}

async function callback(q) {
  if (!isOwner(q.from?.id)) return tg('answerCallbackQuery', { callback_query_id: q.id });
  const id = /^again:([\w-]{8,20})$/.exec(q.data || '')?.[1];
  await tg('answerCallbackQuery', { callback_query_id: q.id, text: id ? 'Пишу другой вариант…' : '' }).catch(() => {});
  if (!id) return;
  const d = await readJSON(`drafts/${id}.json`);
  return d?.src ? script(q.from.id, d.src) : say(q.from.id, 'Этот черновик уже удалён. Напиши идею ещё раз.');
}

async function setup(req, res) {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const name = await botName();
  await tg('setWebhook', { url: `https://${host}/api/bot`, secret_token: process.env.BOT_SECRET, allowed_updates: ['message', 'callback_query', 'my_chat_member'], drop_pending_updates: true });
  await tg('setMyCommands', { commands: [{ command: 'start', description: 'Как пользоваться' }, { command: 'channel', description: 'Мой канал' }] });
  await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Мастерконт', web_app: { url: PAGES } } });
  await tg('setMyShortDescription', { short_description: 'Идеи, текст для слайдов и Reels для твоего канала' });
  await tg('setMyDescription', { description: 'Мастерконт помогает делать Reels: напиши идею, получи первую фразу и текст для слайдов, собери ролик из своих фото и видео и опубликуй его в своём канале.' });
  return res.status(200).json({ ok: true, bot: name, owners: owners().length, channel: (await readJSON(chanPath(owners()[0])))?.title || null });
}

export default async function handler(req, res) {
  const { BOT_TOKEN, BOT_SECRET, MK_CODE } = process.env;
  if (!BOT_TOKEN || !BOT_SECRET) return res.status(503).json({ error: 'setup' });
  if (req.headers['x-mk-code']) {
    if (!MK_CODE || req.headers['x-mk-code'] !== encodeURIComponent(MK_CODE)) return res.status(401).json({ error: 'code' });
    try { return await setup(req, res); } catch (e) { console.error('setup', e.message); return res.status(502).json({ error: 'telegram', detail: e.message }); }
  }
  const got = Buffer.from(String(req.headers['x-telegram-bot-api-secret-token'] || '')), want = Buffer.from(BOT_SECRET);
  if (req.method !== 'POST' || got.length !== want.length || !crypto.timingSafeEqual(got, want)) return res.status(401).json({ error: 'secret' });
  const u = req.body && typeof req.body === 'object' ? req.body : {};
  try {
    if (u.my_chat_member) await channelEvent(u.my_chat_member);
    else if (u.callback_query) await callback(u.callback_query);
    else if (u.message) await message(u.message);
  } catch (e) { console.error('bot', e.name, e.message); }
  return res.status(200).json({ ok: true }); // Telegram не повторяет сообщение, даже если что-то сорвалось
}
