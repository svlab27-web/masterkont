// Языковой стиль автора: собрать из постов или ответов на вопросы, показать, сохранить, удалить.
// Стиль хранится закрыто в хранилище, у каждого человека свой. Особые правила (поиск причины, научные факты) отсюда не меняются.
import { buildStyle, cleanStyle, hasStyle, loadStyle, ownerStyle, STYLE_QUESTIONS } from './_ai.js';
import { who, whyNot, writeJSON, remove, stylePath, ORIGIN } from './_tg.js';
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
  if (b.act === 'get') return res.status(200).json({ style: show(had), questions: STYLE_QUESTIONS });
  if (b.act === 'save') {
    const st = { ...cleanStyle(b.style || {}, had || {}), at: new Date().toISOString() };
    if (!hasStyle(st)) return no(400, 'empty');
    await writeJSON(path, st); return res.status(200).json({ style: show(st) });
  }
  if (b.act === 'delete') { ownerStyle(uid) ? await writeJSON(path, { off: true }) : await remove(path); return res.status(200).json({ style: null }); }
  if (b.act === 'build') {
    const now = Date.now(); while (hits.length && now - hits[0] > 36e5) hits.shift();
    if (hits.length >= HOUR) return no(429, 'limit'); hits.push(now);
    try { return res.status(200).json({ draft: await buildStyle({ posts: b.posts, answers: b.answers }) }); }
    catch (e) { if (e.code === 'short') return no(400, 'short'); console.error('style', e.name, e.message); return no(502, 'ai'); }
  }
  return no(400, 'act');
}
