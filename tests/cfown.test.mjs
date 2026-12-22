// Запуск: npm test. Свой Cloudflare у человека (api/img.js): подключение по ключу, рисование из своего запаса, отключение. Без сети.
import test from 'node:test';
import assert from 'node:assert/strict';

const imp = p => import(new URL('../' + p, import.meta.url).href);
Object.assign(process.env, { BOT_TOKEN: '123:TEST', MK_CODE: 'kod', MK_TG_USERS: '111', CF_ACCOUNT_ID: 'acc1', CF_AI_TOKEN: 'cftok', MK_IMG_DAY: '2', AI_KEY: 'x' });
const store = new Map();
globalThis.__mkBlob = {
  get: async p => store.has(p) ? { stream: new Response(store.get(p)).body, blob: { url: 'https://blob/' + p } } : null,
  put: async (p, data) => { store.set(p, data); return { pathname: p }; },
  del: async u => { store.delete(u.replace('https://blob/', '')); },
};
const MY = 'cfut_' + 'A1b2C3d4'.repeat(5), ACC = 'f'.repeat(32), ACC2 = 'e'.repeat(32);
// Cloudflare: какой ключ что видит. accounts: что отдаёт список аккаунтов; ai: пускает ли к Workers AI; run: ответ рисования.
let cf = {}, calls = [];
const reset = () => { cf = { accounts: { status: 200, body: { success: true, result: [{ id: ACC, name: 'Мой' }] } }, ai: { [ACC]: 200, [ACC2]: 200 }, run: { status: 200, body: { success: true, result: { image: '/9j/OWN' } } } }; calls = []; };
globalThis.fetch = async (url, o = {}) => {
  url = String(url); calls.push({ url, o });
  if (url.includes('deepseek')) return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ prompt: 'A calm sunny bedroom, woman sleeping', alt: 'Спальня' }) } }] }));
  const auth = o.headers?.authorization;
  if (url.endsWith('/accounts?per_page=20')) return new Response(JSON.stringify(auth === `Bearer ${MY}` ? cf.accounts.body : { success: false }), { status: auth === `Bearer ${MY}` ? cf.accounts.status : 401 });
  const m = url.match(/\/accounts\/(\w+)\/ai\/models\/search/);
  if (m) { const st = auth === `Bearer ${MY}` ? cf.ai[m[1]] || 404 : 401; return new Response(JSON.stringify({ success: st === 200, result: [] }), { status: st }); }
  if (url.includes('/ai/run/')) return new Response(JSON.stringify(cf.run.body), { status: cf.run.status });
  return new Response('{}', { status: 404 });
};
const resMock = () => { const r = { code: 0, body: null }; r.setHeader = () => {}; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; r.end = () => r; return r; };
const call = async body => { const res = resMock(); await img({ method: 'POST', body, headers: { 'x-mk-code': 'kod' } }, res); return res; };
const { default: img, seal, unseal } = await imp('api/img.js');

test('ключ шифруется: в хранилище нет его открытым текстом, чужая подпись не расшифруется', () => {
  const s = seal(MY); assert.ok(!s.includes(MY)); assert.equal(unseal(s), MY);
  const [iv, tag, e] = s.split('.'); assert.equal(unseal([iv, tag, Buffer.from('x' + e).toString('base64')].join('.')), '');
  assert.equal(unseal('мусор'), '');
});

test('без своего Cloudflare: общий запас, лимит владельца', async () => {
  reset(); store.clear();
  assert.deepEqual((await call({ act: 'left' })).body, { left: 2, day: 2, own: false });
});

test('подключение: аккаунт находится по ключу, ключ проверяется у Workers AI и хранится зашифрованным', async () => {
  reset(); store.clear();
  const r = await call({ act: 'connect', token: `  ${MY}\n` });
  assert.equal(r.code, 200); assert.deepEqual(r.body, { left: 100, day: 100, own: true });
  assert.ok(calls.some(c => c.url.endsWith(`/accounts/${ACC}/ai/models/search?per_page=1`)), 'проверка без рисования');
  assert.ok(!calls.some(c => c.url.includes('/ai/run/')), 'запас не тратим');
  const saved = store.get('cf/111.json'); assert.ok(saved && !saved.includes(MY)); assert.equal(JSON.parse(saved).acc, ACC);
  assert.deepEqual((await call({ act: 'left' })).body, { left: 100, day: 100, own: true });
});

test('рисует своим ключом и в свой аккаунт, без ключей владельца тоже', async () => {
  const k = process.env.CF_AI_TOKEN; delete process.env.CF_AI_TOKEN; calls = [];
  const r = await call({ act: 'draw', q: 'сон в уютной спальне' });
  process.env.CF_AI_TOKEN = k;
  assert.equal(r.code, 200); assert.equal(r.body.img, 'data:image/jpeg;base64,/9j/OWN'); assert.equal(r.body.own, true); assert.equal(r.body.left, 99);
  const c = calls.find(x => x.url.includes('/ai/run/'));
  assert.ok(c.url.includes(`/accounts/${ACC}/ai/run/`)); assert.equal(c.o.headers.authorization, `Bearer ${MY}`);
});

test('свои ошибки: кончился свой запас → myquota, ключ отозван → mykey; запасную модель не зовём', async () => {
  cf.run = { status: 429, body: { success: false, errors: [{ code: 4006, message: 'daily free allocation' }] } }; calls = [];
  let r = await call({ act: 'draw', q: 'сон' }); assert.equal(r.body.error, 'myquota'); assert.equal(calls.filter(x => x.url.includes('/ai/run/')).length, 1);
  cf.run = { status: 401, body: { success: false, errors: [{ message: 'Authentication error' }] } };
  r = await call({ act: 'draw', q: 'сон' }); assert.equal(r.body.error, 'mykey');
});

test('отключение: снова общий запас и ключ владельца', async () => {
  reset();
  const r = await call({ act: 'disconnect' }); assert.equal(r.body.own, false); assert.equal(r.body.day, 2); assert.ok(!store.has('cf/111.json'));
  await call({ act: 'draw', q: 'сон' });
  const c = calls.find(x => x.url.includes('/ai/run/')); assert.ok(c.url.includes('/accounts/acc1/')); assert.equal(c.o.headers.authorization, 'Bearer cftok');
});

test('неверный ключ → cfbad; в буфере не ключ → cftoken; ничего не сохраняем', async () => {
  reset(); store.clear();
  assert.equal((await call({ act: 'connect', token: 'cfut_' + 'Z'.repeat(40) })).body.error, 'cfbad');
  assert.equal((await call({ act: 'connect', token: 'привет' })).body.error, 'cftoken');
  assert.equal((await call({ act: 'connect', token: ACC })).body.error, 'cftoken', 'номер аккаунта вместо ключа');
  assert.equal((await call({ act: 'connect', token: MY, acc: 'abc' })).body.error, 'cfacc');
  assert.ok(!store.has('cf/111.json'));
});

test('ключ не показывает аккаунт → cfacc, со скопированным номером аккаунта подключается', async () => {
  reset(); store.clear(); cf.accounts = { status: 200, body: { success: true, result: [] } };
  assert.equal((await call({ act: 'connect', token: MY })).body.error, 'cfacc');
  const r = await call({ act: 'connect', token: MY, acc: ACC2.toUpperCase() });
  assert.equal(r.body.own, true); assert.equal(JSON.parse(store.get('cf/111.json')).acc, ACC2);
});

test('из нескольких аккаунтов берём тот, где ключ пускает к Workers AI; Cloudflare лежит → cfnet', async () => {
  reset(); store.clear(); cf.accounts.body.result = [{ id: ACC2 }, { id: ACC }]; cf.ai[ACC2] = 403;
  await call({ act: 'connect', token: MY }); assert.equal(JSON.parse(store.get('cf/111.json')).acc, ACC);
  store.clear(); cf.accounts = { status: 503, body: {} };
  const r = await call({ act: 'connect', token: MY }); assert.equal(r.code, 502); assert.equal(r.body.error, 'cfnet');
});
