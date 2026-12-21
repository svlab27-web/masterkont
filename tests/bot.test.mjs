// Запуск: npm test. Подключение канала в боте: пересылка, адрес @имя, скрытый отправитель, подсказка под идеей. Без сети.
import test from 'node:test';
import assert from 'node:assert/strict';

const imp = p => import(new URL('../' + p, import.meta.url).href);
Object.assign(process.env, { BOT_TOKEN: '123:TEST', BOT_SECRET: 'sek', MK_TG_USERS: '111', AI_KEY: 'x' });
const store = new Map();
globalThis.__mkBlob = {
  get: async p => store.has(p) ? { stream: new Response(store.get(p)).body } : null,
  put: async (p, data) => { store.set(p, data); return { pathname: p }; },
  del: async url => { store.delete(String(url)); },
  list: async () => ({ blobs: [] }),
};
// Telegram: канал @moy_kanal (id -100500), бот и Света в нём администраторы; @chuzhoy без бота; @gruppa не канал
let sent = [];
const CH = { moy_kanal: { id: -100500, type: 'channel', title: 'Мой канал', username: 'moy_kanal' }, chuzhoy: { id: -100600, type: 'channel', title: 'Чужой', username: 'chuzhoy' }, gruppa: { id: -100700, type: 'supergroup', title: 'Группа' } };
globalThis.fetch = async (url, o = {}) => {
  url = String(url); const body = JSON.parse(o.body || '{}'), method = url.split('/').pop(), ok = result => new Response(JSON.stringify({ ok: true, result }));
  if (url.includes('deepseek')) return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ideas: [{ format: 'answer', topic: 'Сон', hook: 'Почему не спится', lines: ['Свет', 'Кофе', 'Телефон'], cta: 'Сохрани' }] }) } }] }));
  if (method === 'getMe') return ok({ id: 999, username: 'MasterContikbot' });
  if (method === 'getChat') { const c = CH[String(body.chat_id).slice(1)]; return c ? ok(c) : new Response(JSON.stringify({ ok: false, error_code: 400, description: 'Bad Request: chat not found' }), { status: 400 }); }
  if (method === 'getChatMember') return body.chat_id === -100500 ? ok({ status: body.user_id === 999 ? 'administrator' : 'creator', can_post_messages: true }) : new Response(JSON.stringify({ ok: false, error_code: 400, description: 'Bad Request: member not found' }), { status: 400 });
  if (method === 'sendMessage') sent.push(body.text);
  return ok({ message_id: 1 });
};
const resMock = () => { const r = { code: 0, body: null }; r.setHeader = () => {}; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; r.end = () => r; return r; };
const { default: bot } = await imp('api/bot.js');
const send = async message => { sent = []; const res = resMock(); await bot({ method: 'POST', headers: { 'x-telegram-bot-api-secret-token': 'sek' }, body: { message: { chat: { id: 111, type: 'private' }, from: { id: 111 }, ...message } } }, res); return res; };

test('адрес @имя подключает открытый канал', async () => {
  store.clear(); await send({ text: '@moy_kanal' });
  assert.ok(sent.some(t => t.includes('Канал «Мой канал» подключён'))); assert.ok(store.has('channels/111.json'));
});
test('адрес ссылкой t.me и через /channel тоже работает', async () => {
  for (const text of ['https://t.me/moy_kanal', '/channel @moy_kanal', 't.me/moy_kanal/']) { store.clear(); await send({ text }); assert.ok(store.has('channels/111.json'), text); }
});
test('канал, где бот не администратор: понятный отказ с инструкцией', async () => {
  store.clear(); await send({ text: '@chuzhoy' });
  assert.ok(sent[0].includes('Я пока не администратор канала «Чужой»') && sent[0].includes('Добавить администратора')); assert.ok(!store.has('channels/111.json'));
});
test('несуществующий канал и не канал', async () => {
  await send({ text: '@netakogo' }); assert.ok(sent[0].includes('не нашёлся'));
  await send({ text: '@gruppa' }); assert.ok(sent[0].includes('это не канал'));
});
test('пересылка со скрытым отправителем: подсказка, а не разбор идеи', async () => {
  store.clear(); await send({ text: 'Текст поста из канала', forward_origin: { type: 'hidden_user', sender_user_name: 'Светлана', date: 1 } });
  assert.equal(sent.length, 1); assert.ok(sent[0].includes('не показал мне, из какого') && sent[0].includes('@moy_kanal'));
});
test('настоящая пересылка из канала подключает его, как раньше', async () => {
  store.clear(); await send({ text: 'пост', forward_origin: { type: 'channel', chat: CH.moy_kanal, message_id: 5, date: 1 } });
  assert.ok(store.has('channels/111.json'));
});
test('обычная идея: разбор, а без канала ещё и напоминание про /channel', async () => {
  store.clear(); await send({ text: 'почему вечером не спится' });
  assert.ok(sent[0].includes('Первая фраза')); assert.ok(sent[1]?.includes('/channel'));
  store.set('channels/111.json', JSON.stringify({ id: -100500, title: 'Мой канал' }));
  await send({ text: 'почему вечером не спится' }); assert.equal(sent.length, 1);
});
test('/channel без адреса: инструкция с тремя способами', async () => {
  store.clear(); await send({ text: '/channel' });
  assert.ok(sent[0].includes('Добавить администратора') && sent[0].includes('@moy_kanal') && sent[0].includes('не скрывая отправителя'));
});
