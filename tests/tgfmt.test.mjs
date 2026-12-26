// Запуск: npm test. Оформление постов для Telegram (tgfmt.js) и как сервер его отправляет. Без сети.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const imp = p => import(new URL('../' + p, import.meta.url).href);
process.env.BOT_TOKEN = '123:TEST';
process.env.BLOB_READ_WRITE_TOKEN = 'x';
process.env.MK_TG_USERS = '111';

const store = new Map();
globalThis.__mkBlob = {
  get: async p => store.has(p) ? { stream: new Response(store.get(p).data).body, blob: { url: 'https://blob/' + p, contentType: store.get(p).type } } : null,
  put: async (p, data, o) => { store.set(p, { data, type: o.contentType }); return { pathname: p }; },
  del: async url => { store.delete(url.replace('https://blob/', '')); },
  list: async () => ({ blobs: [] }),
};
let tgCalls = [];
globalThis.fetch = async (url, o = {}) => {
  url = String(url);
  if (url.includes('api.telegram.org')) {
    const method = url.split('/').pop(), body = o.body instanceof FormData ? Object.fromEntries(o.body.entries()) : JSON.parse(o.body || '{}');
    tgCalls.push({ method, body });
    if (method === 'getChat') return new Response(JSON.stringify({ ok: true, result: { id: body.chat_id, accent_color_id: 9 } }));
    return new Response(JSON.stringify({ ok: true, result: { message_id: 7 } }));
  }
  return new Response('{}', { status: 404 });
};
function initFor(id) {
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id }) });
  const check = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
  const key = crypto.createHmac('sha256', 'WebAppData').update(process.env.BOT_TOKEN).digest();
  p.set('hash', crypto.createHmac('sha256', key).update(check).digest('hex')); return p.toString();
}
const resMock = () => { const r = { code: 0, body: null }; r.setHeader = () => {}; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; r.end = () => r; return r; };
const call = async (h, body) => { const res = resMock(); await h({ method: 'POST', body, headers: {} }, res); return res; };

const { tgHtml, tgPlain, tgMarked } = await imp('tgfmt.js');
const { default: mini } = await imp('api/mini.js');
const own = initFor(111);
store.set('channels/111.json', { data: JSON.stringify({ id: -100123, title: 'Канал', username: 'kanal' }), type: 'application/json' });

const POST = '**С чего начать?**\n\nЯ <эксперт> & автор.\n\n> ❶ **«К обеду нет сил»**\n\nТест за 2 минуты. [Пройти тест →](https://t.me/x_bot?start=a&b=1)\n\n> строка 1\n> строка 2\nКакой пункт про тебя?';

test('разметка: жирный, плашка, ссылка словами, остальное экранируется', () => {
  const h = tgHtml(POST);
  assert.ok(h.startsWith('<b>С чего начать?</b>'));
  assert.ok(h.includes('&lt;эксперт&gt; &amp; автор'));
  assert.ok(h.includes('<blockquote>❶ <b>«К обеду нет сил»</b></blockquote>'));
  assert.ok(h.includes('<a href="https://t.me/x_bot?start=a&amp;b=1">Пройти тест →</a>'));
  assert.ok(h.includes('<blockquote>строка 1\nстрока 2</blockquote>\nКакой'), 'соседние строки с «>» идут одной плашкой');
  assert.equal(tgHtml('a <b>x</b>'), 'a &lt;b&gt;x&lt;/b&gt;');
  assert.equal(tgHtml('[x](javascript:alert(1))'), '[x](javascript:alert(1))', 'ссылка только http(s)');
});
test('видимый текст: без звёздочек, знаков плашки и адресов', () => {
  const p = tgPlain(POST);
  assert.ok(!p.includes('**') && !p.includes('https') && !/^>/m.test(p));
  assert.ok(p.includes('Пройти тест →'));
  assert.equal(tgMarked('просто текст, 5 > 3'), false);
  assert.equal(tgMarked(POST), true);
});
test('пост в канал уходит с оформлением, без карточки ссылки', async () => {
  tgCalls = [];
  const r = await call(mini, { act: 'text', to: 'channel', text: POST, init: own });
  assert.equal(r.code, 200);
  const m = tgCalls.find(c => c.method === 'sendMessage');
  assert.equal(m.body.parse_mode, 'HTML'); assert.equal(m.body.text, tgHtml(POST)); assert.equal(m.body.link_preview_options.is_disabled, true);
});
test('текст без разметки уходит как раньше, простым текстом', async () => {
  tgCalls = [];
  await call(mini, { act: 'text', to: 'me', text: 'Просто текст <3', init: own });
  const m = tgCalls.find(c => c.method === 'sendMessage');
  assert.equal(m.body.parse_mode, undefined); assert.equal(m.body.text, 'Просто текст <3');
});
test('длину считаем по видимому тексту: разметка не съедает лимит 4096', async () => {
  const body = 'а'.repeat(4000), link = ` [слова](https://example.com/${'x'.repeat(300)})`;
  assert.equal((await call(mini, { act: 'text', to: 'me', text: body + link, init: own })).code, 200);
  assert.equal((await call(mini, { act: 'text', to: 'me', text: 'а'.repeat(4097), init: own })).body.error, 'long');
});
test('ролик: короткая подпись с оформлением под роликом', async () => {
  tgCalls = []; store.set('clips/a.mp4', { data: Buffer.alloc(1000, 1), type: 'video/mp4' });
  const r = await call(mini, { act: 'publish', pathname: 'clips/a.mp4', caption: '**Заголовок**\n\n> плашка', sec: 30, init: own });
  assert.equal(r.code, 200);
  const v = tgCalls.find(c => c.method === 'sendVideo');
  assert.equal(v.body.caption, '<b>Заголовок</b>\n\n<blockquote>плашка</blockquote>'); assert.equal(v.body.parse_mode, 'HTML');
  assert.ok(!tgCalls.some(c => c.method === 'sendMessage'));
});
test('ролик: подпись длиннее 1024 знаков идёт следом отдельным сообщением', async () => {
  tgCalls = []; store.set('clips/b.mp4', { data: Buffer.alloc(1000, 1), type: 'video/mp4' });
  const long = '**Заголовок**\n\n' + 'слово '.repeat(250);
  const r = await call(mini, { act: 'publish', pathname: 'clips/b.mp4', caption: long, sec: 30, init: own });
  assert.equal(r.code, 200);
  const v = tgCalls.find(c => c.method === 'sendVideo'), m = tgCalls.find(c => c.method === 'sendMessage');
  assert.equal(v.body.caption, undefined); assert.equal(m.body.text, tgHtml(long.trim())); assert.equal(m.body.chat_id, -100123);
  assert.ok(tgCalls.indexOf(v) < tgCalls.indexOf(m), 'сначала ролик, потом текст');
});
test('ролик под озвучку в личный чат: сначала ролик, потом текст для озвучки, потом подпись; без него как раньше', async () => {
  for (const [vo, want] of [['Текст для озвучки:\n\n0:00–0:05 Привет', ['Текст для озвучки:\n\n0:00–0:05 Привет', 'Подпись']], [undefined, ['Подпись']]]) {
    tgCalls = []; store.set('clips/v.mp4', { data: Buffer.alloc(1000, 1), type: 'video/mp4' });
    const r = await call(mini, { act: 'publish', to: 'me', pathname: 'clips/v.mp4', sec: 30, vo, text: 'Подпись', init: own });
    assert.equal(r.code, 200); assert.equal(tgCalls[0].method, 'sendVideo');
    assert.deepEqual(tgCalls.slice(1).map(c => [c.method, c.body.chat_id, c.body.text]), want.map(t => ['sendMessage', 111, t]));
  }
});
test('карусель: длинная подпись тоже идёт следом, короткая под альбомом с оформлением', async () => {
  tgCalls = []; for (const n of [1, 2]) store.set(`clips/s${n}.jpg`, { data: Buffer.alloc(500, 1), type: 'image/jpeg' });
  await call(mini, { act: 'slides', to: 'channel', paths: ['clips/s1.jpg', 'clips/s2.jpg'], caption: '**Коротко**', init: own });
  let g = tgCalls.find(c => c.method === 'sendMediaGroup');
  assert.deepEqual(JSON.parse(g.body.media)[0], { type: 'photo', media: 'attach://s0', caption: '<b>Коротко</b>', parse_mode: 'HTML' });
  tgCalls = []; for (const n of [1, 2]) store.set(`clips/s${n}.jpg`, { data: Buffer.alloc(500, 1), type: 'image/jpeg' });
  await call(mini, { act: 'slides', to: 'channel', paths: ['clips/s1.jpg', 'clips/s2.jpg'], caption: 'слово '.repeat(250), init: own });
  g = tgCalls.find(c => c.method === 'sendMediaGroup');
  assert.equal(JSON.parse(g.body.media)[0].caption, undefined);
  assert.ok(tgCalls.some(c => c.method === 'sendMessage'));
});
test('state отдаёт цвет канала для предпросмотра', async () => {
  const r = await call(mini, { act: 'state', init: own });
  assert.equal(r.body.channel.color, 9); assert.equal(r.body.channel.title, 'Канал');
});
test('пост с обложкой: короткий текст подписью под картинкой, файл удалён', async () => {
  tgCalls = []; store.set('clips/c1.jpg', { data: Buffer.alloc(500, 1), type: 'image/jpeg' });
  const r = await call(mini, { act: 'text', to: 'channel', text: '**Сон**\n\n> плашка', photo: 'clips/c1.jpg', init: own });
  assert.equal(r.code, 200);
  const ph = tgCalls.find(c => c.method === 'sendPhoto');
  assert.equal(ph.body.caption, '<b>Сон</b>\n\n<blockquote>плашка</blockquote>'); assert.equal(ph.body.parse_mode, 'HTML');
  assert.ok(!tgCalls.some(c => c.method === 'sendMessage')); assert.ok(!store.has('clips/c1.jpg'));
});
test('пост с обложкой: длинный текст следом отдельным сообщением; чужой путь отклоняется', async () => {
  tgCalls = []; store.set('clips/c2.jpg', { data: Buffer.alloc(500, 1), type: 'image/jpeg' });
  await call(mini, { act: 'text', to: 'channel', text: 'слово '.repeat(250), photo: 'clips/c2.jpg', init: own });
  const ph = tgCalls.find(c => c.method === 'sendPhoto'), m = tgCalls.find(c => c.method === 'sendMessage');
  assert.equal(ph.body.caption, undefined); assert.ok(m && tgCalls.indexOf(ph) < tgCalls.indexOf(m));
  assert.equal((await call(mini, { act: 'text', to: 'channel', text: 'x', photo: '../secret.json', init: own })).body.error, 'path');
});
test('жирный через перенос строки, с пробелами у звёздочек; звёздочки без пары не видны', () => {
  const src = '> ❶ **Почему прогулка перед сном, ТО, ЧТО ДОКТОР ПРОПИСАЛ!\n\nТекст.\n\n** Мягко снизит кортизол,\n  поможет настроить часы.**\n\n> ❷ **«А что насчёт музыки?»**';
  const h = tgHtml(src);
  assert.ok(h.includes('<blockquote>❶ Почему прогулка'), 'незакрытые звёздочки в плашке убраны');
  assert.ok(h.includes('<b>Мягко снизит кортизол,\n  поможет настроить часы.</b>'), h);
  assert.ok(h.includes('<blockquote>❷ <b>«А что насчёт музыки?»</b></blockquote>'));
  assert.ok(!h.includes('**') && !tgPlain(src).includes('**'));
  assert.equal(tgHtml('2 * 3 = 6'), '2 * 3 = 6');
});
test('незакрытые звёздочки в одном абзаце не делают жирным соседний', () => {
  assert.equal(tgHtml('**начало без конца\n\nобычный **жирный** текст'), 'начало без конца\n\nобычный <b>жирный</b> текст');
  assert.equal(tgMarked('** только звёздочки'), true);
});
test('спойлер и свёрнутая плашка: HTML для Telegram, видимый текст без знаков', () => {
  const src = '**Кофе натощак**\n\nА оно нам надо? ||Нет 😅||\n\n>> Что съесть до кофе:\n>> яйцо\n>> ложку творога\n> ❶ **Почему трясёт?**\n\n||**Сначала белок,\nпотом кофе**||';
  const h = tgHtml(src);
  assert.ok(h.includes('А оно нам надо? <tg-spoiler>Нет 😅</tg-spoiler>'), h);
  assert.ok(h.includes('<blockquote expandable>Что съесть до кофе:\nяйцо\nложку творога</blockquote>\n<blockquote>❶ <b>Почему трясёт?</b></blockquote>'), 'свёрнутая и обычная плашки идут разными плашками');
  assert.ok(h.includes('<tg-spoiler><b>Сначала белок,\nпотом кофе</b></tg-spoiler>'), 'спойлер с жирным через перенос строки');
  const p = tgPlain(src);
  assert.ok(!p.includes('||') && !/^>/m.test(p) && p.includes('А оно нам надо? Нет 😅') && p.includes('Что съесть до кофе:\nяйцо'));
  assert.equal(tgMarked('ответ ||Нет||'), true); assert.equal(tgMarked('>> плашка'), true);
  assert.equal(tgHtml('или || без пары'), 'или  без пары', 'знаки спойлера без пары не видны');
});
test('перепутанное оформление: Telegram получает правильный HTML, ломается только этот абзац', () => {
  const h = tgHtml('**а ||б** в||\n\nдальше ||спойлер|| и **жирный**\n\n[ссылка **на](https://x.kz) сайт**');
  assert.ok(h.startsWith('<b>а б</b> в\n\n'), 'в перепутанном абзаце спойлер снят, жирный остался');
  assert.ok(h.includes('дальше <tg-spoiler>спойлер</tg-spoiler> и <b>жирный</b>'), 'соседний абзац не тронут');
  assert.ok(h.endsWith('<a href="https://x.kz">ссылка на</a> сайт'), 'жирный поперёк ссылки снят, ссылка осталась');
});
test('пост со спойлером и свёрнутой плашкой уходит в канал с оформлением', async () => {
  tgCalls = [];
  const text = 'Ответ: ||нет||\n\n>> Список\n>> раз\n>> два';
  assert.equal((await call(mini, { act: 'text', to: 'channel', text, init: own })).code, 200);
  const m = tgCalls.find(c => c.method === 'sendMessage');
  assert.equal(m.body.parse_mode, 'HTML'); assert.equal(m.body.text, 'Ответ: <tg-spoiler>нет</tg-spoiler>\n\n<blockquote expandable>Список\nраз\nдва</blockquote>');
});
test('номера плашек: «> 🫨 **1. Почему?**», свёрнутые не нумеруются, старые номера переводятся', async () => {
  const { numberQuotes, noNumbers, iconCount } = await imp('tgfmt.js');
  const src = '> ❶ **Почему трясёт?**\n\n> 🫨 **7. Что дальше?**\n> вторая строка\n\n>> Свёрнутая\n\n> 💪 Что делать?\n\n> 1️⃣ **Квадрат**\n\n> 🚶‍♀️**3.** Прогулка\n\n> **1.5 литра воды**';
  assert.equal(numberQuotes(src), '> **1. Почему трясёт?**\n\n> 🫨 **2. Что дальше?**\n> вторая строка\n\n>> Свёрнутая\n\n> 💪 Что делать?\n\n> **3. Квадрат**\n\n> 🚶‍♀️ **4.** Прогулка\n\n> **1.5 литра воды**', 'без all нумеруются только плашки, где номер уже был');
  const all = numberQuotes(src, true);
  assert.ok(all.includes('> 💪 **3.** Что делать?') && all.includes('> **6. 1.5 литра воды**') && all.includes('>> Свёрнутая'));
  assert.equal(numberQuotes(all, true), all, 'повторная нумерация ничего не меняет');
  assert.ok(noNumbers(all).includes('> 🫨 **Что дальше?**') && !/\*\*\d\. /.test(noNumbers(all)));
  assert.equal(iconCount('☕ Кофе\n> 🫨 **1. Почему?** 😅\nтекст 🚶‍♀️'), 4);
});
