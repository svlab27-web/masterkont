// Запуск: npm test. Пост для канала: строки внутри куска сохраняются, номера исследований и второй вопрос убираются. Без сети.
import test from 'node:test';
import assert from 'node:assert/strict';

const imp = p => import(new URL('../' + p, import.meta.url).href);
Object.assign(process.env, { AI_KEY: 'x' });
const POST = 'Часто слышу: «и овец считаю, а уснуть не получается».\nЧто делать?! 🙈\n\n> ❶ **Как переключиться?**\n\nВ зал после работы сил нет.\nА вот прогулка поможет 💯\nОна снижает стресс (35777076, 35565879).\n\nА ты гуляешь вечером?';
globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ideas: [{ topic: 'Сон', hook: 'Полчаса прогулки работают лучше снотворных', post: POST, cta: 'Когда ты последний раз гуляла перед сном?' }] }) } }] }));
const { askAI, POST: PROMPT } = await imp('api/_ai.js');

test('пост строками: строки куска подряд, эмодзи и плашка на месте', async () => {
  const [x] = await askAI({ mode: 'post', topic: 'прогулка перед сном' });
  assert.ok(x.post.startsWith('Часто слышу: «и овец считаю, а уснуть не получается».\nЧто делать?! 🙈\n\n> **1. Как переключиться?**'), x.post); // старый номер ❶ переведён в «1.»
  assert.ok(x.post.includes('В зал после работы сил нет.\nА вот прогулка поможет 💯'));
});
test('номера исследований из текста убраны, второй вопрос перед призывом тоже', async () => {
  const [x] = await askAI({ mode: 'post', topic: 'прогулка перед сном' });
  assert.ok(x.post.includes('Она снижает стресс.') && !/\d{7}/.test(x.post));
  assert.ok(!x.post.includes('А ты гуляешь вечером?'));
});
test('задание: рассуждение, строки, без номеров исследований и клише', () => {
  for (const w of ['пост-рассуждение', 'строками', 'номера исследований', 'давайте разберёмся', 'А вот…', 'без призыва и без вопроса']) assert.ok(PROMPT.includes(w), w);
});
test('«берегите себя» в конце убирается, запрет на «вместо таблетки» в задании', async () => {
  const save = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ideas: [{ topic: 'Сон', hook: 'Прогулка', post: 'Строка один.\n\nБерите на заметку и берегите себя.', cta: 'Гуляешь?' }] }) } }] }));
  const [x] = await askAI({ mode: 'post', topic: 'сон' }); globalThis.fetch = save;
  assert.ok(x.post.endsWith('Берите на заметку.'), x.post);
  assert.ok(PROMPT.includes('вместо таблетки'));
});
test('«Давайте разберёмся», двойная запятая и второй призыв убираются', async () => {
  const save = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ideas: [{ topic: 'Сок', hook: 'Сок не чистит', post: '«Соки чистят?» — спрашивают меня. Давайте разберёмся без мракобесия.\n\nПечень справляется сама.\n\nА вы пробовали детокс? Делитесь в комментариях!', cta: 'Пробовала соки?' }] }) } }] }));
  const [x] = await askAI({ mode: 'post', topic: 'сок' }); globalThis.fetch = save;
  assert.equal(x.post, '«Соки чистят?», спрашивают меня.\n\nПечень справляется сама.');
  assert.ok(PROMPT.includes('сама через это проходила'));
});
test('второй проход редактора: правка применяется, пустой ответ не портит пост', async () => {
  const save = globalThis.fetch; const replies = [
    { ideas: [{ topic: 'Сон', hook: 'Сок добавляет токсины', post: 'Строка один, длинная и живая.\nВторая строка тоже длинная.\nПроверено на себе.', cta: 'Гуляешь?' }] },
    { hook: 'Сок не чистит печень', post: 'Строка один, длинная и живая.\nВторая строка тоже длинная.', cta: 'Гуляешь?' }];
  let n = 0; globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(replies[n++] || {}) } }] }));
  let [x] = await askAI({ mode: 'post', topic: 'сок' }); assert.equal(x.hook, 'Сок не чистит печень'); assert.equal(x.post, 'Строка один, длинная и живая.\nВторая строка тоже длинная.'); assert.equal(n, 2);
  replies[1] = { hook: '', post: '' }; n = 0; [x] = await askAI({ mode: 'post', topic: 'сок' }); globalThis.fetch = save;
  assert.equal(x.hook, 'Сок добавляет токсины'); assert.ok(x.post.includes('Проверено'));
});
test('сверка фактов: обрезанный ответ дочитывается, без сверки проверяются только утверждения', async () => {
  const { loose } = await imp('api/_ai.js');
  assert.deepEqual(loose('{"check":[{"i":2,"ok":true,"pmid":"1"},{"i":5,"ok":false,"pm').check, [{ i: 2, ok: true, pmid: '1' }]);
  assert.throws(() => loose('мусор'));
});
test('«берегите себя» остаётся, если это любимые слова автора', async () => {
  const save = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ideas: [{ topic: 'Сон', hook: 'Прогулка', post: 'Строка один.\n\nБерите на заметку и берегите себя.', cta: 'Гуляете?' }] }) } }] }));
  const [x] = await askAI({ mode: 'post', topic: 'сон', style: { address: 'вы', words: 'берите на заметку, берегите себя' } }); globalThis.fetch = save;
  assert.ok(x.post.endsWith('берегите себя.'), x.post);
});
test('спойлер и свёрнутая плашка из ответа ИИ остаются в посте, в задании о них сказано', async () => {
  const save = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ideas: [{ topic: 'Кофе', hook: 'Кофе не еда', post: 'А оно нам надо? ||Нет 😅||\n\n>> Что съесть до кофе:\n>> яйцо\n>> творог\n>> сыр\n\n> ❶ **Почему трясёт?**', cta: 'Пьёшь кофе натощак?' }] }) } }] }));
  const [x] = await askAI({ mode: 'post', topic: 'кофе' }); globalThis.fetch = save;
  assert.equal(x.post, 'А оно нам надо? ||Нет 😅||\n\n>> Что съесть до кофе:\n>> яйцо\n>> творог\n>> сыр\n\n> **1. Почему трясёт?**');
  for (const w of ['Спойлер ||…||', 'Свёрнутая плашка', '«>> »']) assert.ok(PROMPT.includes(w), w);
});
test('вариант Б: иконка и жирный номер в плашках, номера по порядку, «светофор» и ❗ убираются, в задании словарь иконок', async () => {
  const save = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ideas: [{ topic: 'Кофе', hook: '☕ Кофе не еда', post: 'Прилетел ко мне вопрос ❗\n\n> 🫨 **1. Почему трясёт?**\n\nКортизол.\n\n> 😩 ❷ **Что дальше?**\n\n🟢 Сахар падает.\n\n> 💪 **5. Что делать?**\n\n🔑 **Сначала белок, потом кофе.**', cta: 'А вы пьёте кофе натощак? 👇' }] }) } }] }));
  const [x] = await askAI({ mode: 'post', topic: 'кофе' }); globalThis.fetch = save;
  assert.equal(x.post, 'Прилетел ко мне вопрос\n\n> 🫨 **1. Почему трясёт?**\n\nКортизол.\n\n> 😩 **2. Что дальше?**\n\nСахар падает.\n\n> 💪 **3. Что делать?**\n\n🔑 **Сначала белок, потом кофе.**');
  assert.equal(x.hook, '☕ Кофе не еда');
  for (const w of ['> 🫨 **1. Почему трясёт?**', 'иконки темы', '🔑 в начале строки', 'от 6 до 10', '💙', '1️⃣ ❶']) assert.ok(PROMPT.includes(w), w);
});
test('пять правок из исследования маркетолога (22.12): сценарий по секундам, «когда… тогда…», для пересылки, вопрос в первой строке, редактор', async () => {
  const { SYSTEM, SCENARIO, POST, EDIT } = await imp('api/_ai.js');
  for (const w of ['до 8-й секунды', 'новую причину досмотреть', 'возвращает к первой фразе', 'старается не рекомендовать']) assert.ok(SCENARIO.includes(w), w);
  assert.ok(SCENARIO.includes('«сейчас расскажу»') && !SCENARIO.includes('а третья причина самая частая'), 'пример, который ИИ брал дословно, заменён описанием');
  for (const P of [SYSTEM, SCENARIO, POST]) for (const w of ['«когда… тогда…»', 'Для кого текст', 'переслать её конкретному знакомому', '«отправь тому, кто…»']) assert.ok(P.includes(w), w);
  assert.ok(POST.includes('Можно вопрос про читателя с неожиданным предметом') && !POST.includes('Не вопрос «Почему…» и не «Как…»'));
  assert.ok(POST.includes('Призыв в посте только в cta'));
  for (const w of ['9. Запугивание', '10. Абсолюты', '11. Вина', '12. Ложная срочность']) assert.ok(EDIT.includes(w), w);
});
test('выдуманный вопрос («Прилетел ко мне вопрос», «Мне написали»): правило в задании, редактор получает строку, перед двоеточием замена (22.12)', async () => {
  const { SYSTEM, SCENARIO, POST, unFake, fakeAsks } = await imp('api/_ai.js');
  for (const P of [SYSTEM, SCENARIO, POST]) assert.ok(P.includes('Не выдумывай людей и случаи') && P.includes('«Частый вопрос: …»') && P.includes('важнее манеры автора'));
  assert.equal(unFake('Прилетел ко мне вопрос: «Почему после обеда клонит в сон?»', 'сон'), 'Частый вопрос: «Почему после обеда клонит в сон?»');
  assert.equal(unFake('Мои Прекрасные, прилетел ко мне вопрос: «Кофе вредно?»', 'кофе'), 'Мои Прекрасные, частый вопрос: «Кофе вредно?»');
  assert.equal(unFake('🥗 Подписчица спросила: можно ли фрукты вечером?', 'фрукты'), '🥗 Часто спрашивают: можно ли фрукты вечером?');
  assert.equal(unFake('Мне написали: «Не могу без сладкого». Это частая история.', 'сладкое'), 'Часто слышу: «Не могу без сладкого». Это частая история.');
  assert.equal(unFake('> 🫨 **1. Меня спросили:** почему так?', 'сон'), '> 🫨 **1. Часто спрашивают:** почему так?');
  for (const t of ['Часто спрашивают: «Можно ли?»', 'Мне часто пишут про сладкое: это нормально.', '«Соки чистят?», спрашивают меня.']) { assert.equal(unFake(t, 'сок'), t); assert.equal(fakeAsks(t, 'сок').length, 0, t); }
  assert.equal(unFake('Мне написали: «Есть ли?»', 'подписчица спросила про кофе'), 'Мне написали: «Есть ли?»', 'вопрос есть в мыслях автора: не трогаем');
  assert.equal(fakeAsks('Спросила моя подписчица, что делать.', 'сон').length, 1);
  // пост: строка без двоеточия уходит редактору, строка с двоеточием меняется на сервере
  const save = globalThis.fetch, sent = []; const replies = [
    { ideas: [{ topic: 'Обед', hook: 'Клонит в сон после обеда?', post: 'Мне написали: «После обеда сплю на ходу». Это частая история.\n\nСпросила моя подписчица, что делать с этим.\n\nКогда садишься за обед, начни с белка.', cta: 'Отправь тому, кто зевает после обеда' }] },
    { hook: 'Клонит в сон после обеда?', post: 'Мне написали: «После обеда сплю на ходу». Это частая история.\n\nМногие спрашивают, что с этим делать.\n\nКогда садишься за обед, начни с белка.', cta: 'Отправь тому, кто зевает после обеда' }];
  let n = 0; globalThis.fetch = async (u, o) => { sent.push(JSON.parse(o.body)); return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(replies[n++] || {}) } }] })); };
  const [x] = await askAI({ mode: 'post', topic: 'сонливость после обеда' });
  assert.ok(JSON.stringify(sent[1].messages).includes('выдаёт человека, вопрос или письмо'), 'редактор получил строку с выдуманным случаем');
  assert.ok(x.post.startsWith('Часто слышу: «После обеда сплю на ходу».') && !/Мне написали|подписчица/.test(x.post), x.post);
  // сценарий: замена в том, что говорят вслух, и в надписи
  n = 0; replies[0] = { ideas: [{ format: 'answer', topic: 'Кофе', hook: 'Кофе натощак', cta: 'Сохрани', shots: [
    { shot: 'Крупно', text: 'Кофе натощак вредно?', say: 'Прилетел ко мне вопрос: «Кофе натощак вредит желудку?»' }, { shot: 'Чашка', text: 'Желудок', say: 'Коротко: не всем.' },
    { shot: 'Завтрак', text: 'Еда', say: 'Когда пьёшь кофе, добавь еду.' }, { shot: 'Итог', text: 'Итог', say: 'Так что не обязательно.' }] }] };
  const [y] = await askAI({ mode: 'scenario', topic: 'кофе натощак' }); globalThis.fetch = save;
  assert.equal(y.shots[0].say, 'Частый вопрос: «Кофе натощак вредит желудку?»');
});
test('правила ниши «здоровье и питание» только у автора с научной сверкой, общие правила без примеров из питания', async () => {
  const save = globalThis.fetch, sent = [];
  globalThis.fetch = async (u, o) => { sent.push(String(o?.body || '')); return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ideas: [{ topic: 'Клиенты', hook: 'Один звонок', post: 'Строка один.\n\nСтрока два.', cta: 'А ты?' }] }) } }] })); };
  await askAI({ mode: 'post', topic: 'клиенты', style: { tone: 'просто' } });
  const plain = sent.join('\n'); sent.length = 0;
  await askAI({ mode: 'post', topic: 'сон', style: { tone: 'просто', science: true } }).catch(() => {});
  const post = sent.join('\n'); sent.length = 0;
  await askAI({ mode: 'ideas', niche: 'сон', style: { tone: 'просто', science: true } }).catch(() => {});
  const health = sent.join('\n'); globalThis.fetch = save;
  assert.ok(!plain.includes('Ниша автора: здоровье и питание') && !/🥗|🍫|сыр 🧀|садишься за обед/.test(plain));
  assert.ok(health.includes('Ниша автора: здоровье и питание') && health.includes('Предмет разговора в первой фразе'));
  // писателю поста даём справку об ошибках, но не готовые советы ниши: он вставлял их в любой текст и даже в рассказ о клиенте
  assert.ok(post.includes('Справка о популярных ошибках') && !post.includes('Ниша автора: здоровье и питание'));
});
