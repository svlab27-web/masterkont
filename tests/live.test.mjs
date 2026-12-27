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
  // выбор удался: писатель видит выбранное, выдуманные слова клиента не проходят
  sent.length = 0; const ok = globalThis.fetch; let first = true;
  globalThis.fetch = async (u, o) => { if (!first) return ok(u, o); first = false; return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ odd: 'Писал каждый день, а заявок нет', why: '', turn: 'Взяли слова покупателей', result: 'Четыре заявки', quote: 'я прозрел', check: 'Перечитай последние вопросы' }) } }] })); };
  await askAI({ mode: 'post', topic: 'блог', kase }); globalThis.fetch = ok;
  const seen = sent[0].messages[1].content;
  assert.ok(seen.includes('Что не сходилось: Писал каждый день') && seen.includes('Полгода без заявок') && !seen.includes('прозрел') && !seen.includes('Что оказалось причиной'), seen); // причины нет, главного мало: отдаём и случай целиком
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

test('последнее чтение: ошибку языка исправляет код, сбой чтения текст не портит, защита после правки остаётся', async () => {
  const save = globalThis.fetch, post = { ideas: [{ topic: 'Сон', hook: '🌙 Полночь, а сна нет', post: 'Организм будил ночью не страх, а голод.\n\n> 🫨 **1. Откуда он?**\n\nУжин был слишком лёгким, и до утра его не хватало.', cta: 'Что было на ужин? 👇' }] };
  const run = async read => { globalThis.fetch = async (u, o) => { const m = JSON.parse(o.body).messages, sys = m[0].content;
    const a = sys.startsWith('Ты внимательный корректор') ? read(m[1].content) : sys.startsWith('Ты строгий редактор') ? {} : post;
    return new Response(typeof a === 'string' ? a : JSON.stringify({ choices: [{ message: { content: JSON.stringify(a) } }] })); };
    const [x] = await askAI({ mode: 'post', topic: 'сон' }); globalThis.fetch = save; return x; };
  const x = await run(u => { assert.ok(!u.includes('<случай>')); return { bad: [{ i: u.split('\n').find(l => l.includes('Организм будил')).split('.')[0], what: 'слова не согласованы', fix: 'Ночью организм будил не страхом, а голодом.' }, { i: u.split('\n').find(l => l.includes('Ужин был')).split('.')[0], what: 'повтор', fix: 'Это уже сказано выше.' }] }; });
  assert.ok(x.post.startsWith('Ночью организм будил не страхом, а голодом.') && x.post.includes('> 🫨 **1. Откуда он?**') && x.post.includes('Ужин был слишком') && !x.check, JSON.stringify(x));
  assert.ok((await run(() => 'сбой')).post.startsWith('Организм будил'));
  const q = await run(u => ({ bad: [{ i: u.split('\n').find(l => l.includes('Что было')).split('.')[0], what: 'неясно', fix: 'Что у вас было на ужин?' }, { i: u.split('\n').find(l => l.includes('Полночь')).split('.')[0], what: 'неясно', fix: 'Уже полночь, а сна нет' }] }));
  assert.equal(q.cta, 'Что у вас было на ужин? 👇'); assert.equal(q.hook, '🌙 Уже полночь, а сна нет');
});
test('штампы: избитые сравнения, «ко мне пришла», вопрос с двумя ответами', async () => {
  const { staleIssues } = await import('../api/_live.js'), one = l => staleIssues([l]).length;
  for (const l of ['Это как ехать с пустым баком.', '🌙 Ко мне пришла клиентка с усталостью.', 'Приходит ко мне женщина: анализы в норме.', 'Вы просыпаетесь от голода или от сердцебиения? 👇']) assert.equal(one(l), 1, l);
  for (const l of ['Что вы ели вчера на ужин? 👇', 'Вы берёте кофе или чай, и день начинается.', 'Полный бланк анализов на столе.']) assert.equal(one(l), 0, l);
  assert.equal(staleIssues(['Ехать с пустым баком нельзя.'], 'пишу про машины: пустым баком').length, 0);
});

test('три черновика: берём выбранный, с выдуманным письмом не берём, сбой выбора и одного черновика не мешает', async () => {
  const save = globalThis.fetch, d = (hook, first = 'Полночь, а сна нет совсем.') => ({ ideas: [{ topic: 'Сон', hook, post: `${first}\n\n> 🫨 **1. Откуда он?**\n\nУжин был слишком лёгким.`, cta: 'Что было на ужин? 👇' }] });
  const run = async (drafts, best) => { let n = 0, seen = ''; process.env.MK_DRAFTS = '3';
    globalThis.fetch = async (u, o) => { const m = JSON.parse(o.body).messages, sys = m[0].content; let a = {};
      if (sys.includes('Выбери тот, который живой человек')) { seen = m[1].content; a = best; } else if (sys.startsWith('Ты пишешь за автора')) a = drafts[n++];
      return new Response(a === null ? 'сбой' : JSON.stringify({ choices: [{ message: { content: JSON.stringify(a) } }] })); };
    try { const [x] = await askAI({ mode: 'post', topic: 'сон' }); return { x, n, seen }; } finally { globalThis.fetch = save; process.env.MK_DRAFTS = '1'; } };
  let r = await run([d('🌙 Первый'), d('🌙 Второй'), d('🌙 Третий')], { best: 2 }); assert.equal(r.n, 3); assert.equal(r.x.hook, '🌙 Второй');
  r = await run([d('🌙 Первый', 'Прилетел ко мне вопрос: «Почему не сплю?»'), d('🌙 Второй'), d('🌙 Третий')], { best: 2 }); assert.equal(r.x.hook, '🌙 Третий'); assert.ok(!r.seen.includes('Первый'));
  r = await run([null, d('🌙 Второй'), d('🌙 Третий')], null); assert.equal(r.x.hook, '🌙 Второй');
});

test('идея по настоящему случаю с многоточиями вместо фактов не показывается; ролику по случаю отдаём и путь, и главное', async () => {
  const save = globalThis.fetch, kase = { id: 'a', ok: true, title: 'Блог', client: 'Клиент', ask: 'Полгода без заявок', did: 'Перечитали переписку', got: 'Через месяц четыре заявки', quote: '' }; let user = '';
  const idea = (topic, lines, n) => ({ format: 'story', topic, hook: 'Почему молчит блог?', lines, cta: 'Сохрани', case: n });
  const reply = f => { globalThis.fetch = async (u, o) => { const m = JSON.parse(o.body).messages; return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(f(m)) } }] })); }; };
  reply(() => ({ ideas: [idea('Заготовка', ['Раньше я думала: …', 'Самым трудным было …', 'Теперь: …'], 1), idea('Случай', ['Полгода блог молчал', 'Перечитали переписку', 'Через месяц четыре заявки'], 1)] }));
  try {
    const list = await askAI({ mode: 'ideas', niche: 'блог', cases: [kase] }); assert.deepEqual(list.map(x => x.topic), ['Случай']);
    reply(m => { if (m[0].content.startsWith('Ты пишешь за автора')) user = m[1].content; return m[0].content.includes('Выбери из случая только то') ? { why: '', odd: 'Писал, а заявок нет', scene: '', turn: 'Взяли слова покупателей', result: 'Четыре заявки', quote: '', check: 'Запишите вопрос' } : {}; });
    await askAI({ mode: 'scenario', kase }).catch(() => {});
    assert.ok(user.includes('Полгода без заявок') && user.includes('Через месяц четыре заявки') && user.includes('Что не сходилось: Писал, а заявок нет'), user);
  } finally { globalThis.fetch = save; }
});

test('начало первой строки не повторяется в посте', async () => {
  const save = globalThis.fetch, run = async (hook, post) => { globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ideas: [{ topic: 'Утро', hook, post, cta: 'Что было на завтрак? 👇' }] }) } }] }));
    try { return (await askAI({ mode: 'post', topic: 'утро' }))[0].post; } finally { globalThis.fetch = save; } };
  assert.ok((await run('🌙 Утром ни сил, ни желания вставать: день с кофе', '🌙 Утром ни сил, ни желания вставать. День начинался с кофе.\n\nДальше хуже.')).startsWith('День начинался с кофе.'));
  assert.ok((await run('🌙 Утро без сил', 'Утром она пила кофе. День начинался поздно.\n\nДальше хуже.')).startsWith('Утром она пила кофе.'));
});
