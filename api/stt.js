// Диктовка внутри Telegram: встроенный браузер Telegram сам речь не распознаёт, поэтому приложение присылает запись сюда.
// Запись приходит телом запроса (до 4 МБ), тип в заголовке x-mk-type. Ответ: {lines: [...]}.
import { transcribe, STT_TYPES } from './_stt.js';
import { who, whyNot, ORIGIN } from './_tg.js';
const HOUR = 60, MAX = 4 * 1024 * 1024, hits = [];

async function body(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > MAX) return null; parts.push(c); }
  return Buffer.concat(parts);
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', ORIGIN); res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'content-type,x-mk-code,x-mk-init,x-mk-type'); res.setHeader('Access-Control-Allow-Methods', 'POST');
  const no = (c, error) => res.status(c).json({ error });
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return no(405, 'method');
  if (!process.env.GEMINI_KEY || !process.env.MK_CODE) return no(503, 'setup');
  if (!who(req)) return no(401, whyNot(req));
  const type = String(req.headers['x-mk-type'] || '').split(';')[0].trim();
  if (!STT_TYPES.includes(type)) return no(400, 'type');
  const now = Date.now(); while (hits.length && now - hits[0] > 36e5) hits.shift();
  if (hits.length >= HOUR) return no(429, 'limit'); hits.push(now);
  const buf = await body(req);
  if (!buf) return no(413, 'big');
  if (buf.length < 2000) return no(400, 'empty');
  try { const lines = await transcribe(buf, type); return lines.length ? res.status(200).json({ lines }) : no(422, 'silent'); }
  catch (e) { console.error('stt', e.message); return no(e.code === 'limit' ? 429 : 502, e.code === 'limit' ? 'limit' : 'stt'); }
}
