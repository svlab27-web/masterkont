// Языковой стиль автора: собрать из постов или ответов на вопросы, показать, сохранить, удалить.
// Стиль хранится закрыто в хранилище, у каждого человека свой. Особые правила (поиск причины, научные факты) отсюда не меняются.
// Здесь же карточка «Кто ты» (act: who, whobuild, whosave, whodel): кто человек, с кем и как работает, о чём пишет.
import { buildStyle, cleanStyle, hasStyle, loadStyle, ownerStyle, STYLE_QUESTIONS, buildWho, cleanWho, hasWho, loadWho } from './_ai.js';
import { who, whyNot, writeJSON, remove, stylePath, whoPath, ORIGIN } from './_tg.js';
const HOUR = 15, hits = [];

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', ORIGIN); res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'content-type,x-mk-code,x-mk-init'); res.setHeader('Access-Control-Allow-Methods', 'POST');
  const no = (c, error) => res.status(c).json({ error });
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return no(405, 'method');
  if (!process.env.MK_CODE || !process.env.AI_KEY) return no(503, 'setup');
  const b = req.body && typeof req.body === 'object' ? req.body : {}, uid = who(req, b);
  if (!uid) return no(401, whyNot(req, b));
  const path = stylePath(uid), had = await loadStyle(uid);
  const show = st => (hasStyle(st) ? { ...st } : null);
  // Карточка «Кто ты». Итоги СНР подключим, когда у СНР будет адрес выдачи (обсуждаем с Эльвирой с 23.12): тогда, если карточки ещё нет,
  // здесь вернётся черновик из СНР (src: 'snr'), и человек ответит, верно ли это. Пока черновика из СНР нет.
  if (b.act === 'who') return res.status(200).json({ who: await loadWho(uid), snr: null });
  if (b.act === 'whosave') {
    const c = { ...cleanWho(b.who || {}), ok: true, at: new Date().toISOString() };
    if (!hasWho(c)) return no(400, 'empty');
    await writeJSON(whoPath(uid), c); return res.status(200).json({ who: cleanWho(c) });
  }
  if (b.act === 'whodel') { await remove(whoPath(uid)); return res.status(200).json({ who: null }); }
  if (b.act === 'get') return res.status(200).json({ style: show(had), questions: STYLE_QUESTIONS });
  if (b.act === 'save') {
    const st = { ...cleanStyle(b.style || {}, had || {}), at: new Date().toISOString() };
    if (!hasStyle(st)) return no(400, 'empty');
    await writeJSON(path, st); return res.status(200).json({ style: show(st) });
  }
  if (b.act === 'delete') { ownerStyle(uid) ? await writeJSON(path, { off: true }) : await remove(path); return res.status(200).json({ style: null }); }
  if (b.act === 'build' || b.act === 'whobuild') {
    const now = Date.now(); while (hits.length && now - hits[0] > 36e5) hits.shift();
    if (hits.length >= HOUR) return no(429, 'limit'); hits.push(now);
    try { return res.status(200).json({ draft: b.act === 'whobuild' ? await buildWho(b.text) : await buildStyle({ posts: b.posts, answers: b.answers }) }); }
    catch (e) { if (e.code === 'short') return no(400, 'short'); console.error('style', e.name, e.message); return no(502, 'ai'); }
  }
  return no(400, 'act');
}
