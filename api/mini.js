// Мастерконт внутри Telegram: черновик из бота, подключённый канал, загрузка ролика и публикация в канал,
// а ещё ролик и слайды карусели «мне в чат»: внутри Telegram кнопки «Сохранить» не работают, из чата файл сохраняется.
// Текст поста в канал или себе, утренние идеи на сегодня (включить, выключить, о чём блог).
// Каждый запрос несёт данные запуска из Telegram (init): так сервер знает, что приложение открыл владелец из своего бота.
// Ещё здесь автопостинг в Instagram, TikTok и Threads через Postproxy (act 'social' и 'socialstate', см. _pp.js).
import { handleUpload } from '@vercel/blob/client';
import { tg, checkInit, initUser, readJSON, writeJSON, readFile, remove, postLink, ORIGIN, chanPath, prefsPath, whoPath } from './_tg.js';
import { pp, groupOf, profilesOf, postState, ppPostPath, NETS } from './_pp.js';
import { tgHtml, tgPlain, tgMarked } from '../tgfmt.js';
import { saveHist, postOf } from './_hist.js';

const MB = 1024 * 1024, MAX = 50 * MB, PMAX = 10 * MB; // Telegram: видео от бота до 50 МБ, фото до 10 МБ
const VIDEO = /^clips\/[\w-]{1,70}\.mp4$/, PHOTO = /^clips\/[\w-]{1,70}\.jpg$/;
const WEBM = /^clips\/[\w-]{1,70}\.webm$/; // WebM берёт только TikTok, в Telegram и Instagram он не уходит
// Текст с разметкой Мастерконта (**жирный**, «>» плашка, [слова](ссылка), см. tgfmt.js) уходит как HTML, без разметки простым текстом.
// Длину Telegram считает по видимому тексту: подпись под файлом до 1024, сообщение до 4096.
const fmt = t => tgMarked(t) ? { text: tgHtml(t), parse_mode: 'HTML' } : { text: t }, vis = t => tgPlain(t).length;
const capOf = t => { const f = fmt(t); return f.parse_mode ? { caption: f.text, parse_mode: 'HTML' } : { caption: f.text }; };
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
          const photo = PHOTO.test(pathname), webm = WEBM.test(pathname); if (!photo && !webm && !VIDEO.test(pathname)) throw new Error('path');
          // не отправленный файл удалится сам через сутки
          return { allowedContentTypes: [photo ? 'image/jpeg' : webm ? 'video/webm' : 'video/mp4'], maximumSizeInBytes: photo ? PMAX : MAX, addRandomSuffix: true, ttlDays: 1 };
        },
      }));
    } catch (e) { return no(e.message === 'auth' ? 401 : 400, e.message === 'auth' ? 'auth' : 'upload'); }
  }

  const user = checkInit(b.init); if (!user) return initUser(b.init) ? no(403, 'access') : no(401, 'auth'); // access: Telegram подтвердил человека, но доступа ему не дали
  // Журнал загрузки с телефона (отладка 20.12): только шаг, тип и размер файлов, без имён и содержимого.
  if (b.act === 'log') { console.log('client', user.id, String(b.v || '').slice(0, 12), String(b.at || ''), String(b.ev || '').slice(0, 20), JSON.stringify(b.data || {}).slice(0, 700)); return res.status(200).json({ ok: true }); }
  if (b.act === 'state') {
    const [ch, p, socials] = await Promise.all([readJSON(chanPath(user.id)), readJSON(prefsPath(user.id)), socialsOf(user.id)]);
    // цвет канала (его выбирает владелец в оформлении канала): в нём Telegram рисует плашки, в нём и предпросмотр поста
    let color = null; if (ch) try { color = (await tg('getChat', { chat_id: ch.id }, { timeout: 4000 })).accent_color_id ?? null; } catch {}
    return res.status(200).json({ channel: ch ? { title: ch.title, color } : null, daily: p ? { on: !!p.daily, niche: p.niche || '' } : null, socials });
  }
  // Ролик или слайды в Instagram, TikTok и Threads. Как и с каналом: сначала отправляем и удаляем файлы, потом отвечаем.
  if (b.act === 'social') {
    const paths = b.pathname ? [String(b.pathname)] : Array.isArray(b.paths) ? b.paths.map(String) : [];
    const video = paths.length === 1 && (VIDEO.test(paths[0]) || WEBM.test(paths[0]));
    if (!paths.length || paths.length > 10 || !(video || paths.every(p => PHOTO.test(p)))) return no(400, 'path');
    const out = await social(b, paths, video, user);
    await Promise.all(paths.map(p => remove(out.got[p]?.url || p)));
    return res.status(out.c).json(out.body);
  }
  // Что с отправленными постами: опубликовано, ошибка или ещё ждём площадку. Только свои посты.
  if (b.act === 'socialstate') {
    const ids = Array.isArray(b.ids) ? b.ids.map(String).slice(0, 4) : [];
    if (!ids.length) return no(400, 'ids');
    try {
      const mine = await Promise.all(ids.map(async id => String((await readJSON(ppPostPath(id)))?.uid) === String(user.id)));
      if (mine.includes(false)) return no(404, 'post');
      return res.status(200).json({ posts: await Promise.all(ids.map(async id => ({ id, platforms: await postState(id) }))) });
    } catch (e) { console.error('socialstate', e.name, e.code, e.message); return no(502, 'pp'); }
  }
  // Идеи на сегодня: включить или выключить утреннее сообщение с идеями и запомнить, о чём блог.
  if (b.act === 'daily') {
    const old = (await readJSON(prefsPath(user.id))) || {}, on = b.on === true;
    const niche = b.niche === undefined ? old.niche || '' : String(b.niche ?? '').replace(/\s+/g, ' ').trim();
    if (niche.length > 200) return no(400, 'long');
    if (on && !niche && !(await readJSON(whoPath(user.id)))?.ok) return no(400, 'empty'); // или подтверждённая карточка «Кто ты»
    try { await writeJSON(prefsPath(user.id), { ...old, daily: on, niche }); } catch (e) { console.error('prefs', e.name, e.message); return no(502, 'store'); }
    return res.status(200).json({ daily: { on, niche } });
  }
  // Готовый текст (пост) отдельным сообщением: в канал или себе в чат.
  if (b.act === 'text') {
    if (b.photo !== undefined && !PHOTO.test(String(b.photo))) return no(400, 'path');
    const out = await sendText(b, user); if (b.photo) await remove(out.url || String(b.photo));
    if (b.to === 'channel' && out.c === 200) await saveHist(user.id, postOf(b.text)); // вышедший пост тоже помним, чтобы новые его не повторяли
    return res.status(out.c).json(out.body);
  }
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

// b.to === 'me': текст приходит в личный чат с ботом, иначе публикуется в подключённый канал. С оформлением, если оно есть.
// b.photo: обложка поста (путь в хранилище). Короткий текст встаёт подписью под картинкой, длинный (больше 1024) идёт следом.
async function sendText(b, user) {
  const no = (c, error, url) => ({ c, body: { error }, url }), text = String(b.text ?? '').trim();
  if (!text) return no(400, 'empty');
  if (vis(text) > 4096 || text.length > 12000) return no(400, 'long'); // больше одно сообщение Telegram не берёт
  try {
    const me = b.to === 'me', ch = me ? { id: user.id } : await readJSON(chanPath(user.id)); if (!ch) return no(409, 'channel');
    let m;
    if (b.photo) {
      const f = await readFile(String(b.photo)); if (!f) return no(404, 'file');
      if (f.buf.length > PMAX) return no(413, 'big', f.url);
      const fd = new FormData(), long = vis(text) > 1024; fd.set('chat_id', String(ch.id)); fd.set('photo', new Blob([f.buf], { type: 'image/jpeg' }), 'oblozhka.jpg');
      if (!long) for (const [k, v] of Object.entries(capOf(text))) fd.set(k, v);
      m = await tg('sendPhoto', fd, { form: true, timeout: 55000 });
      if (long) await tg('sendMessage', { chat_id: ch.id, ...fmt(text), link_preview_options: { is_disabled: true } });
      return { c: 200, body: me ? { ok: true } : { ok: true, link: postLink(ch, m.message_id), title: ch.title }, url: f.url };
    }
    m = await tg('sendMessage', { chat_id: ch.id, ...fmt(text), link_preview_options: { is_disabled: true } });
    return { c: 200, body: me ? { ok: true } : { ok: true, link: postLink(ch, m.message_id), title: ch.title } };
  } catch (e) { console.error('text', e.name, e.code, e.message); return no(502, why(e)); }
}

// b.to === 'me': ролик приходит в личный чат с ботом, иначе публикуется в подключённый канал.
async function publish(b, path, caption, user) {
  const no = (c, error, url) => ({ c, body: { error }, url });
  let f;
  try {
    if (vis(caption) > 4096 || caption.length > 12000) return no(400, 'caption');
    const me = b.to === 'me', ch = me ? { id: user.id } : await readJSON(chanPath(user.id)); if (!ch) return no(409, 'channel');
    // длинный текст (больше 1024 знаков) не влезает в подпись: ролик без подписи, следом текст отдельным сообщением
    const long = vis(caption) > 1024;
    f = await readFile(path); if (!f) return no(404, 'file');
    if (f.buf.length > MAX) return no(413, 'big', f.url);
    const fd = new FormData();
    fd.set('chat_id', String(ch.id)); fd.set('video', new Blob([f.buf], { type: 'video/mp4' }), 'reels.mp4');
    if (caption && !long) for (const [k, v] of Object.entries(capOf(caption))) fd.set(k, v);
    fd.set('supports_streaming', 'true'); fd.set('width', '1080'); fd.set('height', '1920');
    if (+b.sec > 0) fd.set('duration', String(Math.round(+b.sec)));
    const m = await tg('sendVideo', fd, { form: true, timeout: 55000 });
    if (long) await tg('sendMessage', { chat_id: ch.id, ...fmt(caption), link_preview_options: { is_disabled: true } });
    // текст для озвучки (vo) идёт отдельно от подписи: копировать их нужно в разные места
    if (me) { await note(user.id, b.vo); await note(user.id, b.text); return { c: 200, body: { ok: true }, url: f.url }; }
    return { c: 200, body: { ok: true, link: postLink(ch, m.message_id), title: ch.title }, url: f.url };
  } catch (e) { console.error('publish', e.name, e.code, e.message); return no(502, why(e), f?.url); }
}

// Слайды карусели альбомом (до 10 штук): b.to === 'channel' в канал с подписью под альбомом,
// иначе в личный чат, а подпись отдельным сообщением, чтобы её было удобно скопировать.
async function slides(paths, b, user) {
  const got = {}, fail = (c, error) => ({ c, body: { error }, got });
  try {
    const toCh = b.to === 'channel', ch = toCh ? await readJSON(chanPath(user.id)) : { id: user.id }; if (!ch) return fail(409, 'channel');
    const caption = toCh ? String(b.caption ?? '').trim() : ''; if (vis(caption) > 4096 || caption.length > 12000) return fail(400, 'caption');
    const long = vis(caption) > 1024, cap = caption && !long ? capOf(caption) : null; // длинный текст идёт следом отдельным сообщением
    for (const p of paths) { const f = await readFile(p); if (!f) return fail(404, 'file'); got[p] = f; if (f.buf.length > PMAX) return fail(413, 'big'); }
    const fd = new FormData(), img = (p, i) => [new Blob([got[p].buf], { type: 'image/jpeg' }), `slide-${i + 1}.jpg`];
    fd.set('chat_id', String(ch.id));
    let m;
    if (paths.length === 1) { fd.set('photo', ...img(paths[0], 0)); if (cap) for (const [k, v] of Object.entries(cap)) fd.set(k, v); m = await tg('sendPhoto', fd, { form: true, timeout: 55000 }); }
    else {
      fd.set('media', JSON.stringify(paths.map((_, i) => ({ type: 'photo', media: `attach://s${i}`, ...(i === 0 && cap ? cap : {}) }))));
      paths.forEach((p, i) => fd.set(`s${i}`, ...img(p, i)));
      m = await tg('sendMediaGroup', fd, { form: true, timeout: 55000 });
    }
    if (long) await tg('sendMessage', { chat_id: ch.id, ...fmt(caption), link_preview_options: { is_disabled: true } });
    if (toCh) return { c: 200, body: { ok: true, link: postLink(ch, (Array.isArray(m) ? m[0] : m)?.message_id), title: ch.title }, got };
    await note(user.id, b.text);
    return { c: 200, body: { ok: true }, got };
  } catch (e) { console.error('slides', e.name, e.code, e.message); return fail(502, why(e)); }
}

// Подключён ли автопостинг и какие соцсети в группе: null — не подключён, {nets: {instagram: '@имя'}} или {error}.
async function socialsOf(uid) {
  const group = await groupOf(uid); if (!group) return null;
  try { return { nets: await profilesOf(group) }; } catch (e) { console.error('socials', e.name, e.code, e.message); return { error: e.code === 401 ? 'ppkey' : 'pp' }; }
}

// У поста Postproxy одна подпись на все площадки, а Threads берёт до 500 знаков. Поэтому два поста:
// Instagram и TikTok с полной подписью (b.caption) и Threads отдельно с короткой (b.thcap). Каждый считается за один пост тарифа.
async function social(b, paths, video, user) {
  const got = {}, fail = (c, error, detail) => ({ c, body: { error, ...(detail ? { detail } : {}) }, got });
  const group = await groupOf(user.id); if (!group) return fail(409, 'social');
  const nets = [...new Set(Array.isArray(b.nets) ? b.nets.map(String) : [])].filter(n => NETS.includes(n)); if (!nets.length) return fail(400, 'nets');
  const caption = String(b.caption ?? '').trim(), thcap = String(b.thcap ?? '').trim();
  if (caption.length > 2200) return fail(400, 'caption');
  if (nets.includes('threads') && thcap.length > 500) return fail(400, 'thcap');
  const webm = video && WEBM.test(paths[0]); if (webm && nets.some(n => n !== 'tiktok')) return fail(400, 'webm');
  if (video && +b.sec > 0 && +b.sec < 3) return fail(400, 'short');
  try {
    for (const p of paths) { const f = await readFile(p); if (!f) return fail(404, 'file'); got[p] = f; if (f.buf.length > (video ? MAX : PMAX)) return fail(413, 'big'); }
  } catch (e) { console.error('social read', e.name, e.message); return fail(502, 'store'); }
  const type = video ? (webm ? 'video/webm' : 'video/mp4') : 'image/jpeg';
  const form = (list, body) => {
    const fd = new FormData();
    fd.append('post[body]', body); fd.append('profile_group_id', group);
    list.forEach(n => fd.append('profiles[]', n));
    paths.forEach((p, i) => fd.append('media[]', new Blob([got[p].buf], { type }), video ? `reels.${webm ? 'webm' : 'mp4'}` : `slide-${i + 1}.jpg`));
    if (list.includes('instagram')) fd.append('platforms[instagram][format]', video ? 'reel' : 'post');
    if (list.includes('tiktok')) {
      fd.append('platforms[tiktok][format]', video ? 'video' : 'image');
      fd.append('platforms[tiktok][privacy_status]', 'PUBLIC_TO_EVERYONE');
      fd.append('platforms[tiktok][disable_comment]', 'false'); // у TikTok в Postproxy комментарии по умолчанию выключены
    }
    return fd;
  };
  const main = nets.filter(n => n !== 'threads'), posts = [...(main.length ? [{ nets: main, body: caption }] : []), ...(nets.includes('threads') ? [{ nets: ['threads'], body: thcap }] : [])];
  const rs = await Promise.allSettled(posts.map(x => pp('POST', '/api/posts', form(x.nets, x.body), { timeout: 50000 })));
  const ok = [], failed = [];
  for (const [i, r] of rs.entries()) {
    if (r.status === 'fulfilled' && r.value?.id) {
      ok.push({ id: String(r.value.id), nets: posts[i].nets });
      try { await writeJSON(ppPostPath(r.value.id), { uid: user.id, nets: posts[i].nets, at: new Date().toISOString() }, 7); } catch (e) { console.error('social save', e.message); }
    } else {
      const e = r.reason || {}; console.error('social', posts[i].nets.join('+'), e.name, e.code, e.message);
      failed.push({ nets: posts[i].nets, error: e.name === 'TimeoutError' ? 'timeout' : e.code === 401 ? 'ppkey' : e.code === 422 || e.code === 400 ? 'reject' : 'pp', detail: String(e.message || '').slice(0, 300) });
    }
  }
  if (!ok.length) return fail(502, failed[0]?.error || 'pp', failed[0]?.detail);
  return { c: 200, body: { ok: true, posts: ok, failed }, got };
}
