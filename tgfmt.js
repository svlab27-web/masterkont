// Оформление постов для Telegram. Одна простая разметка и в окне Мастерконта, и на сервере:
//   **слова**              жирным;
//   строка, начатая с «>»   цветная плашка (цитата) в цвете канала, соседние такие строки идут одной плашкой;
//   [слова](https://адрес)  ссылка словами вместо длинного адреса.
// tgHtml() даёт текст для Telegram с parse_mode HTML, tgPlain() видимый текст без разметки:
// по нему Telegram считает длину (4096 у сообщения, 1024 у подписи под файлом), его же копируем.
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s()]+)\)/g, BOLD = /\*\*([^*\n]+?)\*\*/g, QUOTE = /^[ \t]*>[ \t]?/;

// Строки → блоки: {q: true, lines} для плашки, {q: false, lines} для обычного текста.
function blocks(src) {
  const out = [];
  for (const l of String(src ?? '').replace(/\r/g, '').split('\n')) {
    const q = QUOTE.test(l), t = q ? l.replace(QUOTE, '') : l, last = out.at(-1);
    if (last && last.q === q) last.lines.push(t); else out.push({ q, lines: [t] });
  }
  return out;
}
const inline = s => esc(s).replace(LINK, (_, t, u) => `<a href="${u}">${t}</a>`).replace(BOLD, '<b>$1</b>');
const bare = s => s.replace(LINK, '$1').replace(BOLD, '$1');

export function tgHtml(src) {
  return blocks(src).map(b => b.q ? `<blockquote>${b.lines.map(inline).join('\n')}</blockquote>` : b.lines.map(inline).join('\n')).join('\n').trim();
}
export const tgPlain = src => blocks(src).map(b => b.lines.map(bare).join('\n')).join('\n').trim();
// Есть ли в тексте разметка: без неё отправляем как раньше, простым текстом.
export const tgMarked = src => /\*\*[^*\n]+?\*\*|\[[^\]\n]+\]\(https?:\/\/|^[ \t]*>/m.test(String(src ?? ''));
