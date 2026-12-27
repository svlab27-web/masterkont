// Общая часть бота и публикации: запросы к Telegram, проверка, что приложение открыто из бота владельцем, и хранилище.
// Переменные окружения: BOT_TOKEN (ключ бота), BOT_SECRET (секретное слово для адреса бота),
// MK_TG_USERS (номера владельцев в Telegram через запятую), BLOB_READ_WRITE_TOKEN (хранилище, Vercel ставит сам).
import crypto from 'node:crypto';

export const ORIGIN = 'https://svlab27-web.github.io', PAGES = `${ORIGIN}/masterkont/`;
export const owners = () => (process.env.MK_TG_USERS || '').split(',').map(s => s.trim()).filter(Boolean);
export const isOwner = id => owners().includes(String(id));
export const esc = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

// Запрос к Telegram. Ошибка несёт описание Telegram (description) и код (code).
export async function tg(method, body, { form = false, timeout = 20000 } = {}) {
  const base = process.env.TG_API || 'https://api.telegram.org';
  const r = await fetch(`${base}/bot${process.env.BOT_TOKEN}/${method}`, form ? { method: 'POST', body, signal: AbortSignal.timeout(timeout) } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
  const d = await r.json().catch(() => ({ ok: false, description: `http ${r.status}`, error_code: r.status }));
  if (!d.ok) throw Object.assign(new Error(d.description || 'telegram'), { code: d.error_code });
  return d.result;
}

// Данные запуска мини-приложения (Telegram.WebApp.initData): подпись ключом бота и свежесть.
// Возвращает пользователя Telegram или null; есть ли он в списке владельцев, здесь не проверяется.
export function initUser(initData, maxAge = 86400) {
  const token = process.env.BOT_TOKEN; if (!token || typeof initData !== 'string' || !initData) return null;
  const p = new URLSearchParams(initData), hash = p.get('hash'); if (!hash) return null;
  p.delete('hash');
  const check = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('\n');
  const key = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  const calc = Buffer.from(crypto.createHmac('sha256', key).update(check).digest('hex')), got = Buffer.from(hash);
  if (calc.length !== got.length || !crypto.timingSafeEqual(calc, got)) return null;
  if (!(Date.now() / 1000 - Number(p.get('auth_date')) < maxAge)) return null;
  let user = null; try { user = JSON.parse(p.get('user')); } catch {}
  return user?.id ? user : null;
}
// То же, но только для владельцев из MK_TG_USERS.
export const checkInit = (initData, maxAge) => { const u = initUser(initData, maxAge); return u && isOwner(u.id) ? u : null; };
// Почему не пустили: Telegram подтвердил человека, но его номера нет в MK_TG_USERS ('access'), или нет ни данных Telegram, ни верного кода ('code').
export const whyNot = (req, body) => initUser(req.headers['x-mk-init'] || body?.init) ? 'access' : 'code';

// Кто пришёл в приложение: внутри Telegram по данным запуска, вне Telegram по коду доступа (тогда это первый владелец).
// Возвращает номер человека в Telegram строкой или null.
export function who(req, body) {
  const u = checkInit(req.headers['x-mk-init'] || body?.init); if (u) return String(u.id);
  const { MK_CODE } = process.env;
  return MK_CODE && req.headers['x-mk-code'] === encodeURIComponent(MK_CODE) ? owners()[0] || null : null;
}
export const stylePath = id => `styles/${id}.json`; // языковой стиль человека, хранится закрыто
export const whoPath = id => `profiles/${id}.json`; // карточка «Кто ты»: кто человек, с кем и как работает, хранится закрыто
export const casesPath = id => `cases/${id}.json`; // «Мои кейсы»: случаи из практики, хранятся закрыто

// Хранилище Vercel Blob, закрытое. Для проверок без сети можно подставить своё через globalThis.__mkBlob.
const blob = () => globalThis.__mkBlob || import('@vercel/blob');
export async function readJSON(path) {
  try { const r = await (await blob()).get(path, { access: 'private', useCache: false }); return r?.stream ? JSON.parse(await new Response(r.stream).text()) : null; }
  catch (e) { if (!/not.?found/i.test(e.message)) console.error('blob read', e.name, e.message); return null; }
}
export const writeJSON = async (path, data, ttlDays) => (await blob()).put(path, JSON.stringify(data), { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true, ...(ttlDays ? { ttlDays } : {}) });
export async function readFile(path) { const r = await (await blob()).get(path, { access: 'private', useCache: false }); return r?.stream ? { buf: Buffer.from(await new Response(r.stream).arrayBuffer()), type: r.blob.contentType, url: r.blob.url } : null; }
// Удалять закрытый файл нужно по полному адресу: по одному имени хранилище его не находит и молча ничего не удаляет.
export async function remove(pathOrUrl) {
  try {
    const B = await blob(); let url = pathOrUrl;
    if (!/^https:\/\//.test(url)) { const r = await B.get(url, { access: 'private', useCache: false }); if (!r) return; await r.stream?.cancel?.().catch?.(() => {}); url = r.blob.url; }
    await B.del(url);
  } catch (e) { console.error('blob del', e.name, e.message); }
}

// Канал, куда бот публикует: {id, title, username}. Запоминается, когда владелец делает бота администратором.
export const chanPath = id => `channels/${id}.json`; // у каждого человека свой канал
// Кто из людей публикует в этот канал: нужно, когда бота убрали из канала. Людей немного, поэтому просто перебираем.
export async function channelUsers(chatId) {
  const B = await blob(), out = [];
  for (const x of (await B.list({ prefix: 'channels/' })).blobs) { const c = await readJSON(x.pathname); if (c?.id === chatId) out.push(x.pathname.slice(9, -5)); }
  return out;
}
// Настройки человека: {daily, niche, seen}. daily: присылать ли утром идеи на сегодня, niche: о чём блог, seen: недавние темы.
export const prefsPath = id => `prefs/${id}.json`;
// Черновик для приложения: идея хранится неделю, кнопка с адресом draftUrl открывает её в Мастерконте.
export async function saveDraft(data) {
  const id = crypto.randomBytes(9).toString('base64url');
  await writeJSON(`drafts/${id}.json`, { ...data, at: new Date().toISOString() }, 7);
  return id;
}
export const draftUrl = id => `${PAGES}?d=${id}`;
export const postLink = (ch, mid) => ch.username ? `https://t.me/${ch.username}/${mid}` : `https://t.me/c/${String(ch.id).replace(/^-100/, '')}/${mid}`;
