// Запуск: npm test. Карточка «Кто ты» (api/_ai.js, act who* в api/style.js, подстановка в askAI и api/ideas.js). Без сети.
import test from 'node:test';
import assert from 'node:assert/strict';

const imp = p => import(new URL('../' + p, import.meta.url).href);
Object.assign(process.env, { MK_CODE: 'kod', AI_KEY: 'ds', BOT_TOKEN: 'bt', MK_TG_USERS: '111,222' });
const store = new Map();
globalThis.__mkBlob = {
  get: async p => store.has(p) ? { stream: new Response(store.get(p)).body, blob: { url: p } } : null,
  put: async (p, data) => { store.set(p, data); return { pathname: p }; },
  del: async p => { store.delete(p); },
};
const CARD = { who: 'Психолог, работает со взрослыми', clients: 'Приходят с тревожностью и бессонными ночами.', methods: 'Разбирает, откуда берётся тревога, учит замечать её и справляться.', skills: 'тревожность, сон, стресс', topics: 'тревога по утрам, сон, усталость от работы' };
const IDEAS = { ideas: [1, 2, 3, 4].map(i => ({ topic: 'Тема ' + i, format: ['steps', 'myth', 'errors', 'answer'][i - 1], hook: 'Первая фраза ' + i, lines: ['Строка один', 'Строка два', 'Строка три'], cta: 'Сохрани' })) };
let sent = [], answer = () => IDEAS;
globalThis.fetch = async (url, o = {}) => {
  const body = o.body ? JSON.parse(o.body) : {}; sent.push(body);
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer(body)) } }] }), { headers: { 'content-type': 'application/json' } });
};
const resMock = () => { const r = { code: 0, body: null }; r.setHeader = () => {}; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; r.end = () => r; return r; };
const { askAI, cleanWho, whoBlock, buildWho } = await imp('api/_ai.js');
const { default: style } = await imp('api/style.js');
const { default: ideas } = await imp('api/ideas.js');
const call = async (h, body) => { const res = resMock(); await h({ method: 'POST', body, headers: { 'x-mk-code': 'kod' } }, res); return res; };
const userText = () => sent.at(-1).messages.at(-1).content;

test('карточка чистится: длинные тире, переносы, лишние поля, только наш src', () => {
  const c = cleanWho({ who: 'Психолог — работает со взрослыми', clients: 'Строка\nвторая', src: 'чужой', evil: 'x', ok: 1 });
  assert.equal(c.who, 'Психолог, работает со взрослыми');
  assert.equal(c.clients, 'Строка вторая');
  assert.equal(c.src, 'self'); assert.equal(c.ok, true); assert.equal(c.evil, undefined);
  assert.equal(cleanWho({ src: 'snr' }).src, 'snr');
});

test('в задание идёт только подтверждённая карточка', () => {
  assert.equal(whoBlock({ ...CARD }), '');
  const b = whoBlock({ ...CARD, ok: true });
  assert.ok(b.startsWith('<автор>\nКто: Психолог') && b.includes('О чём пишет: тревога по утрам') && b.endsWith('</автор>\n'), b);
});

test('идеи с карточкой: блок <автор> вместо «О чём блог» и тема в пределах специальности', async () => {
  await askAI({ mode: 'ideas', niche: 'старая строка', who: { ...CARD, ok: true } });
  const u = userText();
  assert.ok(u.includes('<автор>') && u.includes('В чём разбирается: тревожность, сон, стресс'));
  assert.ok(!u.includes('О чём блог и для кого'));
  assert.ok(u.includes('За пределы его специальности не выходи'));
  assert.ok(sent.at(-1).messages[0].content.includes('<автор>, <стиль>'));
});

test('без карточки всё как раньше: строка «О чём блог»', async () => {
  await askAI({ mode: 'ideas', niche: 'учу взрослых английскому' });
  const u = userText();
  assert.ok(u.includes('О чём блог и для кого: учу взрослых английскому') && !u.includes('<автор>'));
});

test('текст по теме с карточкой: пишет как специалист, карточку не пересказывает', async () => {
  answer = () => ({ ideas: [{ topic: 'Тревога', format: 'steps', hook: 'Тревога с утра?', lines: ['Строка один', 'Строка два', 'Строка три'], cta: 'Сохрани' }] });
  sent = []; await askAI({ mode: 'text', topic: 'тревога по утрам', who: { ...CARD, ok: true } });
  const u = sent[0].messages.at(-1).content; answer = () => IDEAS;
  assert.ok(u.includes('<автор>') && u.includes('Карточку автора не пересказывай'));
});

test('сборка карточки из рассказа: свои слова, без методик и денег; короткий рассказ не собираем', async () => {
  answer = () => ({ ...CARD, price: '5000' });
  const c = await buildWho('Я психолог, работаю со взрослыми, которые устали от тревожности.');
  answer = () => IDEAS;
  assert.equal(c.who, CARD.who); assert.equal(c.src, 'self'); assert.equal(c.ok, undefined); assert.equal(c.price, undefined);
  const sys = sent.at(-1).messages[0].content;
  for (const w of ['своими словами', 'Названия авторских методик', 'Деньги', 'Ничего не выдумывай']) assert.ok(sys.includes(w), w);
  await assert.rejects(() => buildWho('психолог'), e => e.code === 'short');
});

test('сервер: нет карточки → null; сохранить → ok; идеи без строки блога работают по карточке; удалить', async () => {
  let r = await call(style, { act: 'who' });
  assert.equal(r.code, 200); assert.equal(r.body.who, null); assert.equal(r.body.snr, null);
  r = await call(ideas, { mode: 'ideas', niche: '' });
  assert.equal(r.code, 400); assert.equal(r.body.error, 'empty');
  r = await call(style, { act: 'whosave', who: { ...CARD, src: 'snr' } });
  assert.equal(r.code, 200); assert.equal(r.body.who.ok, true); assert.equal(r.body.who.src, 'snr');
  assert.equal((await call(style, { act: 'who' })).body.who.who, CARD.who);
  r = await call(ideas, { mode: 'ideas', niche: '' });
  assert.equal(r.code, 200); assert.equal(r.body.ideas.length, 4);
  assert.ok(userText().includes('<автор>'));
  assert.equal((await call(style, { act: 'whosave', who: { evil: 'x' } })).code, 400);
  r = await call(style, { act: 'whodel' });
  assert.equal(r.body.who, null); assert.equal((await call(style, { act: 'who' })).body.who, null);
});
