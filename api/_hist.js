// Память о прошлых постах человека, чтобы новые не звучали одинаково: первые строки, начала, обороты, углы.
// Хранится закрыто, по человеку: 8 последних постов (и написанных ИИ, и вышедших в канал).
import { readJSON, writeJSON } from './_tg.js';

export const histPath = id => `posthist/${id}.json`;
const KEEP = 8;
const plain = s => String(s ?? '').replace(/^\s*>>?\s?/gm, '').replace(/\*\*|\|\||__/g, '');
export const toks = s => plain(s).toLowerCase().replace(/ё/g, 'е').match(/[\p{L}\d]+/gu) || [];
const stem = w => w.slice(0, 5);
const firstLines = t => String(t ?? '').split('\n').map(s => s.trim()).filter(Boolean).slice(0, 2).join(' ');

// Похожи ли две первые строки: те же первые два слова, большая часть значимых слов совпадает (по началу слова,
// чтобы «прогулка» и «прогулки» считались одним словом) или обе построены как «не …, а …».
export function alike(a, b) {
  const A = toks(a), B = toks(b);
  if (A.length < 2 || B.length < 2) return false;
  if (A[0] === B[0] && A[1] === B[1]) return true;
  const turn = s => /(^|\s)не\s[^,]+,\s*а\s/i.test(plain(s));
  if (turn(a) && turn(b)) return true;
  const sa = new Set(A.filter(w => w.length > 3).map(stem)), sb = new Set(B.filter(w => w.length > 3).map(stem));
  if (Math.min(sa.size, sb.size) < 3) return false;
  let n = 0; for (const w of sa) n += sb.has(w);
  return n / Math.min(sa.size, sb.size) >= 0.6;
}

// Обороты, которые уже были в прошлых постах: четыре слова подряд (хотя бы два длиннее двух букв).
// Три слова подряд не считаем: в постах на одну тему «тяга к сладкому» и «к вечеру мы» повторяются сами собой.
// Обороты из слов мыслей автора и темы (own) повтором не считаются: это его материал.
const N = 4, tri = w => w.filter(x => x.length > 2).length >= 2;
const grams = t => { const w = toks(t), out = new Set(); for (let i = 0; i + N <= w.length; i++) { const g = w.slice(i, i + N); if (tri(g)) out.add(g.join(' ')); } return out; };
export function repeats(post, recent = [], own = '') {
  const old = new Set(); for (const r of recent) for (const g of grams(`${r?.hook || ''}\n${r?.text || ''}`)) old.add(g);
  // оборот из слов темы и мыслей автора («тянет на сладкое к…») не повтор: все его значимые слова есть у автора
  const mine = new Set(toks(own).filter(x => x.length > 2).map(stem)), theirs = g => g.filter(x => x.length > 2).every(x => mine.has(stem(x)));
  const w = toks(post), hit = w.map(() => false);
  for (let i = 0; i + N <= w.length; i++) { const g = w.slice(i, i + N); if (tri(g) && old.has(g.join(' ')) && !theirs(g)) for (let k = i; k < i + N; k++) hit[k] = true; }
  const out = [];
  for (let i = 0; i < w.length;) { if (!hit[i]) { i++; continue; } let j = i; while (j < w.length && hit[j]) j++; out.push(w.slice(i, j).join(' ')); i = j; }
  return [...new Set(out)].slice(0, 8);
}
// Строки поста, в которых есть повтор: редактору проще переписать строку целиком, чем искать оборот.
export function repeatLines(post, recent = [], own = '') {
  const rep = repeats(post, recent, own), out = [];
  for (const l of String(post ?? '').split('\n')) {
    const t = ` ${toks(l).join(' ')} `, p = rep.filter(r => t.includes(` ${r} `) || r.includes(toks(l).join(' ')) && toks(l).length >= 3);
    if (p.length) out.push({ line: l.trim(), phrase: p[0] });
  }
  return out.slice(0, 6);
}

// Однотипность внутри поста: плашки с одного слова, строки с одних и тех же двух слов.
export function sameStarts(post) {
  const cnt = new Map();
  for (const l of String(post ?? '').split('\n')) {
    const w = toks(l).filter(x => !/^\d+$/.test(x)); if (w.length < 2) continue;
    const k = /^\s*>/.test(l) ? `q:${w[0]}` : `${w[0]} ${w[1]}`; cnt.set(k, (cnt.get(k) || 0) + 1);
  }
  return [...cnt].filter(([, n]) => n >= 2).map(([k]) => k.startsWith('q:') ? `Плашки начинаются одним словом «${k.slice(2)}»` : `Строки начинаются одинаково: «${k}…»`);
}

// Что редактору поправить, чтобы пост не повторял прошлые и сам себя. own: тема, мысли и любимые слова автора.
export function postIssues(x, recent = [], own = '') {
  const out = [], h = recent.find(r => alike(x?.hook, r?.hook));
  if (h) out.push(`Первая строка похожа на первую строку прошлого поста «${plain(h.hook)}»: напиши другую, другого вида, до 10 слов, с той же мыслью и одной иконкой темы в начале.`);
  for (const { line, phrase } of repeatLines(x?.post, recent, own)) out.push(`Строка «${line.slice(0, 160)}» повторяет прошлый пост (${phrase}). Перепиши эту строку другими словами с тем же смыслом, даже если это любимые слова автора; оформление строки (плашка, номер, жирный, иконка) сохрани.`);
  out.push(...sameStarts(x?.post).map(s => `${s}: начни одну из них по-другому, смысл сохрани.`));
  return out;
}

// Вид поста: сколько плашек и какой вопрос в конце. Виды идут по кругу, чтобы посты подряд не выглядели одинаково.
// Вид задаёт только оформление и концовку, порядок мысли задаёт угол.
export const SHAPES = {
  one: 'Плашка в посте одна, на самом важном повороте. Остальное идёт обычными строками. В cta можно выбор из двух («… или …?»), если оба ответа и правда бывают у людей, иначе простой вопрос о себе.',
  turns: 'Плашек две, обе вопросы, с номерами. В cta вопрос о привычке или моменте дня читателя.',
  list: 'Плашка одна, после неё список: 3–4 коротких строки с действиями или признаками, каждая с новой строки и своими словами. В cta попроси назвать что-то одно: слово, случай, момент.',
  claims: 'Плашек две или три, с номерами, и это короткие утверждения, а не вопросы. В cta вопрос о мнении читателя: согласен ли он, как считает сам.',
};
export function pickShape(recent = []) {
  const all = Object.keys(SHAPES), last = recent.find(r => SHAPES[r?.shape]);
  return last ? all[(all.indexOf(last.shape) + 1) % all.length] : all[recent.length % all.length];
}

// Блок для задания ИИ: первые строки и начала прошлых постов.
export const pastBlock = recent => recent.length ? `\n<прошлые посты>\nНовая первая строка и начало поста не повторяют эти ни словами, ни построением, ни фразой в кавычках.\nПервые строки: ${recent.map(r => `«${plain(r.hook).slice(0, 120)}»`).join('; ')}\nНачала постов: ${recent.map(r => `«${firstLines(r.text).slice(0, 160)}»`).join('; ')}\n</прошлые посты>` : '';

export async function loadHist(uid) {
  if (!uid) return [];
  const h = await readJSON(histPath(uid));
  return Array.isArray(h) ? h.filter(r => r && typeof r === 'object').slice(0, KEEP) : [];
}
// Запомнить пост: {hook, post, angle}. Тот же пост второй раз (написали, потом опубликовали) заменяет прежнюю запись.
export async function saveHist(uid, x, hist) {
  if (!uid || !x) return;
  const e = { at: new Date().toISOString(), angle: String(x.angle || '').slice(0, 20), ...(SHAPES[x.shape] ? { shape: x.shape } : {}), hook: plain(x.hook).trim().slice(0, 200), text: plain(x.post).trim().slice(0, 1500) };
  if (!e.hook && !e.text) return;
  try {
    const old = hist || await loadHist(uid), same = r => alike(r.hook, e.hook) && firstLines(r.text) === firstLines(e.text), was = old.find(same);
    if (!e.shape && was?.shape) e.shape = was.shape; // этот же пост вышел в канал: вид помним
    await writeJSON(histPath(uid), [e, ...old.filter(r => !same(r))].slice(0, KEEP));
  } catch (err) { console.error('hist', err.name, err.message); }
}
// Пост, который ушёл в канал: первая строка это заголовок, остальное текст.
export function postOf(md) {
  const L = String(md ?? '').replace(/\r/g, '').split('\n'), i = L.findIndex(s => s.trim());
  return i < 0 ? null : { hook: L[i], post: L.slice(i + 1).join('\n') };
}
