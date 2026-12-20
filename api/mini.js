// Мастерконт внутри Telegram: черновик из бота, подключённый канал, загрузка ролика и публикация в канал,
// а ещё ролик и слайды карусели «мне в чат»: внутри Telegram кнопки «Сохранить» не работают, из чата файл сохраняется.
// Текст поста в канал или себе, утренние идеи на сегодня (включить, выключить, о чём блог).
// Каждый запрос несёт данные запуска из Telegram (init): так сервер знает, что приложение открыл владелец из своего бота.
import { handleUpload } from '@vercel/blob/client';
import { tg, checkInit, readJSON, writeJSON, readFile, remove, postLink, ORIGIN, chanPath, prefsPath } from './_tg.js';

const MB = 1024 * 1024, MAX = 50 * MB, PMAX = 10 * MB; // Telegram: видео от бота до 50 МБ, фото до 10 МБ
const VIDEO = /^clips\/[\w-]{1,70}\.mp4$/, PHOTO = /^clips\/[\w-]{1,70}\.jpg$/;
const why = e => {
  const d = String(e.message || '').toLowerCase();
  if (e.name === 'TimeoutError') return 'timeout';
  if (e.code === 413 || /too large|too big/.test(d)) return 'big';
  if (/caption/.test(d)) return 'caption';
  if (e.code === 403 || /rights|administrator|not a member|chat not found|kicked|forbidden/.test(d)) return 'rights';
  return 'tg';
};

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', ORIGIN); res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'content-type'); res.setHeader('Access-Control-Allow-Methods', 'POST');
  const no = (c, error) => res.status(c).json({ error });
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return no(405, 'method');
  if (!process.env.BOT_TOKEN || !process.env.BLOB_READ_WRITE_TOKEN) return no(503, 'setup');
  const b = req.body && typeof req.body === 'object' ? req.body : {};

  // Разрешение на загрузку ролика прямо из телефона в закрытое хранилище (так просит библиотека Vercel Blob).
  if (typeof b.type === 'string' && b.type.startsWith('blob.')) {
    try {
      return res.status(200).json(await handleUpload({
        body: b, request: req,
        onBeforeGenerateToken: async (pathname, init) => {
          if (!checkInit(init)) throw new Error('auth');
          const photo = PHOTO.test(pathname); if (!photo && !VIDEO.test(pathname)) throw new Error('path');
          // не отправленный файл удалится сам через сутки
          return { allowedContentTypes: [photo ? 'image/jpeg' : 'video/mp4'], maximumSizeInBytes: photo ? PMAX : MAX, addRandomSuffix: true, ttlDays: 1 };
        },
      }));
    } catch (e) { return no(e.message === 'auth' ? 401 : 400, e.message === 'auth' ? 'auth' : 'upload'); }
  }

  const user = checkInit(b.init); if (!user) return no(401, 'auth');
  // Журнал загрузки с телефона (отладка 20.12): только шаг, тип и размер файлов, без имён и содержимого.
  if (b.act === 'log') { console.log('client', user.id, String(b.v || '').slice(0, 12), String(b.at || ''), String(b.ev || '').slice(0, 20), JSON.stringify(b.data || {}).slice(0, 700)); return res.status(200).json({ ok: true }); }
  if (b.act === 'state') {
    const [ch, p] = await Promise.all([readJSON(chanPath(user.id)), readJSON(prefsPath(user.id))]);
    return res.status(200).json({ channel: ch ? { title: ch.title } : null, daily: p ? { on: !!p.daily, niche: p.niche || '' } : null });
  }
  // Идеи на сегодня: включить или выключить утреннее сообщение с идеями и запомнить, о чём блог.
  if (b.act === 'daily') {
    const old = (await readJSON(prefsPath(user.id))) || {}, on = b.on === true;
    const niche = b.niche === undefined ? old.niche || '' : String(b.niche ?? '').replace(/\s+/g, ' ').trim();
    if (niche.length > 200) return no(400, 'long');
    if (on && !niche) return no(400, 'empty');
    try { await writeJSON(prefsPath(user.id), { ...old, daily: on, niche }); } catch (e) { console.error('prefs', e.name, e.message); return no(502, 'store'); }
    return res.status(200).json({ daily: { on, niche } });
  }
  // Готовый текст (пост) отдельным сообщением: в канал или себе в чат.
  if (b.act === 'text') { const out = await sendText(b, user); return res.status(out.c).json(out.body); }
  if (b.act === 'draft') {
    if (!/^[\w-]{8,20}$/.test(String(b.d || ''))) return no(400, 'draft');
    return res.status(200).json({ idea: (await readJSON(`drafts/${b.d}.json`))?.idea || null });
  }
  // Сначала отправляем и удаляем файлы из хранилища, и только потом отвечаем:
  // после ответа Vercel останавливает функцию, и удаление не успело бы пройти.
  if (b.act === 'publish') {
    const path = String(b.pathname || ''), caption = String(b.caption ?? '').trim();
    if (!VIDEO.test(path)) return no(400, 'path');
    const out = await publish(b, path, caption, user);
    await remove(out.url || path);
    return res.status(out.c).json(out.body);
  }
  if (b.act === 'slides') {
    const paths = Array.isArray(b.paths) ? b.paths.map(String) : [];
    if (!paths.length || paths.length > 10 || !paths.every(p => PHOTO.test(p))) return no(400, 'path');
    const out = await slides(paths, b, user);
    await Promise.all(paths.map(p => remove(out.got[p]?.url || p)));
    return res.status(out.c).json(out.body);
  }
  return no(400, 'act');
}

// Текст подписи отдельным сообщением после файла: его удобно скопировать в Instagram и TikTok. Сбой здесь не отменяет отправку файла.
async function note(chat, text) {
  text = String(text ?? '').trim().slice(0, 4000); if (!text) return;
  try { await tg('sendMessage', { chat_id: chat, text }); } catch (e) { console.error('note', e.message); }
}

// b.to === 'me': текст приходит в личный чат с ботом, иначе публикуется в подключённый канал. Простым текстом, без разметки.
async function sendText(b, user) {
  const no = (c, error) => ({ c, body: { error } }), text = String(b.text ?? '').trim();
  if (!text) return no(400, 'empty');
  if (text.length > 4096) return no(400, 'long'); // больше одно сообщение Telegram не берёт
  try {
    const me = b.to === 'me', ch = me ? { id: user.id } : await readJSON(chanPath(user.id)); if (!ch) return no(409, 'channel');
    const m = await tg('sendMessage', { chat_id: ch.id, text });
    return { c: 200, body: me ? { ok: true } : { ok: true, link: postLink(ch, m.message_id), title: ch.title } };
  } catch (e) { console.error('text', e.name, e.code, e.message); return no(502, why(e)); }
}

// b.to === 'me': ролик приходит в личный чат с ботом, иначе публикуется в подключённый канал.
async function publish(b, path, caption, user) {
  const no = (c, error, url) => ({ c, body: { error }, url });
  let f;
  try {
    if (caption.length > 1024) return no(400, 'caption');
    const me = b.to === 'me', ch = me ? { id: user.id } : await readJSON(chanPath(user.id)); if (!ch) return no(409, 'channel');
    f = await readFile(path); if (!f) return no(404, 'file');
    if (f.buf.length > MAX) return no(413, 'big', f.url);
    const fd = new FormData();
    fd.set('chat_id', String(ch.id)); fd.set('video', new Blob([f.buf], { type: 'video/mp4' }), 'reels.mp4');
    if (caption) fd.set('caption', caption);
    fd.set('supports_streaming', 'true'); fd.set('width', '1080'); fd.set('height', '1920');
    if (+b.sec > 0) fd.set('duration', String(Math.round(+b.sec)));
    const m = await tg('sendVideo', fd, { form: true, timeout: 55000 });
    if (me) { await note(user.id, b.text); return { c: 200, body: { ok: true }, url: f.url }; }
    return { c: 200, body: { ok: true, link: postLink(ch, m.message_id), title: ch.title }, url: f.url };
  } catch (e) { console.error('publish', e.name, e.code, e.message); return no(502, why(e), f?.url); }
}

// Слайды карусели альбомом (до 10 штук): b.to === 'channel' в канал с подписью под альбомом,
// иначе в личный чат, а подпись отдельным сообщением, чтобы её было удобно скопировать.
async function slides(paths, b, user) {
  const got = {}, fail = (c, error) => ({ c, body: { error }, got });
  try {
    const toCh = b.to === 'channel', ch = toCh ? await readJSON(chanPath(user.id)) : { id: user.id }; if (!ch) return fail(409, 'channel');
    const caption = toCh ? String(b.caption ?? '').trim() : ''; if (caption.length > 1024) return fail(400, 'caption');
    for (const p of paths) { const f = await readFile(p); if (!f) return fail(404, 'file'); got[p] = f; if (f.buf.length > PMAX) return fail(413, 'big'); }
    const fd = new FormData(), img = (p, i) => [new Blob([got[p].buf], { type: 'image/jpeg' }), `slide-${i + 1}.jpg`];
    fd.set('chat_id', String(ch.id));
    let m;
    if (paths.length === 1) { fd.set('photo', ...img(paths[0], 0)); if (caption) fd.set('caption', caption); m = await tg('sendPhoto', fd, { form: true, timeout: 55000 }); }
    else {
      fd.set('media', JSON.stringify(paths.map((_, i) => ({ type: 'photo', media: `attach://s${i}`, ...(i === 0 && caption ? { caption } : {}) }))));
      paths.forEach((p, i) => fd.set(`s${i}`, ...img(p, i)));
      m = await tg('sendMediaGroup', fd, { form: true, timeout: 55000 });
    }
    if (toCh) return { c: 200, body: { ok: true, link: postLink(ch, (Array.isArray(m) ? m[0] : m)?.message_id), title: ch.title }, got };
    await note(user.id, b.text);
    return { c: 200, body: { ok: true }, got };
  } catch (e) { console.error('slides', e.name, e.code, e.message); return fail(502, why(e)); }
}
