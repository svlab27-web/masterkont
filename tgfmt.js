// Оформление постов для Telegram. Одна простая разметка и в окне Мастерконта, и на сервере:
//   **слова**              жирным;
//   ||слова||              спойлер: слова скрыты, читатель открывает их нажатием;
//   строка, начатая с «>»   цветная плашка (цитата) в цвете канала, соседние такие строки идут одной плашкой;
//   строка, начатая с «>>»  свёрнутая плашка: читатель видит первые строки и разворачивает остальное сам;
//   [слова](https://адрес)  ссылка словами вместо длинного адреса.
// tgHtml() даёт текст для Telegram с parse_mode HTML, tgPlain() видимый текст без разметки:
// по нему Telegram считает длину (4096 у сообщения, 1024 у подписи под файлом), его же копируем.
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Жирный и спойлер могут идти на несколько строк одного абзаца и с пробелом после знаков («** текст **»).
// Знаки без пары (забыли закрыть) не показываем, чтобы в канале не висели «**» и «||».
const LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s()]+)\)/g, BOLD = /\*\*[ \t]*([^*]+?)[ \t]*\*\*/g, STRAY = /\*\*/g;
const SPOIL = /\|\|[ \t]*([^|]+?)[ \t]*\|\|/g, STRAYS = /\|\|/g;
const QUOTE = /^[ \t]*>[ \t]?/, FOLD = /^[ \t]*>>[ \t]?/;

// Строки → блоки: {k: 'q'} плашка, {k: 'x'} свёрнутая плашка, {k: ''} обычный текст.
function blocks(src) {
  const out = [];
  for (const l of String(src ?? '').replace(/\r/g, '').split('\n')) {
    const k = FOLD.test(l) ? 'x' : QUOTE.test(l) ? 'q' : '', t = k ? l.replace(k === 'x' ? FOLD : QUOTE, '') : l, last = out.at(-1);
    if (last && last.k === k) last.lines.push(t); else out.push({ k, lines: [t] });
  }
  return out;
}
// по абзацам (пустая строка между ними): знаки без пары в одном абзаце не сбивают оформление в следующем
const para = f => s => s.split(/(\n[ \t]*\n)/).map((x, i) => i % 2 ? x : f(x)).join('');
// o.b = false: без жирного, o.s = false: без спойлеров (запасной путь, если оформление перепутано)
const inline = (s, o = {}) => para(x => {
  let h = esc(x).replace(LINK, (_, t, u) => `<a href="${u}">${t}</a>`);
  h = o.b === false ? h.replace(BOLD, '$1') : h.replace(BOLD, '<b>$1</b>');
  h = h.replace(STRAY, '');
  return (o.s === false ? h.replace(SPOIL, '$1') : h.replace(SPOIL, '<tg-spoiler>$1</tg-spoiler>')).replace(STRAYS, '');
})(s);
const bare = para(s => s.replace(LINK, '$1').replace(BOLD, '$1').replace(STRAY, '').replace(SPOIL, '$1').replace(STRAYS, ''));
// Telegram не примет пост, если теги перепутаны («**жирный ||спойлер** дальше||»): проверяем вложенность
const nested = h => { const st = []; for (const m of h.matchAll(/<(\/?)(b|a|tg-spoiler)\b[^>]*>/g)) { if (!m[1]) st.push(m[2]); else if (st.pop() !== m[2]) return false; } return !st.length; };
// у такого абзаца сначала убираем спойлер, потом и жирный; остальные абзацы поста не трогаем
const safe = s => para(x => { for (const o of [{}, { s: false }, { s: false, b: false }]) { const h = inline(x, o); if (nested(h)) return h; } return esc(bare(x)); })(s);

export function tgHtml(src) {
  return blocks(src).map(b => {
    const t = safe(b.lines.join('\n')); // абзац целиком, а не по строкам: так жирный переходит через перенос строки
    return b.k ? `<blockquote${b.k === 'x' ? ' expandable' : ''}>${t}</blockquote>` : t;
  }).join('\n').trim();
}
export const tgPlain = src => blocks(src).map(b => bare(b.lines.join('\n'))).join('\n').trim();
// Есть ли в тексте разметка: без неё отправляем как раньше, простым текстом.
export const tgMarked = src => /\*\*|\|\||\[[^\]\n]+\]\(https?:\/\/|^[ \t]*>/m.test(String(src ?? ''));
