// Оформление постов для Telegram. Одна простая разметка и в окне Мастерконта, и на сервере:
//   **слова**              жирным;
//   строка, начатая с «>»   цветная плашка (цитата) в цвете канала, соседние такие строки идут одной плашкой;
//   [слова](https://адрес)  ссылка словами вместо длинного адреса.
// tgHtml() даёт текст для Telegram с parse_mode HTML, tgPlain() видимый текст без разметки:
// по нему Telegram считает длину (4096 у сообщения, 1024 у подписи под файлом), его же копируем.
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Жирный может идти на несколько строк одного абзаца и с пробелом после звёздочек («** текст **»).
// Звёздочки без пары (забыли закрыть) не показываем, чтобы в канале не висели «**».
const LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s()]+)\)/g, BOLD = /\*\*[ \t]*([^*]+?)[ \t]*\*\*/g, STRAY = /\*\*/g, QUOTE = /^[ \t]*>[ \t]?/;

// Строки → блоки: {q: true, lines} для плашки, {q: false, lines} для обычного текста.
function blocks(src) {
  const out = [];
  for (const l of String(src ?? '').replace(/\r/g, '').split('\n')) {
    const q = QUOTE.test(l), t = q ? l.replace(QUOTE, '') : l, last = out.at(-1);
    if (last && last.q === q) last.lines.push(t); else out.push({ q, lines: [t] });
  }
  return out;
}
// по абзацам (пустая строка между ними): звёздочки без пары в одном абзаце не сбивают жирный в следующем
const para = f => s => s.split(/(\n[ \t]*\n)/).map((x, i) => i % 2 ? x : f(x)).join('');
const inline = para(s => esc(s).replace(LINK, (_, t, u) => `<a href="${u}">${t}</a>`).replace(BOLD, '<b>$1</b>').replace(STRAY, ''));
const bare = para(s => s.replace(LINK, '$1').replace(BOLD, '$1').replace(STRAY, ''));

export function tgHtml(src) {
  // абзац целиком, а не по строкам: так жирный переходит через перенос строки
  return blocks(src).map(b => b.q ? `<blockquote>${inline(b.lines.join('\n'))}</blockquote>` : inline(b.lines.join('\n'))).join('\n').trim();
}
export const tgPlain = src => blocks(src).map(b => bare(b.lines.join('\n'))).join('\n').trim();
// Есть ли в тексте разметка: без неё отправляем как раньше, простым текстом.
export const tgMarked = src => /\*\*|\[[^\]\n]+\]\(https?:\/\/|^[ \t]*>/m.test(String(src ?? ''));
