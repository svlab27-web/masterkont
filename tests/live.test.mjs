// Живость текста: шаблонные обороты, пересказ карточки случая, длина (api/_live.js) и короткое задание писателю.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.AI_KEY = 'x';
const { staleIssues, copyIssues, longIssue, LONG } = await import(new URL('../api/_live.js', import.meta.url));
const { askAI } = await import(new URL('../api/_ai.js', import.meta.url));

test('шаблонные обороты находим, живую речь и слова автора не трогаем', () => {
  const bad = ['Две привычки в неделю это не про подвиг. Это про то, чтобы успеть', 'Запрет без понимания это просто запрет', 'Сон тоже вносит свою лепту', 'Важно видеть картину целиком', 'Учёные доказали, что сон важен', '🌙 Плохой сон: что помогло клиентке'];
  for (const l of bad) assert.equal(staleIssues([l]).length, 1, l);
  assert.deepEqual(staleIssues(['Это книга не про пчёл', 'В картине целиком синий фон? Нет', 'Учёные сравнили прогулку и музыку', 'Играет музыка, а важно другое'].filter((_, i) => i !== 1)), []);
  assert.deepEqual(staleIssues(['Смотрю на картину целиком'], 'я смотрю на картину целиком'), []); // так говорит сам автор
});
test('«не …, а …»: два раза можно, третий уходит редактору', () => {
  const t = ['Дело не в лени, а в сне', 'Начните не с диеты, а с ужина'];
  assert.deepEqual(staleIssues(t), []);
  assert.match(staleIssues([...t, 'Это не каприз, а голод'])[0], /стоит 3 раза/);
});
test('строка, переписанная из карточки случая, находится, слова клиента в кавычках нет', () => {
  const tale = 'Организму не из чего брать энергию, и ночью глюкоза падает. Слова клиента: сегодня я проснулась с чувством благодарности';
  assert.equal(copyIssues(['Ведь организму не из чего брать энергию, вот и всё', 'Ночью тело ищет топливо, а бак пуст', 'Она сказала: «сегодня я проснулась с чувством благодарности»'], tale).length, 1);
  assert.deepEqual(copyIssues(['Организму не из чего брать энергию, и ночью глюкоза падает'], ''), []);
});
test('длинный пост', () => { assert.deepEqual(longIssue('а'.repeat(LONG)), []); assert.equal(longIssue('а'.repeat(LONG + 1)).length, 1); });

test('один текст DeepSeek пишет по короткому заданию с образцом из чужой ниши, идеи по прежнему', async () => {
  const save = globalThis.fetch, sent = [];
  globalThis.fetch = async (u, o) => { sent.push(JSON.parse(o.body)); return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ideas: [{ topic: 'Клиенты', hook: 'Один звонок', post: 'Строка один.\n\nСтрока два.', lines: ['Раз два три четыре', 'Два три четыре пять', 'Три четыре пять шесть', 'Четыре пять шесть семь'], cta: 'А ты?' }] }) } }] })); };
  const kase = { id: 'a', ok: true, title: 'Блог', client: 'Клиент', ask: 'Полгода без заявок', did: 'Перечитали переписку', got: 'Четыре заявки', quote: '' };
  await askAI({ mode: 'post', topic: 'блог', kase, style: { address: 'вы', tone: 'просто' } });
  assert.ok(sent[0].messages[0].content.includes('Выбери из случая только то') && sent[0].messages[1].content.includes('Полгода без заявок')); // сначала выбор главного
  const sys = sent[1].messages[0].content, user = sent[1].messages[1].content;
  assert.ok(sys.includes('Ты пишешь за автора') && sys.includes('на созвоне тишина') && sys.includes('обращаешься на «вы»') && sys.length < 12000, String(sys.length));
  assert.ok(user.includes('Случай это материал, а не план') && user.includes('Полгода без заявок'));
  // выбор удался: писатель видит только выбранное, выдуманные слова клиента не проходят
  sent.length = 0; const ok = globalThis.fetch; let first = true;
  globalThis.fetch = async (u, o) => { if (!first) return ok(u, o); first = false; return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ odd: 'Писал каждый день, а заявок нет', why: '', turn: 'Взяли слова покупателей', result: 'Четыре заявки', quote: 'я прозрел', check: 'Перечитай последние вопросы' }) } }] })); };
  await askAI({ mode: 'post', topic: 'блог', kase }); globalThis.fetch = ok;
  const seen = sent[0].messages[1].content;
  assert.ok(seen.includes('Что не сходилось: Писал каждый день') && !seen.includes('Полгода без заявок') && !seen.includes('прозрел') && !seen.includes('Что оказалось причиной'), seen);
  sent.length = 0; await askAI({ mode: 'ideas', niche: 'блог' }).catch(() => {});
  assert.ok(!sent[0].messages[0].content.includes('Ты пишешь за автора') && !sent[0].messages[0].content.includes('"case":0'));
  sent.length = 0; globalThis.fetch = ok; await askAI({ mode: 'ideas', niche: 'блог', cases: [kase] }).catch(() => {}); globalThis.fetch = save;
  assert.ok(sent[0].messages[0].content.includes('"case":0,"sources"'), 'номер случая есть в образце ответа');
});

test('придуманное о клиенте находится сверкой со случаем и убирается, плашки остаются; что осталось, идёт в «Проверь»', async () => {
  const save = globalThis.fetch, kase = { id: 'a', ok: true, title: 'Блог', client: 'Клиент', ask: 'Полгода без заявок', did: 'Перечитали переписку', got: 'Четыре заявки', quote: '' };
  const text = 'Полгода без единой заявки, хотя тексты выходили.\n\n> 🫨 **1. Где искали?**\n\nОн купил три курса подряд.\n\nПеречитали переписку, и пришли четыре заявки.', post = { ideas: [{ topic: 'Блог', hook: '💼 Полгода тишины', post: text, cta: 'А у вас?' }] };
  const run = async fixed => { globalThis.fetch = async (u, o) => { const m = JSON.parse(o.body).messages, sys = m[0].content;
    const a = sys.includes('"made"') ? { made: [{ i: m[1].content.split('\n').find(l => l.includes('три курса')).split('.')[0], what: 'курсов в случае нет' }] } : sys.startsWith('Ты строгий редактор') ? (sys.includes('курсов в случае нет') && fixed ? { hook: '💼 Полгода тишины', post: text.replace('Он купил три курса подряд.\n\n', ''), cta: 'А у вас?' } : {}) : post;
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(a) } }] })); };
    const [x] = await askAI({ mode: 'post', kase }); globalThis.fetch = save; return x; };
  const x = await run(true); assert.ok(!x.post.includes('курса') && x.post.includes('> 🫨 **1. Где искали?**') && !x.check, JSON.stringify(x));
  const y = await run(false); assert.ok(y.post.includes('курса') && y.check.some(l => l.includes('три курса')));
});
