// Мастерконт внутри Telegram: черновик из бота, подключённый канал, загрузка ролика и публикация в канал.
// Каждый запрос несёт данные запуска из Telegram (init): так сервер знает, что приложение открыл владелец из своего бота.
import { handleUpload } from '@vercel/blob/client';
import { tg, checkInit, readJSON, readFile, remove, postLink, ORIGIN, CHANNEL } from './_tg.js';

const MAX = 50 * 1024 * 1024, CLIP = /^clips\/[\w.-]{1,80}$/;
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
          if (!CLIP.test(pathname)) throw new Error('path');
          return { allowedContentTypes: ['video/mp4'], maximumSizeInBytes: MAX, addRandomSuffix: true, ttlDays: 1 }; // не опубликованный ролик удалится сам через сутки
        },
      }));
    } catch (e) { return no(e.message === 'auth' ? 401 : 400, e.message === 'auth' ? 'auth' : 'upload'); }
  }

  if (!checkInit(b.init)) return no(401, 'auth');
  if (b.act === 'state') { const ch = await readJSON(CHANNEL); return res.status(200).json({ channel: ch ? { title: ch.title } : null }); }
  if (b.act === 'draft') {
    if (!/^[\w-]{8,20}$/.test(String(b.d || ''))) return no(400, 'draft');
    return res.status(200).json({ idea: (await readJSON(`drafts/${b.d}.json`))?.idea || null });
  }
  if (b.act !== 'publish') return no(400, 'act');

  const path = String(b.pathname || ''), caption = String(b.caption ?? '').trim();
  if (!CLIP.test(path)) return no(400, 'path');
  // Сначала публикуем и удаляем ролик из хранилища, и только потом отвечаем:
  // после ответа Vercel останавливает функцию, и удаление не успело бы пройти.
  const out = await publish(b, path, caption);
  await remove(out.url || path);
  return res.status(out.c).json(out.body);
}

async function publish(b, path, caption) {
  const no = (c, error, url) => ({ c, body: { error }, url });
  let f;
  try {
    if (caption.length > 1024) return no(400, 'caption');
    const ch = await readJSON(CHANNEL); if (!ch) return no(409, 'channel');
    f = await readFile(path); if (!f) return no(404, 'file');
    if (f.buf.length > MAX) return no(413, 'big', f.url);
    const fd = new FormData();
    fd.set('chat_id', String(ch.id)); fd.set('video', new Blob([f.buf], { type: 'video/mp4' }), 'reels.mp4');
    if (caption) fd.set('caption', caption);
    fd.set('supports_streaming', 'true'); fd.set('width', '1080'); fd.set('height', '1920');
    if (+b.sec > 0) fd.set('duration', String(Math.round(+b.sec)));
    const m = await tg('sendVideo', fd, { form: true, timeout: 55000 });
    return { c: 200, body: { ok: true, link: postLink(ch, m.message_id), title: ch.title }, url: f.url };
  } catch (e) { console.error('publish', e.name, e.code, e.message); return no(502, why(e), f?.url); }
}
