// Запуск: npm test. «Мои кейсы» (api/_cases.js, api/cases.js, подстановка в askAI и api/ideas.js, чтение файлов casefile.js). Без сети.
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';

const imp = p => import(new URL('../' + p, import.meta.url).href);
Object.assign(process.env, { MK_CODE: 'kod', AI_KEY: 'ds', BOT_TOKEN: 'bt', MK_TG_USERS: '111,222' });
const store = new Map();
globalThis.__mkBlob = {
  get: async p => store.has(p) ? { stream: new Response(store.get(p)).body, blob: { url: p } } : null,
  put: async (p, data) => { store.set(p, data); return { pathname: p }; },
  del: async p => { store.delete(p); },
};
let sent = [], answer = () => ({});
globalThis.fetch = async (url, o = {}) => {
  const body = o.body ? JSON.parse(o.body) : {}; sent.push(body);
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer(body)) } }] }), { headers: { 'content-type': 'application/json' } });
};
const C = await imp('api/_cases.js'), { askAI } = await imp('api/_ai.js');
const { default: cases } = await imp('api/cases.js'), { default: ideas } = await imp('api/ideas.js');
const { readCaseFile } = await imp('casefile.js');
const resMock = () => { const r = { code: 0, body: null }; r.setHeader = () => {}; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; r.end = () => r; return r; };
const call = async (h, body, headers = { 'x-mk-code': 'kod' }) => { const res = resMock(); await h({ method: 'POST', body, headers }, res); return res; };
const user = (i = 0) => sent[i].messages.at(-1).content;
const SRC = 'Пришла Анна, 34 года, +7 701 123 45 67, anna@mail.ru. Не спала полгода после смены работы. Мы два месяца разбирали её мысли перед сном. Теперь засыпает за 20 минут. Сказала: «Я снова живу».';
const CASE = { title: 'Бессонница после смены работы', client: 'женщина за тридцать', ask: 'Не спала полгода после смены работы', did: 'Два месяца разбирали мысли перед сном', got: 'Засыпает за 20 минут', quote: 'Я снова живу', ok: true };

test('телефоны, почта, ссылки, ники, ИИН и даты рождения вырезаются, обычные цифры остаются', () => {
  const t = C.strip('Тел +7 701 123 45 67, 8(701)1234567, a.b@mail.ru, https://x.y/z, t.me/anna, @anna_k, 850312401234, 12.03.1985. Спала 4 часа, стала 7, минус 12 кг за 3 месяца');
  assert.ok(!/701|mail|https|t\.me|anna|8503|1985/.test(t), t);
  assert.ok(/4 часа, стала 7, минус 12 кг за 3 месяца/.test(t));
});
test('кейс чистится: лишние поля, разметка, длина, без названия берётся начало просьбы', () => {
  const c = C.cleanCase({ ...CASE, title: '', evil: 1, ask: '<b>Не спит</b> — устала', ok: 'да' });
  assert.equal(c.evil, undefined); assert.equal(c.ok, undefined); assert.ok(!/[<>—]/.test(c.ask)); assert.ok(c.title);
});
test('подсказки: оставшиеся имена и цифры, которых не было в рассказе', () => {
  const h = C.caseHints({ ...CASE, did: 'Помогли Анне за 3 недели', got: 'Засыпает за 20 минут' }, ['Анна'], SRC);
  assert.ok(h.names.some(n => n.startsWith('Анн'))); assert.deepEqual(h.nums, ['3']);
  assert.deepEqual(C.caseHints({ ...CASE, did: '2 месяца разбирали мысли' }, ['Анна'], SRC), { names: [], nums: [] });
});
test('слова клиента только дословные', () => { assert.equal(C.realQuote('Я снова живу', SRC), 'Я снова живу'); assert.equal(C.realQuote('Вы изменили мою жизнь', SRC), ''); });

test('сборка: контакты не уходят в ИИ, цитата сверяется, разрешение само не ставится', async () => {
  sent = []; answer = () => ({ cases: [{ ...CASE, ok: true, quote: 'Выдуманная похвала' }], names: ['Анна'] });
  const r = await call(cases, { act: 'build', text: SRC });
  assert.equal(r.code, 200); assert.ok(!/701|mail\.ru/.test(user())); assert.equal(r.body.drafts[0].quote, ''); assert.equal(r.body.drafts[0].ok, undefined);
  assert.equal((await call(cases, { act: 'build', text: 'мало' })).body.error, 'caseshort');
  answer = () => ({ cases: [] }); assert.equal((await call(cases, { act: 'build', text: SRC })).body.error, 'casenone');
});
test('сохранить, изменить, выключить примеры, удалить; чужому нельзя', async () => {
  store.clear(); const a = await call(cases, { act: 'save', case: CASE }); assert.equal(a.body.items.length, 1); assert.ok(store.has('cases/111.json'));
  const id = a.body.id, b = await call(cases, { act: 'save', case: { ...CASE, id, got: 'Спит спокойно' } }); assert.equal(b.body.items.length, 1); assert.equal(b.body.items[0].got, 'Спит спокойно');
  assert.equal((await call(cases, { act: 'use', on: false })).body.use, false);
  assert.equal((await call(cases, { act: 'save', case: { title: 'пусто' } })).body.error, 'caseempty');
  assert.equal((await call(cases, { act: 'list' }, {})).code, 401);
  assert.equal((await call(cases, { act: 'del', id })).body.items.length, 0);
});

const POST = { ideas: [{ topic: 'Сон', hook: 'Полгода без сна', post: 'Одна клиентка не спала полгода после смены работы.\n\nМы разбирали мысли перед сном.\n\nТеперь она засыпает за 20 минут. У каждого это по-своему.', cta: 'Сохрани', angle: 'story', case: 1 }] };
test('пост по кейсу: факты в задании, угол «случай», многоточий не просим', async () => {
  store.clear(); const { body } = await call(cases, { act: 'save', case: CASE });
  sent = []; answer = b => /Верни только JSON \{"hook"/.test(b.messages[0].content) ? {} : POST;
  const r = await call(ideas, { mode: 'post', caseId: body.id });
  assert.ok(user().includes('<случай>') && user().includes('Засыпает за 20 минут')); sent.shift(); // сначала выбор главного; не вышло, пишем по случаю целиком
  assert.equal(r.code, 200); assert.ok(user().includes('Засыпает за 20 минут') && user().includes(C.CASE_RULE.slice(0, 40)) && !user().includes('<случаи>'));
  assert.equal(r.body.ideas[0].angle, 'story'); assert.deepEqual(r.body.ideas[0].from, { id: body.id, title: CASE.title });
  assert.equal((await call(ideas, { mode: 'post', caseId: 'net' })).body.error, 'casegone');
});
test('цифра, которой в кейсе нет, попадает в «Проверь»', async () => {
  answer = () => ({ ideas: [{ ...POST.ideas[0], post: `${POST.ideas[0].post}\n\nТак бывает у 80 человек из ста.` }] });
  const [x] = await askAI({ mode: 'post', kase: { id: 'a', ...CASE } });
  assert.ok(x.check.some(c => c.includes('80'))); assert.ok(!x.check.some(c => c.includes('20 минут')));
});
test('выдуманные слова клиента и обещание срока уходят редактору, свои слова клиента и его срок остаются', () => {
  const known = C.caseText(CASE);
  assert.equal(C.caseIssues(['Она сказала: «Я снова живу».', 'Через два месяца она спала спокойно.', 'Знакомо «сон»?'], known).length, 0);
  assert.equal(C.caseIssues(['Она думала: «я не выберусь отсюда никогда».', 'Через месяц станет заметно легче.', 'Она замечала: сейчас накроет, со мной что-то случится.'], known).length, 3);
});
test('работа и семья клиента из «Кто» в задание не попадают', () => { const t = C.caseText({ ...CASE, client: 'женщина за тридцать, бухгалтер, двое детей' }); assert.ok(t.includes('Кто: женщина за тридцать\n') && !t.includes('бухгалтер')); });
test('без разрешения клиента: пост нельзя, в идеи уходит только тема', async () => {
  store.clear(); const { body } = await call(cases, { act: 'save', case: { ...CASE, ok: false } });
  assert.equal((await call(ideas, { mode: 'post', caseId: body.id })).body.error, 'caseok');
  const lines = ['Строка один', 'Строка два', 'Строка три'];
  sent = []; answer = () => ({ ideas: [1, 2, 3, 4].map(i => ({ topic: 'Тема ' + i, format: 'answer', hook: 'Первая фраза ' + i, lines, cta: 'Сохрани', case: i === 1 ? 1 : 0 })) });
  const r = await call(ideas, { mode: 'ideas', niche: 'психолог' });
  assert.ok(user().includes('Только тема: Бессонница') && !user().includes('20 минут') && !user().includes('снова живу'));
  assert.equal(r.body.ideas[0].from.theme, true); assert.equal(r.body.ideas[1].from, undefined);
  sent = []; await call(ideas, { mode: 'text', topic: 'Сон' }); assert.ok(!user().includes('<случаи>'));
});
test('примеры выключены: кейсы в задание не попадают', async () => {
  store.clear(); await call(cases, { act: 'save', case: CASE });
  sent = []; answer = () => POST; await call(ideas, { mode: 'post', topic: 'Сон' }); assert.ok(user().includes('<случаи>'));
  await call(cases, { act: 'use', on: false }); sent = []; const r = await call(ideas, { mode: 'post', topic: 'Сон' });
  assert.ok(!user().includes('<случаи>')); assert.equal(r.body.ideas[0].from, undefined);
});
test('ближе по теме идут первыми', () => {
  const L = [{ ...CASE, title: 'Срывы на ребёнка', ask: 'Кричит на ребёнка', got: '' }, CASE, { ...CASE, title: 'Без разрешения', ok: false }];
  assert.equal(C.pickCases(L, 'Почему бессонница')[0].title, CASE.title); assert.equal(C.pickCases(L, 'x').length, 2); assert.equal(C.pickCases(L, 'x', 6, true).length, 3);
});

/* ---------- файлы ---------- */
function zip(name, text) {
  const n = Buffer.from(name), raw = Buffer.from(text), d = zlib.deflateRawSync(raw), L = Buffer.alloc(30), D = Buffer.alloc(46), E = Buffer.alloc(22);
  L.writeUInt32LE(0x04034b50, 0); L.writeUInt16LE(8, 8); L.writeUInt32LE(d.length, 18); L.writeUInt32LE(raw.length, 22); L.writeUInt16LE(n.length, 26);
  D.writeUInt32LE(0x02014b50, 0); D.writeUInt16LE(8, 10); D.writeUInt32LE(d.length, 20); D.writeUInt32LE(raw.length, 24); D.writeUInt16LE(n.length, 28); D.writeUInt32LE(0, 42);
  const at = 30 + n.length + d.length; E.writeUInt32LE(0x06054b50, 0); E.writeUInt16LE(1, 8); E.writeUInt16LE(1, 10); E.writeUInt32LE(46 + n.length, 12); E.writeUInt32LE(at, 16);
  return Buffer.concat([L, n, d, D, n, E]);
}
test('читает Word, txt в двух кодировках, чужие форматы не берёт', async () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>Пришла &amp; ушла</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Вторая </w:t></w:r><w:r><w:t>строка</w:t></w:r></w:p></w:body></w:document>';
  assert.equal(await readCaseFile(new File([zip('word/document.xml', xml)], 'Кейс.DOCX')), 'Пришла & ушла\nВторая строка');
  assert.equal(await readCaseFile(new File(['Привет\r\nмир'], 'a.txt')), 'Привет\nмир');
  assert.equal(await readCaseFile(new File([new Uint8Array([0xCF, 0xF0, 0xE8, 0xE2, 0xE5, 0xF2])], 'b.txt')), 'Привет');
  await assert.rejects(readCaseFile(new File(['x'], 'a.pdf')), e => e.why === 'type');
  await assert.rejects(readCaseFile(new File(['не zip'], 'a.docx')), e => e.why === 'bad');
});
