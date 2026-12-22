// Запуск: npm test. Без сети и без настоящих ключей.
// Проверка автопостинга Мастерконта без сети: заглушки хранилища, Telegram и Postproxy.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const imp = p => import(new URL('../' + p, import.meta.url).href);

process.env.BOT_TOKEN = '123:TEST';
process.env.BLOB_READ_WRITE_TOKEN = 'x';
process.env.MK_TG_USERS = '111,222';
process.env.POSTPROXY_KEY = 'pp_test';
process.env.POSTPROXY_GROUP_ID = 'grp1';
process.env.POSTPROXY_WEBHOOK_SECRET = 'whsec';

// хранилище в памяти
const store = new Map(), deleted = [];
globalThis.__mkBlob = {
  get: async p => store.has(p) ? { stream: new Response(store.get(p).data).body, blob: { url: 'https://blob/' + p, contentType: store.get(p).type } } : null,
  put: async (p, data, o) => { store.set(p, { data, type: o.contentType }); return { pathname: p }; },
  del: async url => { deleted.push(url); store.delete(url.replace('https://blob/', '')); },
  list: async () => ({ blobs: [] }),
};

// сеть: Postproxy и Telegram
const calls = []; let ppFail = null;
globalThis.fetch = async (url, o = {}) => {
  url = String(url); calls.push({ url, o });
  if (url.includes('api.telegram.org')) return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }));
  if (url.includes('/api/profiles?')) return new Response(JSON.stringify({ data: [
    { platform: 'instagram', status: 'active', username: 'sveta' }, { platform: 'tiktok', status: 'active', username: 'svetatt' },
    { platform: 'threads', status: 'active', username: 'sveta' }, { platform: 'facebook', status: 'active', username: 'x' } ] }));
  if (url.endsWith('/api/posts') && o.method === 'POST') {
    const nets = o.body.getAll('profiles[]');
    if (ppFail && nets.includes(ppFail)) return new Response(JSON.stringify({ errors: ['Caption too long'] }), { status: 422 });
    return new Response(JSON.stringify({ id: 'post_' + nets.join('_'), status: 'processed', platforms: nets.map(p => ({ platform: p, status: 'processing' })) }), { status: 201 });
  }
  const m = url.match(/\/api\/posts\/([\w-]+)$/);
  if (m) return new Response(JSON.stringify({ id: m[1], platforms: m[1].replace('post_', '').split('_').map(p => ({ platform: p, status: 'published', permalink: `https://${p}.example/p/1` })) }));
  return new Response('{}', { status: 404 });
};

function initFor(id) {
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id }) });
  const check = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
  const key = crypto.createHmac('sha256', 'WebAppData').update(process.env.BOT_TOKEN).digest();
  p.set('hash', crypto.createHmac('sha256', key).update(check).digest('hex')); return p.toString();
}
const resMock = () => { const r = { code: 0, body: null, headers: {} }; r.setHeader = (k, v) => { r.headers[k] = v; }; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; r.end = () => r; return r; };
const call = async (h, body) => { const res = resMock(); await h({ method: 'POST', body, headers: {} }, res); return res; };

const { default: mini } = await imp('api/mini.js');
const { default: hook } = await imp('api/social.js');
const { checkSig } = await imp('api/_pp.js');
const own = initFor(111), other = initFor(222);
const putFile = (p, n = 1000, type = 'video/mp4') => store.set(p, { data: Buffer.alloc(n, 1), type });

test('state: соцсети первого владельца, только наши три площадки', async () => {
  const r = await call(mini, { act: 'state', init: own });
  assert.equal(r.code, 200);
  assert.deepEqual(r.body.socials, { nets: { instagram: '@sveta', tiktok: '@svetatt', threads: '@sveta' } });
});

test('state: у второго владельца автопостинг не подключён', async () => {
  const r = await call(mini, { act: 'state', init: other });
  assert.equal(r.body.socials, null);
});

test('ролик в три площадки: два поста, правильные поля, файл удалён, записи сохранены', async () => {
  calls.length = 0; putFile('clips/reels-a1.mp4');
  const r = await call(mini, { act: 'social', init: own, pathname: 'clips/reels-a1.mp4', nets: ['instagram', 'tiktok', 'threads'], caption: 'Длинная подпись', thcap: 'Короткая', sec: 30 });
  assert.equal(r.code, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.posts.map(p => p.nets), [['instagram', 'tiktok'], ['threads']]);
  const posts = calls.filter(c => c.url.endsWith('/api/posts'));
  assert.equal(posts.length, 2);
  const a = posts.find(c => c.o.body.getAll('profiles[]').includes('instagram')).o.body, t = posts.find(c => c.o.body.getAll('profiles[]').includes('threads')).o.body;
  assert.equal(a.get('post[body]'), 'Длинная подпись'); assert.equal(t.get('post[body]'), 'Короткая');
  assert.equal(a.get('profile_group_id'), 'grp1');
  assert.equal(a.get('platforms[instagram][format]'), 'reel');
  assert.equal(a.get('platforms[tiktok][privacy_status]'), 'PUBLIC_TO_EVERYONE');
  assert.equal(a.get('platforms[tiktok][disable_comment]'), 'false');
  assert.equal(a.getAll('media[]').length, 1); assert.equal(a.get('media[]').type, 'video/mp4');
  assert.equal(t.get('platforms[instagram][format]'), null);
  assert.match(posts[0].o.headers.authorization, /^Bearer pp_test$/);
  assert.ok(deleted.includes('https://blob/clips/reels-a1.mp4'));
  assert.ok(store.has('socialposts/post_instagram_tiktok.json'));
});

test('карусель: формат post и image, все слайды приложены', async () => {
  calls.length = 0; const ps = ['clips/slide-1-x.jpg', 'clips/slide-2-y.jpg', 'clips/slide-3-z.jpg']; ps.forEach(p => putFile(p, 500, 'image/jpeg'));
  const r = await call(mini, { act: 'social', init: own, paths: ps, nets: ['instagram', 'tiktok'], caption: 'Карусель' });
  assert.equal(r.code, 200, JSON.stringify(r.body));
  const f = calls.find(c => c.url.endsWith('/api/posts')).o.body;
  assert.equal(f.get('platforms[instagram][format]'), 'post'); assert.equal(f.get('platforms[tiktok][format]'), 'image');
  assert.equal(f.getAll('media[]').length, 3);
  assert.equal(calls.filter(c => c.url.endsWith('/api/posts')).length, 1);
});

test('WebM: только TikTok, с Instagram отказ, файл всё равно удаляется', async () => {
  putFile('clips/reels-w.webm', 1000, 'video/webm'); deleted.length = 0;
  const bad = await call(mini, { act: 'social', init: own, pathname: 'clips/reels-w.webm', nets: ['instagram', 'tiktok'], caption: 'x' });
  assert.equal(bad.code, 400); assert.equal(bad.body.error, 'webm');
  assert.ok(deleted.includes('https://blob/clips/reels-w.webm'));
  putFile('clips/reels-w2.webm', 1000, 'video/webm'); calls.length = 0;
  const ok = await call(mini, { act: 'social', init: own, pathname: 'clips/reels-w2.webm', nets: ['tiktok'], caption: 'x' });
  assert.equal(ok.code, 200, JSON.stringify(ok.body));
  assert.equal(calls.find(c => c.url.endsWith('/api/posts')).o.body.get('media[]').type, 'video/webm');
});

test('проверки: подпись Threads > 500, нет площадок, чужой человек, неверный путь', async () => {
  putFile('clips/reels-b.mp4');
  assert.equal((await call(mini, { act: 'social', init: own, pathname: 'clips/reels-b.mp4', nets: ['threads'], thcap: 'я'.repeat(501) })).body.error, 'thcap');
  putFile('clips/reels-b.mp4');
  assert.equal((await call(mini, { act: 'social', init: own, pathname: 'clips/reels-b.mp4', nets: ['facebook'] })).body.error, 'nets');
  putFile('clips/reels-b.mp4');
  assert.equal((await call(mini, { act: 'social', init: other, pathname: 'clips/reels-b.mp4', nets: ['tiktok'] })).code, 409);
  assert.equal((await call(mini, { act: 'social', init: own, pathname: '../secret.mp4', nets: ['tiktok'] })).body.error, 'path');
  assert.equal((await call(mini, { act: 'social', init: 'bad', pathname: 'clips/reels-b.mp4', nets: ['tiktok'] })).code, 401);
});

test('один пост отклонён Postproxy: второй проходит, ошибка с причиной', async () => {
  ppFail = 'threads'; putFile('clips/reels-c.mp4');
  const r = await call(mini, { act: 'social', init: own, pathname: 'clips/reels-c.mp4', nets: ['instagram', 'threads'], caption: 'a', thcap: 'b' });
  ppFail = null;
  assert.equal(r.code, 200); assert.equal(r.body.posts.length, 1);
  assert.deepEqual(r.body.failed, [{ nets: ['threads'], error: 'reject', detail: 'Caption too long' }]);
});

test('socialstate: свой пост — статусы и ссылки, чужой — 404', async () => {
  const r = await call(mini, { act: 'socialstate', init: own, ids: ['post_instagram_tiktok'] });
  assert.equal(r.code, 200);
  assert.deepEqual(r.body.posts[0].platforms.map(p => [p.platform, p.status, p.link]), [['instagram', 'published', 'https://instagram.example/p/1'], ['tiktok', 'published', 'https://tiktok.example/p/1']]);
  assert.equal((await call(mini, { act: 'socialstate', init: other, ids: ['post_instagram_tiktok'] })).code, 404);
});

const sign = (raw, t = Math.floor(Date.now() / 1000), secret = 'whsec') => `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;
const hookCall = async (raw, sig) => {
  const req = { method: 'POST', headers: { 'x-postproxy-signature': sig }, async *[Symbol.asyncIterator]() { yield Buffer.from(raw); } };
  const res = resMock(); await hook(req, res); return res;
};

test('уведомление: подпись верна — бот пишет со ссылкой, повтор не пишет', async () => {
  const raw = JSON.stringify({ id: 'whevt_1', type: 'platform_post.published', data: { object: { id: 'pp_1', post_id: 'post_instagram_tiktok', platform: 'instagram', status: 'published' } } });
  calls.length = 0;
  assert.equal((await hookCall(raw, sign(raw))).code, 200);
  const msgs = calls.filter(c => c.url.includes('sendMessage'));
  assert.equal(msgs.length, 1);
  const m = JSON.parse(msgs[0].o.body); assert.equal(m.chat_id, 111); assert.equal(m.text, 'Instagram: опубликовано.\nhttps://instagram.example/p/1');
  calls.length = 0; await hookCall(raw, sign(raw));
  assert.equal(calls.filter(c => c.url.includes('sendMessage')).length, 0);
});

test('уведомление об ошибке: причина от площадки', async () => {
  const raw = JSON.stringify({ type: 'platform_post.failed', data: { object: { id: 'pp_2', post_id: 'post_instagram_tiktok', platform: 'tiktok', status: 'failed', error: 'Video too short' } } });
  calls.length = 0; await hookCall(raw, sign(raw));
  assert.equal(JSON.parse(calls.find(c => c.url.includes('sendMessage')).o.body).text, 'TikTok: не опубликовано.\nПричина от площадки: Video too short');
});

test('уведомление: чужая подпись, старое время, мусор — 401', async () => {
  const raw = JSON.stringify({ type: 'platform_post.published', data: { object: { post_id: 'post_instagram_tiktok', platform: 'tiktok' } } });
  assert.equal((await hookCall(raw, sign(raw, undefined, 'wrong'))).code, 401);
  assert.equal((await hookCall(raw, sign(raw, Math.floor(Date.now() / 1000) - 3600))).code, 401);
  assert.equal((await hookCall(raw, 'garbage')).code, 401);
  assert.equal(checkSig(Buffer.from('x'), 't=1,v1=ab'), false);
});
test('нет доступа: Telegram подтвердил человека, но его номера нет в списке, сервер отвечает access, а не auth или code (22.12)', async () => {
  const { whyNot, checkInit, initUser } = await imp('api/_tg.js');
  const stranger = initFor(333);
  assert.equal(initUser(stranger)?.id, 333); assert.equal(checkInit(stranger), null); assert.equal(checkInit(own)?.id, 111);
  assert.equal(whyNot({ headers: { 'x-mk-init': stranger } }), 'access');
  assert.equal(whyNot({ headers: {} }, { init: stranger }), 'access');
  assert.equal(whyNot({ headers: { 'x-mk-init': stranger.replace(/hash=\w+/, 'hash=00') } }), 'code', 'подделанная подпись: просто нет входа');
  let r = await call(mini, { act: 'state', init: stranger }); assert.equal(r.code, 403); assert.equal(r.body.error, 'access');
  r = await call(mini, { act: 'state', init: 'user=1&hash=x' }); assert.equal(r.code, 401); assert.equal(r.body.error, 'auth');
  Object.assign(process.env, { AI_KEY: 'k', MK_CODE: 'код' });
  const { default: ideas } = await imp('api/ideas.js');
  const ask = async headers => { const res = resMock(); await ideas({ method: 'POST', headers, body: { mode: 'ideas', niche: 'сон' } }, res); return res; };
  r = await ask({ 'x-mk-init': stranger }); assert.equal(r.code, 401); assert.equal(r.body.error, 'access');
  r = await ask({}); assert.equal(r.body.error, 'code');
  delete process.env.AI_KEY; delete process.env.MK_CODE;
});
