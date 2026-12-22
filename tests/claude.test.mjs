// Запуск: npm test. Свой Claude Sonnet для текстов (api/_claude.js, chat в api/_ai.js, act ai* в api/ideas.js). Без сети.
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
const KEY = 'sk-ant-api03-' + 'x'.repeat(40);
const POST = { ideas: [{ topic: 'Сладкое вечером', hook: 'Вечером тянет к печенью', post: 'Днём мало белка, и к вечеру голод догоняет.\n\nДобавьте белок в обед.', cta: 'Как у вас?' }] };
let calls = [], claudeAnswer = () => ({ stop_reason: 'end_turn', text: '```json\n' + JSON.stringify(POST) + '\n```' }), modelsStatus = 200;
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, o = {}) => {
  url = String(url); const h = new Headers(o.headers), body = o.body ? JSON.parse(o.body) : {};
  calls.push({ url, body, key: h.get('x-api-key'), beta: h.get('anthropic-beta'), auth: h.get('authorization') });
  if (url.startsWith('https://api.anthropic.com/v1/models')) return modelsStatus === 200 ? json({ data: [{ id: 'claude-sonnet-5-5', type: 'model' }], has_more: false }) : json({ type: 'error', error: { type: 'authentication_error', message: 'bad' } }, modelsStatus);
  if (url.startsWith('https://api.anthropic.com/v1/messages')) {
    const a = claudeAnswer();
    if (a.status) return json({ type: 'error', error: { type: 'billing_error', message: 'low' } }, a.status);
    return json({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', content: [{ type: 'text', text: a.text || '' }], stop_reason: a.stop_reason, stop_details: a.stop_details || null, usage: { input_tokens: 10, output_tokens: 20 } });
  }
  return json({ choices: [{ message: { content: JSON.stringify(POST) } }] });
};
const resMock = () => { const r = { code: 0, body: null }; r.setHeader = () => {}; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; r.end = () => r; return r; };
const call = async body => { const res = resMock(); await ideas({ method: 'POST', body, headers: { 'x-mk-code': 'kod' } }, res); return res; };
const { default: ideas } = await imp('api/ideas.js');
const ant = () => calls.filter(c => c.url.includes('api.anthropic.com/v1/messages')), ds = () => calls.filter(c => c.url.includes('deepseek'));

test('без своего ключа тексты пишет DeepSeek, Claude не зовём', async () => {
  calls = []; store.clear();
  assert.deepEqual((await call({ act: 'ai' })).body, { own: false });
  const r = await call({ mode: 'post', topic: 'сладкое вечером' });
  assert.equal(r.code, 200); assert.equal(r.body.by, 'deepseek'); assert.equal(r.body.fell, undefined);
  assert.equal(ant().length, 0); assert.ok(ds().length);
});

test('подключение: не тот текст, ключ не принят, ключ принят и хранится зашифрованным', async () => {
  calls = []; store.clear();
  let r = await call({ act: 'aiconnect', key: 'привет' }); assert.equal(r.code, 400); assert.equal(r.body.error, 'aitext');
  assert.equal(calls.length, 0, 'не тот текст в Anthropic не отправляем');
  modelsStatus = 401; r = await call({ act: 'aiconnect', key: KEY }); assert.equal(r.body.error, 'aibad'); assert.equal(store.size, 0);
  modelsStatus = 500; r = await call({ act: 'aiconnect', key: KEY }); assert.equal(r.code, 502); assert.equal(r.body.error, 'ainet');
  modelsStatus = 200; r = await call({ act: 'aiconnect', key: ' ' + KEY + '\n' }); assert.equal(r.code, 200); assert.deepEqual(r.body, { own: true });
  const saved = [...store.entries()].find(([k]) => k.startsWith('ai/')); assert.ok(saved, 'ключ сохранён'); assert.ok(!String(saved[1]).includes(KEY), 'ключ не лежит открытым текстом');
  assert.equal(calls.find(c => c.url.includes('/v1/models')).auth, 'Bearer ' + KEY);
  assert.deepEqual((await call({ act: 'ai' })).body, { own: true });
});

test('со своим ключом пост пишет Claude Sonnet: главный текст с размышлением, служебные без', async () => {
  calls = []; claudeAnswer = () => ({ stop_reason: 'end_turn', text: '```json\n' + JSON.stringify(POST) + '\n```' });
  const r = await call({ mode: 'post', topic: 'сладкое вечером' });
  assert.equal(r.code, 200, JSON.stringify(r.body)); assert.equal(r.body.by, 'claude'); assert.ok(r.body.ideas[0].post.includes('белка'));
  assert.equal(ds().length, 0, 'DeepSeek не нужен'); assert.ok(ant().length >= 1);
  assert.ok(ant().every(c => c.auth === 'Bearer ' + KEY && c.body.model === 'claude-sonnet-5-5' && c.body.fallbacks === 'default' && /server-side-fallback-2026-07-01/.test(c.beta)));
  assert.ok(ant().every(c => c.body.temperature === undefined && c.body.response_format === undefined));
  const main = ant()[0].body; assert.equal(main.thinking.type, 'adaptive'); assert.equal(main.output_config.effort, 'medium'); assert.ok(/Telegram/.test(main.system));
  assert.equal(main.messages.length, 1); assert.equal(main.messages[0].role, 'user');
  const light = ant().slice(1); assert.ok(light.every(c => c.body.thinking.type === 'between_tools' && c.body.output_config.effort === 'low'));
});

test('кончились деньги у Anthropic: пост пишет DeepSeek, Claude больше не дёргаем, приложение узнаёт причину', async () => {
  calls = []; claudeAnswer = () => ({ status: 402 });
  const r = await call({ mode: 'post', topic: 'сладкое вечером' });
  assert.equal(r.code, 200, JSON.stringify(r.body)); assert.equal(r.body.by, 'deepseek'); assert.equal(r.body.fell, 'aibill');
  assert.equal(ant().length, 1, 'после отказа в этом запросе Claude не зовём'); assert.ok(ds().length);
});

test('отказ Claude по фильтрам: DeepSeek, причина airefuse', async () => {
  calls = []; claudeAnswer = () => ({ stop_reason: 'refusal', stop_details: { category: 'general_harms' } });
  const r = await call({ mode: 'post', topic: 'сладкое вечером' });
  assert.equal(r.body.by, 'deepseek'); assert.equal(r.body.fell, 'airefuse');
});

test('отключение: ключ удалён, снова DeepSeek', async () => {
  calls = []; claudeAnswer = () => ({ stop_reason: 'end_turn', text: JSON.stringify(POST) });
  assert.deepEqual((await call({ act: 'aidisconnect' })).body, { own: false });
  assert.ok(![...store.keys()].some(k => k.startsWith('ai/')));
  const r = await call({ mode: 'post', topic: 'сладкое вечером' }); assert.equal(r.body.by, 'deepseek'); assert.equal(ant().length, 0);
});
