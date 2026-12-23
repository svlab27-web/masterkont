// Редактор поста «как в канале»: человек видит жирный, плашки, спойлеры и ссылки сразу, без звёздочек и знаков «>».
// Внутри пост хранится той же простой разметкой, что и раньше (tgfmt.js): **жирный**, ||спойлер||, строка с «> » это плашка,
// строка с «>> » это свёрнутая плашка, [слова](https://адрес) это ссылка. edHtml() превращает разметку в содержимое редактора, edMark() обратно.
// В редакторе каждая строка поста это свой <div>, строки плашки лежат внутри <blockquote> (свёрнутой: <blockquote class="exp">).
// Спойлер в редакторе это <u>: его ставит и снимает сам браузер (execCommand), как жирный, в том числе на несколько строк.
import { numberQuotes, iconCount, quoteIcon } from './tgfmt.js?v=2612231906';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s()]+)\)/g, BOLD = /\*\*[ \t]*([^*]+?)[ \t]*\*\*/g, SPOIL = /\|\|[ \t]*([^|]+?)[ \t]*\|\|/g;
const QUOTE = /^[ \t]*>[ \t]?/, FOLD = /^[ \t]*>>[ \t]?/, ANYQ = /^[ \t]*>>?[ \t]?/;
const kindOf = l => FOLD.test(l) ? 'x' : QUOTE.test(l) ? 'q' : '';
const PRE = { x: '>> ', q: '> ' };
const inl = s => esc(s).replace(LINK, (_, t, u) => `<a href="${u}">${t}</a>`).replace(BOLD, '<b>$1</b>').replace(/\*\*/g, '').replace(SPOIL, '<u>$1</u>').replace(/\|\|/g, '');
// жирный и спойлер через перенос строки режем на куски по строкам: у каждой строки свой <div>
const perLine = (re, m) => s => s.replace(re, (_, w) => `${m}${w.replace(/[ \t]*\n[ \t]*/g, `${m}\n${m}`)}${m}`);

// Разметка → HTML редактора. Жирный через перенос строки режем на куски по строкам, у каждой строки свой <div>.
export function edHtml(src) {
  const lines = String(src ?? '').replace(/\r/g, '').split(/(\n[ \t]*\n)/)
    .map((p, i) => i % 2 ? p : perLine(SPOIL, '||')(perLine(BOLD, '**')(p))).join('').split('\n');
  let html = '', q = '';
  for (const l of lines) {
    const k = kindOf(l), t = k ? l.replace(ANYQ, '') : l;
    if (k !== q) { html += (q ? '</blockquote>' : '') + (k ? `<blockquote${k === 'x' ? ' class="exp"' : ''}>` : ''); q = k; }
    html += `<div>${inl(t) || '<br>'}</div>`;
  }
  return html + (q ? '</blockquote>' : '');
}

const BLOCK = new Set(['DIV', 'P', 'BLOCKQUOTE', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
const BOLDW = new Set(['bold', 'bolder', '600', '700', '800', '900']);
const okUrl = u => /^https?:\/\/[^\s()]+$/i.test(u || '');

// HTML редактора (любой, в том числе после вставки и правок браузера) → разметка.
// marks: узлы и смещения выделения [{node, off}], для них возвращаются позиции {line, col} в видимом тексте.
export function edMark(root, marks = []) {
  const out = []; let cur = null; const at = marks.map(() => null), pend = [];
  const ensure = q => { if (!cur) { cur = { q, runs: [], len: 0 }; out.push(cur); } while (pend.length) at[pend.pop()] = { line: out.length - 1, col: cur.len }; return cur; };
  const end = () => { cur = null; };
  const hit = (node, off) => marks.forEach((m, i) => { if (m && at[i] === null && m.node === node && m.off === off && !pend.includes(i)) pend.push(i); });
  const walk = (n, st) => {
    if (n.nodeType === 3) {
      if (/^\s*$/.test(n.data) && /\n/.test(n.data) && (n.parentNode === root || n.parentNode.tagName === 'BLOCKQUOTE')) return;
      const parts = n.data.replace(/\u00a0/g, ' ').split('\n'); let base = 0;
      parts.forEach((p, i) => {
        if (i) { ensure(st.q); end(); }
        const l = (p || marks.some(m => m?.node === n)) ? ensure(st.q) : null;
        marks.forEach((m, k) => { if (m?.node === n && at[k] === null && m.off >= base && m.off <= base + p.length) at[k] = { line: out.indexOf(l), col: l.len + m.off - base }; });
        if (p) { l.runs.push({ t: p, b: st.b, h: st.h, s: st.s }); l.len += p.length; }
        base += p.length + 1;
      });
      return;
    }
    if (n.nodeType !== 1) return;
    const tag = n.tagName, s = { ...st };
    if (tag === 'BR') { ensure(st.q); end(); return; }
    if (tag === 'B' || tag === 'STRONG') s.b = true;
    const fw = n.style?.fontWeight; if (fw) s.b = BOLDW.has(fw);
    if (tag === 'U' || tag === 'TG-SPOILER' || n.classList?.contains('tg-spoiler')) s.s = true;
    const td = n.style?.textDecorationLine || n.style?.textDecoration; if (td) s.s = /underline/.test(td);
    if (tag === 'A' && okUrl(n.getAttribute('href'))) s.h = n.getAttribute('href');
    if (tag === 'BLOCKQUOTE') s.q = n.classList.contains('exp') ? 'x' : 'q';
    const block = BLOCK.has(tag) && n !== root;
    if (block && cur && cur.len) end();
    const kids = [...n.childNodes];
    kids.forEach((c, i) => { hit(n, i); walk(c, s); });
    hit(n, kids.length);
    if (block) { if (pend.length) ensure(s.q); end(); }
  };
  walk(root, { q: '', b: false, h: '', s: false });
  if (pend.length) { if (!out.length) out.push({ q: '', runs: [], len: 0 }); const l = out.at(-1); while (pend.length) at[pend.pop()] = { line: out.length - 1, col: l.len }; }
  const lines = out.map(l => {
    const rs = []; for (const r of l.runs) { const p = rs.at(-1); if (p && p.b === r.b && p.h === r.h && p.s === r.s) p.t += r.t; else rs.push({ ...r }); }
    // пробелы по краям выносим за знаки разметки: «** слово **» Telegram не поймёт
    const wrap = (t, m) => { const x = /^(\s*)([\s\S]*?)(\s*)$/.exec(t); return x[2] ? `${x[1]}${m}${x[2]}${m}${x[3]}` : t; };
    const gs = []; // соседние куски под одним спойлером идут одним ||…||, внутри может быть жирный и ссылка
    for (const r of rs) {
      let t = r.h ? `[${r.t.trim() || r.t}](${r.h})` : r.t;
      if (r.h && r.t.trim() !== r.t) t = r.t.match(/^\s*/)[0] + t + r.t.match(/\s*$/)[0];
      if (r.b) t = wrap(t, '**');
      const g = gs.at(-1); if (g && g.s === r.s) g.t += t; else gs.push({ s: r.s, t });
    }
    const s = gs.map(g => g.s ? wrap(g.t, '||') : g.t).join('');
    return l.q ? PRE[l.q] + s : s;
  });
  return { md: lines.join('\n').replace(/[ \t]+$/gm, '').replace(/\n+$/, ''), at };
}

// Строки редактора по порядку (после edHtml): прямые <div> и <div> внутри плашек.
const lineEls = root => [...root.querySelectorAll(':scope > div, :scope > blockquote > div')];
const elOf = n => n?.nodeType === 1 ? n : n?.parentElement;
function pointAt(root, p) {
  const ls = lineEls(root); if (!ls.length) return { node: root, off: 0 };
  const el = ls[Math.min(p.line, ls.length - 1)], col = p.line >= ls.length ? Infinity : p.col;
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, left = col, last = null;
  while ((n = w.nextNode())) { if (left <= n.data.length) return { node: n, off: left }; left -= n.data.length; last = n; }
  return last ? { node: last, off: last.data.length } : { node: el, off: 0 };
}
const selMarks = () => { const s = getSelection(); return s.rangeCount ? [{ node: s.anchorNode, off: s.anchorOffset }, { node: s.focusNode, off: s.focusOffset }] : []; };

// Иконки (вариант Б дизайнера, 22.12): тёплые и плотные, без синего, «светофора» и ❗.
// Роли встают в начало строки, где курсор (👇 в конец), повторное нажатие снимает; остальные туда, где курсор.
const ROLES = [['🔑', 'главное'], ['👉', 'сегодня'], ['✔️', 'пункт'], ['🆘', 'вопрос'], ['🔬', 'наука'], ['👇', 'вам', 1]];
const TOPIC = ['☕', '🍫', '🌙', '🥗', '💪', '🧀', '🥜', '🫨', '😩', '😤', '🔥', '🧠', '🚶‍♀️'];
const MINE = ['😉', '😅', '🙈', '💯', '🥰', '🙌'];

// Подключить редактор. bar: панель кнопок, panel: поле ссылки, ipanel: набор иконок, onChange(md) зовётся при каждой правке,
// hint(текст) показывает подсказку, mine() даёт любимые эмодзи автора.
export function edAttach(root, { bar, panel, ipanel, onChange, hint = () => {}, mine = () => [] }) {
  let saved = null; // выделение в посте: кнопка «Ссылка» уводит фокус в поле адреса
  const inside = n => n && (n === root || root.contains(n));
  const md = () => edMark(root).md;
  const changed = () => { onChange(md()); count(); };
  // перерисовать из разметки и вернуть выделение туда же (по строке и знаку видимого текста)
  const redraw = (text, sel) => {
    root.innerHTML = edHtml(text);
    if (!sel?.length || document.activeElement !== root) return;
    const a = pointAt(root, sel[0]), f = pointAt(root, sel[1] || sel[0]);
    getSelection().setBaseAndExtent(a.node, a.off, f.node, f.off);
  };
  const state = () => {
    const s = getSelection(), n = s.anchorNode; if (!inside(n)) return;
    saved = s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
    const el = elOf(n);
    const on = { bold: document.queryCommandState('bold'), quote: !!el.closest('blockquote:not(.exp)'), fold: !!el.closest('blockquote.exp'), spoiler: !!el.closest('u'), link: !!el.closest('a'), icons: !!ipanel && !ipanel.hidden };
    bar.querySelectorAll('[data-fmt]').forEach(b => { const v = on[b.dataset.fmt]; b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); });
  };
  document.addEventListener('selectionchange', state);
  root.addEventListener('input', changed);
  // кнопки панели не забирают фокус у поста, иначе на телефоне пропадает выделение
  bar.addEventListener('pointerdown', e => { if (e.target.closest('[data-fmt]')) e.preventDefault(); });
  bar.addEventListener('mousedown', e => { if (e.target.closest('[data-fmt]')) e.preventDefault(); });

  // плашка k = 'q' или свёрнутая плашка k = 'x': строки, где стоит курсор или которые выделены.
  // Повторное нажатие снимает плашку, нажатие другой кнопки меняет обычную плашку на свёрнутую и обратно.
  const quote = k => {
    root.focus(); const { md: text, at } = edMark(root, selMarks()); if (!at.length || !at[0]) return;
    const ls = text.split('\n'); while (ls.length <= Math.max(at[0].line, at[1]?.line ?? 0)) ls.push('');
    let a = Math.min(at[0].line, at[1].line), b = Math.max(at[0].line, at[1].line);
    while (a < b && !ls[a].replace(ANYQ, '').trim()) a++; while (b > a && !ls[b].replace(ANYQ, '').trim()) b--;
    const off = ls.slice(a, b + 1).every(l => kindOf(l) === k);
    for (let i = a; i <= b; i++) ls[i] = (off ? '' : PRE[k]) + ls[i].replace(ANYQ, '');
    redraw(ls.join('\n'), at); changed(); state();
  };
  // спойлер: выделенные слова прячутся; курсор внутри спойлера и нажатие снимает весь спойлер
  const spoiler = () => {
    root.focus(); const s = getSelection(); if (!s.rangeCount || !inside(s.anchorNode)) return;
    if (s.isCollapsed) {
      const u = elOf(s.anchorNode).closest('u'); if (!u || !inside(u)) return hint('Выдели слова, которые нужно спрятать, и нажми «Спойлер».');
      const r = document.createRange(); r.selectNodeContents(u); s.removeAllRanges(); s.addRange(r);
    }
    document.execCommand('styleWithCSS', false, false); document.execCommand('underline');
    const { md: text, at } = edMark(root, selMarks()); redraw(text, at); changed(); state();
  };
  const cmd = { bold: () => { root.focus(); document.execCommand('styleWithCSS', false, false); document.execCommand('bold'); changed(); state(); }, quote: () => quote('q'), fold: () => quote('x'), spoiler, link: () => openLink(), icons: () => openIcons() };

  // Иконки: набор под кнопками, закреплён вместе с ними; кнопки набора не забирают фокус у поста
  const count = () => { const e = ipanel?.querySelector('#icoN'); if (!e) return; const n = iconCount(md()); e.textContent = `Иконок: ${n}. ${n < 6 ? 'Хорошо от 6 до 10' : n > 10 ? 'Многовато, хорошо до 10' : 'Хорошо'}`; };
  function openIcons() {
    if (!ipanel) return; if (!ipanel.hidden) return closeIcons();
    closeLink(); ipanel.hidden = false;
    const own = [...new Set(mine())].filter(e => !TOPIC.includes(e)).slice(0, 8), my = own.length ? own : MINE;
    ipanel.innerHTML = `<div class="icohead"><span id="icoN" class="mut"></span><button type="button" class="btn alt" data-i="num" aria-label="Пронумеровать плашки"><b>1.</b> Номера</button><button type="button" class="btn alt" data-i="close">Готово</button></div>
      <p class="icol">В начало строки, где курсор</p><div class="icorow">${ROLES.map(([e, t, end]) => `<button type="button" class="ic role" data-i="role" data-e="${e}"${end ? ' data-end="1"' : ''} aria-label="${e} ${t}">${e}<small>${t}</small></button>`).join('')}</div>
      <p class="icol">По смыслу: в плашке перед номером, в тексте у курсора</p><div class="icorow">${[...TOPIC, ...my].map(e => `<button type="button" class="ic" data-i="put" data-e="${e}" aria-label="${e}">${e}</button>`).join('')}</div>`;
    count(); state();
  }
  function closeIcons() { if (!ipanel) return; ipanel.hidden = true; ipanel.innerHTML = ''; state(); }
  // каретка в конец поста, если курсора в нём нет
  const caret = () => { root.focus(); const s = getSelection(); if (s.rangeCount && inside(s.anchorNode)) return s; const r = document.createRange(); r.selectNodeContents(root); r.collapse(false); s.removeAllRanges(); s.addRange(r); return s; };
  const ch = (n, o, d) => n?.nodeType === 3 ? (n.data[o + d] || '') : '';
  // иконка туда, где курсор: пробел перед ней, если она прилипла к слову, и после, если дальше слово.
  // На первой строке плашки иконка встаёт перед номером: другая заменяет прежнюю, та же снимает.
  const put = e => {
    caret(); const { md: text, at } = edMark(root, selMarks()), q = at[0] && quoteIcon(text, at[0].line, e);
    if (q) { redraw(q.text, at.map(p => p && p.line === at[0].line ? { line: p.line, col: Math.max(0, p.col + q.shift) } : p)); changed(); state(); return; }
    const s = getSelection(), r = s.getRangeAt(0), b = ch(r.startContainer, r.startOffset, -1), a = ch(r.endContainer, r.endOffset, 0);
    document.execCommand('insertText', false, (b && !/\s/.test(b) ? ' ' : '') + e + (a && !/[\s.,!?;:)»…]/.test(a) ? ' ' : ''));
    changed(); state();
  };
  // роль: в начало строки с курсором (👇 в конец), повторное нажатие снимает
  const role = (e, end) => {
    caret(); const { md: text, at } = edMark(root, selMarks()); if (!at[0]) return;
    const ls = text.split('\n'), i = at[0].line; while (ls.length <= i) ls.push('');
    const pre = (/^[ \t]*>>?[ \t]?/.exec(ls[i]) || [''])[0], body = ls[i].slice(pre.length); let nb, shift = 0;
    if (end) { const t = body.replace(/[ \t]+$/, ''); nb = t.endsWith(e) ? t.slice(0, -e.length).replace(/[ \t\u00a0]+$/, '') : t + (t ? ' ' : '') + e; }
    else if (body.startsWith(e)) { nb = body.slice(e.length).replace(/^[ \t\u00a0]+/, ''); shift = nb.length - body.length; }
    else { nb = `${e} ${body}`; shift = e.length + 1; }
    ls[i] = pre + nb;
    redraw(ls.join('\n'), at.map(p => p && p.line === i ? { line: i, col: Math.max(0, p.col + shift) } : p)); changed(); state();
  };
  const renumber = () => {
    caret(); const { md: text, at } = edMark(root, selMarks());
    if (!/^[ \t]*>(?!>)/m.test(text)) return hint('Плашек в посте нет. Поставь курсор на строку-вопрос и нажми «Плашка».');
    const nt = numberQuotes(text, true); if (nt === text) return hint('Номера в плашках уже стоят по порядку.');
    redraw(nt, at); changed(); state();
  };
  if (ipanel) {
    ipanel.addEventListener('pointerdown', e => { if (e.target.closest('[data-i]')) e.preventDefault(); });
    ipanel.addEventListener('mousedown', e => { if (e.target.closest('[data-i]')) e.preventDefault(); });
    ipanel.addEventListener('click', e => {
      const b = e.target.closest('[data-i]'); if (!b) return; const k = b.dataset.i;
      if (k === 'close') closeIcons(); else if (k === 'num') renumber(); else if (k === 'role') role(b.dataset.e, !!b.dataset.end); else put(b.dataset.e);
    });
  }
  bar.addEventListener('click', e => { const b = e.target.closest('[data-fmt]'); if (b) cmd[b.dataset.fmt](); });

  // Enter на пустой последней строке плашки выводит из плашки, как в Telegram
  root.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    const s = getSelection(), el = s.anchorNode?.nodeType === 1 ? s.anchorNode : s.anchorNode?.parentElement, bq = el?.closest('blockquote'), line = el?.closest('div');
    if (!bq || !line || line === root || line.textContent.trim() || line !== bq.lastElementChild) return;
    e.preventDefault(); const { md: text, at } = edMark(root, selMarks()); const ls = text.split('\n'); const i = at[0]?.line ?? ls.length - 1;
    if (ls[i] !== undefined) ls[i] = ''; else ls.push('');
    redraw(ls.join('\n'), [{ line: i, col: 0 }]); changed();
  });
  // вставка: только текст; если в нём уже есть разметка (**, ||, >, >>, [слова](адрес)), она сразу оформится
  root.addEventListener('paste', e => {
    const t = e.clipboardData?.getData('text/plain'); if (t == null) return; e.preventDefault();
    if (!/\n|\*\*|\|\||\]\(https?:|^\s*>/.test(t)) { document.execCommand('insertText', false, t); return; }
    document.execCommand('insertHTML', false, edHtml(t));
    const { md: text, at } = edMark(root, selMarks()); redraw(text, at); changed();
  });
  // нажатие на ссылку в посте открывает её адрес для правки
  root.addEventListener('click', e => { const a = e.target.closest('a'); if (a && inside(a)) { e.preventDefault(); openLink(a); } });

  // Ссылка: поле адреса прямо под кнопками
  function openLink(a) {
    closeIcons(); const s = getSelection(); if (!a && inside(s.anchorNode)) a = (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement).closest('a');
    if (a && !inside(a)) a = null;
    if (!a && !saved) { root.focus(); saved = getSelection().rangeCount ? getSelection().getRangeAt(0).cloneRange() : null; }
    const words = a ? a.textContent : saved ? saved.toString().trim() : '';
    panel.hidden = false;
    panel.innerHTML = `<label class="f" for="lnkU" style="margin-top:0">Адрес ссылки</label>
      <input type="url" id="lnkU" inputmode="url" autocomplete="off" placeholder="https://…" value="${esc(a ? a.getAttribute('href') : '')}">
      <label class="f" for="lnkT">Слова, которые увидит читатель</label>
      <input type="text" id="lnkT" value="${esc(words)}" placeholder="Например: записаться на консультацию">
      <p class="mut lnkhelp">${a ? 'Поменяй адрес или слова и нажми «Готово».' : words ? 'Вставь адрес, нажми «Готово», и выделенные слова станут ссылкой.' : 'Совет: сначала выдели в посте слова, которые станут ссылкой. Или напиши их здесь, и ссылка встанет туда, где курсор.'}</p>
      <div class="lnkrow"><button type="button" class="btn" data-l="ok">Готово</button>${a ? '<button type="button" class="btn alt" data-l="off">Убрать ссылку</button>' : ''}<button type="button" class="btn alt" data-l="no">Отмена</button></div><p class="note warn" id="lnkErr" hidden></p>`;
    const u = panel.querySelector('#lnkU'); u.focus();
    panel.onclick = e => {
      const k = e.target.closest('[data-l]')?.dataset.l; if (!k) return;
      if (k === 'no') return closeLink();
      if (k === 'off') { a.replaceWith(...a.childNodes); closeLink(); return changed(); }
      let url = u.value.trim(), w = panel.querySelector('#lnkT').value.trim(); const err = panel.querySelector('#lnkErr');
      if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url.replace(/^\/+/, '');
      if (!okUrl(url) || !/^https?:\/\/[^/\s]+\.[^/\s]+/i.test(url)) { err.hidden = false; err.textContent = 'Проверь адрес: он должен быть похож на https://site.kz или t.me/kanal, без пробелов.'; return u.focus(); }
      if (!w) w = url.replace(/^https?:\/\//i, '');
      if (a) { a.setAttribute('href', url); if (a.textContent !== w) a.textContent = w; closeLink(); return changed(); }
      root.focus(); const s = getSelection(); s.removeAllRanges(); if (saved && inside(saved.startContainer)) s.addRange(saved); else { const r = document.createRange(); r.selectNodeContents(root); r.collapse(false); s.addRange(r); }
      document.execCommand('insertHTML', false, `<a href="${esc(url)}">${esc(w)}</a>`);
      closeLink(); changed();
    };
    panel.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); panel.querySelector('[data-l="ok"]').click(); } if (e.key === 'Escape') closeLink(); };
  }
  function closeLink() { panel.hidden = true; panel.innerHTML = ''; }
  return { set: text => { root.innerHTML = edHtml(text); closeLink(); closeIcons(); }, detach: () => document.removeEventListener('selectionchange', state) };
}
