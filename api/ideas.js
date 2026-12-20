// Серверная функция (Vercel): просит ИИ придумать идеи и текст для слайдов языковым стилем автора. Ключ живёт только на сервере.
// Переменные окружения: AI_KEY, MK_CODE (код доступа), по желанию AI_URL и AI_MODEL.
import { askAI } from './_ai.js';
import { who, readJSON, stylePath } from './_tg.js';
const ORIGIN = 'https://svlab27-web.github.io', HOUR = 40, hits = [];

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', ORIGIN); res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'content-type,x-mk-code,x-mk-init'); res.setHeader('Access-Control-Allow-Methods', 'POST');
  const no = (c, error) => res.status(c).json({ error });
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return no(405, 'method');
  const { AI_KEY, MK_CODE } = process.env;
  if (!AI_KEY || !MK_CODE) return no(503, 'setup');
  const uid = who(req); // код доступа или, внутри Telegram, данные запуска из бота владельца
  if (!uid) return no(401, 'code');
  const now = Date.now(); while (hits.length && now - hits[0] > 36e5) hits.shift();
  if (hits.length >= HOUR) return no(429, 'limit'); hits.push(now);
  const b = req.body && typeof req.body === 'object' ? req.body : {}, text = b.mode === 'text';
  if (text ? !String(b.topic ?? '').trim() : !String(b.niche ?? '').trim()) return no(400, 'empty');
  const style = process.env.BLOB_READ_WRITE_TOKEN || globalThis.__mkBlob ? await readJSON(stylePath(uid)) : null;
  try { return res.status(200).json({ ideas: await askAI({ mode: text ? 'text' : 'ideas', niche: b.niche, topic: b.topic, said: b.said, format: b.format, seen: b.seen, style }) }); }
  catch (e) { console.error('ai', e.name, e.message); return no(502, 'ai'); }
}
