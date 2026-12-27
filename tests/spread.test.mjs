// Запуск: npm test. «Один пост, три соцсети» (api/_spread.js, mode spread в api/ideas.js, поиск работы в api/_pubmed.js). Без сети.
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
const POST = 'Самая частая жалоба зимой: нет энергии. Уходим на работу в темноте и возвращаемся в темноте. Что попить для энергии? Честно: ничего волшебного. Топлива приходит больше, чем клетки успевают переработать. Короткие перерывы на ходьбу снижают глюкозу после еды (Buffey и др., Sports Medicine, 2022). Железо снизило усталость на 47,7% (Vaucher и др., CMAJ, 2012). Говорят, что 90% людей не хватает витамина D. После еды пройдись 10 минут.';
const CORE = { topic: 'энергия зимой', idea: 'Топлива с избытком, энергии нет', cause: 'Топлива приходит больше, чем клетки успевают переработать.',
  claims: [{ text: 'Короткие перерывы на ходьбу снижают глюкозу после еды', who: 'Buffey и др., Sports Medicine, 2022', scope: 'all' },
    { text: 'Железо снизило усталость на 47,7%', who: 'Vaucher и др., CMAJ, 2012', scope: 'channel', why: 'женщины без анемии' },
    { text: '90% людей не хватает витамина D', who: '', scope: 'all' }],
  scenes: ['Уходим на работу в темноте'], advice: ['После еды пройдись 10 минут'], disputes: ['Что попить для энергии?'], specialist: ['железо'] };
const REELS = { ideas: [{ format: 'myth', topic: 'Энергия зимой', hook: 'Что попить для энергии? Ничего', shots: [1, 2, 3, 4, 5].map(i => ({ shot: 'Кадр ' + i, text: i === 1 ? 'Что попить для энергии? Ничего' : 'Надпись кадра ' + i, say: 'Говорю ' + i })), cta: 'Отправь тому, кто пьёт третий кофе',
  hooks: [{ kind: 'against', text: 'Что попить для энергии? Ничего' }, { kind: 'contrast', text: 'Топлива с избытком, а сил нет' }, { kind: 'scene', text: 'Темно утром. Темно вечером. Сил нет.' }],
  caption: 'Энергия зимой: почему её нет, хотя ешь достаточно.\n\nМне написала подписчица, что пьёт третий кофе.\n\n👉 Когда поел, тогда пройдись 10 минут. #энергия https://t.me/x\n\nПолный разбор в канале, ссылка в профиле.', first_comment: 'Источники к ролику:\nBuffey A. и др. Sports Medicine, 2022', tags: ['#энергия зимой', 'усталость'] }] };
const THREADS = { threads: [
  { kind: 'question', day: 2, text: 'Во сколько вчера стемнело, когда ты вышла с работы?', chain: ['лишнее'] },
  { kind: 'claim', day: 1, text: 'Сил нет не от нехватки еды.\nА от избытка топлива.', chain: ['Клетки не успевают.', 'Как у тебя?'] },
  { kind: 'against', day: 2, text: 'Совет «выпей кофе» я не люблю. Всегда лучше пройтись. Поставь + если согласна', chain: [] },
  { kind: 'invite', day: 5, text: 'Напиши свой вопрос про энергию зимой, разберу в канале, ссылка в профиле. #энергия', chain: [] },
  { kind: 'claim', day: 3, text: 'второй claim не нужен', chain: [] }] };
let sent = [], answer = () => ({}), pm = [];
const ABS = { 35147898: 'Light walking breaks reduced postprandial glucose and insulin.', 22777991: 'Iron reduced fatigue by 47.7% vs 28.8% in iron-deficient non-anaemic women.', 18277063: 'Other topic.' };
globalThis.fetch = async (url, o = {}) => {
  url = String(url);
  if (url.includes('esearch')) { pm.push(decodeURIComponent(url)); const id = url.includes('Buffey') ? '35147898' : url.includes('Vaucher') ? '22777991' : url.includes('Puetz') ? '18277063' : null; return new Response(JSON.stringify({ esearchresult: { idlist: id ? [id] : [] } })); }
  if (url.includes('efetch')) return new Response(Object.entries(ABS).filter(([id]) => url.includes(id)).map(([id, ab]) => `<PubmedArticle><PMID>${id}</PMID><ArticleTitle>Work ${id}</ArticleTitle><PubDate><Year>2022</Year></PubDate><AbstractText>${ab}</AbstractText></PubmedArticle>`).join(''));
  const body = o.body ? JSON.parse(o.body) : {}; sent.push(body);
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer(body)) } }] }), { headers: { 'content-type': 'application/json' } });
};
const resMock = () => { const r = { code: 0, body: null }; r.setHeader = () => {}; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; r.end = () => r; return r; };
const { spreadCore, spreadReels, spreadThreads, cleanCore, coreBlock, warnOf, guardOf, dropBanned } = await imp('api/_spread.js');
const { refOf } = await imp('api/_pubmed.js');
const { default: ideas } = await imp('api/ideas.js');
const call = async body => { const res = resMock(); await ideas({ method: 'POST', body, headers: { 'x-mk-code': 'kod' } }, res); return res; };
const sysOf = b => b.messages[0].content, userOf = b => b.messages.at(-1).content;

test('защита в коде: цифры, расчёты и пересказ фактов «не беру» и «только в канале» вырезаются, главная мысль и советы остаются', () => {
  const core = cleanCore({ idea: 'Топлива с избытком, а энергии нет', advice: ['После обеда пройдитесь 10 минут'], scenes: [], disputes: [], claims: [
    { text: 'Ходьба после еды снижает глюкозу', who: 'Buffey и др., 2022', scope: 'all' },
    { text: 'Работает формула: сопротивление равно потенциалу, делённому на поток в квадрате. Поток упал вдвое, сопротивление выросло вчетверо. Отсюда оксидативный стресс и воспаление. Топлива с избытком, а энергии нет.', who: 'Picard, 2025', scope: 'skip' },
    { text: 'При ферритине ниже 50 железо снизило усталость на 47,7%', who: 'Vaucher, 2012', scope: 'channel' },
    { text: 'Лёгкая нагрузка снизила усталость лучше умеренной.', who: 'Puetz и др., 2008', scope: 'skip' }] });
  core.disputes = ['Лёгкая нагрузка снизила усталость лучше умеренной.', 'Топлива с избытком, а энергии нет.'];
  const bad = guardOf(core);
  const s = 'Зимой сил нет. Тут работает формула. Поток упал вдвое. Отсюда оксидативный стресс и воспаление. Топлива с избытком, а энергии нет.\nЖелезо снизило усталость почти наполовину (47,7%). После обеда пройдитесь 10 минут. Ходьба после еды снижает глюкозу. Лёгкая нагрузка оказалась эффективнее умеренной для снижения усталости. В работе Puetz это видно. А в 2008 году тоже.';
  assert.equal(dropBanned(s, guardOf(core)), 'Зимой сил нет. Топлива с избытком, а энергии нет.\nПосле обеда пройдитесь 10 минут. Ходьба после еды снижает глюкозу.');
});

test('ссылка на работу: латинская фамилия первого автора и год', () => {
  assert.deepEqual(refOf('Buffey и др., Sports Medicine, 2022'), { au: 'Buffey', y: '2022' });
  assert.equal(refOf('ВОЗ, 2023'), null); assert.equal(refOf('Mantantzis и др.'), null);
});

test('разбор без научной сверки: цифра без источника уходит в «не беру», ниша из карточки', async () => {
  answer = () => CORE; sent = []; pm = [];
  const c = await spreadCore({ text: POST, style: null, who: { who: 'Маркетолог', ok: true } });
  assert.equal(c.idea, 'Топлива с избытком, энергии нет');
  assert.deepEqual(c.claims.map(x => x.scope), ['all', 'channel', 'skip']);
  assert.equal(c.claims[2].why, 'в посте не назван источник');
  assert.equal(pm.length, 0, 'без science PubMed не ищем');
  assert.ok(sysOf(sent[0]).includes('нишу видно из <автор>') && !sysOf(sent[0]).includes('здоровье и питание'));
  assert.ok(userOf(sent[0]).includes('<автор>') && userOf(sent[0]).includes('<пост автора>\nСамая частая'));
});

test('разбор с научной сверкой: работа найдена по фамилии и году, расхождение уходит в замечания', async () => {
  answer = b => sysOf(b).startsWith('Ты научный редактор') ? { check: [{ i: 0, found: true, ok: true, pmid: '35147898', scope: 'all' }, { i: 1, found: true, ok: false, against: true, pmid: '22777991', why: 'только у женщин с дефицитом железа' }, { i: 2, found: true, ok: false, against: false, pmid: '18277063' }] } : { ...CORE, claims: [...CORE.claims, { text: 'Лёгкая нагрузка снизила усталость', who: 'Пуэтц и др., 2008', au: 'Puetz', scope: 'all' }, { text: 'Модель сопротивления', who: 'Пикар, Cell Metabolism, 2025', scope: 'all' }] };
  sent = []; pm = [];
  const c = await spreadCore({ text: POST, style: { science: true } });
  assert.ok(pm.some(u => u.includes('Buffey[1au] AND 2022[dp]')) && pm.some(u => u.includes('Vaucher[1au] AND 2012[dp]')) && pm.some(u => u.includes('Puetz[1au] AND 2008[dp]')));
  assert.ok(!pm.some(u => u.includes('Cell[1au]')), 'русскую ссылку без фамилии латиницей не ищем по названию журнала');
  assert.equal(c.claims[0].title, 'Work 35147898');
  assert.equal(c.claims[3].scope, 'skip'); assert.equal(c.claims[3].why, 'в кратком описании работы этого нет, сверь с полным текстом статьи');
  assert.ok(c.claims[4].why.includes('не нашёл эту работу'));
  assert.equal(c.claims[0].scope, 'all'); assert.equal(c.claims[0].pmid, '35147898');
  assert.equal(c.claims[1].scope, 'skip'); assert.ok(c.claims[1].why.startsWith('работа говорит другое (только у женщин'), c.claims[1].why);
  assert.equal(c.notes.length, 1, 'ненайденная работа и деталь не из аннотации не замечание к посту'); assert.ok(c.notes[0].includes('Железо снизило усталость'));
  // ИИ сверки говорит, что нужной работы среди найденных нет: это не ошибка автора
  answer = b => sysOf(b).startsWith('Ты научный редактор') ? { check: [{ i: 0, found: true, ok: true, pmid: '35147898', scope: 'all' }, { i: 1, found: false, ok: false }, { i: 2, found: false, ok: false }] } : CORE;
  const d = await spreadCore({ text: POST, style: { science: true } });
  assert.ok(d.claims[1].why.includes('не нашёл эту работу'), d.claims[1].why); assert.equal(d.notes.length, 0);
  assert.ok(sysOf(sent[0]).includes('Правила ниши автора: здоровье и питание'));
});

test('разбор для ролика и Threads: «везде» можно, «только канал» нельзя, «не беру» прямым запретом', () => {
  const b = coreBlock(cleanCore({ ...CORE, claims: [...CORE.claims.slice(0, 2), { ...CORE.claims[2], scope: 'skip' }] }));
  assert.ok(b.includes('можно брать (scope all):\n- Короткие перерывы'));
  assert.ok(b.includes('Только для канала (scope channel)') && b.includes('Железо снизило'));
  assert.ok(/Не брать ни цифрой, ни пересказом[^\n]*\n- 90% людей не хватает витамина D/.test(b), b);
  assert.ok(!b.includes('можно брать (scope all):\n- Короткие перерывы на ходьбу снижают глюкозу после еды\n- 90%'));
  assert.equal(cleanCore({ claims: [{ text: 'x', scope: 'evil' }] }).claims[0].scope, 'skip');
});

test('ролик: три первые фразы, подпись без ссылок, хештегов и выдуманной подписчицы, обращение на «вы»', async () => {
  answer = () => REELS; sent = [];
  const r = await spreadReels({ text: POST, core: cleanCore(CORE), style: { address: 'вы' } });
  assert.equal(r.shots.length, 5); assert.equal(r.hook, r.shots[0].text);
  assert.deepEqual(r.hooks.map(h => h.kind), ['against', 'contrast', 'scene']);
  assert.ok(!/#|https?:|t\.me/.test(r.caption), r.caption);
  assert.ok(!r.caption.includes('Мне написала подписчица'), r.caption);
  assert.ok(r.caption.startsWith('Энергия зимой'));
  assert.deepEqual(r.tags, ['энергия зимой', 'усталость']);
  const s = sysOf(sent[0]);
  assert.ok(s.includes('Сейчас ты делаешь ролик из готового поста') && s.includes('факты и цифры только из «Проверенные факты»') && s.includes('обращаешься на «вы»'));
  assert.ok(!s.includes('first_comment'));
  assert.equal(r.first_comment, 'Источники:\n• Buffey и др., Sports Medicine, 2022\nСсылки на все источники в посте канала');
  assert.ok(userOf(sent[0]).includes('<разбор>'));
});

test('Threads: 4 вида по одному, разные дни по порядку, ветка только у claim, без ссылок и хештегов, предупреждения', async () => {
  answer = () => THREADS; sent = [];
  const t = await spreadThreads({ text: POST, core: cleanCore(CORE), style: null });
  assert.deepEqual(t.map(x => x.kind), ['claim', 'question', 'against', 'invite']);
  assert.deepEqual(t.map(x => x.day), [1, 2, 3, 5]);
  assert.deepEqual(t[0].chain, ['Клетки не успевают.', 'Как у тебя?']); assert.deepEqual(t[1].chain, []);
  assert.ok(!t[3].text.includes('#'));
  assert.ok(t[2].warn.some(w => w.includes('«Всегда», это звучит слишком категорично')) && t[2].warn.some(w => w.includes('похоже на выпрашивание реакции')), t[2].warn.join());
  assert.deepEqual(warnOf('Сделай это сегодня'), []);
  assert.ok(sysOf(sent[0]).includes('по одному каждого вида'));
});

test('сервер: части по очереди, короткий пост и чужая часть не принимаются', async () => {
  answer = () => CORE;
  assert.equal((await call({ mode: 'spread', part: 'core', text: 'коротко' })).body.error, 'short');
  assert.equal((await call({ mode: 'spread', part: 'evil', text: POST })).body.error, 'part');
  assert.equal((await call({ mode: 'spread', part: 'reels', text: POST })).body.error, 'core');
  let r = await call({ mode: 'spread', part: 'core', text: POST });
  assert.equal(r.code, 200); assert.equal(r.body.core.idea, CORE.idea); assert.equal(r.body.by, 'deepseek');
  answer = () => THREADS;
  r = await call({ mode: 'spread', part: 'threads', text: POST, core: r.body.core });
  assert.equal(r.code, 200); assert.equal(r.body.threads.length, 4);
});
