// Запуск: npm test. Картинки по описанию (api/img.js): помощник пишет описание, Cloudflare рисует, лимит в день. Без сети.
import test from 'node:test';
import assert from 'node:assert/strict';

const imp = p => import(new URL('../' + p, import.meta.url).href);
Object.assign(process.env, { BOT_TOKEN: '123:TEST', MK_CODE: 'kod', MK_TG_USERS: '111', CF_ACCOUNT_ID: 'acc1', CF_AI_TOKEN: 'cftok', MK_IMG_DAY: '2', AI_KEY: 'x' });
const store = new Map();
globalThis.__mkBlob = {
  get: async p => store.has(p) ? { stream: new Response(store.get(p)).body } : null,
  put: async (p, data) => { store.set(p, data); return { pathname: p }; },
};
let cf = { status: 200, body: { success: true, result: { image: '/9j/AAAA' } } }, calls = [];
globalThis.fetch = async (url, o = {}) => {
  url = String(url); calls.push({ url, o });
  if (url.includes('deepseek')) return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ prompt: 'A woman sleeping in a cozy bedroom at dawn, soft light', alt: 'Женщина спит в спальне' }) } }] }));
  if (url.includes('api.cloudflare.com')) return new Response(JSON.stringify(cf.body), { status: cf.status });
  return new Response('{}', { status: 404 });
};
const resMock = () => { const r = { code: 0, body: null }; r.setHeader = () => {}; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; r.end = () => r; return r; };
const call = async (body, headers = { 'x-mk-code': 'kod' }) => { const res = resMock(); await img({ method: 'POST', body, headers }, res); return res; };
const { default: img, PROMPT } = await imp('api/img.js');

test('без кода доступа нельзя', async () => { assert.equal((await call({ act: 'draw', q: 'сон' }, {})).code, 401); });
test('рисует: описание по-английски с правилами, ключ и аккаунт Cloudflare, картинка и остаток', async () => {
  calls = []; const r = await call({ act: 'draw', q: 'реалистичная картинка про сон', kind: 'photo' });
  assert.equal(r.code, 200); assert.equal(r.body.img, 'data:image/jpeg;base64,/9j/AAAA'); assert.equal(r.body.alt, 'Женщина спит в спальне'); assert.equal(r.body.left, 1);
  const c = calls.find(x => x.url.includes('cloudflare'));
  assert.ok(c.url.endsWith('/accounts/acc1/ai/run/@cf/black-forest-labs/flux-2-klein-4b'), 'основная модель klein 4B'); assert.equal(c.o.headers.authorization, 'Bearer cftok');
  assert.ok(c.o.body instanceof FormData); const p = c.o.body.get('prompt'); assert.ok(p.startsWith('A woman sleeping')); assert.ok(/editorial lifestyle photograph/.test(p) && /No text/.test(p));
  assert.ok(/надписей/.test(PROMPT) && /врачей/.test(PROMPT) && /до и после/.test(PROMPT));
  assert.ok(/warm light color palette/.test(p) && /no blue or teal tones/.test(p), 'тёплая светлая гамма в каждом описании');
});
test('холодные слова помощника заменяются тёплыми', async () => {
  const { toPrompt } = await imp('api/img.js'); const save = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ prompt: 'A bedroom at night, blue moonlight, cold grey walls', alt: 'Спальня ночью' }) } }] }));
  const { prompt } = await toPrompt('ночь', 'photo'); globalThis.fetch = save;
  assert.ok(prompt.startsWith('A bedroom at night, warm warm lamplight, warm beige walls'), prompt); assert.ok(!/moonlight|cold/i.test(prompt.split('. stylish')[0]));
});
test('лимит в день: после двух картинок отказ day, Cloudflare не зовём', async () => {
  await call({ act: 'draw', q: 'утро, кофе' }); calls = [];
  const r = await call({ act: 'draw', q: 'ещё одна' });
  assert.equal(r.code, 429); assert.equal(r.body.error, 'day'); assert.ok(!calls.some(x => x.url.includes('cloudflare')));
  assert.deepEqual((await call({ act: 'left' })).body, { left: 0, day: 2, own: false });
});
test('ошибки Cloudflare: кончился запас → quota, неверный ключ → cfkey; счётчик не растёт', async () => {
  store.clear();
  cf = { status: 429, body: { success: false, errors: [{ code: 4006, message: 'you have used up your daily free allocation' }] } };
  let r = await call({ act: 'draw', q: 'сон' }); assert.equal(r.body.error, 'quota');
  cf = { status: 401, body: { success: false, errors: [{ message: 'Authentication error' }] } };
  r = await call({ act: 'draw', q: 'сон' }); assert.equal(r.body.error, 'cfkey');
  assert.equal((await call({ act: 'left' })).body.left, 2);
});
test('без ключей Cloudflare: imgsetup', async () => {
  const k = process.env.CF_AI_TOKEN; delete process.env.CF_AI_TOKEN;
  assert.equal((await call({ act: 'draw', q: 'сон' })).body.error, 'imgsetup'); process.env.CF_AI_TOKEN = k;
});
test('пустая просьба и чужое действие', async () => {
  assert.equal((await call({ act: 'draw', q: ' ' })).body.error, 'q');
  assert.equal((await call({ act: 'x' })).body.error, 'act');
});
test('проба моделей: только с флагом test, своё описание, форма для FLUX.2, файл от Phoenix, дневной счёт не растёт', async () => {
  store.clear(); cf = { status: 200, body: { success: true, result: { image: '/9j/BBBB' } } };
  const save = globalThis.fetch; let seen = [];
  globalThis.fetch = async (url, o = {}) => {
    url = String(url); seen.push({ url, o });
    if (url.endsWith('phoenix-1.0')) return new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { 'content-type': 'image/jpeg' } });
    return save(url, o);
  };
  const p = 'A cozy bedroom at dawn, a woman sleeping under a linen blanket';
  let r = await call({ act: 'draw', q: 'сон', test: 1, model: 'lucid', p });
  assert.equal(r.code, 200); assert.equal(r.body.model, 'lucid'); assert.equal(r.body.prompt, p); assert.equal(r.body.img, 'data:image/jpeg;base64,/9j/BBBB');
  let c = seen.at(-1); assert.ok(c.url.endsWith('/ai/run/@cf/leonardo/lucid-origin')); assert.deepEqual(JSON.parse(c.o.body), { prompt: p, width: 1024, height: 1024 });
  assert.ok(!seen.some(x => x.url.includes('deepseek')), 'готовое описание помощнику не отправляем');
  r = await call({ act: 'draw', q: 'сон', test: 1, model: 'klein9', p });
  c = seen.at(-1); assert.ok(c.url.endsWith('flux-2-klein-9b')); assert.ok(c.o.body instanceof FormData); assert.equal(c.o.body.get('prompt'), p); assert.equal(c.o.headers['content-type'], undefined);
  r = await call({ act: 'draw', q: 'сон', test: 1, model: 'phoenix', p });
  assert.equal(r.body.img, 'data:image/jpeg;base64,/9j/');
  assert.equal((await call({ act: 'draw', q: 'сон', test: 1, model: 'midjourney', p })).body.error, 'model');
  assert.equal((await call({ act: 'left' })).body.left, 2, 'проба не тратит дневной лимит');
  r = await call({ act: 'draw', q: 'сон', model: 'lucid', p }); c = seen.at(-1);
  assert.ok(c.url.endsWith('flux-2-klein-4b'), 'без test модель не выбрать'); assert.equal(r.body.prompt, undefined);
  globalThis.fetch = save;
});
test('сбой основной модели: рисует запасная schnell; кончился запас: запасную не зовём', async () => {
  store.clear(); const save = globalThis.fetch; let seen = [], klein = { status: 500, body: { success: false, errors: [{ message: 'internal' }] } };
  globalThis.fetch = async (url, o = {}) => {
    url = String(url); seen.push(url);
    if (url.endsWith('flux-2-klein-4b')) return new Response(JSON.stringify(klein.body), { status: klein.status });
    if (url.endsWith('flux-1-schnell')) return new Response(JSON.stringify({ success: true, result: { image: '/9j/SPARE' } }));
    return save(url, o);
  };
  let r = await call({ act: 'draw', q: 'сон' });
  assert.equal(r.code, 200); assert.equal(r.body.img, 'data:image/jpeg;base64,/9j/SPARE'); assert.ok(seen.some(u => u.endsWith('flux-1-schnell')));
  assert.equal(r.body.left, 1, 'картинка от запасной считается как обычная');
  klein = { status: 429, body: { success: false, errors: [{ code: 4006, message: 'you have used up your daily free allocation' }] } }; seen = [];
  r = await call({ act: 'draw', q: 'сон' });
  assert.equal(r.body.error, 'quota'); assert.ok(!seen.some(u => u.endsWith('flux-1-schnell')), 'запас общий, запасная не поможет');
  globalThis.fetch = save;
});
