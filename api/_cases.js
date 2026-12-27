// «Мои кейсы»: реальные случаи из практики автора. Из них пишем пост по кейсу и берём живые примеры для тем и текстов.
// Хранятся закрыто, у каждого человека свои: cases/<номер>.json, {use, items}. use: брать ли примеры из кейсов в темы и тексты.
// ok у кейса: клиент разрешил рассказать его историю без имени. Без разрешения из кейса берём только тему, подробности ИИ не получает.
// Здесь всё без сети, кроме loadCases. Сборка кейсов из рассказа и адрес приложения: api/cases.js.
import { readJSON, casesPath } from './_tg.js';

export const CASE_MAX = { title: 70, client: 160, ask: 500, did: 700, got: 500, quote: 300 }, CASES = 40;
const NAMES = { client: 'Кто', ask: 'С чем пришёл клиент', did: 'Что делали', got: 'Что изменилось', quote: 'Слова клиента' };
const low = s => String(s ?? '').toLowerCase().replace(/ё/g, 'е');

// Телефоны, почту, ссылки, ники, ИИН и даты рождения убираем в коде: и до отправки в ИИ, и перед сохранением.
export const strip = s => String(s ?? '')
  .replace(/https?:\/\/\S+|(?:www\.|t\.me\/|wa\.me\/|instagram\.com\/)\S+/gi, '')
  .replace(/[\p{L}\d._%+-]+@[\p{L}\d.-]+\.\p{L}{2,}/gu, '')
  .replace(/(?<![\p{L}\d@])@[\w.]{3,}/gu, '')
  .replace(/(?<!\d)(?:\+?\d{1,3}[\s(-]{0,2})?\d{3}[\s)-]{0,2}\d{3}[\s-]?\d{2}[\s-]?\d{2}(?!\d)/g, '')
  .replace(/(?<!\d)\d{12}(?!\d)/g, '').replace(/(?<!\d)\d{1,2}[./]\d{1,2}[./](?:19|20)\d{2}(?!\d)/g, '');
const field = (s, n) => strip(s).replace(/[<>*]/g, '').replace(/(\d)\s*[—–]\s*(?=\d)/g, '$1-').replace(/\s*[—–]\s*/g, ', ').replace(/\s+([.,!?;:])/g, '$1').replace(/\s+/g, ' ').trim().slice(0, n);
export function cleanCase(c = {}) {
  const out = {}; for (const [k, n] of Object.entries(CASE_MAX)) out[k] = field(c?.[k], n);
  out.quote = out.quote.replace(/^[«"“]+|[»"”]+$/g, '');
  if (!out.title) out.title = out.ask.slice(0, 60).replace(/\s+\S*$/, '');
  if (c?.ok === true) out.ok = true;
  return out;
}
export const hasCase = c => !!c && !!(c.ask || c.did || c.got);
export function cleanCases(d) {
  const items = (Array.isArray(d?.items) ? d.items : []).filter(hasCase).slice(0, CASES).map(c => ({ id: String(c.id || ''), at: c.at || '', ...cleanCase(c) }));
  return { use: d?.use !== false, items };
}
export const loadCases = async uid => cleanCases(uid ? await readJSON(casesPath(uid)) : null);

/* ---------- на что автору посмотреть перед сохранением ---------- */
const WORDNUM = { один: 1, одн: 1, дв: 2, три: 3, трех: 3, четыр: 4, пят: 5, шест: 6, сем: 7, восем: 8, восьм: 8, девят: 9, десят: 10, полтор: 1.5 };
const nums = s => new Set((String(s ?? '').match(/\d+(?:[.,]\d+)?/g) || []).map(x => x.replace(',', '.')));
const knownNums = src => { const had = nums(src); for (const w of low(src).match(/\p{L}+/gu) || []) for (const [k, v] of Object.entries(WORDNUM)) if (w.startsWith(k)) had.add(String(v)); return had; };
// names: имена, которые ИИ увидел в рассказе; src: сам рассказ. Возвращает {names, nums}: что осталось в полях и чего не было в рассказе.
export function caseHints(c, names = [], src = '') {
  const text = Object.keys(CASE_MAX).map(k => c[k]).filter(Boolean).join('\n'), left = new Set();
  for (const m of text.matchAll(/(?<=[\p{Ll}\d,;»)] )\p{Lu}\p{Ll}{2,}/gu)) left.add(m[0]);
  for (const n of names) { const w = String(n ?? '').trim(), stem = w.length > 4 ? w.slice(0, -1) : w; if (stem.length > 2 && new RegExp(`(?<!\\p{L})${stem.replace(/[^\p{L}\s-]/gu, '')}\\p{L}{0,3}(?!\\p{L})`, 'u').test(text)) left.add(w); }
  const had = knownNums(src);
  return { names: [...left].slice(0, 6), nums: [...nums(`${c.title}\n${c.ask}\n${c.did}\n${c.got}`)].filter(n => !had.has(n)).slice(0, 6) };
}
// Слова клиента только дословно из рассказа, иначе это не его слова.
const flat = s => (low(s).match(/[\p{L}\d]+/gu) || []).join(' ');
export const realQuote = (q, src) => flat(q).length > 2 && flat(src).includes(flat(q)) ? q : '';

// Строки готового текста с цифрами, которых в случае и мыслях автора нет: на них автору стоит посмотреть.
export const strayNums = (lines, known) => { const had = knownNums(known); return lines.filter(l => l && [...nums(l.replace(/^[^\p{L}\d]*\d+[.)]/u, ''))].some(n => !had.has(n))); };

// Что поправить редактору в тексте по кейсу: выдуманные слова клиента, обещание срока, придуманные шаги. lines: строки текста.
const SOON = /(?<!\p{L})через (?:\p{L}+ |\d+ ){0,2}(?:дн\p{L}*|день|недел\p{L}*|месяц\p{L}*|год\p{L}*)(?!\p{L})[^.!?\n]{0,60}(?<!\p{L})(?:стан(?:ет|ут|ешь|ете)|буд(?:ет|ут|ешь|ете)|пройд[её]т|исчезн\p{L}*|уйд[её]т|замети(?:шь|те)|сможе(?:шь|те))(?!\p{L})/iu;
const SAID = /(?<!\p{L})(?:он|она|клиент|клиентка) (?:\p{L}+ )?(?:думал|замечал|говорил|сказал|чувствовал|повторял|признал)\p{L}*:\s*([^«».!?\n]{8,})/iu;
export function caseIssues(lines, known) {
  const out = [], src = flat(known);
  for (const l of lines) {
    if (!l) continue;
    for (const m of l.matchAll(/«([^»]+)»/gu)) if (flat(m[1]).split(' ').length > 2 && !src.includes(flat(m[1]))) out.push(`«${m[1].slice(0, 120)}» стоит в кавычках, а в случае и мыслях автора таких слов нет. Убери эту фразу или скажи то же без кавычек и не от имени клиента.`);
    const m = SAID.exec(l); if (m && !src.includes(flat(m[1]))) out.push(`«${l.slice(0, 160)}» передаёт мысли или слова клиента, которых в случае нет. Убери их.`);
    if (SOON.test(l) && !src.includes(flat(l))) out.push(`«${l.slice(0, 160)}» обещает результат к сроку. Перепиши без обещания: у каждого это по-своему.`);
  }
  return [...new Set(out)];
}
export const CASE_CHECK = 'Сверь рассказ о клиенте со случаем из <мысли автора>. Шаги, мысли, чувства, числа и подробности о клиенте, которых там нет, удали, ничего взамен не придумывай.';

/* ---------- в задание ИИ ---------- */
// Один кейс, по которому пишем текст: идёт вместе с мыслями автора, поэтому все проверки фактов видят его как слова автора.
// Из «Кто» в тексты идёт только начало до запятой («женщина за тридцать»): по работе и семье клиента могут узнать.
const told = c => Object.entries(NAMES).filter(([k]) => c[k]).map(([k, n]) => [n, k === 'client' ? c[k].split(/[,;.]/)[0] : c[k]]);
export const caseText = c => `Случай из практики автора (реальный, клиент разрешил рассказать без имени):\n${told(c).map(([n, t]) => `${n}: ${t}`).join('\n')}`;
export const CASE_RULE = `В мыслях автора есть реальный случай из его практики. Построй текст вокруг него:
- Факты, сроки, цифры и слова клиента бери только оттуда и ничего не добавляй. Чего в случае нет, о том не пиши. Многоточий вместо фактов не ставь: заготовка здесь не нужна.
- Покажи, с чем человек пришёл, что стало понятно, что поменяли и что изменилось. Об авторе говори спокойно, без похвал и без слов о спасении.
- О клиенте пиши без имени и примет: «одна клиентка», «один клиент». Возраст, работу, город и семью не называй, если без них понятно.
- Промежуточные шаги, мысли и чувства клиента, которых в случае нет, не додумывай: лучше короче, но правда.
- Не обещай, что у других будет так же: одной короткой фразой скажи, что у каждого по-своему.
- В кавычках только слова клиента из случая, свои слова ему не приписывай.`;
const stems = s => new Set((low(s).match(/\p{L}{4,}/gu) || []).map(w => w.slice(0, 5)));
// Какие кейсы показать ИИ: ближе по словам к теме, потом новые. Для текста только с разрешением клиента.
export function pickCases(items, topic, n = 4, all = false) {
  const t = stems(topic), rate = c => { let k = 0; for (const s of stems(`${c.title} ${c.title} ${c.ask} ${c.got}`)) k += t.has(s); return k; };
  return (items || []).filter(c => hasCase(c) && (all || c.ok)).map((c, i) => [c, rate(c), i]).sort((a, b) => b[1] - a[1] || b[2] - a[2]).slice(0, n).map(x => x[0]);
}
const cut = (s, n) => s.length <= n ? s : `${s.slice(0, n).replace(/\s+\S*$/, '')}…`;
export const casesBlock = list => list.length ? `\n<случаи>\n${list.map((c, i) => `${i + 1}. ${c.ok ? told(c).map(([n, t]) => `${n}: ${cut(t, 260)}`).join(' ') : `Только тема: ${cut(c.title, 70)}`}`).join('\n')}\n</случаи>` : '';
const FROM = 'Факты и слова клиента бери только из случая, ничего не добавляй. Имени, возраста, работы, города и других примет не называй. О клиенте пиши в третьем лице, не от его имени («она снова ездит на автобусе», а не «я снова езжу»). Его результат и срок не превращай в обещание зрителю («через месяц станет легче»).';
export const casesRule = (list, mode) => !list.length ? '' : mode === 'ideas'
  ? ` В <случаи> реальные случаи из практики автора. ${list.length > 1 ? 'Две идеи из четырёх' : 'Одну идею из четырёх'} придумай по ним: с чем приходят люди, что мешало, что помогло. ${FROM} Если у случая написано «Только тема», возьми лишь тему, о самом клиенте не пиши. У такой идеи в поле case поставь номер случая, у остальных 0.`
  : ' В <случаи> реальные случаи из практики автора. Если один из них прямо подходит к теме, возьми из него короткий живой пример на 1–2 фразы («Одна клиентка…») и поставь его номер в поле case. Если ни один не подходит, не упоминай их и поставь case: 0. Главное это тема и мысли автора. ' + FROM;
