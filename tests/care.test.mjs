// Запуск: npm test. Бережные правила (api/_care.js): заочный диагноз, «сначала к врачу», мысли о смерти, «без смайликов», ниша «психология». Без сети.
import test from 'node:test';
import assert from 'node:assert/strict';

const imp = p => import(new URL('../' + p, import.meta.url).href);
Object.assign(process.env, { AI_KEY: 'x', MK_CODE: 'kod' });
let sent = [], answer = () => ({});
globalThis.fetch = async (u, o) => { const b = JSON.parse(o.body); sent.push(b); return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer(b, sent.length)) } }] })); };
const care = await imp('api/_care.js'), { askAI, tidyPost, noIcons, POST, TIDY, SYSTEM, SCENARIO } = await imp('api/_ai.js'), { spreadCore, spreadReels, spreadThreads, cleanCore, coreBlock, guardOf } = await imp('api/_spread.js');
const sys = b => b.messages[0].content, EMO = /\p{Extended_Pictographic}/u;
const PSY = { who: 'Клинический психолог, работаю в КПТ', ok: true };

test('«без смайликов» в стиле распознаётся, «без лишних» и чужие случаи нет', () => {
  for (const st of [{ tone: '- Спокойный тон\n- Без смайликов и эмодзи' }, { avoid: 'проработать, токсичный, смайлики, шутки' }, { tone: 'Эмодзи не ставит' }, { tone: 'Не использует смайлы' }, { tone: 'Без юмора и без эмодзи' }]) assert.equal(care.noEmoji(st), true, JSON.stringify(st));
  for (const st of [null, {}, { tone: 'Без лишних смайликов' }, { avoid: 'много эмодзи, капс' }, { tone: 'Без шуток, но смайлики ставит' }, { tone: 'Иногда ставит смайлики' }, { tone: 'Без эмодзи', words: 'обнимаю 🥰' }]) assert.equal(care.noEmoji(st), false, JSON.stringify(st));
});
test('смайлики вырезаются, оформление и слова остаются', () => {
  assert.equal(care.noSmiles('🌙 Почему не спится?'), 'Почему не спится?');
  assert.equal(care.noSmiles('**🌙 Считаете часы**'), '**Считаете часы**');
  assert.equal(care.noSmiles('> 🫨 **1. Почему?**\n>> 🥗 состав'), '> **1. Почему?**\n>> состав');
  assert.equal(care.noSmiles('Смотрите на часы 📱, и вода ☕ рядом.\n🔑 Главное: сон ❤️\n👉 Когда легли, тогда выдох 👩‍👧 1️⃣'), 'Смотрите на часы, и вода рядом.\nГлавное: сон\nКогда легли, тогда выдох');
  assert.equal(care.noSmiles('**Мысль** 🔑 дальше ||Нет 😅||'), '**Мысль** дальше ||Нет||');
  assert.equal(care.noSmiles('Мой 🥰 и чужой 💪', 'я пишу 🥰'), 'Мой 🥰 и чужой');
  assert.equal(care.noSmiles('© 2026, 18–53 лет, 3 # * шага'), '© 2026, 18–53 лет, 3 # * шага');
});
test('задание без иконок: ни одной эмодзи ни в посте, ни в правилах оформления, обычное задание прежнее', () => {
  assert.ok(!EMO.test(noIcons(POST)), noIcons(POST).match(/.{30}\p{Extended_Pictographic}.{20}/u)?.[0]);
  assert.ok(noIcons(POST).includes('Эмодзи, смайликов и иконок в посте нет нигде') && noIcons(POST).includes('Как выглядит на телефоне'));
  assert.ok(noIcons(TIDY).includes('Эмодзи и иконки не добавляй') && !noIcons(TIDY).includes('Иконки можно добавить'));
  assert.ok(EMO.test(POST));
});
test('темы: мысли о смерти, горе, острые состояния; обычные обороты не путаем', () => {
  for (const t of ['Устала, хочется исчезнуть', 'не хочу жить', 'мысли о смерти', 'лучше бы меня не было', 'думает о самоубийстве', 'Хочется всё бросить и исчезнуть']) assert.ok(care.isCrisis(t), t);
  for (const t of ['хочется умереть от стыда', 'не хочу жить с мамой', 'самоубийственная скидка', 'клиенты исчезают', 'не хочу жить в долг', 'думаешь, что умираешь']) assert.ok(!care.isCrisis(t), t);
  for (const t of ['после смерти мамы', 'у подруги умер муж', 'домашнее насилие']) assert.ok(care.isHeavy(t), t);
  for (const t of ['умер телефон', 'потеря клиента', 'смерть старых правил рекламы']) assert.ok(!care.isHeavy(t), t);
  assert.ok(care.isAcute('Паническая атака в метро') && care.isAcute('думаешь что умираешь') && !care.isAcute('Сердце колотится перед звонком клиенту'));
  assert.ok(care.hasCaution('Но если первый раз, сначала к врачу, сердце проверить') && care.hasCaution('сердце проверить') && !care.hasCaution('Врачи часто работают ночью') && !care.hasCaution('я работаю врачом'));
});
test('заочный диагноз: находится и смягчается, честная фраза не трогается', () => {
  assert.equal(care.soften('Это тревога, а не инфаркт'), 'Так часто проявляется тревога');
  assert.equal(care.soften('Это паническая атака, а не инфаркт'), 'Так часто проявляется паническая атака');
  assert.equal(care.soften('Сердце колотится, но ты не умираешь'), 'Сердце колотится');
  assert.equal(care.soften('Запомни: это тревога, и ты справишься'), 'Так часто проявляется тревога');
  assert.equal(care.soften('Это тревога, а не конец'), 'Так часто проявляется тревога');
  assert.ok(care.careIssues([{ text: 'Дыши', say: 'вдох на четыре счёта, выдох на шесть' }], 'дышать медленно').some(t => t.includes('счёт дыхания')) && !care.careIssues([{ text: 'Дыши', say: 'вдох на 4, выдох на 6' }], 'вдох на 4').length);
  assert.equal(care.soften('Тяжело дышать. Это просто стресс. Сядь.'), 'Тяжело дышать. Так часто проявляется стресс. Сядь.');
  for (const t of ['Так выглядит паническая атака', 'Часто это паническая атака', 'Это не лень, а усталость', 'Продажи это не болезненно', 'Чем сильнее борешься, тем громче тревога']) assert.equal(care.soften(t), t);
});

const SHOTS = (t2, say2 = 'Говорю') => ({ ideas: [{ format: 'answer', topic: 'Паническая атака в метро', hook: 'Накрыло в метро?', shots: [{ shot: 'лицо', text: 'Накрыло в метро?', say: 'Накрыло' }, { shot: 'руки', text: t2, say: say2 }, { shot: 'окно', text: 'Останься в вагоне', say: 'Останься' }, { shot: 'рука', text: 'Выдох длиннее вдоха', say: 'Дыши' }, { shot: 'лицо', text: 'Волна обычно спадает', say: 'Спадёт. Приходи на консультацию' }], cta: 'Сохрани, чтобы не растеряться' }] });
const SAID = 'накрыло в метро, думаешь что умираешь. А это тревога. Но если первый раз, сначала к врачу, сердце проверить';
test('сценарий: нарушения уходят редактору, а если он не помог, код сам ставит «сначала к врачу» в надпись второго кадра', async () => {
  sent = []; answer = (b, n) => n === 1 ? SHOTS('Это тревога, а не инфаркт') : {};
  const [x] = await askAI({ mode: 'scenario', topic: 'Паническая атака в метро', said: SAID, who: PSY });
  assert.equal(sent.length, 3); assert.ok(sys(sent[1]).startsWith('Ты редактор по безопасности') && sys(sent[2]).startsWith('Ты внимательный корректор'));
  const fix = sent[1].messages[1].content; assert.ok(fix.includes('заочный диагноз') && fix.includes('нет предупреждения') && fix.includes('зовёт на консультацию'));
  assert.equal(x.shots[1].text, 'Так часто проявляется тревога. Впервые? Сначала к врачу');
  assert.equal(x.body.split('\n')[0], x.shots[1].text); assert.ok(x.check.some(c => c.includes('консультацию')));
  assert.ok(sys(sent[0]).includes('Ниша автора: психология') && SCENARIO.includes('Предупреждение о здоровье') && SYSTEM.includes('Заочных диагнозов нет'));
});
test('сценарий: ответ редактора берётся, чистый сценарий идёт сразу на последнее чтение', async () => {
  sent = []; answer = (b, n) => n === 1 ? SHOTS('Это тревога, а не инфаркт') : { rows: SHOTS('Впервые? Сначала к врачу', 'Если впервые, сначала к врачу').ideas[0].shots.map(({ text, say }) => ({ text, say: say.replace(' Приходи на консультацию', '') })) };
  let [x] = await askAI({ mode: 'scenario', topic: 'Паническая атака в метро', said: SAID });
  assert.equal(x.shots[1].text, 'Впервые? Сначала к врачу'); assert.ok(!x.check, JSON.stringify(x.check));
  sent = []; answer = () => ({ ideas: [{ topic: 'Звонок клиенту', format: 'steps', hook: 'Страшно звонить?', shots: [1, 2, 3, 4, 5].map(i => ({ shot: 'к' + i, text: 'Строка ' + i, say: 'Слова ' + i })), cta: 'Сохрани' }] });
  [x] = await askAI({ mode: 'scenario', topic: 'Звонок клиенту', said: 'сердце колотится перед звонком' });
  assert.equal(sent.length, 2); assert.ok(sys(sent[1]).startsWith('Ты внимательный корректор') && !sys(sent[0]).includes('Ниша автора: психология'));
});

const post = (o = {}) => ({ ideas: [{ topic: 'Усталость', hook: '😩 «Устала, хочется исчезнуть»', post: 'Эта фраза звучит на сессиях всё чаще.\n\n> 🫨 **1. Почему так?**\n\nЧасто это не про смерть, а про желание тишины. Сил нет давно.\n\n🔑 Скажи об этом близкому.', cta: 'Что тебя держит на плаву в такие дни? 👇', ...o }] });
test('пост о мыслях о смерти: без смайликов, вопроса и заочной оценки, с номером помощи', async () => {
  sent = []; answer = (b, n) => n === 1 ? post() : {};
  const [x] = await askAI({ mode: 'post', topic: 'Устала, хочется исчезнуть', said: 'клиентки это говорят', who: PSY });
  const all = `${x.hook}\n${x.post}\n${x.cta}`;
  assert.ok(!EMO.test(all), all); assert.equal(x.hook, '«Устала, хочется исчезнуть»');
  assert.ok(x.post.includes('> **1. Почему так?**') && x.post.includes('Сил нет давно.') && !x.post.includes('не про смерть'), x.post);
  assert.ok(x.post.endsWith('Звони 112 или на телефон доверия, попроси близкого побыть рядом.'), x.post);
  assert.equal(x.cta, 'Сохрани номер 112: он может понадобиться тебе или близкому');
  assert.ok(sys(sent[0]).includes('Тема текста: мысли о смерти') && !sys(sent[0]).includes('всего иконок и эмодзи')); assert.ok(!JSON.stringify(sent[0]).includes('Вид поста'));
  assert.ok(sys(sent[1]).includes('15. Безопасность читателя') && sys(sent[1]).includes('заочно решает'));
  assert.ok(x.check.some(c => c.includes('на сессиях')), JSON.stringify(x.check));
});
test('стиль «без смайликов» выполняется в посте и при оформлении, у остальных всё как было', async () => {
  const st = { address: 'вы', tone: '- Без смайликов и эмодзи' }, calm = post({ hook: '🌙 Не спится?', post: 'Лежите и считаете 📱 часы.\n\n> 💪 **1. Что делать?**\n\nВстаньте.', cta: 'Что помогает уснуть? 👇' });
  answer = (b, n) => n === 1 ? calm : {}; sent = [];
  let [x] = await askAI({ mode: 'post', topic: 'Сон', style: st }); assert.ok(!EMO.test(x.hook + x.post + x.cta)); assert.equal(x.cta, 'Что помогает уснуть?');
  sent = []; [x] = await askAI({ mode: 'post', topic: 'Сон' }); assert.ok(x.hook.startsWith('🌙') && x.post.includes('> 💪 **1.') && x.cta.endsWith('👇'));
  answer = () => ({ text: '🌙 **Не спится**\n\n> 💪 **1. Что делать?**\n\nВстать 🥰 и пройтись.' });
  const src = 'Не спится\n\nЧто делать?\n\nВстать 🥰 и пройтись.';
  assert.equal(await tidyPost(src, st), '**Не спится**\n\n> **1. Что делать?**\n\nВстать 🥰 и пройтись.'); assert.ok(sys(sent.at(-1)).includes('автор пишет без них'));
  assert.ok((await tidyPost(src)).startsWith('🌙'));
});
test('«вдох длиннее выдоха» переворачивается, слова автора остаются', () => {
  assert.equal(care.careFix([{ text: 'Вдох чуть длиннее выдоха' }]).rows[0].text, 'Выдох чуть длиннее вдоха');
  assert.equal(care.postFix({ hook: 'Сон', post: 'Дышите: вдох длиннее выдоха.', cta: '' }).post, 'Дышите: выдох длиннее вдоха.');
  assert.equal(care.careFix([{ text: 'Вдох длиннее выдоха' }], 'утром вдох длиннее выдоха').rows[0].text, 'Вдох длиннее выдоха');
});
test('призыв, который обидно получить, заменяется, обычный остаётся', () => {
  assert.equal(care.safeCta('Отправь подруге, которая тоже срывается на детей', null, false), 'Сохрани, чтобы вернуться в нужный момент');
  assert.equal(care.safeCta('Отправьте той, кто боится идти к психиатру', { address: 'вы' }, false), 'Сохраните, чтобы вернуться в нужный момент');
  for (const t of ['Отправь тому, кто пьёт третий кофе', 'Отправь подруге, которая устала', 'Когда ты гуляла?']) assert.equal(care.safeCta(t, null, false), t);
});
test('ниша «психология»: по карточке и строке блога, психология продаж не считается', () => {
  assert.ok(care.isPsy(PSY) && care.isPsy({ who: 'Гипнотерапевт', ok: true }) && care.isPsy(null, 'психология отношений') && care.isPsy({ who: 'Психотерапевт', ok: true }));
  assert.ok(!care.isPsy({ who: 'Психолог', ok: false }) && !care.isPsy(null, 'психология продаж') && !care.isPsy({ who: 'Маркетолог, знаю психологию клиента', ok: true }) && !care.isPsy(null));
});

const TEXT = 'Сорвалась на ребёнка из-за уроков? Ребёнку не нужна идеальная мама. Ему нужна мама, которая возвращается. Вина не помогает, помогает разговор после. '.repeat(3);
const CORE = { topic: 'срывы на детей', idea: 'Важнее вернуться и поговорить', cause: 'Сил нет к вечеру', claims: [{ text: 'Ребёнку не нужна идеальная мама', who: '', scope: 'channel' }, { text: 'Крик у 80% родителей случается вечером', who: '', scope: 'all' }, { text: 'При мыслях о смерти нужна срочная помощь', who: '', scope: 'channel' }], scenes: ['Уроки до девяти'], advice: ['Вернись и скажи «я погорячилась»'], disputes: [], specialist: ['тревога', 'чувство вины', 'мысли о смерти'] };
test('раскладка: мысли психолога это «твоя мысль», цифра без источника «не беру», его обычные темы не запрещены', async () => {
  answer = () => CORE; sent = [];
  const c = await spreadCore({ text: TEXT, style: null, who: PSY });
  assert.deepEqual(c.claims.map(x => x.scope), ['own', 'skip', 'channel']); assert.deepEqual(c.specialist, ['мысли о смерти']);
  assert.ok(sys(sent[0]).includes('Автор сам специалист') && !sys(sent[0]).includes('нишу видно из <автор>'));
  assert.ok(coreBlock(c).includes('Мысли самого автора, их можно брать как его мнение') && !guardOf(c)('Ребёнку не нужна идеальная мама'));
  assert.equal(cleanCore(c).claims[0].scope, 'own');
  // авторы с научной сверкой: правило прежнее
  assert.equal((await spreadCore({ text: TEXT, style: { science: true }, who: PSY })).claims[0].scope, 'skip');
  // другая ниша: тема для специалиста остаётся в канале
  assert.equal((await spreadCore({ text: TEXT, style: null, who: null })).claims[0].scope, 'channel');
});
test('раскладка: пост о мыслях о смерти получает замечания, ролик и Threads номер помощи, приглашения к разговору нет', async () => {
  const text = `${TEXT} Иногда хочется исчезнуть. Что тебя держит на плаву?`; answer = () => CORE;
  const c = await spreadCore({ text, style: null, who: PSY }); assert.equal(c.notes.length, 2);
  answer = b => sys(b).startsWith('Ты помогаешь автору Telegram-канала превратить') ? { threads: [{ kind: 'claim', day: 1, text: 'Сил нет давно 😩\nКак ты?', chain: [] }, { kind: 'question', day: 2, text: 'Вечером тихо.\nА у тебя?', chain: [] }, { kind: 'against', day: 3, text: 'Совет «соберись» не помогает.', chain: [] }, { kind: 'invite', day: 5, text: 'Напиши свой случай', chain: [] }] }
    : sys(b).startsWith('Ты редактор по безопасности') ? {} : { ideas: [{ ...SHOTS('Сил нет давно').ideas[0], topic: 'Усталость', caption: 'Усталость без сил.\n\n👉 Скажи близкому.\n\nПолный разбор в канале, ссылка в профиле.', cta: 'Как ты? Напиши в комментариях' }] };
  const r = await spreadReels({ text, core: c, style: null, who: PSY });
  assert.ok(r.shots.at(-1).text.endsWith('Страшно за себя? Звони 112'), r.shots.at(-1).text); assert.ok(!EMO.test(r.caption) && /112[^]*ссылка в профиле\.$/.test(r.caption), r.caption); assert.ok(r.cta.includes('112'));
  const t = await spreadThreads({ text, core: c, style: null, who: PSY });
  assert.deepEqual(t.map(x => x.kind), ['claim', 'question', 'against']); assert.ok(t.every(x => x.text.includes('112') && !x.text.endsWith('?') && !EMO.test(x.text)));
});
