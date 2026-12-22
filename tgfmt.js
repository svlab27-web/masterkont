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

// Номера плашек (вариант Б дизайнера, 22.12): «> 🫨 **1. Почему трясёт?**» — иконка по смыслу, потом жирная цифра с точкой.
// Старые номера ❶ ❷ ❸ и квадраты 1️⃣ переводятся в этот вид. Свёрнутые плашки («>>») не нумеруются.
const EMO = '\\p{Extended_Pictographic}(?:\\uFE0F|[\\u{1F3FB}-\\u{1F3FF}]|\\u200D\\p{Extended_Pictographic})*';
const LEAD = new RegExp(`^((?:${EMO}[ \\t\\u00a0]*)*)`, 'u');
const OLDNUM = /^(?:[❶-❿➀-➓①-⑳][ \t\u00a0]*|\d\uFE0F?\u20E3[ \t\u00a0]*)/;
// «**1.** текст» (жирная только цифра) и «**1. текст**» / «1. текст»; «1.5 литра» номером не считается
const BNUM = /^\*\*[ \t]*\d{1,2}[.)][ \t]*\*\*[ \t\u00a0]*/, NUM = /^(\*\*)?[ \t]*\d{1,2}[.)](?!\d)[ \t\u00a0]*/;
// строка плашки без «> »: {lead: иконки в начале, num: был ли номер, rest: текст без номера}
function parseQ(l) {
  const lead = LEAD.exec(l)[1]; let rest = l.slice(lead.length), num = false;
  if (OLDNUM.test(rest)) { rest = rest.replace(OLDNUM, ''); num = true; }
  if (BNUM.test(rest)) { rest = rest.replace(BNUM, ''); num = true; } else if (NUM.test(rest)) { rest = rest.replace(NUM, '$1'); num = true; }
  rest = rest.replace(/^\*\*[ \t]+/, '**');
  return { lead, num, rest };
}
// all = true: пронумеровать все обычные плашки (кнопка в редакторе); false: только те, где номер уже стоит (ответ ИИ)
export function numberQuotes(src, all = false) {
  let n = 0, prev = '';
  return String(src ?? '').split('\n').map(l => {
    const k = FOLD.test(l) ? 'x' : QUOTE.test(l) ? 'q' : '', first = k === 'q' && prev !== 'q'; prev = k;
    if (!first) return l;
    const { lead, num, rest } = parseQ(l.replace(QUOTE, ''));
    if (!(all || num) || !rest.replace(/\*/g, '').trim()) return l;
    n++; const lead1 = lead && !/[ \t\u00a0]$/.test(lead) ? lead + ' ' : lead;
    return '> ' + lead1 + (rest.startsWith('**') ? `**${n}. ${rest.slice(2)}` : `**${n}.** ${rest}`);
  }).join('\n');
}
// текст без номеров плашек: для сверки слов автора (номера не слова)
export const noNumbers = src => String(src ?? '').split('\n').map(l => {
  const m = /^[ \t]*>>?[ \t]?/.exec(l); if (!m) return l;
  const { lead, rest } = parseQ(l.slice(m[0].length)); return m[0] + lead + rest;
}).join('\n');
// сколько иконок (эмодзи) в видимом тексте поста
export const iconCount = src => (tgPlain(src).match(new RegExp(EMO, 'gu')) || []).length;
// Иконка плашки: если строка i первая в обычной плашке, иконка встаёт перед номером, другая иконка заменяет прежнюю,
// та же снимает. Возвращает {text, shift}: shift на сколько знаков сдвинулся видимый текст строки. Иначе null.
export function quoteIcon(src, i, e) {
  const ls = String(src ?? '').split('\n'), l = ls[i], kind = x => x === undefined ? '' : FOLD.test(x) ? 'x' : QUOTE.test(x) ? 'q' : '';
  if (kind(l) !== 'q' || kind(ls[i - 1]) === 'q') return null;
  const body = l.replace(QUOTE, ''), lead = LEAD.exec(body)[1], rest = body.slice(lead.length), now = lead.trim() === e ? '' : `${e} `;
  ls[i] = '> ' + now + rest;
  return { text: ls.join('\n'), shift: now.length - lead.length };
}
