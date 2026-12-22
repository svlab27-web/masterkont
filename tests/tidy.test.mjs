// Запуск: npm test. «Оформить с ИИ»: ИИ расставляет жирный и плашки, а слова автора не меняются. Без сети.
import test from 'node:test';
import assert from 'node:assert/strict';

const imp = p => import(new URL('../' + p, import.meta.url).href);
Object.assign(process.env, { MK_CODE: 'kod', AI_KEY: 'x', MK_TG_USERS: '111' });
let answers = [], calls = 0;
globalThis.fetch = async url => {
  if (!String(url).includes('deepseek')) return new Response('{}', { status: 404 });
  calls++; return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ text: answers.shift() ?? '' }) } }] }));
};
const resMock = () => { const r = { code: 0, body: null }; r.setHeader = () => {}; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; r.end = () => r; return r; };
const { default: ideas } = await imp('api/ideas.js');
const { wordDiff } = await imp('api/_ai.js');
const call = async body => { const res = resMock(); await ideas({ method: 'POST', body, headers: { 'x-mk-code': 'kod' } }, res); return res; };

const SRC = `Полчаса прогулки перед сном работают лучше снотворных

Часто слышу: «и овец считаю, и медитацию включаю, а уснуть так и не получается». Что делать?

Почему прогулка перед сном,  то что доктор прописал!
Стресс и сон крепко связаны. Мягко снизит кортизол.

А что насчёт музыки?
Учёные сравнили вечернюю ходьбу и спокойную музыку. [Исследование](https://pubmed.ncbi.nlm.nih.gov/123/)`;
const GOOD = `**🌙 Полчаса прогулки перед сном работают лучше снотворных**

Часто слышу: «и овец считаю, и медитацию включаю, а уснуть так и не получается». Что делать?

> 🚶‍♀️ **1. Почему прогулка перед сном, то, что доктор прописал!**

Стресс и сон крепко связаны. 🔑 **Мягко снизит кортизол.**

> 🧠 **2. А что насчёт музыки?**

Учёные сравнили вечернюю ходьбу и спокойную музыку. [Исследование](https://pubmed.ncbi.nlm.nih.gov/123/)`;

test('оформление принимается, если слова те же', async () => {
  answers = [GOOD + '\n\n\n']; const r = await call({ mode: 'fmt', text: SRC });
  assert.equal(r.code, 200); assert.equal(r.body.text, GOOD);
});
test('ИИ переписал слова: ответ не берём, после второй попытки ошибка changed', async () => {
  calls = 0; const bad = GOOD.replace('Стресс и сон крепко связаны.', 'Хронический стресс разрушает качество ночного отдыха и мешает организму восстановиться.');
  answers = [bad, bad]; const r = await call({ mode: 'fmt', text: SRC });
  assert.equal(r.code, 422); assert.equal(r.body.error, 'changed'); assert.equal(calls, 2);
});
test('вторая попытка удачная', async () => {
  answers = [GOOD.replace('Учёные сравнили', 'Исследователи из разных стран недавно сравнили между собой'), GOOD]; const r = await call({ mode: 'fmt', text: SRC });
  assert.equal(r.code, 200);
});
test('потерянная ссылка: ответ не берём', async () => {
  answers = [GOOD.replace('[Исследование](https://pubmed.ncbi.nlm.nih.gov/123/)', 'Исследование'), GOOD.replace('[Исследование](https://pubmed.ncbi.nlm.nih.gov/123/)', 'Исследование')];
  assert.equal((await call({ mode: 'fmt', text: SRC })).code, 422);
});
test('пустой и слишком длинный текст', async () => {
  assert.equal((await call({ mode: 'fmt', text: '  ' })).body.error, 'empty');
  assert.equal((await call({ mode: 'fmt', text: 'а'.repeat(6001) })).body.error, 'long');
});
test('подсчёт отличий в словах', () => {
  assert.equal(wordDiff(['а', 'б', 'в'], ['а', 'б', 'в']), 0);
  assert.equal(wordDiff(['а', 'б', 'в'], ['а', 'г', 'в']), 2);
  assert.equal(wordDiff(['а', 'б'], ['а', 'б', 'в']), 1);
});
test('спойлер и свёрнутая плашка: ИИ знает разметку, слова при этом считаются те же', async () => {
  const { TIDY } = await imp('api/_ai.js');
  for (const w of ['«>> »', 'свёрнутая плашка', '||слова|| это спойлер', 'Свёрнутые плашки и спойлеры автора оставь как есть']) assert.ok(TIDY.includes(w), w);
  const src = 'Кофе натощак\n\nА оно нам надо? Нет 😅\n\nЧто съесть до кофе:\nяйцо\nтворог\nсыр\nкусок курицы';
  const out = '**Кофе натощак**\n\nА оно нам надо? ||Нет 😅||\n\n>> Что съесть до кофе:\n>> яйцо\n>> творог\n>> сыр\n>> кусок курицы';
  answers = [out]; const r = await call({ mode: 'fmt', text: src });
  assert.equal(r.code, 200); assert.equal(r.body.text, out);
});
test('вариант Б: иконки и номера не считаются переписанными словами, старые ❶ ❷ переводятся в «1.»', async () => {
  const { TIDY } = await imp('api/_ai.js');
  for (const w of ['> 😩 **1. «К обеду уже нет сил»**', 'Старые номера ❶ ❷ ❸', 'Иконки можно добавить', 'от 6 до 10']) assert.ok(TIDY.includes(w), w);
  assert.ok(!TIDY.includes('кроме номеров ❶'));
  const src = 'Кофе натощак\n\n> ❶ **Почему трясёт?**\n\nКортизол растёт.\n\n> ❷ Что делать?\n\nСначала белок.';
  answers = ['**☕ Кофе натощак**\n\n> 🫨 ❶ **Почему трясёт?**\n\nКортизол растёт.\n\n> 💪 **2.** Что делать?\n\n👉 Сначала белок.'];
  const r = await call({ mode: 'fmt', text: src });
  assert.equal(r.code, 200); assert.equal(r.body.text, '**☕ Кофе натощак**\n\n> 🫨 **1. Почему трясёт?**\n\nКортизол растёт.\n\n> 💪 **2.** Что делать?\n\n👉 Сначала белок.');
  assert.equal(wordDiff(['1', 'почему'], ['почему']), 1, 'без чистки номер считался бы словом');
});
test('длинное тире от ИИ возвращается дефисом автора; в задании правило про короткие ответы и тире', async () => {
  const { TIDY } = await imp('api/_ai.js');
  for (const w of ['Короткий ответ («Нет», «Не всегда»)', 'Плашек не больше 4', 'Дефис автора не меняй']) assert.ok(TIDY.includes(w), w);
  answers = ['**Почему прогулка — ТО, ЧТО ДОКТОР ПРОПИСАЛ!**\n\nТекст.']; let r = await call({ mode: 'fmt', text: 'Почему прогулка - ТО, ЧТО ДОКТОР ПРОПИСАЛ!\n\nТекст.' });
  assert.equal(r.body.text, '**Почему прогулка - ТО, ЧТО ДОКТОР ПРОПИСАЛ!**\n\nТекст.');
  answers = ['Сон — это **важно**.']; r = await call({ mode: 'fmt', text: 'Сон — это важно.' });
  assert.equal(r.body.text, 'Сон — это **важно**.', 'тире самого автора остаётся');
});
test('плашку из придуманных слов сервер убирает, номера пересчитываются; опечатку в плашке ИИ исправить может', async () => {
  const src = 'Прогулка перед сном.\n\nКак переключиться?\n\nМягко снизит кортизол.\n\nА что насчёт музыки?\n\nОба способа помогают.';
  answers = ['Прогулка перед сном.\n\n> 💪 **1. Как переключиться?**\n\n> 🌙 **2. Что даёт прогулка**\n\nМягко снизит кортизол.\n\n> 🧠 **3. А что насчёт музыки?**\n\nОба способа помогают.'];
  let r = await call({ mode: 'fmt', text: src });
  assert.equal(r.body.text, 'Прогулка перед сном.\n\n> 💪 **1. Как переключиться?**\n\nМягко снизит кортизол.\n\n> 🧠 **2. А что насчёт музыки?**\n\nОба способа помогают.');
  answers = ['> 🌙 **1. Пора готовиться ко сну**\n\nТекст.']; r = await call({ mode: 'fmt', text: 'Пора готовится ко сну\n\nТекст.' });
  assert.equal(r.body.text, '> 🌙 **1. Пора готовиться ко сну**\n\nТекст.', 'одна исправленная опечатка не делает плашку придуманной');
});
