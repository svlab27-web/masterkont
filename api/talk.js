// Рилс из видео с разговором. Два шага одним адресом:
// POST с телом application/octet-stream: расшифровка кусков речи. Тело: 4 байта длины JSON, JSON {sr, parts}, затем звук 16 бит моно.
// POST с JSON {act:'edit', segs, main}: что оставить. Ответ шага 1: {segs}; шага 2: {keep, main, cut, cap, hook, topic}.
// POST с JSON {act:'broll', segs} — перебивки с вариантами видео; {act:'stock', q, page, n, kind, lite} — поиск в фотобанке своими словами;
// {act:'stockfile', url} — файл из фотобанка, если браузеру его напрямую не дают.
import { transcribe, edit, broll, stock, stockFile, stockSite, KINDS } from './_talk.js';
import { who, whyNot, ORIGIN, isOwner } from './_tg.js';
const MAX = 4.4 * 1024 * 1024, hits = [];
// Vercel сам разбирает тело: JSON отдаёт объектом, двоичное тело буфером. Без помощника (проверки) читаем поток.
async function raw(req) {
  const b = req.body;
  if (Buffer.isBuffer(b)) return b;
  if (b && typeof b === 'object') return Buffer.from(JSON.stringify(b));
  if (typeof b === 'string') return Buffer.from(b);
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > MAX) return null; parts.push(c); }
  return Buffer.concat(parts);
}
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', ORIGIN); res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'content-type,x-mk-code,x-mk-init'); res.setHeader('Access-Control-Allow-Methods', 'POST');
  const no = (c, error) => res.status(c).json({ error });
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return no(405, 'method');
  if (!process.env.GEMINI_KEY || !process.env.MK_CODE) return no(503, 'setup');
  const uid = who(req); if (!uid) return no(401, whyNot(req));
  const now = Date.now(); while (hits.length && now - hits[0] > 36e5) hits.shift();
  if (hits.length >= 80) return no(429, 'limit'); hits.push(now);
  const buf = await raw(req); if (!buf) return no(413, 'big');
  if (String(req.headers['content-type'] || '').startsWith('application/json')) {
    let b; try { b = JSON.parse(buf.toString('utf8')); } catch { return no(400, 'json'); }
    // перебивки: где показать видео по теме и 3 варианта на каждую; без ключа фотобанка только места (своё фото или видео)
    if (b.act === 'broll') {
      const items = (Array.isArray(b.segs) ? b.segs : []).slice(0, 160).map(s => ({ i: +s?.i, text: String(s?.text || '').slice(0, 300), d: Math.max(0, Math.min(60, +s?.d || 0)) })).filter(s => Number.isInteger(s.i) && s.text);
      const list = await broll(items), site = stockSite(), key = !!site;
      if (b.names) return res.status(200).json({ broll: list.map(x => ({ q: x.q, ru: x.ru })), stock: key, site }); // подсказки, что искать, без самих видео
      if (key) await Promise.all(list.map(async x => { try { x.list = await stock(x.q); } catch (e) { console.error('talk stock', e.message); x.list = []; } }));
      console.log('talk broll', uid, items.length, list.length, key ? list.map(x => x.list.length).join('') : 'nokey');
      return res.status(200).json({ broll: list, stock: key, site });
    }
    if (b.act === 'stock') {
      const q = String(b.q || '').replace(/[^\p{L}\p{N} -]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60); if (!q) return no(400, 'q');
      const n = Math.max(1, Math.min(12, +b.n || 3)), kind = ['video', 'photo'].includes(b.kind) ? b.kind : '';
      try { return res.status(200).json({ list: await stock(q, { page: Math.max(1, Math.min(20, +b.page || 1)), n, kind, lite: !!b.lite }) }); }
      catch (e) { console.error('talk stock', e.message); return no(e.code === 'nokey' ? 503 : e.code === 'limit' ? 429 : 502, e.code === 'nokey' ? 'nokey' : e.code === 'limit' ? 'limit' : 'stock'); }
    }
    if (b.act === 'stockfile') {
      try { const f = await stockFile(b.url); res.setHeader('content-type', f.type); res.setHeader('cache-control', 'no-store'); return res.status(200).send(f.buf); }
      catch (e) { console.error('talk stockfile', e.message); return no(e.code === 'q' ? 400 : e.code === 'big' ? 413 : 502, e.code || 'stock'); }
    }
    const segs = (Array.isArray(b.segs) ? b.segs : []).slice(0, 160).map((s, i) => ({ i, text: String(s?.text || '').slice(0, 400), kind: KINDS.includes(s?.kind) ? s.kind : 'speech', d: Math.max(0, Math.min(60, +s?.d || 0)) }));
    if (!segs.length) return no(400, 'segs');
    const main = Math.max(15, Math.min(90, +b.main || 45));
    try { const r = await edit(segs, { main }); console.log('talk edit', uid, segs.length, r.keep.length, r.main.length, r.by); if (isOwner(uid)) console.log('talk keep', JSON.stringify({ keep: r.keep, main: r.main, cut: r.cut })); return res.status(200).json(r); }
    catch (e) { console.error('talk edit', e.message); return no(502, 'ai'); }
  }
  if (buf.length < 8) return no(400, 'empty');
  const jl = buf.readUInt32LE(0); if (jl > 20000 || jl + 4 > buf.length) return no(400, 'head');
  let h; try { h = JSON.parse(buf.subarray(4, 4 + jl).toString('utf8')); } catch { return no(400, 'head'); }
  const sr = [8000, 12000, 16000].includes(+h.sr) ? +h.sr : 0, pcm = buf.subarray(4 + jl);
  const n = Math.floor(pcm.length / 2), parts = (Array.isArray(h.parts) ? h.parts : []).slice(0, 160).filter(p => Array.isArray(p) && p[0] >= 0 && p[1] > 0 && p[0] + p[1] <= n);
  if (!sr || !parts.length) return no(400, 'parts');
  if (n / sr < 0.5) return no(422, 'silent');
  try { const segs = await transcribe(pcm, sr, parts); console.log('talk stt', uid, parts.length, Math.round(n / sr)); if (isOwner(uid)) console.log('talk segs', JSON.stringify(segs.map(s => [s.i, s.kind[0], s.text])).slice(0, 3500)); return res.status(200).json({ segs }); }
  catch (e) { console.error('talk stt', e.message); return no(e.code === 'limit' ? 429 : 502, e.code === 'limit' ? 'limit' : 'stt'); }
}
