// Запуск: npm test. Проба моделей для текстов (api/ideas.js + chat в api/_ai.js): DeepSeek, Gemini, GPT. Без сети.
import test from 'node:test';
import assert from 'node:assert/strict';

const imp = p => import(new URL('../' + p, import.meta.url).href);
Object.assign(process.env, { MK_CODE: 'kod', AI_KEY: 'ds', GEMINI_KEY: 'gm', MK_TG_USERS: '111,222' });
const store = new Map();
globalThis.__mkBlob = {
  get: async p => store.has(p) ? { stream: new Response(store.get(p)).body, blob: { url: p } } : null,
  put: async (p, data) => { store.set(p, data); return { pathname: p }; },
};
const POST = { ideas: [{ topic: 'Сладкое вечером', hook: 'Вечером тянет к печенью', post: 'Днём мало белка, и к вечеру голод догоняет.\n\nДобавьте белок в обед.', cta: 'Как у вас?' }] };
let calls = [];
globalThis.fetch = async (url, o = {}) => {
  url = String(url); const body = o.body ? JSON.parse(o.body) : {}; calls.push({ url, body, auth: o.headers?.authorization });
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(POST) } }] }));
};
const resMock = () => { const r = { code: 0, body: null }; r.setHeader = () => {}; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; r.end = () => r; return r; };
const call = async body => { const res = resMock(); await ideas({ method: 'POST', body, headers: { 'x-mk-code': 'kod' } }, res); return res; };
const { default: ideas } = await imp('api/ideas.js');
const { chat } = await imp('api/_ai.js');

test('без пробы пост пишет DeepSeek, как раньше, и пост идёт в историю', async () => {
  calls = []; store.clear();
  const r = await call({ mode: 'post', topic: 'сладкое вечером' });
  assert.equal(r.code, 200); assert.ok(calls.length && calls.every(c => c.url.includes('deepseek') && c.auth === 'Bearer ds'));
  assert.equal(calls[0].body.thinking.type, 'disabled'); assert.equal(r.body.prompt, undefined); assert.ok([...store.keys()].some(k => k.startsWith('posthist')));
});

test('проба Gemini: все вызовы идут в Google, ответ несёт задание и черновик, в историю не пишем', async () => {
  calls = []; store.clear();
  const r = await call({ mode: 'post', topic: 'сладкое вечером', test: 1, model: 'gemini' });
  assert.equal(r.code, 200, JSON.stringify(r.body)); assert.equal(r.body.model, 'gemini');
  assert.ok(calls.length && calls.every(c => c.url.includes('generativelanguage.googleapis.com') && c.auth === 'Bearer gm'));
  const c = calls[0].body; assert.equal(c.model, 'gemini-3.8-flash'); assert.equal(c.thinking, undefined); assert.equal(c.reasoning_effort, 'low'); assert.ok(c.max_tokens > 3000);
  assert.equal(r.body.prompt.length, 2); assert.equal(r.body.prompt[0].role, 'system'); assert.ok(/Telegram/.test(r.body.prompt[0].content));
  assert.ok(r.body.draft.includes('Вечером тянет')); assert.ok(r.body.ideas[0].post);
  assert.ok(![...store.keys()].some(k => k.startsWith('posthist')), 'проба не попадает в прошлые посты');
});

test('проба GPT без ключа: ошибка ai, DeepSeek не зовём', async () => {
  calls = [];
  const r = await call({ mode: 'post', topic: 'сон', test: 1, model: 'gpt' });
  assert.equal(r.code, 502); assert.equal(calls.length, 0);
  process.env.OPENAI_KEY = 'op'; calls = [];
  await call({ mode: 'post', topic: 'сон', test: 1, model: 'gpt' }); delete process.env.OPENAI_KEY;
  const c = calls[0]; assert.ok(c.url.startsWith('https://api.openai.com/')); assert.equal(c.body.model, 'gpt-6.2-sol');
  assert.equal(c.body.temperature, undefined); assert.ok(c.body.max_completion_tokens > 3000); assert.equal(c.body.max_tokens, undefined);
});

test('черновик по готовому заданию: одно задание для всех моделей', async () => {
  calls = [];
  const given = [{ role: 'system', content: 'Пиши пост. Верни JSON.' }, { role: 'user', content: 'Тема: сон' }];
  const r = await call({ mode: 'post', topic: 'сон', test: 1, model: 'gemini', given });
  assert.equal(r.code, 200); assert.equal(calls.length, 1); assert.deepEqual(calls[0].body.messages, given); assert.ok(r.body.draft.includes('Вечером'));
  assert.equal((await call({ mode: 'post', topic: 'сон', test: 1, model: 'gemini', given: [given[0]] })).body.error, 'given');
});

test('пробу может только первый владелец; неизвестная модель → model', async () => {
  assert.equal((await call({ mode: 'post', topic: 'сон', test: 1, model: 'llama' })).body.error, 'model');
  calls = []; await chat([{ role: 'user', content: 'JSON' }]); assert.ok(calls[0].url.includes('deepseek'), 'вне пробы chat идёт в DeepSeek');
});

test('проба Gemini: можно выбрать конкретную бесплатную модель, чужую нельзя', async () => {
  const given = [{ role: 'system', content: 'Пиши пост. Верни JSON.' }, { role: 'user', content: 'Тема: сон' }];
  calls = []; await call({ mode: 'post', topic: 'сон', test: 1, model: 'gemini', sub: 'gemini-helium', given });
  assert.equal(calls[0].body.model, 'gemini-helium');
  calls = []; await call({ mode: 'post', topic: 'сон', test: 1, model: 'gemini', sub: 'gemini-4-carbon', given });
  assert.equal(calls[0].body.model, 'gemini-3.8-flash', 'платную модель не берём');
});
