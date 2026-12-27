// Запуск: npm test. Пост не повторяет прошлые: угол на выбор, память о первых строках и оборотах, новая первая строка. Без сети.
import test from 'node:test';
import assert from 'node:assert/strict';

const imp = p => import(new URL('../' + p, import.meta.url).href);
Object.assign(process.env, { MK_CODE: 'kod', AI_KEY: 'x', MK_TG_USERS: '111' });
const store = new Map();
globalThis.__mkBlob = {
  get: async p => store.has(p) ? { stream: new Response(store.get(p)).body } : null,
  put: async (p, data) => { store.set(p, data); return { pathname: p }; },
  del: async url => { store.delete(String(url)); },
  list: async () => ({ blobs: [] }),
};
let replies = [], seen = [];
globalThis.fetch = async (url, o) => {
  if (!String(url).includes('deepseek')) return new Response('{}', { status: 404 });
  seen.push(JSON.parse(o.body).messages); return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(replies.shift() ?? {}) } }] }));
};
const resMock = () => { const r = { code: 0, body: null }; r.setHeader = () => {}; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; r.end = () => r; return r; };
const { default: ideas } = await imp('api/ideas.js');
const { askAI, ANGLE_HOW, pickAngles, POST } = await imp('api/_ai.js');
const { alike, repeats, sameStarts, postIssues, histPath, postOf, SHAPES, pickShape, saveHist } = await imp('api/_hist.js');
const { ANGLES } = await imp('angles.js');
const call = async body => { const res = resMock(); await ideas({ method: 'POST', body, headers: { 'x-mk-code': 'kod' } }, res); return res; };

test('углы: у каждого из списка приложения есть задание для ИИ, «Подбери сам» не берёт три последних', () => {
  assert.deepEqual(ANGLES.map(a => a[0]).sort(), Object.keys(ANGLE_HOW).sort());
  const recent = [{ angle: 'think' }, { angle: 'myth' }, { angle: 'mistake' }, { angle: 'day' }];
  for (let i = 0; i < 30; i++) { const c = pickAngles(recent); assert.equal(new Set(c).size, 3); assert.ok(!c.some(k => ['think', 'myth', 'mistake'].includes(k)), c.join()); }
});
test('похожие первые строки: то же построение другими формами слов, «не …, а …», те же первые слова', () => {
  assert.ok(alike('☕ Полчаса прогулки перед сном работают лучше снотворных', '🌙 Прогулка перед сном работает лучше таблеток'));
  assert.ok(alike('🍫 Тяга к сладкому это не слабость, а голод', '☕ Кофе утром это не завтрак, а стресс'));
  assert.ok(alike('🌙 Часто слышу одно и то же', '🍫 Часто слышу про сладкое'));
  assert.ok(!alike('🍫 Вечерняя тяга к сладкому начинается с обеда', '🌙 Полчаса прогулки перед сном работают лучше снотворных'));
});
test('повторы: обороты прошлых постов находятся, слова из мыслей автора повтором не считаются', () => {
  const recent = [{ hook: 'Прогулка', text: 'Организму сложно переключиться вечером.\nА оно нам надо? Нет.' }];
  assert.deepEqual(repeats('Опять листаем ленту. А оно нам надо? Конечно нет.', recent), ['а оно нам надо']);
  assert.deepEqual(repeats('Организму сложно переключиться вечером, это нормально.', recent, 'организму сложно переключиться вечером'), []);
  assert.deepEqual(repeats('Тянет на сладкое к вечеру, и это нормально.', [{ text: 'Опять тянет на сладкое к ночи.' }], 'вечером тянет на сладкое'), [], 'слова темы подряд не повтор');
  assert.deepEqual(sameStarts('> 🫨 **1. Почему трясёт?**\n\nТекст.\n\n> 😩 **2. Почему к обеду нет сил?**'), ['Плашки начинаются одним словом «почему»']);
  assert.deepEqual(sameStarts('А вот прогулка поможет.\nА вот зал нет.'), ['Строки начинаются одинаково: «а вот…»']);
});
test('задание: запрет шаблонов, разные виды первой строки, угол', () => {
  for (const w of ['Не шаблонно', 'не больше одного на пост', '«POV»', 'Не листай', 'Это образцы вида', '<прошлые посты>', 'angle']) assert.ok(POST.includes(w), w);
});
test('пост: угол и прошлые посты в задании, похожая первая строка уходит редактору, потом заменяется новой', async () => {
  const recent = [{ angle: 'think', hook: '☕ Полчаса прогулки перед сном работают лучше снотворных', text: 'Часто слышу: «не могу уснуть».\nА оно нам надо? Нет.' }];
  const draft = { topic: 'Сон', angle: 'myth', hook: '🌙 Прогулка перед сном работает лучше таблеток', post: '«Без таблетки не усну», говорят многие.\nА оно нам надо? Нет.\n\n> 🫨 **1. Почему так?**\n\nТекст.', cta: 'Гуляешь вечером?' };
  replies = [{ ideas: [draft] }, { hook: draft.hook, post: draft.post, cta: draft.cta }, { hooks: ['🌙 Прогулка перед сном работает лучше снотворных', '🌙 «Без таблетки не усну», а тело уже готово'] }, { lines: ['Зачем нам это? Совсем не нужно.'] }];
  seen = [];
  const [x] = await askAI({ mode: 'post', topic: 'сон', angle: 'myth', recent });
  assert.equal(seen.length, 5, 'первая строка и строки с повтором переписываются отдельно, потом последнее чтение');
  const user = seen[0][1].content;
  assert.ok(user.includes('Угол поста «Миф и правда»') && user.includes('<прошлые посты>') && user.includes('Полчаса прогулки перед сном'), user);
  const edit = seen[1][0].content;
  assert.ok(edit.includes('14. Однотипность') && edit.includes('похожа на первую строку прошлого поста') && edit.includes('Строка «А оно нам надо? Нет.» повторяет прошлый пост'), edit);
  assert.equal(x.hook, '🌙 «Без таблетки не усну», а тело уже готово', 'первая похожая строка из трёх пропущена');
  assert.ok(x.post.includes('Зачем нам это? Совсем не нужно.') && !x.post.includes('А оно нам надо'), x.post);
  assert.ok(seen[3][1].content.includes('<строки>\nА оно нам надо? Нет.\n</строки>'));
  assert.equal(x.angle, 'myth'); assert.equal(x.past, 1, 'приложение показывает, со сколькими постами сверено');
});
test('любимый оборот автора, которым начинался прошлый пост, тоже считается повтором', async () => {
  const recent = [{ angle: 'think', hook: '🍫 Сладкое вечером', text: 'Прилетел ко мне вопрос: что делать?' }];
  replies = [{ ideas: [{ topic: 'Сон', hook: '🌙 Сон начинается с обеда', post: 'Прилетел ко мне вопрос про сон.\n\nТекст.', cta: 'Как спишь?' }] }, {}];
  seen = []; await askAI({ mode: 'post', topic: 'сон', angle: 'body', recent, style: { words: 'прилетел ко мне вопрос' } });
  assert.ok(seen[1][0].content.includes('Строка «Прилетел ко мне вопрос про сон.» повторяет'), seen[1][0].content.slice(-600));
});
test('«Подбери сам»: ИИ выбирает из трёх предложенных, чужой ключ не принимается', async () => {
  replies = [{ ideas: [{ topic: 'Сон', angle: 'think', hook: '🌙 Сон начинается с обеда', post: 'Строка.\n\nЕщё строка.', cta: 'Как спишь?' }] }];
  seen = [];
  const recent = [{ angle: 'think', hook: 'А', text: '' }];
  const [x] = await askAI({ mode: 'post', topic: 'сон', recent });
  const user = seen[0][1].content, offered = [...user.matchAll(/^- (\w+), «/gm)].map(m => m[1]);
  assert.equal(offered.length, 3); assert.ok(!offered.includes('think'));
  assert.equal(x.angle, offered[0]);
});
test('сервер помнит написанные посты (8 последних) и передаёт их в следующий запрос', async () => {
  store.clear();
  for (let i = 1; i <= 10; i++) {
    replies = [{ ideas: [{ topic: 'Сон', hook: `🌙 Строка номер ${i} про разное`, post: `Начало поста ${i}.\n\nТекст.`, cta: 'Как спишь?' }] }];
    seen = []; const r = await call({ mode: 'post', topic: 'сон', angle: 'day' });
    assert.equal(r.code, 200); assert.equal(r.body.ideas[0].angle, 'day');
    if (i === 10) assert.ok(seen[0][1].content.includes('Строка номер 9'), 'прошлый пост в задании');
  }
  const h = JSON.parse(store.get(histPath('111')));
  assert.equal(h.length, 8); assert.equal(h[0].hook, '🌙 Строка номер 10 про разное'); assert.equal(h[0].angle, 'day');
});
test('пост, вышедший в канал, запоминается один раз', async () => {
  const { saveHist, loadHist } = await imp('api/_hist.js');
  store.clear();
  await saveHist('111', { hook: '🌙 Сон начинается с обеда', post: 'Начало поста.\n\nТекст.', angle: 'body' });
  await saveHist('111', postOf('**🌙 Сон начинается с обеда**\n\nНачало поста.\n\nТекст.\n\nКак спишь?'));
  const h = await loadHist('111');
  assert.equal(h.length, 1); assert.equal(h[0].hook, '🌙 Сон начинается с обеда');
  assert.ok(postIssues({ hook: '🌙 Сон начинается с обеда и ужина', post: 'Другое.' }, h).length === 1);
});
test('переписанная строка, где повтор остался, или пустая, не принимается; плашка остаётся плашкой', async () => {
  const recent = [{ angle: 'think', hook: '🍫 Сладкое', text: 'А оно нам надо? Нет.\n> 🫨 **1. Почему именно вечером?**' }];
  replies = [{ ideas: [{ topic: 'Сон', hook: '🌙 Сон с обеда', post: 'А оно нам надо? Нет.\n\n> 🫨 **1. Почему именно вечером?**\n\nТекст.', cta: 'Как спишь?' }] }, {}, { lines: ['А оно нам надо? Ну нет.', '🫨 **1. Откуда тяга к ночи?**'] }];
  seen = []; const [x] = await askAI({ mode: 'post', topic: 'сон', angle: 'body', recent });
  assert.equal(x.post, 'А оно нам надо? Нет.\n\n> 🫨 **1. Откуда тяга к ночи?**\n\nТекст.');
});
test('«Но давайте разбираться» в середине абзаца тоже убирается', async () => {
  replies = [{ ideas: [{ topic: 'Кофе', hook: '☕ Кофе натощак', post: 'Многие боятся кофе натощак. Но давайте разбираться.\n\nТекст.', cta: 'Пьёте?' }] }, {}];
  const [x] = await askAI({ mode: 'post', topic: 'кофе', angle: 'myth' });
  assert.equal(x.post, 'Многие боятся кофе натощак.\n\nТекст.');
});

test('вид поста: идёт по кругу, помнится и не теряется, когда пост вышел в канал', async () => {
  const all = Object.keys(SHAPES); let rec = []; const got = [];
  for (let i = 0; i < 5; i++) { const shape = pickShape(rec); got.push(shape); rec = [{ shape }, ...rec]; }
  assert.deepEqual(got, [...all, all[0]]);
  assert.equal(pickShape([{ hook: 'без вида' }, { shape: 'one' }]), 'turns');
  store.clear(); await saveHist('111', { hook: 'Звонок лучше письма', post: 'Клиент молчит третий день.\nЧто делать?', shape: 'list', angle: 'think' }, []);
  const one = JSON.parse(store.get(histPath('111'))); assert.equal(one[0].shape, 'list');
  await saveHist('111', { hook: 'Звонок лучше письма', post: 'Клиент молчит третий день.\nЧто делать?' }, one);
  const two = JSON.parse(store.get(histPath('111'))); assert.equal(two.length, 1); assert.equal(two[0].shape, 'list'); store.clear();
});
