// Уведомления Postproxy: пост вышел или не вышел на площадке. Бот пишет об этом тому, кто отправил пост.
// Адрес для уведомления: https://<проект>.vercel.app/api/social, события platform_post.published и platform_post.failed.
// Подпись проверяется секретом POSTPROXY_WEBHOOK_SECRET, без неё уведомление не принимаем.
import { tg, readJSON, writeJSON } from './_tg.js';
import { checkSig, postState, ppPostPath } from './_pp.js';

export const config = { api: { bodyParser: false } }; // подпись считается от тела как есть, разбирать его заранее нельзя
const NAME = { instagram: 'Instagram', tiktok: 'TikTok', threads: 'Threads' };

async function rawBody(req) {
  const parts = []; for await (const c of req) parts.push(Buffer.from(c));
  if (parts.length) return Buffer.concat(parts);
  return typeof req.body === 'string' ? Buffer.from(req.body) : Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  if (!process.env.BOT_TOKEN || !process.env.POSTPROXY_WEBHOOK_SECRET) return res.status(503).end();
  const raw = await rawBody(req);
  if (!checkSig(raw, req.headers['x-postproxy-signature'])) { console.error('social sig', raw.length, String(req.headers['x-postproxy-signature'] || '').slice(0, 14)); return res.status(401).end(); }
  let ev; try { ev = JSON.parse(raw.toString('utf8')); } catch { return res.status(400).end(); }
  const o = ev?.data?.object || {};
  if (!['platform_post.published', 'platform_post.failed'].includes(ev.type) || !o.post_id) return res.status(200).json({ ok: true });
  const path = ppPostPath(o.post_id), rec = await readJSON(path); if (!rec?.uid) return res.status(200).json({ ok: true });
  // Postproxy может прислать одно уведомление повторно: второй раз не пишем.
  const key = `${o.id || o.platform}:${o.status}`; if ((rec.seen || []).includes(key)) return res.status(200).json({ ok: true });
  const net = NAME[o.platform] || o.platform;
  let text;
  if (ev.type === 'platform_post.published') {
    let link = ''; try { link = (await postState(o.post_id)).find(p => p.platform === o.platform)?.link || ''; } catch (e) { console.error('social link', e.message); }
    text = `${net}: опубликовано.${link ? `\n${link}` : ''}`;
  } else text = `${net}: не опубликовано.${o.error ? `\nПричина от площадки: ${String(o.error).slice(0, 500)}` : ''}`;
  try { await tg('sendMessage', { chat_id: rec.uid, text, link_preview_options: { is_disabled: true } }); }
  catch (e) { console.error('social tg', e.code, e.message); return res.status(502).end(); } // Postproxy пришлёт уведомление ещё раз
  try { await writeJSON(path, { ...rec, seen: [...(rec.seen || []), key] }, 7); } catch (e) { console.error('social seen', e.message); }
  return res.status(200).json({ ok: true });
}
