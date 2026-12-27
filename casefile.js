// Текст из файла с кейсами: Word (.docx), .txt и .md. Файл никуда не отправляется, читаем его прямо в приложении.
// Ошибка с полем why: 'type' (такой файл не читаем), 'big' (больше 10 МБ), 'bad' (не открылся).
const no = why => Object.assign(new Error(why), { why });
const MOST = 10 * 1024 * 1024;
export async function readCaseFile(file) {
  const name = String(file.name || '').toLowerCase();
  if (!/\.(docx|txt|md)$/.test(name)) throw no('type');
  if (file.size > MOST) throw no('big');
  const buf = new Uint8Array(await file.arrayBuffer());
  let t; try { t = name.endsWith('.docx') ? await docx(buf) : plain(buf); } catch (e) { throw e.why ? e : no('bad'); }
  return t.replace(/\r\n?/g, '\n').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
function plain(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1251').decode(b); }
}
// .docx это zip: находим в нём word/document.xml, распаковываем и берём только текст.
async function docx(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw no('bad');
  let p = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n > 0; n--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw no('bad');
    const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), len = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    if (new TextDecoder().decode(b.subarray(p + 46, p + 46 + len)) === 'word/document.xml') {
      const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), data = b.subarray(from, from + size);
      return words(new TextDecoder().decode(how === 0 ? data : await inflate(data)));
    }
    p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  throw no('bad');
}
async function inflate(data) {
  const r = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = []; let sum = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; sum += value.length; if (sum > MOST * 3) { r.cancel().catch(() => {}); throw no('big'); } parts.push(value); }
  const out = new Uint8Array(sum); let i = 0; for (const x of parts) { out.set(x, i); i += x.length; } return out;
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const words = xml => [...xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab(?:\s[^>]*)?\/>|<w:(?:br|cr)(?:\s[^>]*)?\/>|<\/w:p>/g)]
  .map(m => m[1] != null ? m[1].replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (a, h, d, n) => h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ENT[n] ?? a) : m[0].startsWith('<w:tab') ? ' ' : '\n').join('');
