import { Player, wake, buildTimeline, voLines, voText, voFast, drawSlide, drawSample, loadFonts, inkOn, words, W, H, PALETTES, FONTS, STYLES } from './engine.js?v=2612270906';
import { FX_LIST, CUT_LIST, MUSIC_LIST, BPM, fxBuffer } from './sound.js?v=2612270906';
import { listen, record, browserCanListen } from './voice.js?v=2612270906';
import { NICHES, IDEAS } from './ideas.js?v=2612270906';
import { tgHtml, tgPlain } from './tgfmt.js?v=2612270906';
import { edAttach } from './postedit.js?v=2612270906';
import { ANGLES } from './angles.js?v=2612270906';
import { keyWord, gentle, sayCaption, shortQ } from './textkit.js?v=2612270906';

const $ = (s, r = document) => r.querySelector(s), app = $('#app'), bar = $('#bar');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c;
const KEY = 'masterkont1', AI = document.querySelector('meta[name="mk-ai"]')?.content || ''; // адрес ИИ-помощника, пусто: ещё не подключён
const API = AI ? new URL(AI).origin : '', TG = () => window.Telegram?.WebApp, INIT = () => TG()?.initData || ''; // INIT не пустой, только если Мастерконт открыт из бота
const sure = t => INIT() && TG().showConfirm ? new Promise(r => TG().showConfirm(t, r)) : Promise.resolve(confirm(t)); // в Telegram обычное окно подтверждения может не появиться
const mini = async body => { const r = await fetch(API + '/api/mini', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, init: INIT() }) }); const d = await r.json().catch(() => ({ error: 'net' })); return r.ok ? d : { error: d.error || 'net' }; };
const FRESH = { handle: '', tags: '', color: '#C8E6D0', pal: '', font: 'wide', dest: 'reels', format: 'steps', topic: '', body: '', cta: '', hook: '', scenes: [], target: 35, style: 'big', pos: 'low', trans: 'zoom', pace: 'dyn', bar: true, fx: 'riser', cut: 'whoosh', music: 'calm', vol: 0.5, keep: false, out: 'full', vo: '', tsub: true, caps: null, niche: 'me', blog: '', code: '', ai: [], sources: [], check: [], tonePosts: '', toneAns: [], toneOn: false };
let S = { ...FRESH }; try { S = { ...FRESH, ...JSON.parse(localStorage.getItem(KEY)) }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
let media = [], own = null, ownName = '', result = null, player = null, screen = 'home', tab = 'text', busy = false, backTo = 'home';
const touch = () => { if (result) dropResult(); result = null; S.mids = media.map(m => m.id); save(); }; // любая правка: ролик надо собрать заново
// Журнал загрузки внутри Telegram (20.12, айфон: «не загружаются»): короткие шаги уходят на сервер в журнал Vercel.
// Только шаг, тип и размер файлов, время. Имён файлов, текстов и содержимого нет.
const VER = (import.meta.url.match(/v=(\d+)/) || [])[1] || '';
const dbg = (ev, data = {}) => { if (!INIT() || !API) return; try { fetch(API + '/api/mini', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ act: 'log', init: INIT(), ev, data: { pf: TG()?.platform || '', ...data }, v: VER, at: Math.round(performance.now()) }) }).catch(() => {}); } catch {} };
const fsz = f => [f.type || '?', Math.round(f.size / 1e5) / 10];

// Фото и видео черновика лежат в памяти браузера (IndexedDB), чтобы после закрытия Мастерконта их не выбирать заново.
// Никуда не отправляются. Если памяти не хватит, черновик просто останется без них.
// Внутри Telegram на айфоне окну дают мало памяти: большое видео в IndexedDB его роняло (20.12), поэтому там запоминаем
// только фото, и всё пишем по одному файлу уже после того, как файлы открыты. Любая заминка базы не держит экран дольше 4 с.
let dbp;
const idb = (mode, fn) => (dbp ||= new Promise((ok, no) => { setTimeout(() => no(new Error('idb timeout')), 4000); const r = indexedDB.open('masterkont', 1); r.onupgradeneeded = () => r.result.createObjectStore('media', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }))
  .then(db => new Promise((ok, no) => { const tx = db.transaction('media', mode), r = fn(tx.objectStore('media')); tx.oncomplete = () => ok(r?.result); tx.onerror = tx.onabort = () => no(tx.error); }));
const keepable = f => !/video|\.(mov|mp4|m4v|webm)$/i.test(f.type + f.name) ? f.size <= 25 * MB : !INIT() && f.size <= 150 * MB;
let keepQ = Promise.resolve();
const keepFile = (id, file) => { if (keepable(file)) keepQ = keepQ.then(() => idb('readwrite', st => st.put({ id, name: file.name, type: file.type, blob: file }))).catch(e => console.warn('idb', e?.name)); };
const dropFile = id => idb('readwrite', st => st.delete(id)).catch(() => {});
// Готовый ролик тоже лежит в памяти браузера до следующей сборки или правки: отвлеклась, вернулась, а он ждёт на главной.
// Внутри Telegram ролик лёгкий (720×1280, около 5 МБ за 35 с), поэтому храним до 20 МБ; в браузере до 80 МБ.
const RID = '__result';
function keepResult() {
  const b = result?.blob, r = result; if (!b || b.size > (INIT() ? 20 : 80) * 1048576) return;
  keepQ = keepQ.then(() => idb('readwrite', st => st.put({ id: RID, blob: b, type: b.type, mp4: !!r.mp4, sec: r.sec, out: r.out || '', at: Date.now() })))
    .then(() => dbg('result-keep', { mb: Math.round(b.size / 1e5) / 10 }), e => dbg('result-keep-err', { m: e?.name || String(e) }));
}
const dropResult = () => { keepQ = keepQ.then(() => idb('readwrite', st => st.delete(RID))).catch(() => {}); };
async function restoreResult() {
  if (result || !S.made) return;
  let r; try { r = await idb('readonly', st => st.get(RID)); } catch { return; }
  if (!r?.blob || result) return;
  const ext = r.mp4 ? 'mp4' : 'webm';
  result = { blob: r.blob, mp4: r.mp4, sec: r.sec, out: r.out || '', url: URL.createObjectURL(r.blob), file: new File([r.blob], `masterkont-reels.${ext}`, { type: r.blob.type || r.type }) };
  dbg('result-restore', { mb: Math.round(r.blob.size / 1e5) / 10 });
  if (['home', 'pub'].includes(screen)) V[screen]();
}
const dropAll = () => idb('readwrite', st => st.clear()).catch(() => {});
let restoring = null;
async function restoreMedia() {
  if (!S.mids?.length || media.length) return;
  let recs = []; try { recs = await idb('readonly', st => st.getAll()) || []; } catch { return; }
  const by = new Map(recs.map(r => [r.id, r])), got = [];
  for (const id of S.mids) {
    const r = by.get(id); if (!r) continue;
    if (!keepable({ type: r.type || r.blob?.type || '', name: r.name || '', size: r.blob?.size || 0 })) { dropFile(id); continue; } // видео, сохранённые внутри Telegram до 20.12 днём
    const m = await addFile(new File([r.blob], r.name || 'file', { type: r.type || r.blob.type }), id); if (m) got.push(m); }
  if (!media.length) media = got; S.mids = media.map(m => m.id); save();
}

const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2800); };

/* ---------- тексты ---------- */
const FORMATS = {
  steps: { n: 'Пошагово', t: 'Reels без съёмочной группы', ph: 'Каждый шаг с новой строки:\nВозьми три видео из галереи\nОдна мысль на один экран\nДобавь призыв в конце', h: (T, n) => [`${T}: *${n} ${plural(n, 'шаг', 'шага', 'шагов')}*`, `${T}: *с чего начать*`, `Сохрани себе. ${T}: *всё по шагам*`] },
  errors: { n: 'Ошибки', t: 'Первый Reels', ph: 'Каждая ошибка с новой строки', h: (T, n) => [`${T}: *${n} ${plural(n, 'ошибка', 'ошибки', 'ошибок')}*`, `${T}. *Проверь,* нет ли у тебя этих ошибок`, `${T}: *где чаще всего ошибаются*`] },
  myth: { n: 'Миф и правда', t: 'Для Reels нужна дорогая камера', ph: 'Первая строка: миф\nВторая строка: правда', h: T => [`${T}: *миф или правда?*`, `${T}. В это *верят многие*`, `Давай проверим. *${T}*`] },
  story: { n: 'Моя история', t: 'Мой первый Reels', ph: 'Что было, что произошло, чем закончилось', h: T => [`${T}. *Моя история*`, `${T}: *как это было у меня*`, `${T}. *Честно, как было*`] },
  answer: { n: 'Ответ на вопрос', t: 'Как снять Reels без студии', ph: 'Короткий ответ, потом пояснение', h: T => [`Меня часто спрашивают. *${T}?*`, `${T}? *Отвечаю коротко*`, `Вопрос дня. *${T}?*`] },
  before: { n: 'Было и стало', t: 'Мой блог за месяц', ph: 'Что было, что изменилось, что стало', h: T => [`${T}: *было и стало*`, `Смотри, что изменилось. *${T}*`, `${T}. *Покажу разницу*`] },
};
const parse = s => { // *слово* в тексте означает выделение
  const hl = []; let on = false;
  const list = words(s).map((w, i) => { if (w.startsWith('*')) on = true; if (on) hl.push(i); if (/\*[.,!?:;»"]*$/.test(w)) on = false; return w.replaceAll('*', ''); });
  return { text: list.join(' '), hl };
};
const autoHl = t => { const b = keyWord(words(t), S.topic); return b < 0 ? [] : [b]; };
const bodyLines = () => {
  let L = S.body.split('\n').map(x => x.trim()).filter(Boolean);
  L = L.flatMap(x => words(x).length > 14 ? x.match(/[^.!?…]+[.!?…]*/g).map(y => y.trim()).filter(Boolean) : [x]);
  return L.flatMap(x => { const w = words(x); if (w.length <= 16) return [x]; const k = Math.ceil(w.length / 12), n = Math.ceil(w.length / k); return Array.from({ length: k }, (_, i) => w.slice(i * n, (i + 1) * n).join(' ')); });
};
const hooks = () => { const T = S.topic.trim().replace(/[.?!]+$/, ''), n = bodyLines().length || 3; return T ? FORMATS[S.format].h(/^.[A-ZА-ЯЁ]/.test(T) ? T : T[0].toUpperCase() + T.slice(1), n) : []; };
function makeScenes() {
  const hk = parse(S.hook), out = [{ role: 'hook', ...hk, hl: hk.hl.length ? hk.hl : autoHl(hk.text) }];
  bodyLines().forEach(t => { const p = parse(t); out.push({ role: 'body', ...p, hl: p.hl.length ? p.hl : autoHl(p.text) }); });
  if (S.cta.trim()) { const p = parse(S.cta); out.push({ role: 'cta', ...p, hl: p.hl.length ? p.hl : autoHl(p.text) }); }
  S.scenes = out; S.caps = null; softLook(); touch();
}
// Чувствительная тема или автор-психолог: темп спокойный, без ударов и вспышек. Что человек выбрал сам, не трогаем.
const SOFT = { pace: 'calm', fx: 'none', cut: 'none' };
function softLook() {
  if (S.lookMine || (!S.soft && ['pace', 'fx', 'cut'].some(k => S[k] !== FRESH[k]))) return; const soft = gentle(`${S.topic}\n${S.body}`, S.whoIs || '');
  if (soft && !S.soft) Object.assign(S, { was: { pace: S.pace, fx: S.fx, cut: S.cut } }, SOFT, { soft: true }); else if (!soft && S.soft) Object.assign(S, S.was || {}, { soft: false });
}
function makeCaps() {
  const t = r => S.scenes.filter(s => s.role === r && s.text.trim()).map(s => s.text.trim()), hook = t('hook')[0] || '', cta = t('cta')[0] || '', pts = t('body');
  const tags = words(S.tags.replace(/[,;]/g, ' ')).map(w => '#' + w.replace(/^#+/, '')).filter(w => w.length > 1).slice(0, 5).join(' ');
  const j = a => a.filter(Boolean).join('\n\n');
  const full = j([hook, pts.map(x => '• ' + x).join('\n'), cta]);
  // Threads берёт строго до 500 знаков: если полный текст длиннее, остаются первая фраза и призыв.
  const tgFull = j([hook && `**${hook}**`, pts.map(x => '• ' + x).join('\n'), cta]); // в Telegram первая строка жирным, остальным соцсетям разметка не нужна
  // ролик из раскладки поста: в Instagram и TikTok глубокая подпись, к ней слова темы хештегами (всего до 5)
  const pc = S.postCap?.caption?.trim(), ptags = pc ? [...new Set([...tags.split(' ').filter(Boolean), ...(S.postCap.tags || []).map(w => '#' + w.replace(/[^\p{L}\d_]/gu, ''))])].filter(w => w.length > 1).slice(0, 5).join(' ') : '';
  const told = sayCaption(S.scenes); // сценарий со словами вслух: подпись раскрывает ролик, а не повторяет надписи
  S.caps = { ig: pc ? j([pc, ptags]) : told ? j([told, cta, tags]) : j([full, tags]), tt: pc ? j([pc, ptags]) : j([hook, cta, tags]), tg: tgFull, th: full.length <= 500 ? full : j([hook, cta]).slice(0, 500) }; save();
}

// У старых черновиков нет подписи для Threads: добавляем только её, подписи, которые человек уже правил, не трогаем.
function capsTh() { if (S.caps?.th !== undefined) return; const old = S.caps; makeCaps(); if (old) { Object.assign(S.caps, old, { th: S.caps.th }); save(); } }

/* ---------- материалы ---------- */
let uid = 0;
async function addFile(file, keep) { // keep: id файла, который уже лежит в памяти браузера
  const id = keep || 'm' + Date.now().toString(36) + (++uid), url = URL.createObjectURL(file), isV = file.type.startsWith('video') || /\.(mov|mp4|m4v|webm)$/i.test(file.name);
  const toCanvas = (src, w, h, max) => { const k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c; };
  try {
    if (!isV) {
      const im = new Image(); im.src = url;
      try { await im.decode(); } catch (e) { // HEIC с айфона понимает только Safari, в остальных браузерах переводим в JPG прямо на устройстве
        if (!/hei[cf]/i.test(file.type + file.name)) throw e;
        const { heicTo } = await import('https://cdn.jsdelivr.net/npm/heic-to@1.6.7/dist/heic-to.min.js'), u = URL.createObjectURL(await heicTo({ blob: file, type: 'image/jpeg', quality: 0.92 }));
        im.src = u; await im.decode(); URL.revokeObjectURL(u);
      }
      const img = toCanvas(im, im.naturalWidth, im.naturalHeight, 2400); URL.revokeObjectURL(url); return { id, type: 'photo', name: file.name, img, file: keep ? null : file };
    }
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = no; setTimeout(no, 20000); v.load(); });
    if (!v.videoWidth) throw 0;
    await wake(v);
    await new Promise(ok => { v.onseeked = ok; v.currentTime = Math.min(1, v.duration * 0.15); setTimeout(ok, 3000); });
    if (v.requestVideoFrameCallback) await new Promise(ok => { v.requestVideoFrameCallback(ok); setTimeout(ok, 400); });
    const poster = toCanvas(v, v.videoWidth, v.videoHeight, 1920), duration = v.duration; v.removeAttribute('src'); v.load();
    return { id, type: 'video', name: file.name, url, duration, poster, file: keep ? null : file };
  } catch { URL.revokeObjectURL(url); return null; }
}

/* ---------- фотобанк на шаге «Фото и видео» ---------- */
// Поиск в Pixabay через наш сервер; нажатый вариант скачивается на телефон и встаёт в ролик последним, как свой файл.
let STK = null; // {q, kind: 'video' | 'photo', list, page, busy, added: {id}, load: {id}}
const stkHtml = () => { const site = STK.list[0]?.site || 'Pixabay';
  return `<h2>Фотобанк</h2><div class="row brq"><input type="text" id="stq" value="${esc(STK.q)}" placeholder="Что показать? Например: ноутбук на столе" aria-label="Что найти в фотобанке"><button class="btn alt" data-act="stfind">Найти</button></div>
  ${STK.hints === null ? '<p class="mut" role="status">Читаю текст ролика и подбираю, что искать…</p>' : STK.hints?.length ? `<p class="mut">Что можно поискать по твоему тексту:</p>${sel(STK.hints.map((h, i) => [String(i), esc(h.ru)]), STK.hint, 'sthint')}` : '<p class="mut">Ищи по 1–3 словам о том, что видно в кадре: «уставшая женщина», «чашка чая».</p>'}
  ${sel([['video', 'Видео'], ['photo', 'Фото']], STK.kind, 'stkind')}
  ${STK.busy && !STK.list.length ? '<p class="mut" role="status">Ищу…</p>' : ''}
  ${STK.list.length ? `<div class="stg">${STK.list.map((v, k) => `<button class="brv${STK.added[v.id] ? ' on' : ''}" data-act="stadd" data-v="${k}" aria-label="${v.kind === 'photo' ? 'Фото' : 'Видео'} ${k + 1}${STK.added[v.id] ? ', уже в ролике' : ''}"><img src="${esc(v.img)}" alt="" loading="lazy">${STK.load[v.id] ? '<i>загружаю…</i>' : STK.added[v.id] ? '<i>✓ в ролике</i>' : v.kind === 'video' ? `<i>${Math.round(v.dur)} с</i>` : ''}</button>`).join('')}</div>
  <button class="chip" data-act="stmore"${STK.busy ? ' disabled' : ''}>${STK.busy ? 'Ищу…' : 'Ещё варианты'}</button>` : ''}
  <p class="mut">Нажми на вариант, и он встанет в ролик последним. Видео и фото: <a href="${site === 'Pexels' ? 'https://www.pexels.com' : 'https://pixabay.com'}" target="_blank" rel="noopener">${esc(site)}</a>, бесплатно.</p>`; };
function stBind() { const q = $('#stq'); if (!q) return; q.oninput = e => { STK.q = e.target.value; STK.en = ''; STK.hint = ''; }; q.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); A.stfind(); } }; }
function stDraw() { const el = $('#stk'); if (!el) return; el.innerHTML = stkHtml(); stBind(); }
// Что искать: ИИ по тексту ролика называет 3–6 предметов и действий, которые можно показать. Не ответил: человек пишет сам.
async function stHints() {
  const me = STK, segs = S.scenes.filter(s => s.role !== 'cta' && s.text.trim()).map((s, i) => ({ i, text: `${s.text}${s.say ? `. ${s.say}` : ''}`.slice(0, 300), d: 5 }));
  let list = []; if (segs.length >= 3) try { list = (await talkApi(JSON.stringify({ act: 'broll', names: true, segs: [{ i: 90, text: S.topic || 'Начало', d: 1 }, ...segs, { i: 91, text: 'Конец', d: 1 }] }), true)).broll || []; } catch {}
  if (STK !== me) return; me.hints = list.filter((h, i) => h.ru && h.q && list.findIndex(x => x.ru === h.ru) === i);
  if (me.q || me.busy) return stDraw(); if (me.hints.length) return A.sthint('0'); stDraw(); if (screen === 'media') $('#stq')?.focus();
}
async function stFind(page) {
  if (!STK || STK.busy) return; STK.busy = true; if (page === 1) STK.list = []; stDraw();
  try {
    const d = await talkApi(JSON.stringify({ act: 'stock', q: STK.en || STK.q, page, n: 9, kind: STK.kind, lite: true }), true);
    const fresh = (d.list || []).filter(x => !STK.list.some(y => y.id === x.id));
    if (!fresh.length) toast(page > 1 ? 'Больше вариантов нет.' : 'Ничего не нашлось. Попробуй другими словами.');
    else { STK.list = [...STK.list, ...fresh]; STK.page = page; }
    dbg('stock-find', { n: fresh.length, page, kind: STK.kind });
  } catch (e) { toast(TALK_ERR[e.code] || TALK_ERR.stock); }
  finally { if (STK) { STK.busy = false; stDraw(); } }
}
// Файл варианта: напрямую из фотобанка, а если браузеру его не дают, через наш сервер (подходит для фото, до 4 МБ).
async function stBlob(it) {
  try { const r = await fetch(it.src); if (r.ok) return await r.blob(); } catch {}
  const r = await fetch(API + '/api/talk', { method: 'POST', headers: { 'content-type': 'application/json', ...auth() }, body: JSON.stringify({ act: 'stockfile', url: it.src }) });
  if (!r.ok) throw new Error('proxy ' + r.status); return r.blob();
}
async function stAdd(k) {
  const it = STK?.list[k]; if (!it || STK.load[it.id]) return;
  if (STK.added[it.id]) return toast('Этот вариант уже в ролике.');
  STK.load[it.id] = 1; stDraw(); const t0 = performance.now();
  try {
    const b = await stBlob(it), video = it.kind === 'video';
    const type = /^(image|video)\//.test(b.type) ? b.type : video ? 'video/mp4' : 'image/jpeg';
    const m = await addFile(new File([b], `${(it.site || 'stock').toLowerCase()}-${it.id}.${video ? 'mp4' : 'jpg'}`, { type }));
    if (!m) throw new Error('open');
    m.by = it.by; m.site = it.site; media.push(m); STK.added[it.id] = 1; touch(); if (m.file) keepFile(m.id, m.file); m.file = null;
    dbg('stock-add', { kind: it.kind, mb: +(b.size / 1048576).toFixed(1), ms: Math.round(performance.now() - t0) });
  } catch (e) { dbg('stock-add-bad', { kind: it.kind, e: String(e?.message || e).slice(0, 60) }); toast('Не получилось загрузить этот вариант. Попробуй другой.'); }
  if (STK) delete STK.load[it.id];
  if (screen === 'media') { const y = scrollY; V.media(); scrollTo(0, y); }
}

/* ---------- экраны ---------- */
const FLOW = ['idea', 'text', 'media', 'edit', 'ok', 'publish'];
const TITLES = { talk: 'Рилс из разговора', home: 'Мастерконт', idea: 'Тема', text: 'Текст на экране', media: 'Фото и видео', edit: 'Монтаж', ok: 'Проверка', publish: 'Публикация', carousel: 'Карусель', ideas: 'Идеи на сегодня', tone: 'Языковой стиль', who: 'Кто ты', cases: 'Мои кейсы', spread: 'Один пост, три соцсети', style: 'Стиль', pub: 'Публикация', scenario: 'Сценарий рилс', post: 'Текст', draw: 'Картинка' };
const srcBox = () => srcOf(S);
const srcOf = X => (X.check?.length ? `<div class="note warn"><b>Проверь перед публикацией</b><ul style="margin:6px 0 0;padding-left:20px">${X.check.map(c => `<li>${esc(c)}</li>`).join('')}</ul><p class="mut" style="margin:6px 0 0">Подтверждения этому я не нашёл. Проверь или убери из текста.</p></div>` : '') + (X.sources?.length ? `<div class="note"><b>Источники фактов</b><ol style="margin:6px 0 0;padding-left:20px">${X.sources.map(x => `<li><button type="button" class="lnk" data-act="openurl" data-v="https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(x.pmid)}/">${esc(x.title)}</button>${x.year ? ` (${esc(x.year)})` : ''}</li>`).join('')}</ol></div>` : '');
const sel = (list, cur, act) => `<div class="chips">${list.map(([v, n]) => `<button class="chip ${v === cur ? 'on' : ''}" data-act="${act}" data-v="${v}">${n}</button>`).join('')}</div>`;

const FILM = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M3 11h18M7 7l2 4M12 7l2 4M17 7l2 4"/></svg>';
const PIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 9"/></svg>';
const LINES = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6h14M5 11h14M5 16h9"/></svg>';
const SEND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12 20 4l-6 16-3-6z"/></svg>';
const TALK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v10H9l-5 4z"/></svg>';
const SLIDES = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="13" height="15" rx="2"/><path d="M19 7v11M22 9v7"/></svg>';
const FOLDER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM7 12h10M7 15.5h6"/></svg>';
const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>';
const BULB = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M8.5 15c-1.7-1.2-2.8-3-2.8-5.2a6.3 6.3 0 0 1 12.6 0c0 2.2-1.1 4-2.8 5.2z"/></svg>';
const mic = (k, name) => `<button class="mic" data-act="dict" data-v="${k}" aria-label="Надиктовать: ${name}">${MIC}</button>`;
const says = (k, name, field) => `<div class="fm">${field}${mic(k, name)}</div>`;

const thumbs = (list = media) => `<div class="grid">${list.map((m, i) => `<div class="th" data-i="${i}"><b>${i + 1}</b>${m.type === 'video' ? `<em>${Math.round(m.duration)} с</em>` : ''}<div><button data-act="mv" data-v="${i},-1" aria-label="Поставить раньше" ${i ? '' : 'disabled'}>←</button><button data-act="rm" data-v="${i}" aria-label="Убрать">✕</button><button data-act="mv" data-v="${i},1" aria-label="Поставить позже" ${i < list.length - 1 ? '' : 'disabled'}>→</button></div></div>`).join('')}</div>`;
function paintThumbs() { app.querySelectorAll('.th').forEach(e => { const m = media[+e.dataset.i], s = m.img || m.poster, c = document.createElement('canvas'); c.width = 240; c.height = 373; const k = Math.max(240 / s.width, 373 / s.height); c.getContext('2d').drawImage(s, (240 - s.width * k) / 2, (373 - s.height * k) / 2, s.width * k, s.height * k); e.prepend(c); }); }
// Выбор файлов: max ограничивает общее число (карусель берёт до 6), done перерисовывает экран.
function bindFiles(max, label, done) {
  const f = $('#fl'); if (!f) return;
  f.onclick = () => dbg('pick', { screen, have: media.length });
  f.onchange = async e => {
    let fs = [...e.target.files], bad = [], cut = 0; dbg('files', { n: fs.length, f: fs.map(fsz), screen, have: media.length }); if (!fs.length) return; const was = screen;
    if (max && media.length + fs.length > max) { cut = media.length + fs.length - max; fs = fs.slice(0, Math.max(0, max - media.length)); }
    foot(`<button class="btn" disabled>Открываю файлы…</button>`);
    const got = []; try {
    for (const [i, f] of fs.entries()) { if (fs.length > 1 && screen === was) foot(`<button class="btn" disabled>Открываю файл ${i + 1} из ${fs.length}…</button>`); const t0 = performance.now(), m = await addFile(f); dbg(m ? 'file-ok' : 'file-bad', { i, f: fsz(f), ms: Math.round(performance.now() - t0) }); m ? (media.push(m), got.push(m)) : bad.push(f.name); }
    } catch (err) { console.error('files', err); toast(`Не получилось открыть файлы: ${String(err?.message || err).slice(0, 80)}`); }
    e.target.value = ''; touch(); for (const m of got) { if (m.file) keepFile(m.id, m.file); m.file = null; }
    dbg('files-done', { got: got.length, bad: bad.length, media: media.length, screen, was });
    if (screen !== was) return; done();
    if (cut) toast(`${label}: до ${max} фото и видео. Лишние ${cut} не добавил.`);
    if (bad.length) app.insertAdjacentHTML('beforeend', `<div class="note warn">Не открылось: ${esc(bad.join(', '))}. На айфоне помогает так: Настройки → Камера → Форматы → Наиболее совместимые, и снять заново. Или возьми файл в формате MP4 или JPG.</div>`);
  };
}
// Фото для экрана или слайда: само (подбирается по порядку), без фото или конкретный файл. Карусель берёт первые 6.
const picOf = s => s.pid === undefined ? 'auto' : s.pid === '' ? 'none' : media.some(m => m.id === s.pid) ? s.pid : 'auto';
const picChips = i => media.length ? `<div class="chips pics"><span class="mut">Фото:</span>${[['auto', 'Само'], ['none', 'Без фото'], ...(screen === 'carousel' ? media.slice(0, 6) : media).map((m, k) => [m.id, String(k + 1)])].map(([v, n]) => `<button class="chip sm ${picOf(S.scenes[i]) === v ? 'on' : ''}" data-act="pic" data-v="${i},${v}">${n}</button>`).join('')}</div>` : '';
// Экран пополам «было / стало»: слева выбранное здесь фото, справа фото экрана из строки «Фото».
const splitChips = i => { const s = S.scenes[i]; if (s.role !== 'body' || media.length < 2) return ''; const cur = media.some(m => m.id === s.bid) ? s.bid : '';
  return `<div class="chips pics"><span class="mut">Пополам, слева «было»:</span>${[['', 'Нет'], ...media.map((m, k) => [m.id, String(k + 1)])].map(([v, n]) => `<button class="chip sm ${cur === v ? 'on' : ''}" data-act="bpic" data-v="${i},${v}">${n}</button>`).join('')}</div>${cur ? '<p class="mut tip">Справа будет «стало»: фото из строки «Фото».</p>' : ''}`; };
const slideItem = (s, i) => { const six = media.slice(0, 6), p = picOf(s); if (p === 'none') return null; if (p !== 'auto') return media.find(m => m.id === p); return s.role === 'cta' || !six.length ? null : six[i % six.length]; };
const moveBtns = i => { const s = S.scenes[i], b = S.scenes.map((x, k) => x.role === 'body' ? k : -1).filter(k => k >= 0); return s.role === 'body' ? `<span><button data-act="smv" data-v="${i},-1" aria-label="Выше" ${i > b[0] ? '' : 'disabled'}>↑</button><button data-act="smv" data-v="${i},1" aria-label="Ниже" ${i < b.at(-1) ? '' : 'disabled'}>↓</button><button data-act="del" data-v="${i}">Убрать</button></span>` : ''; };

const V = {
  home() {
    const can = S.scenes.length > 1, car = S.dest === 'carousel', P = PALETTES[S.pal];
    const item = (act, v, icon, b, span) => `<button class="go" data-act="${act}" data-v="${v}"><i>${icon}</i><div><b>${b}</b><span>${span}</span></div></button>`;
    app.innerHTML = `<h1>Я твой контент-конвейер</h1><p>От идеи до готового рилса, карусели и поста: твоими словами и в твоём стиле.</p><div id="acc">${noAccess ? accessNote() : ''}</div>
    ${AI && S.whoOk === false && !noAccess ? item('go', 'who', '?', 'Начни отсюда: кто ты', 'Расскажи о себе, и темы с текстами будут под тебя').replace('class="go"', 'class="go main"') : ''}
    ${result ? `<button class="go main" data-act="go" data-v="publish"><i>▶</i><div><b>Готовый ролик</b><span>${Math.round(result.sec)} сек. ${INIT() ? 'Прислать себе в чат или опубликовать в канал' : 'Сохранить или отправить в соцсеть'}</span></div></button>` : ''}
    ${can ? `<button class="go${result ? '' : ' main'}" data-act="go" data-v="${car ? 'carousel' : 'text'}"><i>✎</i><div><b>Продолжить черновик</b><span>${car ? 'Карусель: ' : ''}${esc(S.scenes[0].text)}</span></div></button>` : ''}
    ${item('go', 'ideas', BULB, 'Идеи на сегодня', 'Темы под твой блог и пример текста')}
    ${item(can ? 'go' : 'start', 'carousel', SLIDES, 'Карусель', can ? 'Слайды из текста черновика, до 6 фото и видео' : 'До 6 фото и видео, текст на каждом слайде')}
    ${AI ? item('go', 'scenario', FILM, 'Сценарий рилс', 'Что снять в каждом кадре и что сказать') : ''}
    ${item('start', 'new', '▶', 'Рилс из фото и видео', '30–40 секунд: с титрами и музыкой или под твою озвучку')}
    ${AI ? item('go', 'talk', TALK, 'Рилс из видео с разговором', 'Говори как есть: уберу паузы и «э-э», добавлю титры') : ''}
    ${item('go', 'style', 'Аа', 'Стиль', `${P ? P.n : 'Свой цвет'}, шрифт «${(FONTS[S.font] || FONTS.wide).n}»`)}
    ${AI ? item('go', 'post', LINES, 'Текст', 'Пост для канала твоим голосом') : ''}
    ${AI ? item('drawFrom', 'home', PIC, 'Картинка', 'Нарисую по описанию, без надписей') : ''}
    ${AI ? item('go', 'cases', FOLDER, 'Мои кейсы', 'Случаи из практики для постов и тем') : ''}
    ${item('go', 'pub', SEND, 'Публикация', 'Канал в Telegram, ролик и карусель')}`;
    whoPeek();
    if (INIT() && chan === undefined) checkChan(); // внутри Telegram сразу видно, есть ли доступ
  },
  idea() {
    const h = hooks(), car = S.dest === 'carousel';
    if (h.length && !h.includes(S.hook) && !S.ownHook) S.hook = h[0];
    app.innerHTML = `<button class="go" data-act="dict" data-v="idea"><i>${MIC}</i><div><b>Надиктовать идею</b><span>${S.topic.trim() ? 'После каждой мысли делай паузу на пару секунд' : 'Назови тему, сделай паузу и рассказывай'}</span></div></button>
    <button class="go" data-act="go" data-v="ideas"><i>${BULB}</i><div><b>Подобрать идею</b><span>Темы и пример текста для слайдов</span></div></button>
    <h2 style="margin-top:20px">${car ? 'О чём карусель?' : 'О чём ролик?'}</h2>${says('in-topic', 'тема', `<input type="text" data-in="topic" placeholder="Например: ${FORMATS[S.format].t}" value="${esc(S.topic)}" maxlength="70" aria-label="${car ? 'Тема карусели' : 'Тема ролика'}">`)}
    <label class="f">Формат</label>${sel(Object.entries(FORMATS).map(([k, f]) => [k, f.n]), S.format, 'format')}
    <label class="f" for="bd">О чём расскажем</label>${says('in-body', 'о чём расскажем', `<textarea id="bd" data-in="body" rows="5" placeholder="${esc(FORMATS[S.format].ph)}">${esc(S.body)}</textarea>`)}<p class="mut">Одна строка станет ${car ? 'одним слайдом' : 'одним экраном'}. Можно вставить готовый текст, я сам разобью его на ${car ? 'слайды' : 'экраны'}.</p>
    <label class="f" for="ct">${car ? 'Что сделать на последнем слайде' : 'Что сделать зрителю в конце'}</label>${says('in-cta', 'призыв в конце', `<input type="text" id="ct" data-in="cta" placeholder="Например: Напиши ПЛАН в комментариях" value="${esc(S.cta)}" maxlength="90">`)}
    <div id="hooks">${hookBox()}</div>${srcBox()}
    ${AI ? '<button class="btn alt wide" data-act="write">Предложить текст для слайдов</button><div id="aiBox"></div>' : ''}`;
    foot(`<button class="btn" data-act="build">${S.dest === 'carousel' ? 'Разложить по слайдам' : 'Разбить на экраны'}</button>`);
  },
  ideas() {
    const card = (x, k) => `<div class="sc idea"><b>${esc(x.topic)}</b><p class="mut">${FORMATS[x.format].n}${x.from?.title ? `. По кейсу «${esc(x.from.title)}»` : ''}</p><ol>${[x.hook, ...x.body.split('\n'), x.cta].filter(Boolean).map(t => `<li>${esc(t)}</li>`).join('')}</ol>${x.tip ? `<p class="mut">${esc(x.tip)}</p>` : ''}<p class="mut" style="margin:10px 0 6px">Что из неё сделать?</p><div class="row three">${[...(AI ? [['post', 'Пост']] : []), ['carousel', 'Карусель'], ['reels', 'Рилс']].map(([to, n]) => `<button class="btn alt" data-act="take" data-v="${to},${k}">${n}</button>`).join('')}</div></div>`;
    if (INIT() && daily === undefined) checkChan();
    app.innerHTML = `${AI ? `<h2>Придумать под твой блог</h2>${WH.c === undefined ? '<p class="note" role="status">Загружаю твою карточку…</p>' : whoTop()}<div id="whoBox"></div>
    ${INIT() ? `<label class="tg"><span>Присылать 4 идеи каждое утро в бот, с 8 до 9 по Алматы</span><input type="checkbox" id="dly" ${daily?.on ? 'checked' : ''} ${daily === undefined ? 'disabled' : ''}></label>` : ''}<button class="btn alt wide" data-act="go" data-v="cases" style="margin-bottom:10px">Мои кейсы: добавить живые примеры</button><button class="btn wide" data-act="invent">${S.ai.length ? 'Придумать другие идеи' : 'Придумать идеи'}</button><div id="aiBox"></div>${S.ai.map((x, i) => card(x, 'ai-' + i)).join('')}` : ''}
    <h2>Готовые идеи</h2><p>Выбери направление. В каждой идее уже есть пример текста для слайдов, его можно менять под себя.</p>${sel(NICHES, S.niche, 'niche')}<div style="margin-top:14px">${IDEAS[S.niche].map((x, i) => card(x, S.niche + '-' + i)).join('')}</div>`;
    if (AI && WH.c === undefined) WHO.whoLoad();
  },
  text() {
    app.innerHTML = `<p>Нажми на слово, чтобы выделить его цветом. Нажми ещё раз, чтобы убрать выделение.</p>
    ${S.scenes.map((s, i) => `<div class="sc"><div class="h"><span>Экран ${i + 1}${s.role === 'hook' ? ': первая фраза' : s.role === 'cta' ? ': призыв в конце' : ''}</span>${moveBtns(i)}</div>
      ${s.shot ? `<p class="mut tip"><b>Снять:</b> ${esc(s.shot)}${s.say ? `<br><b>Сказать:</b> ${esc(s.say)}` : ''}</p>` : ''}${says(`sc-${i}`, `текст экрана ${i + 1}`, `<textarea data-sc="${i}" aria-label="Текст экрана ${i + 1}">${esc(s.text)}</textarea>`)}<div class="ws" id="ws${i}">${chips(i)}</div>${picChips(i)}${splitChips(i)}</div>`).join('')}
    <button class="btn alt wide" data-act="add">Добавить экран</button><div id="len"></div>`;
    lenNote(); foot(`${S.made ? '<button class="btn alt" data-act="go" data-v="edit">К монтажу</button>' : ''}<button class="btn" data-act="go" data-v="media">${S.made ? 'Фото и видео' : 'Дальше: фото и видео'}</button>`);
  },
  media() {
    app.innerHTML = `${restoring ? '<p class="note" role="status">Достаю фото и видео черновика…</p>' : ''}<label class="drop">Выбрать фото и видео<span>Можно сразу несколько. Лучше вертикальные, от трёх штук.</span><input type="file" id="fl" accept="image/*,video/*" multiple></label>
    ${!API ? '' : STK ? `<div id="stk" class="stk">${stkHtml()}</div>` : '<button class="btn alt wide" style="margin-top:12px" data-act="stk">Найти в фотобанке</button>'}${API && AI ? '<button class="btn alt wide" data-act="drawFrom" data-v="media">Нарисовать картинку</button>' : ''}
    ${thumbs()}
    <div class="note">${media.length ? `Порядок здесь такой же, как в ролике. Поменять его можно стрелками, а выбрать фото для конкретного экрана на шаге «Текст на экране».${INIT() && media.some(m => m.type === 'video') ? ' Фото Мастерконт запомнит, а видео после закрытия нужно будет выбрать снова.' : ''}` : `Файлы остаются на твоём устройстве и никуда не отправляются. Мастерконт запомнит ${INIT() ? 'фото вместе с черновиком, а видео после закрытия нужно будет выбрать снова' : 'их вместе с черновиком'}.`}</div>`;
    paintThumbs(); stBind(); bindFiles(0, 'Ролик', () => V.media());
    foot(`<button class="btn" data-act="go" data-v="edit">${media.length ? 'Дальше: монтаж' : 'Продолжить без фото и видео'}</button>`);
  },
  edit() {
    app.innerHTML = `<div class="stage"><canvas id="cv" width="${W}" height="${H}"></canvas><button class="pl" data-act="play" aria-label="Смотреть"><i>▶</i></button></div>
    <div class="seek"><span id="now">0:00</span><input type="range" id="sk" min="0" max="1000" value="0" aria-label="Перемотка"><span id="all"></span></div>
    <div id="outb">${outBox()}</div>${S.soft && S.pace === 'calm' ? '<div class="note" id="softn">Тема непростая, поэтому я сделал ролик спокойным: без тряски и резких звуков. Темп можно поменять на вкладке «Вид».</div>' : ''}
    <div class="tabs">${[['text', 'Текст'], ['sound', 'Звук'], ['look', 'Вид']].map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${n}</button>`).join('')}</div><div id="opt">${opts()}</div>`;
    mount(); foot(`<button class="btn" data-act="render">Собрать готовое видео</button>`);
  },
  ok() {
    app.innerHTML = `<div class="stage"><video id="rv" src="${result.url}#t=0.1" controls playsinline></video></div>
    <p class="mut" style="text-align:center;margin-top:10px">${Math.round(result.sec)} сек · ${(result.blob.size / 1048576).toFixed(1)} МБ · ${result.mp4 ? 'MP4' : 'WebM'}${{ clean: ' · без титров и звука', nosub: ' · без титров' }[result.out] || ''}</p>
    ${result.mp4 ? '' : '<div class="note warn">Этот браузер умеет записывать только WebM, а Instagram его не принимает. Открой Мастерконт в Safari или в свежем Chrome, там получится MP4.</div>'}
    <div id="fix" hidden><h2>Что доработать?</h2><div class="chips"><button class="chip" data-act="go" data-v="text">Текст</button><button class="chip" data-act="go" data-v="media">Фото и видео</button><button class="chip" data-act="fix" data-v="sound">Звук</button><button class="chip" data-act="fix" data-v="look">Длину и смену кадров</button><button class="chip" data-act="go" data-v="style">Стиль надписей</button></div><p class="mut" style="margin-top:10px">Поправь что нужно и нажми «Собрать готовое видео»: остальное останется как было.</p></div>`;
    foot(`<button class="btn alt" data-act="${result.talk ? 'go" data-v="talk' : 'showfix'}">На доработку</button><button class="btn" data-act="go" data-v="publish">Утверждаю</button>`);
  },
  publish() {
    capsTh();
    const C = [['ig', 'Instagram', 2200], ['tt', 'TikTok', 2200], ['th', 'Threads', 500], ['tg', 'Telegram', 4096]], can = result && navigator.canShare?.({ files: [result.file] });
    app.innerHTML = `<h2>Готовый ролик</h2><p class="mut">${INIT() ? 'Ролик ждёт на главной до следующей сборки. Чтобы он остался насовсем, пришли его себе в чат.' : 'Ролик ждёт на главной до следующей сборки или правки.'}</p>${outNote()}${voPub()}<div id="tgpub">${pubBox()}</div>${can ? `<button class="btn ${INIT() ? 'alt ' : ''}wide" data-act="share">Отправить в соцсеть</button><p class="mut" style="margin-top:8px">Откроется меню телефона: выбери Instagram, TikTok или Telegram. Подпись скопируй ниже.</p>` : ''}
    ${INIT() ? `<button class="btn alt wide" data-act="tome">Прислать ролик мне в чат</button><p class="mut" style="margin-top:8px">Внутри Telegram кнопка «Сохранить» не работает. Ролик придёт в чат с ботом, оттуда его можно сохранить.</p><div id="mebox"></div>` : '<button class="btn alt wide" data-act="dl">Сохранить видео</button>'}
    <h2>Подписи к публикации</h2>${C.map(([k, n, m]) => `<div class="cap"><div class="h"><b>${n}</b><span id="c${k}"></span></div><textarea data-cap="${k}" data-max="${m}" aria-label="Подпись для ${n}">${esc(S.caps[k])}</textarea>${k === 'tg' ? '<p class="mut" style="margin-top:6px">Звёздочки ** в Telegram станут жирным шрифтом, в посте их не видно.</p>' : ''}<button class="btn alt wide" data-act="copy" data-v="${k}">Скопировать подпись</button></div>`).join('')}
    ${S.postCap?.first ? `<div class="cap"><div class="h"><b>Первый комментарий в Instagram</b></div><textarea data-pc="first" aria-label="Первый комментарий">${esc(S.postCap.first)}</textarea><p class="mut" style="margin-top:6px">Источники к ролику. Когда ролик выйдет, оставь этот комментарий под ним и закрепи.</p><button class="btn alt wide" data-act="pcCopy">Скопировать комментарий</button></div>` : ''}
    ${INIT() ? socSection('video') : '<div class="note">Автопостинг в Instagram, TikTok и Threads работает, когда Мастерконт открыт из бота в Telegram. Здесь ролик можно сохранить или отправить через меню телефона.</div>'}`;
    app.querySelectorAll('[data-cap]').forEach(count); if (INIT() && chan === undefined) checkChan();
    foot(`<button class="btn alt" data-act="go" data-v="carousel">Сделать карусель</button><button class="btn" data-act="go" data-v="home">Готово</button>`);
  },
  carousel() {
    const sc = S.scenes.filter(s => s.text.trim()), n = sc.length, six = media.slice(0, 6);
    app.innerHTML = `<p>${n} ${plural(n, 'слайд', 'слайда', 'слайдов')}. Листай вбок, ниже можно поправить каждый.</p><div class="slides">${sc.map(() => `<canvas width="1080" height="1350"></canvas>`).join('')}</div>
    <h2>Фото и видео: ${six.length} из 6</h2>${restoring ? '<p class="note" role="status">Достаю фото и видео черновика…</p>' : ''}${thumbs(six)}
    ${media.length < 6 ? `<label class="drop" style="margin-top:12px">${six.length ? 'Добавить ещё' : 'Выбрать фото и видео'}<span>До 6 штук. С видео на слайд берётся кадр.</span><input type="file" id="fl" accept="image/*,video/*" multiple></label>` : ''}
    <h2>Слайды</h2>${S.scenes.map((s, i) => `<div class="sc"><div class="h"><span>Слайд ${i + 1}${s.role === 'hook' ? ': обложка' : s.role === 'cta' ? ': последний' : ''}</span>${moveBtns(i)}</div>
      ${says(`sc-${i}`, `текст слайда ${i + 1}`, `<textarea data-sc="${i}" aria-label="Текст слайда ${i + 1}">${esc(s.text)}</textarea>`)}<div class="ws" id="ws${i}">${chips(i)}</div>${picChips(i)}</div>`).join('')}
    <button class="btn alt wide" data-act="add">Добавить слайд</button>
    <h2>Стиль</h2>${palRow()}<button class="btn alt wide" style="margin-top:12px" data-act="go" data-v="style">Шрифт, палитра и вид надписей</button>
    ${INIT() ? '<p class="mut" style="margin-top:12px">В канал карусель уйдёт альбомом. Подпись возьмётся из поля Telegram на шаге «Публикация».</p>' : ''}<div id="mebox"></div>${INIT() ? socSection('slides') : ''}<button class="btn alt wide" style="margin-top:18px" data-act="start" data-v="carousel">Новая карусель на другую тему</button>`;
    drawSlides(); paintThumbs(); bindFiles(6, 'В карусели', () => restyle());
    if (INIT()) { carFoot(); if (chan === undefined) checkChan(); } else foot(`<button class="btn" data-act="slides">Сохранить слайды</button>`);
  },
};
const COLORS = ['#C8E6D0', '#C0392B', '#D9D3F0', '#BFD9F2', '#1F2A44', '#F3D3DC'];
function drawSlides() {
  const sc = S.scenes.filter(s => s.text.trim());
  app.querySelectorAll('.slides canvas').forEach((c, i) => sc[i] && drawSlide(c.getContext('2d'), sc[i], i, sc.length, S, slideItem(sc[i], i)));
}
V.scenario = () => {
  const x = S.scen;
  app.innerHTML = `<p>Расскажи, о чём ролик, и я распишу его по кадрам: что снять телефоном, какая надпись на экране и что сказать вслух.</p>
  <label class="f">Тема</label>${says('in-sTopic', 'тема сценария', `<input type="text" data-in="sTopic" placeholder="Например: почему клиенты не возвращаются" value="${esc(S.sTopic || '')}" maxlength="70" aria-label="Тема сценария">`)}
  <label class="f" for="ss">Твои мысли</label>${says('in-sSaid', 'мысли для сценария', `<textarea id="ss" data-in="sSaid" rows="4" placeholder="Что хочешь сказать, пример из жизни, вопрос клиента">${esc(S.sSaid || '')}</textarea>`)}${TALE}${caseRow('scenario')}
  <label class="f">Формат</label>${sel([['auto', 'Подбери сам'], ...Object.entries(FORMATS).map(([k, f]) => [k, f.n])], S.sFormat || 'auto', 'sFormat')}
  <p class="mut" style="margin-top:6px">Тема и мысли уйдут во внешний ИИ-сервис, личных данных в них не пиши.</p><button class="btn ${x ? 'alt ' : ''}wide" data-act="scenWrite">${x ? 'Другой вариант' : 'Составить сценарий'}</button><div id="aiBox"></div>
  ${x ? `${fromNote(x)}<h2>${esc(x.topic)}</h2>${x.shots.map((s, i) => `<div class="sc shot"><div class="h"><span>Кадр ${i + 1}${i ? '' : ': первая фраза'}</span></div><p><b>Снять:</b> ${esc(s.shot)}</p><p><b>Надпись:</b> ${esc(s.text)}</p>${s.say ? `<p><b>Сказать:</b> ${esc(s.say)}</p>` : ''}</div>`).join('')}
  ${x.cta ? `<div class="sc shot"><div class="h"><span>В конце</span></div><p><b>Надпись:</b> ${esc(x.cta)}</p></div>` : ''}${srcOf(x)}` : ''}`;
  foot(x ? '<button class="btn" data-act="scenTake">Собрать рилс по сценарию</button>' : '');
};
const postFoot = () => foot((S.postText || '').trim() && INIT() && chan ? '<button class="btn alt" data-act="postMe">Мне в чат</button><button class="btn" data-act="postChan">В канал</button>' : (S.postText || '').trim() && INIT() ? '<button class="btn" data-act="postMe">Прислать мне в чат</button>' : '');
// Цвет плашек в предпросмотре: цвет канала (accent_color_id из Telegram). 0–6 основные цвета, дальше те же цвета с узором.
const ACCENT = ['#CC5049', '#D67722', '#955CDB', '#40A920', '#309EBA', '#368AD1', '#C7508B'];
const accent = () => { const c = chan?.color; return Number.isInteger(c) ? ACCENT[c % 7] : '#368AD1'; };
const pacc = () => $('#ped')?.style.setProperty('--acc', accent());
let ED = null; // редактор поста (postedit.js)
const PH = 'Нажми «Написать пост» выше или вставь сюда свой текст.';
const angleName = k => (ANGLES.find(a => a[0] === k) || [])[1] || '';
// кнопки оформления: команда редактора, значок, подпись, полное название для экранного диктора
const FMT = [['bold', '<b>Ж</b>', 'Жирный', 'Жирный'], ['quote', '❝', 'Плашка', 'Плашка'], ['fold', '❝<small>▾</small>', 'Свёрнутая', 'Свёрнутая плашка'], ['spoiler', '<i class="sp">аб</i>', 'Спойлер', 'Спойлер: скрыть слова'], ['link', '🔗', 'Ссылка', 'Ссылка'], ['icons', '☕', 'Иконки', 'Иконки и номера плашек']];
// любимые эмодзи автора из его языкового стиля (если стиль уже открывали)
const myEmoji = () => (`${T.st?.words || ''} ${T.st?.sample || ''} ${T.st?.tone || ''}`.match(/\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu) || []);
const ACC_HELP = 'Цвет плашек задаётся в самом Telegram: открой канал, нажми «Изменить», потом «Оформление» и выбери цвет. Для этого каналу нужен уровень бустов, Telegram подскажет, сколько не хватает.';
const plen = () => { const e = $('#plen'), n = tgPlain(S.postText || '').length; if (e) { e.textContent = n > 4096 ? `Лишних знаков: ${n - 4096}. Telegram берёт до 4096.` : `${n} из 4096 знаков`; e.className = n > 4096 ? 'mut bad' : 'mut'; } };
V.post = () => {
  clLoad();
  const x = S.postX;
  app.innerHTML = `<p>Напишу пост для канала ${S.toneOn ? 'твоим языковым стилем' : 'живым языком. Чтобы он звучал как ты, настрой языковой стиль'}.</p>
  <label class="f">Тема</label>${says('in-pTopic', 'тема поста', `<input type="text" data-in="pTopic" placeholder="Например: зачем учить слова фразами" value="${esc(S.pTopic || '')}" maxlength="70" aria-label="Тема поста">`)}
  <label class="f" for="ps">Твои мысли</label>${says('in-pSaid', 'мысли для поста', `<textarea id="ps" data-in="pSaid" rows="4" placeholder="Что хочешь сказать, случай из практики, вопрос клиента">${esc(S.pSaid || '')}</textarea>`)}${TALE}${caseRow('post')}
  <label class="f">Как подать тему</label>${sel([['auto', 'Подбери сам'], ...ANGLES], S.pAngle || 'auto', 'pAngle')}<p class="mut" style="margin-top:6px">Если выбрать «Подбери сам», я возьму подачу, которой не было в последних постах. Первые строки и любимые фразы из них тоже не повторю.</p>
  <p class="mut" style="margin-top:6px">Тема и мысли уйдут во внешний ИИ-сервис, личных данных в них не пиши.</p><button class="btn ${x ? 'alt ' : ''}wide" data-act="postWrite">${x ? 'Написать заново' : 'Написать пост'}</button><div id="aiBox"></div>${S.postOld?.text?.trim() ? `<button class="btn alt wide" data-act="postBack" style="margin-bottom:10px">${S.postOld.newer ? 'Вернуть новый пост' : 'Вернуть прежний пост'}</button>` : ''}${byNote(x)}${fromNote(x)}<div id="clbox">${clBox()}</div>
  <h2>${x ? 'Пост' : 'Свой пост'}</h2>${x?.angle && angleName(x.angle) ? `<p class="mut">Подача: ${angleName(x.angle)}.${x.past ? ` Сверил с прошлыми постами (${x.past}), чтобы не повторяться.` : ''}</p>` : ''}<p class="mut fmth">Так пост будет выглядеть в канале. Правь прямо здесь: выдели слова и нажми кнопку, нажмёшь ещё раз, и оформление снимется. «Плашка» и «Свёрнутая» красят строку, где стоит курсор. Свёрнутую плашку читатель видит первыми строками и разворачивает сам. «Спойлер» прячет выделенные слова, читатель откроет их нажатием.</p>
  <div class="fmtwrap"><div class="fmtbar" id="fbar">${FMT.map(([k, i, t, l]) => `<button type="button" class="btn alt" data-fmt="${k}" aria-pressed="false" aria-label="${l}" title="${l}"><span class="fi">${i}</span>${t}</button>`).join('')}</div><div id="ico" class="ico" hidden></div></div>
  <div id="lnk" class="lnk" hidden></div>
  <div class="tgview">${COVER ? `<img class="tgcover" src="${COVER}" alt="Обложка поста">` : ''}<div id="ped" class="tgmsg ped" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Текст поста" spellcheck="true" data-ph="${PH}"></div></div><p class="mut" id="plen"></p>
  ${AI ? `<button class="btn alt wide" data-act="postTidy">✨ Оформить с ИИ</button><p class="mut fmth">ИИ расставит жирный, плашки с иконками и номерами, иконки и абзацы в твоём тексте, а где к месту, спойлер и свёрнутую плашку. Слова он не переписывает.</p>${S.postPrev ? '<button class="btn alt wide" data-act="postUndo">Вернуть как было</button>' : ''}<div id="aiTidy"></div>` : ''}
  ${COVER ? '<button class="btn alt wide" data-act="coverOff">Убрать обложку</button>' : AI ? '<button class="btn alt wide" data-act="drawFrom" data-v="post">Нарисовать обложку</button>' : ''}<p class="mut fmth">${chan ? 'Плашки показаны в цвете твоего канала. ' : 'Цвет плашек возьмётся из оформления твоего канала. Пока канал не подключён, показываю синим. '}${ACC_HELP}</p>${x ? srcOf(x) : ''}
  <button class="btn alt wide" data-act="postCopy">Скопировать пост</button><div id="mebox"></div>
  ${AI ? `<button class="go" data-act="spreadGo" style="margin-top:18px"><i>${SPREAD_I}</i><div><b>Разложить на Instagram и Threads</b><span>Из этого поста сделаю ролик с подписью и 4 поста Threads на неделю</span></div></button>` : ''}
  ${AI ? `<button class="go" data-act="go" data-v="tone" style="margin-top:18px"><i>Аа</i><div><b>Мой языковой стиль</b><span>${S.toneOn ? 'Как я пишу тексты за тебя' : 'Научи меня писать так, как пишешь ты'}</span></div></button>` : ''}`;
  document.documentElement.style.setProperty('--hh', ($('header')?.offsetHeight || 56) + 'px');
  const ped = $('#ped'); ED?.detach(); pacc();
  const blank = () => ped.classList.toggle('blank', !(S.postText || '').trim());
  ED = edAttach(ped, { bar: $('#fbar'), panel: $('#lnk'), ipanel: $('#ico'), mine: myEmoji, hint: toast, onChange: md => { const had = !!(S.postText || '').trim(); S.postText = md; save(); plen(); blank(); if (had !== !!md.trim()) postFoot(); } });
  ED.set(S.postText || ''); blank();
  plen(); postFoot(); if (INIT() && chan === undefined) checkChan();
};
/* ---------- картинка по описанию (Cloudflare Workers AI, бесплатный дневной запас) ---------- */
// DRW.img: последняя картинка (data URL) живёт только в памяти; from: откуда пришли (главный экран или «Фото и видео»).
const DRW = { from: 'home', img: '', alt: '', left: null, own: null, day: 10 };
// Свой Cloudflare: CF.open показывает шаги, CF.step: '' (ключ) или 'acc' (нужен номер аккаунта), CF.hand: буфер не прочитался, вставка в поле.
// CF.tok: ключ живёт в памяти только до конца подключения.
const CF = { open: false, step: '', hand: false, busy: false, tok: '', err: '', tried: false };
const CF_ERR = { cftoken: 'Скопирован не тот текст. Нажми в Cloudflare «Copy API Token» и вернись сюда.', cfbad: 'Cloudflare не принял ключ. Создай новый: нажми «Create a Workers AI API Token», потом «Copy API Token».', cfnet: 'Cloudflare сейчас не отвечает. Попробуй через минуту.', limit: 'Сейчас слишком много запросов. Попробуй чуть позже.', net: 'Нет связи с сервером. Проверь интернет и попробуй ещё раз.' };
// Telegram не дал прочитать буфер: на компьютере вставляют клавишами, на телефоне долгим нажатием. После вставки ключ проверяется сам (см. 'paste' внизу).
const DESK = () => { const p = TG()?.platform || 'unknown'; return p !== 'unknown' ? !/^(ios|android)/.test(p) : matchMedia('(pointer: fine)').matches; };
const pasteHint = what => DESK()
  ? `Telegram не разрешил прочитать скопированное. Щёлкни в поле ниже и нажми ${/Mac/.test(navigator.userAgent) ? '⌘+V' : 'Ctrl+V'}, и Мастерконт сразу проверит ${what}. В поле будут видны только точки, так и должно быть.`
  : `Telegram не разрешил прочитать скопированное. Вставь ${what} в поле ниже: нажми на поле, подержи палец и выбери «Вставить». Мастерконт сразу его проверит.`;
const cfBox = () => {
  if (DRW.own) return `<div class="note">Картинки рисуются из твоего Cloudflare.<br><button class="lnk" data-act="cfOff" style="margin:8px 0 0;padding:0;background:none">Отключить свой Cloudflare</button></div>`;
  if (DRW.own === null) return '';
  const err = CF.err ? `<p class="note warn" role="alert">${esc(CF.err)}</p>` : '';
  if (CF.busy) return '<p class="note" role="status">Проверяю ключ в Cloudflare…</p>';
  const what = CF.step === 'acc' ? 'номер аккаунта' : 'ключ';
  const hand = CF.hand ? `<p>${pasteHint(what)}</p>
    <input type="password" id="cfin" autocomplete="off" aria-label="${what}"><button class="btn wide" data-act="cfSend">Подключить</button>` : '';
  if (CF.step === 'acc') return `<div class="note">${err}<p>Ключ принят, но Мастерконт не нашёл по нему твой аккаунт Cloudflare. На той же странице «REST API» скопируй Account ID, это номер твоего аккаунта, и нажми кнопку.</p>
    ${hand || '<button class="btn wide" data-act="cfPaste">Номер аккаунта скопирован</button>'}<button class="lnk" data-act="cfReset" style="margin:10px 0 0;padding:0;background:none">Начать заново</button></div>`;
  if (!CF.open) return `<div class="note"><b>Больше картинок со своим Cloudflare</b><p style="margin:6px 0 8px">Сейчас картинки рисуются из общего запаса Мастерконта, до ${DRW.day} в день. Подключи свой Cloudflare, и у тебя будет свой запас: бесплатно около 95 картинок в день.</p>
    <button class="btn alt wide" data-act="cfOpen">Подключить свой Cloudflare</button></div>`;
  return `<div class="note">${err}<b>Подключить свой Cloudflare</b>
    <p style="margin:8px 0 4px"><b>1.</b> Зарегистрируйся в Cloudflare, это бесплатно: почта, пароль, подтверждение почты. Если аккаунт Cloudflare уже есть, входи тем же способом, что и при регистрации: по почте или через Google, Apple, GitHub.</p>
    <button class="btn alt wide" data-act="openext" data-v="https://dash.cloudflare.com/sign-up/workers-and-pages">Открыть Cloudflare</button>
    <p style="margin:12px 0 4px"><b>2.</b> Открой страницу Workers AI и нажми по очереди:</p>
    <ul style="margin:0 0 6px;padding-left:22px"><li>«REST API»</li><li>«Create a Workers AI API Token»</li><li>«Create API Token»</li><li>«Copy API Token»</li></ul><p style="margin:0 0 6px">Так ты скопируешь ключ.</p>
    <button class="btn alt wide" data-act="openext" data-v="https://dash.cloudflare.com/?to=/:account/ai/workers-ai">Открыть Workers AI</button>
    <p style="margin:12px 0 4px"><b>3.</b> Вернись сюда и нажми кнопку.</p>
    ${hand || '<button class="btn wide" data-act="cfPaste">Ключ скопирован</button>'}
    <p class="mut" style="margin:10px 0 0">Тариф выбираешь в самом Cloudflare. Бесплатный: около 95 картинок в день, новый запас каждый день в 5:00 по времени Казахстана. Платный Workers Paid: от 5 $ в месяц, сверх бесплатного запаса около 0,1 цента за картинку.</p>
    <p class="mut" style="margin:6px 0 0">Ключ хранится в зашифрованном виде и нужен только для картинок. Отключить можно в любой момент.</p></div>`;
};
const cfShow = () => { const b = $('#cfbox'); if (b) b.innerHTML = cfBox(); const l = $('#dleft'); if (l) l.textContent = DRW.own || DRW.left === null ? '' : `Сегодня осталось картинок: ${DRW.left}`; };
async function imgCall(body) { try { return await (await fetch(API + '/api/img', { method: 'POST', headers: { 'content-type': 'application/json', ...auth() }, body: JSON.stringify(body) })).json(); } catch { return { error: 'net' }; } }
async function cfLoad() { if (CF.tried) return; CF.tried = true; const d = await imgCall({ act: 'left' }); if (d.error) { CF.tried = false; return; } Object.assign(DRW, { own: !!d.own, left: d.left, ...(d.own ? {} : { day: d.day }) }); cfShow(); }
// Свой Claude Sonnet для текстов: по умолчанию пишет бесплатный DeepSeek, свой ключ Anthropic оплачивает сам пользователь.
const CL = { own: null, open: false, hand: false, busy: false, err: '', tried: false };
const CL_ERR = { aitext: 'Скопирован не тот текст. Ключ Anthropic начинается с «sk-ant-». Скопируй ключ ещё раз и нажми «Ключ скопирован».', aibad: 'Anthropic не принял ключ. Создай новый ключ, скопируй его и нажми «Ключ скопирован».', ainet: 'Anthropic сейчас не отвечает. Попробуй через минуту.', setup: 'Подключение Claude ещё настраивается. Попробуй позже.', limit: 'Сейчас слишком много запросов. Попробуй чуть позже.', net: 'Нет связи с сервером. Проверь интернет и попробуй ещё раз.' };
// почему пост написал DeepSeek, хотя подключён свой Claude
const FELL = { aibill: 'на балансе Anthropic кончились деньги. Пополни баланс, и Claude снова будет писать тексты.', aikey: 'Anthropic не принял твой ключ. Нажми «Отключить свой Claude» на экране поста и подключи Claude заново с новым ключом.', aibusy: 'Claude сейчас перегружен. Если нужен именно Claude, попробуй ещё раз чуть позже.', airefuse: 'Claude не стал писать на эту тему. Если нужен именно Claude, измени тему или формулировку.', aierr: 'Claude не ответил. Если нужен именно Claude, попробуй ещё раз.' };
const fellText = f => `Пост написал DeepSeek: ${FELL[f] || FELL.aierr}`;
const byNote = x => x?.fell ? `<p class="note warn" role="status">${esc(fellText(x.fell))}</p>` : x?.by === 'claude' ? '<p class="mut">Пост написал твой Claude Sonnet.</p>' : '';
const clBox = () => {
  if (CL.own) return `<div class="note">Тексты пишет твой Claude Sonnet.<br><button class="lnk" data-act="clOff" style="margin:8px 0 0;padding:0;background:none">Отключить свой Claude</button></div>`;
  if (CL.own === null) return '';
  const err = CL.err ? `<p class="note warn" role="alert">${esc(CL.err)}</p>` : '';
  if (CL.busy) return '<p class="note" role="status">Проверяю ключ в Anthropic…</p>';
  const hand = CL.hand ? `<p>${pasteHint('ключ')}</p>
    <input type="password" id="clin" autocomplete="off" aria-label="Ключ Anthropic"><button class="btn wide" data-act="clSend">Подключить</button>` : '';
  if (!CL.open) return `<div class="note"><b>Тексты лучше со своим Claude</b><p style="margin:6px 0 8px">Сейчас тексты пишет бесплатный ИИ DeepSeek. Можно подключить свой Claude Sonnet: он пишет живее. Платишь сам, и не нам, а компании Anthropic, которая делает Claude: примерно 10–15 центов за пост.</p>
    <button class="btn alt wide" data-act="clOpen">Подключить свой Claude</button></div>`;
  return `<div class="note">${err}<b>Подключить свой Claude</b>
    <p style="margin:8px 0 4px"><b>1.</b> Зарегистрируйся на платформе Claude для разработчиков: нужна только почта, её придётся подтвердить.</p>
    <button class="btn alt wide" data-act="openext" data-v="https://platform.claude.com/">Открыть платформу Claude</button>
    <p style="margin:12px 0 4px"><b>2.</b> Пополни баланс на сумму от 5 $. Если баланс пустой, Claude писать не будет.</p>
    <button class="btn alt wide" data-act="openext" data-v="https://platform.claude.com/spending/billing">Открыть оплату</button>
    <p style="margin:12px 0 4px"><b>3.</b> Создай ключ (длинный набор знаков, как пароль для Мастерконта): назови его «Мастерконт» и скопируй.</p>
    <button class="btn alt wide" data-act="openext" data-v="https://platform.claude.com/keys/api-keys">Открыть ключи</button>
    <p style="margin:12px 0 4px"><b>4.</b> Вернись сюда и нажми «Ключ скопирован».</p>
    ${hand || '<button class="btn wide" data-act="clPaste">Ключ скопирован</button>'}
    <p class="mut" style="margin:10px 0 0">Мастерконт хранит ключ в зашифрованном виде и использует только для текстов. Если на балансе кончатся деньги, тексты снова будет писать DeepSeek, и Мастерконт об этом скажет. Отключить Claude можно в любой момент.</p></div>`;
};
const clShow = () => { const b = $('#clbox'); if (b) b.innerHTML = clBox(); };
async function aiCall(body) { try { return await (await fetch(AI, { method: 'POST', headers: { 'content-type': 'application/json', ...auth() }, body: JSON.stringify(body) })).json(); } catch { return { error: 'net' }; } }
async function clLoad() { if (CL.tried) return; CL.tried = true; const d = await aiCall({ act: 'ai' }); if (d.error) { CL.tried = false; return; } CL.own = !!d.own; clShow(); }
async function clSend(t) {
  if (!/^sk-ant-[\w-]{20,300}$/.test(t)) { CL.err = CL_ERR.aitext; return clShow(); }
  CL.busy = true; CL.err = ''; clShow();
  const d = await aiCall({ act: 'aiconnect', key: t });
  CL.busy = false;
  if (d.error) { CL.err = CL_ERR[d.error] || 'Не получилось подключить. Попробуй ещё раз.'; return clShow(); }
  Object.assign(CL, { own: true, open: false, hand: false, err: '' }); clShow(); toast('Claude подключён. Следующий текст напишет он.');
}
let COVER = ''; // обложка поста: картинка над текстом в канале
const drawRes = () => DRW.img ? `<figure class="drw"><img src="${DRW.img}" alt="${esc(DRW.alt)}"><figcaption class="mut">${esc(DRW.alt)}</figcaption></figure>
  <button class="btn alt wide" data-act="draw">Ещё вариант</button>
  <button class="btn wide" data-act="drawUse">${DRW.from === 'media' ? 'Добавить в ролик' : 'В ролик или карусель'}</button>
  ${AI ? '<button class="btn alt wide" data-act="drawCover">Обложка поста</button>' : ''}
  ${INIT() ? '<button class="btn alt wide" data-act="drawMe">Мне в чат</button>' : `<a class="btn alt wide" href="${DRW.img}" download="kartinka.jpg" style="text-align:center">Сохранить картинку</a>`}<div id="mebox"></div>` : '';
V.draw = () => {
  app.innerHTML = `<p>Опиши картинку своими словами, я нарисую. Надписей на ней не будет: текст добавишь в ролике, карусели или посте.</p>
  <label class="f" for="dq">Что нарисовать</label>${says('in-drawQ', 'что нарисовать', `<textarea id="dq" data-in="drawQ" rows="3" maxlength="300" placeholder="Например: женщина спит в уютной спальне, раннее утро, мягкий свет">${esc(S.drawQ || '')}</textarea>`)}
  <label class="f">Вид</label>${sel([['photo', 'Как фото'], ['art', 'Иллюстрация']], S.drawKind || 'photo', 'drawKind')}
  <p class="mut" style="margin-top:6px">Описание уйдёт во внешний ИИ-сервис, личных данных в нём не пиши. Реальных людей, врачей и «до и после» не рисую.</p>
  <button class="btn ${DRW.img ? 'alt ' : ''}wide" data-act="draw">Нарисовать</button><div id="aiBox"></div><p class="mut" id="dleft">${DRW.own || DRW.left === null ? '' : `Сегодня осталось картинок: ${DRW.left}`}</p><div id="drw">${drawRes()}</div><div id="cfbox">${cfBox()}</div>`;
  cfLoad();
};
const dataBlob = u => fetch(u).then(r => r.blob());
const palRow = () => `<div class="chips">${Object.entries(PALETTES).map(([k, p]) => `<button class="sw ${S.pal === k ? 'on' : ''}" style="background:linear-gradient(135deg,${p.bg} 58%,${p.acc} 58%)" data-act="pal" data-v="${k}" aria-label="Палитра ${p.n}"></button>`).join('')}<button class="sw ${S.pal ? '' : 'on'}" style="background:${S.color}" data-act="pal" data-v="" aria-label="Свой цвет"></button></div>`;
const sample = () => { const h = S.scenes.find(x => x.role === 'hook'); return h?.text ? h : { role: 'hook', ...parse('Так будет выглядеть *первая фраза*') }; };
V.style = () => {
  const two = media.length > 0;
  app.innerHTML = `<div class="pvs ${two ? 'two' : ''}"><canvas id="pv0" width="${W}" height="${H}" aria-label="Образец на фоне"></canvas>${two ? `<canvas id="pv1" width="${W}" height="${H}" aria-label="Образец на фото"></canvas>` : ''}</div>
  <p class="mut" style="text-align:center;margin-top:8px">${two ? 'Слева экран без фото и слайды, справа текст на твоём фото.' : 'Так будут выглядеть экраны без фото и слайды карусели.'} Стиль сохранится для всех роликов и каруселей.</p>
  <h2>Палитра</h2><p class="mut">Сочетания цветов из трендов Reels на 2026–2027 годы, текст на них хорошо читается.</p>
  <div class="pals">${Object.entries(PALETTES).map(([k, p]) => `<button class="pal ${S.pal === k ? 'on' : ''}" data-act="pal" data-v="${k}" style="background:${p.bg};color:${p.ink}"><b>Аа <i style="background:${p.acc}"></i></b><span>${p.n}</span></button>`).join('')}
  <button class="pal ${S.pal ? '' : 'on'}" data-act="pal" data-v="" style="background:${S.color};color:${inkOn(S.color)}"><b>Аа</b><span>Свой цвет</span></button></div>
  ${S.pal ? '' : `<label class="f">Свой цвет бренда</label>${colors()}`}
  <h2>Шрифт</h2><div class="chips">${Object.entries(FONTS).map(([k, f]) => `<button class="chip ${(S.font || 'wide') === k ? 'on' : ''}" data-act="font" data-v="${k}" style="font-family:'${f.head[0]}',Onest;font-weight:${f.head[1]}">${f.n}</button>`).join('')}</div>
  <h2>Вид надписей</h2>${sel(STYLES, S.style, 'style')}<p class="mut" style="margin-top:8px">${{ big: 'Крупный текст прямо на кадре.', card: 'Текст на цветной плашке.', sub: 'Как субтитры, на тёмной подложке.', karaoke: 'Слова подсвечиваются по очереди, как в караоке.', caps: 'Крупно заглавными буквами, для разоблачений и поворотов.' }[S.style] || ''}</p>
  <h2>Где стоит текст</h2>${sel([['top', 'Сверху'], ['mid', 'По центру'], ['low', 'Ниже']], S.pos, 'pos')}
  <h2>Подпись и хештеги</h2><label class="f" for="hd">Подпись в ролике</label><input type="text" id="hd" data-in="handle" placeholder="@твой_аккаунт" value="${esc(S.handle)}" maxlength="32">
  <label class="f" for="tgs">Твои хештеги</label><input type="text" id="tgs" data-in="tags" placeholder="До пяти, через пробел" value="${esc(S.tags)}" maxlength="120"><p class="mut" style="margin-top:6px">Добавлю их в подписи для Instagram и TikTok.</p>
  ${AI ? `<button class="go" data-act="go" data-v="tone" style="margin-top:18px"><i>Аа</i><div><b>Мой языковой стиль</b><span>${S.toneOn ? 'Как я пишу тексты за тебя' : 'Научи меня писать так, как пишешь ты'}</span></div></button>` : ''}`;
  const pv = () => { drawSample($('#pv0').getContext('2d'), sample(), S, null); if (two) drawSample($('#pv1').getContext('2d'), sample(), S, media[0]); };
  pv(); loadFonts(S).then(() => screen === 'style' && pv());
  Object.keys(FONTS).forEach(k => loadFonts({ font: k })); // названия шрифтов на кнопках сразу их шрифтом
  foot(`<button class="btn" data-act="go" data-v="${backTo}">Готово</button>`);
};
V.pub = () => {
  const can = S.scenes.length > 1;
  app.innerHTML = `<h2>Канал в Telegram</h2><div id="tgpub">${chanNote()}</div>
  <h2>Что опубликовать</h2>${can ? `${result ? `<button class="go" data-act="go" data-v="publish"><i>▶</i><div><b>Готовый ролик</b><span>${Math.round(result.sec)} сек, подписи для соцсетей</span></div></button>` : `<button class="go" data-act="go" data-v="edit"><i>▶</i><div><b>Ролик</b><span>Ещё не собран: открою монтаж</span></div></button>`}
  <button class="go" data-act="go" data-v="carousel"><i>${SLIDES}</i><div><b>Карусель</b><span>Из текста черновика</span></div></button>` : '<div class="note">Пока нечего публиковать. Сделай рилс, карусель или текст поста, и они появятся здесь.</div>'}
  ${AI ? `<button class="go" data-act="go" data-v="post"><i>${LINES}</i><div><b>Текст поста</b><span>Напишу пост и отправлю в канал</span></div></button>` : ''}
  <div class="note">Instagram, TikTok и Threads: кнопка «Опубликовать в соцсети» внизу шагов «Публикация» и «Карусель». Подписи для них готовы на шаге «Публикация».</div>`;
  if (INIT() && chan === undefined) checkChan();
};
const chanNote = () => !INIT() ? '<div class="note">Публикация в канал работает, когда Мастерконт открыт из бота в Telegram.</div>'
  : chan === undefined ? '<p class="mut">Проверяю, подключён ли канал…</p>'
  : noAccess ? accessNote()
  : chan ? `<div class="note">Подключён канал «${esc(chan.title)}». Ролики, карусели и посты уходят туда кнопкой «В канал».</div>`
  : '<div class="note">Канал ещё не подключён. Сделай бота администратором своего канала с правом публиковать сообщения или перешли боту любой пост из канала. Потом нажми «Проверить снова».</div><button class="btn alt wide" data-act="chan">Проверить снова</button>';
const colors = () => `<div class="chips">${COLORS.map(c => `<button class="sw ${c === S.color ? 'on' : ''}" style="background:${c}" data-act="color" data-v="${c}" aria-label="Цвет ${c}"></button>`).join('')}<label class="sw own ${COLORS.includes(S.color) ? '' : 'on'}" title="Свой цвет"><input type="color" data-color value="${S.color}" aria-label="Свой цвет"></label></div>`;
const hookBox = () => { const h = hooks(); return h.length ? `<label class="f">Первая фраза</label>${h.map(x => `<button class="pick ${x === S.hook ? 'on' : ''}" data-act="hook" data-v="${esc(x)}">${esc(x.replaceAll('*', ''))}</button>`).join('')}${says('in-ownHook', 'своя первая фраза', `<input type="text" data-in="ownHook" placeholder="Или напиши свою" value="${esc(S.ownHook || '')}" maxlength="90" aria-label="Своя первая фраза">`)}` : ''; };
const chips = i => words(S.scenes[i].text).map((w, k) => `<button class="w ${S.scenes[i].hl.includes(k) ? 'on' : ''}" data-act="hl" data-v="${i},${k}" aria-pressed="${S.scenes[i].hl.includes(k)}">${esc(w)}</button>`).join('');
function lenNote() {
  const tl = buildTimeline(S, media), n = Math.round(tl.need), e = $('#len'); if (!e) return;
  e.innerHTML = tl.need > 42 ? `<div class="note warn">Текста много: чтобы его прочитать, нужно около ${n} секунд. Сократи фразы или убери экран, тогда ролик уложится в 40 секунд.</div>` : tl.need < 20 ? `<div class="note">Текста хватает примерно на ${n} ${plural(n, 'секунду', 'секунды', 'секунд')}. Для ролика на 30–40 секунд добавь ещё один или два экрана, иначе фразы будут висеть слишком долго.</div>` : `<div class="note">Чтобы прочитать этот текст, нужно около ${n} ${plural(n, 'секунды', 'секунд', 'секунд')}. Длину ролика выберешь на монтаже.</div>`;
}
// Что собираем: ролик целиком, без титров (их добавят потом) или под озвучку: только картинка, без титров, звука и музыки.
const OUT = [['full', 'Титры и звук'], ['nosub', 'Без титров'], ['clean', 'Под озвучку']];
const OUT_TIP = { full: 'В ролике сразу будут титры, звуки и музыка.', nosub: 'Будут звуки и музыка, а титры добавишь потом.', clean: 'Только фото и видео: без титров, звуков и музыки. Голос, музыку и титры добавишь потом, например в Instagram.' };
const OUT_EMPTY = 'Добавь фото или видео: без них и без титров на экране будет только фон.';
const outBox = () => `${sel(OUT, S.out, 'out')}<p class="mut" style="margin-top:8px">${OUT_TIP[S.out]}</p>${S.out !== 'full' && !media.length && !restoring ? `<div class="note warn">${OUT_EMPTY}</div><button class="btn alt wide" data-act="go" data-v="media">Добавить фото и видео</button>` : ''}`;
const outDraw = () => { const e = $('#outb'); if (e) e.innerHTML = outBox(); };
const outNote = () => !result?.out ? '' : `<div class="note">${result.out === 'clean' ? 'Ролик без титров и звука.' : 'Ролик без титров.'} ${result.out === 'clean' ? `${INIT() ? 'Пришли его себе в чат, текст для озвучки придёт вместе с ним. Сохрани ролик на телефон, открой в Instagram, запиши голос, добавь музыку и титры.' : 'Сохрани его и открой в Instagram: запиши голос, добавь музыку и титры.'}` : `${INIT() ? 'Пришли его себе в чат, сохрани на телефон' : 'Сохрани его'} и добавь титры, например в Instagram.`}</div>`;
// Текст для озвучки: на монтаже сразу после выбора «Под озвучку», на «Публикации» его можно поправить и скопировать.
const voBox = () => { const tl = buildTimeline({ ...S, subs: false, keep: false }, media), L = voLines(tl); if (!L.length) return '';
  return `<h2>Текст для озвучки</h2><p class="mut">Включи ролик и читай вслух: так проверишь, успеваешь ли за кадрами.</p>${voFast(L, tl.total) ? `<div class="note warn">Для ${S.target} секунд слов слишком много. Сократи текст${S.target < 40 ? ' или выбери ролик подлиннее на вкладке «Вид»' : ''}.</div>` : ''}<div class="tl">${voText(L).split('\n\n').map(x => { const i = x.indexOf(' '); return `<div class="tr vo"><div><span class="tt">${x.slice(0, i)}</span><p>${esc(x.slice(i + 1))}</p></div></div>`; }).join('')}</div>`; };
const voPub = () => result?.out === 'clean' && S.vo ? `<div class="cap"><div class="h"><b>Текст для озвучки</b></div><textarea data-vo aria-label="Текст для озвучки">${esc(S.vo)}</textarea><p class="mut" style="margin-top:6px">В начале каждой строки секунды: когда начать фразу и когда закончить.</p><button class="btn alt wide" data-act="voCopy">Скопировать текст</button></div>` : '';
function opts() {
  if (tab === 'text' && S.out !== 'full') return `<div class="note">В этом ролике не будет титров. Но текст экранов всё равно нужен: от него зависит, сколько длится каждый экран.</div><button class="btn alt wide" data-act="go" data-v="text">Изменить текст экранов</button>`;
  if (tab === 'sound' && S.out === 'clean') return `<div class="note">Соберу ролик без звуков и музыки. Звука из твоих видео в нём тоже не будет.</div>${voBox()}`;
  if (tab === 'text') return `<h2>Вид текста</h2>${sel(STYLES, S.style, 'style')}<h2>Где стоит текст</h2>${sel([['top', 'Сверху'], ['mid', 'По центру'], ['low', 'Ниже']], S.pos, 'pos')}<button class="btn alt wide" style="margin-top:20px" data-act="go" data-v="text">Изменить слова и выделение</button>`;
  if (tab === 'sound') return `<h2>Звук в начале</h2><p class="mut">Он звучит вместе с первой фразой. Нажми, чтобы послушать.</p>${sel(FX_LIST, S.fx, 'fx')}<h2>Звук при смене экрана</h2>${sel(CUT_LIST, S.cut, 'cut')}<h2>Музыка</h2>${sel(MUSIC_LIST, S.music, 'music')}
    ${S.music === 'own' ? `<label class="drop" style="margin-top:12px;padding:16px">${own ? esc(ownName) : 'Выбрать файл с музыкой'}<span>${own ? 'Нажми, чтобы заменить' : 'Пока файл не выбран, ролик будет без музыки. Бери музыку, на которую у тебя есть права.'}</span><input type="file" id="mu" accept="audio/*"></label>` : ''}
    ${S.music !== 'none' ? `<label class="f" for="vl">Громкость музыки</label><input type="range" id="vl" min="0" max="100" value="${Math.round(S.vol * 100)}">` : ''}
    ${media.some(m => m.type === 'video') ? `<label class="tg"><span>Оставить звук из моих видео</span><input type="checkbox" id="kp" ${S.keep ? 'checked' : ''}></label>` : ''}`;
  const D = S.pace === 'dyn';
  return `<h2>Темп</h2>${sel([['dyn', 'Динамичный'], ['calm', 'Спокойный']], S.pace, 'pace')}<p class="mut" style="margin-top:8px">${D && S.out !== 'full' ? `Эффекты расставляются сами: лёгкая тряска при смене экрана, ускорение и замедление видео. ${S.out === 'nosub' ? 'Кадры меняются в такт музыке, а конец' : 'Конец'} ролика плавно переходит в начало.` : D ? 'Эффекты расставляются сами: наезд на выделенном слове, стоп-кадр на видео, лёгкая тряска при смене экрана, ускорение и замедление видео. Кадры меняются в такт музыке, а конец ролика плавно переходит в начало.' : 'Плавное движение и мягкие переходы, без резких эффектов.'}</p>${D ? `<label class="tg"><span>Полоса прогресса сверху</span><input type="checkbox" id="pb" ${S.bar !== false ? 'checked' : ''}></label>` : ''}
  <h2>Длина ролика</h2>${sel([[30, '30 секунд'], [35, '35 секунд'], [40, '40 секунд']], S.target, 'target')}<h2>Смена кадров</h2>${sel([['zoom', 'Приближение'], ['slide', 'Сдвиг'], ['flash', 'Вспышка'], ['none', 'Без эффекта']], S.trans, 'trans')}<h2>Палитра</h2>${palRow()}<button class="btn alt wide" style="margin-top:16px" data-act="go" data-v="style">Шрифт, палитра и вид надписей</button>`;
}
const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function mount() {
  player?.stop(); const old = player; player = new Player($('#cv')); if (old) { player.ac = old.ac; player.vids = old.vids; player.t = old.t; }
  player.onTime = (t, all) => { const s = $('#sk'); if (!s) return; s.value = t / all * 1000; $('#now').textContent = mmss(t); $('#all').textContent = mmss(all); };
  player.onState = on => $('.pl')?.classList.toggle('on', on);
  $('#sk').oninput = e => { player.stop(); player.seek(e.target.value / 1000 * player.tl.total); };
  bindOpt(); feed();
}
const beatOf = () => S.out !== 'clean' && BPM[S.music] ? 60 / BPM[S.music] : 0; // своя музыка: такт не знаем, кадры не подгоняем
function feed() {
  const mute = S.out === 'clean', look = { ...S, subs: S.out === 'full', keep: S.keep && !mute };
  player.set(buildTimeline(look, media, beatOf()), look, mute ? { hook: 'none', cut: 'none', music: 'none', vol: 0, keep: false }
    : { hook: S.fx, cut: S.cut, music: S.music === 'own' && !own ? 'none' : S.music, own, vol: S.vol, keep: S.keep && media.some(m => m.type === 'video') });
}
function bindOpt() {
  const v = $('#vl'), k = $('#kp'), m = $('#mu'), pb = $('#pb');
  if (pb) pb.onchange = () => { S.bar = pb.checked; touch(); feed(); };
  if (v) v.onchange = () => { S.vol = v.value / 100; touch(); feed(); };
  if (k) k.onchange = () => { S.keep = k.checked; touch(); feed(); };
  if (m) m.onchange = async () => { const f = m.files[0]; if (!f) return; try { own = await player.audio().decodeAudioData(await f.arrayBuffer()); ownName = f.name; touch(); reopt(); feed(); } catch { toast('Этот файл не открылся. Попробуй MP3 или M4A.'); } };
}
const reopt = () => { $('#opt').innerHTML = opts(); bindOpt(); };
const foot = h => { bar.innerHTML = h; };
function go(s) {
  if (busy) return;
  if (['ok', 'publish'].includes(s) && !result) s = 'edit';
  if (['style', 'tone'].includes(s) && !['style', 'tone'].includes(screen)) backTo = screen === 'ok' ? 'edit' : screen;
  if (s === 'cases' && screen !== 'cases') CS.from = screen;
  if (s === 'who' && screen !== 'who') WH.from = screen === 'home' ? 'home' : 'ideas';
  earNo(); player?.stop(); tp?.stop(); screen = s; foot(''); V[s](); window.scrollTo(0, 0);
  const i = FLOW.indexOf(s); $('#ttl').textContent = TITLES[s]; $('#stp').textContent = S.dest === 'carousel' && ['idea', 'carousel'].includes(s) ? `Шаг ${s === 'idea' ? 1 : 2} из 2` : i >= 0 && !(result?.talk && ['ok', 'publish'].includes(s)) ? `Шаг ${i + 1} из ${FLOW.length}` : ''; $('#back').hidden = s === 'home';
}
$('#back').onclick = () => { if (screen === 'who') return go(WH.from); if (screen === 'cases') return CASE.csBack(); if (screen === 'spread') return go('post'); if (screen === 'draw') return go(['media', 'post'].includes(DRW.from) ? DRW.from : 'home'); if (['style', 'tone'].includes(screen)) return go(screen === 'tone' && backTo === 'style' ? 'style' : backTo); if (['ideas', 'scenario', 'post', 'pub', 'talk'].includes(screen)) return go(screen === 'ideas' && S.topic.trim() ? 'idea' : 'home'); const i = FLOW.indexOf(screen); go(i > 0 ? FLOW[i - 1] : 'home'); };
function count(t) { const e = $('#c' + t.dataset.cap), n = t.dataset.cap === 'tg' ? tgPlain(t.value).length : t.value.length, m = +t.dataset.max; e.textContent = n > m ? `Лишних знаков: ${n - m}` : `${n} из ${m}`; e.className = n > m ? 'bad' : ''; }

// Safari и Telegram на айфоне и маке (движок WebKit) не слушают настройку сжатия: ролик 35 с в 1080×1920 весит около 67 МБ,
// а Telegram принимает от бота до 50 МБ. Поэтому внутри Telegram на WebKit пишем в 720×1280. Chrome сжатие слушает.
const UA = navigator.userAgent, WEBKIT = /AppleWebKit/.test(UA) && !/Chrome\/|Edg\/|Firefox\//.test(UA);
const baseScale = () => (INIT() && WEBKIT ? 2 / 3 : 1);
async function render(v) {
  if (busy) return;
  const scale = +v > 0 && +v <= 1 ? +v : baseScale();
  if (!Player.mime()) return toast('Этот браузер не умеет записывать видео. Открой в Safari или Chrome.');
  if (S.out !== 'full' && !media.length) return toast(OUT_EMPTY);
  busy = true; player.stop(); await loadFonts(S); $('#outb').hidden = true; $('.tabs').hidden = true; $('.seek').hidden = true; $('.pl').hidden = true;
  $('#opt').innerHTML = `<div class="prog"><i></i></div><p id="pt">Собираю ролик…</p><p class="mut">Не закрывай и не сворачивай экран: сборка идёт столько же, сколько длится ролик.</p>`;
  foot(`<button class="btn alt" data-act="cancel">Остановить</button>`);
  player.onTime = (t, all) => { const b = $('.prog i'); if (b) { b.style.width = t / all * 100 + '%'; $('#pt').textContent = `Собираю ролик: осталось ${Math.max(0, Math.ceil(all - t))} с`; } };
  let err; try {
    const sec = player.tl.total, r = await player.record({ scale }), ext = r.mp4 ? 'mp4' : 'webm';
    if (result?.url) URL.revokeObjectURL(result.url);
    result = { ...r, sec, out: S.out === 'full' ? '' : S.out, url: URL.createObjectURL(r.blob), file: new File([r.blob], `masterkont-reels.${ext}`, { type: r.blob.type }) }; S.made = true; S.vo = S.out === 'clean' ? voText(voLines(player.tl)) : ''; save(); keepResult();
  } catch (e) { err = e; }
  busy = false;
  if (err) { go('edit'); toast(err.message === 'hidden' ? 'Экран был свёрнут, сборка остановилась. Запусти ещё раз.' : err.message === 'cancel' ? 'Сборка остановлена.' : 'Не получилось собрать видео. Попробуй ещё раз.'); if (!['hidden', 'cancel'].includes(err.message)) console.error(err); }
  else go(+v > 0 ? 'publish' : 'ok');
}
// Ролик тяжелее 50 МБ: пересобрать в кадре поменьше (720×1280, потом 540×960) и вернуться к публикации.
const lighterScale = () => ((result?.scale ?? 1) > 2 / 3 ? 2 / 3 : 0.5);
const bigNote = () => { const mb = (result.blob.size / MB).toFixed(0), sec = Math.ceil(result.sec || 35);
  return (result.scale ?? 1) > 0.5 ? `<div class="note warn">Ролик весит ${mb} МБ, а Telegram принимает до 50 МБ. Могу собрать его легче, займёт около ${sec} секунд.</div><button class="btn wide" data-act="lighter">Сделать ролик легче</button>`
    : `<div class="note warn">Ролик весит ${mb} МБ, а Telegram принимает до 50 МБ. Выбери в монтаже длину покороче.</div>`; };
function lighter() { if (busy || !result) return; const sc = lighterScale(); go('edit'); setTimeout(() => render(String(sc)), 400); }
const dl = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };

/* ---------- публикация в канал Telegram ---------- */
let chan, daily, noAccess = false; // chan: undefined ещё не спрашивали, null не подключён, {title} подключён; daily: утренние идеи {on, niche}
// noAccess: Telegram подтвердил человека, но его номера нет в списке владельцев. Номер он отправляет тому, кто дал ему Мастерконт.
const myId = () => String(TG()?.initDataUnsafe?.user?.id || '');
const accessNote = () => `<div class="note"><b>Доступа к Мастерконту пока нет.</b> ${myId() ? `Твой номер в Telegram: <b>${esc(myId())}</b>. Отправь его тому, кто дал тебе Мастерконт.` : 'Напиши тому, кто дал тебе Мастерконт.'} Когда тебя добавят, закрой Мастерконт и открой снова из бота.</div>${myId() ? '<button class="btn alt wide" data-act="copyId" style="margin-bottom:14px">Скопировать номер</button>' : ''}`;
const MB = 1048576, POST_ERR = {
  auth: 'Telegram не подтвердил, что это ты. Закрой Мастерконт и открой его снова из бота.',
  channel: 'Канал не подключён. Сделай бота администратором канала с правом публиковать сообщения.',
  rights: 'У бота нет права публиковать в этом канале. Проверь, что он администратор с правом публиковать сообщения.',
  big: 'Ролик слишком большой для Telegram: нужно до 50 МБ.', caption: 'Подпись для Telegram длиннее 4096 знаков. Сократи её.',
  timeout: 'Telegram долго не отвечал. Загляни в канал: если ролика там нет, нажми «Опубликовать» ещё раз.',
  upload: 'Ролик не загрузился. Проверь интернет и попробуй ещё раз.', net: 'Нет связи с сервером. Проверь интернет и попробуй ещё раз.',
};
function pubBox(err) {
  if (!INIT()) return `<div class="note">Публикация в канал работает, когда Мастерконт открыт из бота в Telegram.</div>`;
  if (result?.posted) return `<div class="note">Ролик вышел в канале «${esc(result.posted.title)}».</div><button class="btn alt wide" data-act="openpost">Открыть пост</button>`;
  if (chan === undefined) return `<p class="mut">Проверяю, подключён ли канал…</p>`;
  if (noAccess) return accessNote();
  if (!chan) return `<div class="note">Канал ещё не подключён. Сделай бота администратором своего канала с правом публиковать сообщения или перешли боту любой пост из канала. Потом нажми «Проверить снова».</div><button class="btn alt wide" data-act="chan">Проверить снова</button>`;
  const why = !result.mp4 ? 'Telegram принимает ролик только в MP4, а этот браузер записал WebM.' : '';
  if (!why && result.blob.size > 50 * MB) return `${err ? `<p class="note warn">${err}</p>` : ''}${bigNote()}`;
  return `${err ? `<p class="note warn">${err}</p>` : ''}${why ? `<div class="note warn">${why}</div>` : `<button class="btn wide" data-act="post">Опубликовать в канал «${esc(chan.title)}»</button><p class="mut" style="margin-top:8px">Подпись возьмётся из поля Telegram ниже. Если она длиннее 1024 знаков, Telegram не даст поставить её под роликом: она придёт следом отдельным сообщением.</p>`}`;
}
const repub = err => { const b = $('#tgpub'); if (b && screen === 'publish') b.innerHTML = pubBox(err); if (b && screen === 'pub') b.innerHTML = chanNote() + (err ? `<p class="note warn">${err}</p>` : ''); };
async function checkChan() {
  let d; try { d = await mini({ act: 'state' }); } catch { d = { error: 'net' }; }
  noAccess = d.error === 'access'; const acc = $('#acc'); if (acc) acc.innerHTML = noAccess ? accessNote() : '';
  chan = d.error ? (d.error === 'net' ? undefined : null) : d.channel; if (!d.error) daily = d.daily || { on: false, niche: '' }; if (screen === 'carousel') carFoot(); if (screen === 'post') { postFoot(); pacc(); }
  soc = d.error ? (d.error === 'net' ? { error: 'net' } : null) : d.socials ?? null; resoc();
  const dl = $('#dly'); if (dl && daily) { dl.disabled = false; dl.checked = daily.on; }
  if (d.error === 'net') return repub(POST_ERR.net); repub(d.error === 'auth' ? POST_ERR.auth : '');
}
// Внизу карусели внутри Telegram: «В канал», если канал подключён, и «Мне в чат».
const carFoot = () => foot(chan ? `<button class="btn alt" data-act="slidesme">Мне в чат</button><button class="btn" data-act="slideschan">В канал</button>` : `<button class="btn" data-act="slidesme">Прислать слайды мне в чат</button>`);
async function post() {
  if (busy || !result || !chan) return;
  const cap = (S.caps?.tg || '').trim(); if (tgPlain(cap).length > 4096) return toast(POST_ERR.caption);
  busy = true; const box = $('#tgpub'), res = result;
  box.innerHTML = `<div class="prog"><i></i></div><p id="pp">Загружаю ролик…</p><p class="mut">Не закрывай Мастерконт, пока ролик не выйдет.</p>`;
  let err = '';
  try {
    const up = await upTo('clips/reels.mp4', res.file, 'video/mp4', p => { const i = $('#tgpub .prog i'); if (i) i.style.width = p + '%'; });
    $('#pp') && ($('#pp').textContent = 'Публикую в канал…');
    const d = await mini({ act: 'publish', pathname: up.pathname, caption: cap, sec: res.sec });
    if (d.error) { if (['channel', 'rights'].includes(d.error)) chan = d.error === 'channel' ? null : chan; throw Object.assign(new Error(d.error), { why: d.error }); }
    res.posted = d;
  } catch (e) { err = POST_ERR[e.why] || 'Не получилось опубликовать. Попробуй ещё раз.'; }
  busy = false; repub(err); if (!err) toast('Ролик опубликован');
}

// Файл уходит прямо из телефона в закрытое хранилище, сервер забирает его оттуда (через сервер Vercel пропускает только до 4,5 МБ).
async function upTo(name, file, type, bar) {
  const { upload } = await import('./vendor/blob-upload.js?v=2612270906');
  try { return await upload(name, file, { access: 'private', handleUploadUrl: API + '/api/mini', clientPayload: INIT(), multipart: file.size > 10 * MB, contentType: type, onUploadProgress: p => bar?.(p.percentage) }); }
  catch (e) { console.error(e); throw Object.assign(new Error('upload'), { why: /401|auth/i.test(e.message) ? 'auth' : 'upload' }); }
}

/* ---------- автопостинг в Instagram, TikTok и Threads через Postproxy ---------- */
// soc: undefined ещё не спрашивали, null не подключён, {nets: {instagram: '@имя'}} подключён, {error} сервер или Postproxy не ответил.
// Один пост Postproxy несёт одну подпись, поэтому уходят два: Instagram и TikTok с подписью Instagram, Threads со своей (до 500 знаков).
let soc, socAsk = false;
const socRuns = {}; // по видам ('video', 'slides'): отправленные посты и их состояние на площадках
const NETS = [['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['threads', 'Threads']], NET = Object.fromEntries(NETS);
const SOC_ERR = {
  ...POST_ERR, social: 'Автопостинг не подключён.', nets: 'Отметь хотя бы одну соцсеть.',
  caption: 'Подпись для Instagram и TikTok длиннее 2200 знаков. Сократи её на шаге «Публикация».', thcap: 'Подпись для Threads длиннее 500 знаков. Сократи её на шаге «Публикация».',
  webm: 'Ролик записан в WebM, его берёт только TikTok. Сними галочки Instagram и Threads.', short: 'Ролик короче 3 секунд, соцсети такой не берут.',
  big: 'Файл слишком большой: нужно до 50 МБ.', file: 'Файл не дошёл до сервера. Попробуй ещё раз.', store: 'Хранилище не ответило. Попробуй ещё раз.',
  ppkey: 'Postproxy не принял ключ. Проверь POSTPROXY_KEY в настройках Vercel.', reject: 'Postproxy не принял пост.',
  timeout: 'Postproxy долго не отвечал. Прежде чем отправлять снова, проверь в Postproxy, не вышел ли пост.', pp: 'Postproxy не ответил. Попробуй чуть позже.',
};
const ST = { published: 'опубликовано', failed: 'не опубликовано', failed_waiting_for_retry: 'ошибка, Postproxy пробует ещё раз' };
const socSection = kind => {
  queueMicrotask(() => { if (soc === undefined && chan !== undefined && !socAsk) { socAsk = true; checkChan().finally(() => { socAsk = false; }); } });
  return `<h2>Instagram, TikTok и Threads</h2><div id="socbox">${socBox(kind)}</div><div id="socst">${socStatus(kind)}</div>`;
};
const resoc = () => { const k = screen === 'carousel' ? 'slides' : 'video', b = $('#socbox'); if (b) b.innerHTML = socBox(k); const s = $('#socst'); if (s) s.innerHTML = socStatus(k); };
function socBox(kind) {
  if (soc === undefined) return '<p class="mut">Проверяю, подключены ли соцсети…</p>';
  if (noAccess) return '<p class="mut">Автопостинг откроется вместе с доступом.</p>';
  if (!soc) return `<div class="note">Автопостинг пока не подключён. ${kind === 'video' ? 'Ролик можно отправить через меню телефона, подписи готовы выше.' : 'Отправь слайды себе в чат, сохрани на телефон и выложи одним постом.'}</div>`;
  if (soc.error) return `<div class="note warn">${soc.error === 'ppkey' ? SOC_ERR.ppkey : soc.error === 'net' ? POST_ERR.net : 'Postproxy не ответил, не знаю, какие соцсети подключены.'}</div><button class="btn alt wide" data-act="chan">Проверить снова</button>`;
  const on = NETS.filter(([k]) => soc.nets?.[k]);
  if (!on.length) return '<div class="note">В Postproxy не подключено ни одной соцсети. Подключи Instagram, TikTok или Threads в своей группе Postproxy и нажми «Проверить снова».</div><button class="btn alt wide" data-act="chan">Проверить снова</button>';
  const video = kind === 'video', webm = video && result && !result.mp4;
  if (video && !result) return '<div class="note">Сначала собери ролик.</div>';
  const no = k => webm && k !== 'tiktok' ? 'не берёт WebM' : '';
  const own = video && S.postCap?.caption && soc.nets.threads; // ролик из раскладки поста: у Threads свои посты
  return `${on.map(([k, n]) => `<label class="tg"><span>${n} ${esc(soc.nets[k])}${no(k) ? ` · <span class="mut">${no(k)}</span>` : ''}</span><input type="checkbox" data-net="${k}" ${no(k) ? 'disabled' : own && k === 'threads' ? '' : 'checked'}></label>`).join('')}${own ? '<p class="mut">Посты для Threads готовятся на экране «Один пост, три соцсети», поэтому здесь галочка Threads снята.</p>' : ''}
    ${video && result.blob.size > 50 * MB ? bigNote() : `<button class="btn wide" data-act="social" data-v="${kind}">Опубликовать в соцсети</button>`}
    <p class="mut" style="margin-top:8px">Подписи берутся с шага «Публикация»: для Instagram и TikTok из поля Instagram, для Threads из поля Threads. Если отмечен Threads, он уходит отдельным постом: всего 2 поста из лимита Postproxy.</p>${webm ? '<div class="note warn">Этот браузер записал ролик в WebM: Instagram и Threads его не берут, TikTok берёт.</div>' : ''}`;
}
function socStatus(kind) {
  const r = socRuns[kind]; if (!r) return '';
  if (r.busy) return `<div class="prog"><i style="width:${r.pct || 0}%"></i></div><p>${r.busy}</p><p class="mut">Не закрывай Мастерконт, пока файл не уйдёт.</p>`;
  if (r.err) return `<p class="note warn">${esc(r.err)}</p>`;
  const rows = [];
  for (const p of r.posts) for (const k of p.nets) {
    const s = r.st[p.id]?.find(x => x.platform === k), st = s ? ST[s.status] || 'отправлено, ждём площадку' : 'отправлено, ждём площадку';
    rows.push(`<p><b>${NET[k]}</b>: ${st}${s?.error ? `. ${esc(s.error)}` : ''}</p>${s?.link ? `<button class="btn alt wide" data-act="openext" data-v="${esc(s.link)}">Открыть в ${NET[k]}</button>` : ''}`);
  }
  for (const f of r.failed || []) rows.push(`<p><b>${f.nets.map(k => NET[k]).join(', ')}</b>: не отправлено. ${esc(SOC_ERR[f.error] || '')} ${esc(f.detail || '')}</p>`);
  return `<div class="note">${rows.join('')}${r.polling ? '<p class="mut">Проверяю, что ответили площадки…</p>' : ''}</div>`;
}
async function social(kind) {
  if (busy || !soc?.nets) return;
  const nets = [...app.querySelectorAll('#socbox [data-net]:checked')].map(i => i.dataset.net); if (!nets.length) return toast(SOC_ERR.nets);
  capsTh();
  const cap = (S.caps.ig || '').trim(), th = (S.caps.th || '').trim();
  if (nets.some(n => n !== 'threads') && cap.length > 2200) return toast(SOC_ERR.caption);
  if (nets.includes('threads') && th.length > 500) return toast(SOC_ERR.thcap);
  if (!(await sure(`Опубликовать ${kind === 'video' ? 'ролик' : 'карусель'} в ${nets.map(n => NET[n]).join(', ')}?`))) return;
  const r = socRuns[kind] = { busy: 'Загружаю…', pct: 0, posts: [], st: {} }, draw = () => { if ($('#socst')) $('#socst').innerHTML = socStatus(kind); };
  const bar = p => { r.pct = p; const i = $('#socst .prog i'); if (i) i.style.width = p + '%'; };
  busy = true; draw(); let d;
  try {
    let body;
    if (kind === 'video') {
      const res = result, ext = res.mp4 ? 'mp4' : 'webm';
      const up = await upTo(`clips/reels.${ext}`, res.file, `video/${ext}`, bar);
      body = { pathname: up.pathname, sec: res.sec };
    } else body = { paths: await upSlides(bar) };
    r.busy = 'Отправляю в Postproxy…'; draw();
    d = await mini({ act: 'social', nets, caption: cap, thcap: th, ...body });
  } catch (e) { d = { error: e.why || 'upload' }; }
  busy = false; delete r.busy;
  if (d.error) { r.err = `${SOC_ERR[d.error] || 'Не получилось отправить. Попробуй ещё раз.'}${d.detail ? ` ${d.detail}` : ''}`; return draw(); }
  r.posts = d.posts || []; r.failed = d.failed || []; r.polling = true; draw(); toast('Отправлено, жду ответа площадок');
  for (let i = 0; i < 20 && r.polling; i++) {
    await new Promise(ok => setTimeout(ok, i < 5 ? 4000 : 10000));
    let s; try { s = await mini({ act: 'socialstate', ids: r.posts.map(p => p.id) }); } catch { continue; }
    if (s.error) continue;
    for (const p of s.posts || []) r.st[p.id] = p.platforms;
    r.polling = !r.posts.every(p => p.nets.every(k => ['published', 'failed'].includes(r.st[p.id]?.find(x => x.platform === k)?.status)));
    draw();
  }
  r.polling = false; draw(); // дальше результат пришлёт бот
}

/* ---------- ролик и слайды «мне в чат»: внутри Telegram скачивание не работает ---------- */
const ME_ERR = { ...POST_ERR, rights: 'Бот не может написать тебе. Открой чат с ботом, нажми «Начать» и попробуй ещё раз.', timeout: 'Telegram долго не отвечал. Загляни в чат с ботом: если там пусто, попробуй ещё раз.', big: 'Файл слишком большой для Telegram.' };
const meBox = (html) => { const b = $('#mebox'); if (b) b.innerHTML = html; };
const meProg = (what) => meBox(`<div class="prog"><i></i></div><p id="mp">${what}</p><p class="mut">Не закрывай Мастерконт, пока не придёт.</p>`);
const meBar = p => { const i = $('#mebox .prog i'); if (i) i.style.width = p + '%'; };
const meText = () => { if (!S.caps) makeCaps(); const c = (S.caps.ig || '').trim(); return c ? `Подпись к публикации:\n\n${c}` : ''; };
const meDone = (what, vo) => meBox(`<div class="note">${what} в чате с ботом. ${vo ? 'Там же отдельными сообщениями текст для озвучки и подпись.' : 'Там же подпись отдельным сообщением.'}</div><button class="btn alt wide" data-act="closeapp">Перейти в чат</button>`);
async function tome() {
  if (busy || !result) return;
  if (!result.mp4) return meBox(`<p class="note warn">Telegram принимает ролик только в MP4, а этот браузер записал WebM.</p>`);
  if (result.blob.size > 50 * MB) return meBox(bigNote());
  busy = true; meProg('Загружаю ролик…'); let err = '';
  try {
    const up = await upTo('clips/reels.mp4', result.file, 'video/mp4', meBar);
    $('#mp') && ($('#mp').textContent = 'Отправляю в чат…');
    const d = await mini({ act: 'publish', to: 'me', pathname: up.pathname, sec: result.sec, vo: result.out === 'clean' && S.vo ? `Текст для озвучки:\n\n${S.vo}` : '', text: meText() });
    if (d.error) throw Object.assign(new Error(d.error), { why: d.error });
  } catch (e) { err = ME_ERR[e.why] || 'Не получилось отправить. Попробуй ещё раз.'; }
  busy = false; if (err) return meBox(`<p class="note warn">${err}</p>`); meDone('Ролик', result.out === 'clean' && S.vo); toast('Ролик в чате с ботом');
}
// Слайды карусели (до 10, столько берёт альбом Telegram) уходят в хранилище, возвращаются их пути.
async function upSlides(bar = meBar) {
  const cs = [...app.querySelectorAll('.slides canvas')].slice(0, 10), paths = [];
  const fs = await Promise.all(cs.map(c => new Promise(r => c.toBlob(r, 'image/jpeg', 0.92))));
  for (const [i, f] of fs.entries()) {
    $('#mp') && ($('#mp').textContent = `Загружаю слайд ${i + 1} из ${fs.length}…`);
    paths.push((await upTo(`clips/slide-${i + 1}.jpg`, f, 'image/jpeg', p => bar(((i + p / 100) / fs.length) * 100))).pathname);
  }
  return paths;
}
let lastLink = '';
async function sendSlides(toChan) {
  if (busy || !app.querySelector('.slides canvas')) return;
  if (!S.caps) makeCaps(); const cap = (S.caps.tg || '').trim();
  if (toChan && tgPlain(cap).length > 4096) return toast(POST_ERR.caption);
  busy = true; meProg('Готовлю слайды…'); $('#mebox').scrollIntoView({ behavior: 'smooth', block: 'center' }); let err = '', d;
  try {
    const paths = await upSlides();
    $('#mp') && ($('#mp').textContent = toChan ? 'Публикую в канал…' : 'Отправляю в чат…');
    d = await mini(toChan ? { act: 'slides', to: 'channel', paths, caption: cap } : { act: 'slides', paths, text: meText() });
    if (d.error) { if (d.error === 'channel') { chan = null; carFoot(); } throw Object.assign(new Error(d.error), { why: d.error }); }
  } catch (e) { err = (toChan ? POST_ERR : ME_ERR)[e.why] || (toChan ? 'Не получилось опубликовать. Попробуй ещё раз.' : 'Не получилось отправить. Попробуй ещё раз.'); }
  busy = false; if (err) return meBox(`<p class="note warn">${err}</p>`);
  if (!toChan) { meDone('Слайды'); return toast('Слайды в чате с ботом'); }
  lastLink = d.link || ''; meBox(`<div class="note">Карусель вышла в канале «${esc(d.title || chan?.title || '')}».</div>${lastLink ? '<button class="btn alt wide" data-act="openlink">Открыть пост</button>' : ''}`); toast('Карусель опубликована');
}
const slidesme = () => sendSlides(false), slideschan = () => sendSlides(true);
// Текст поста: в канал или себе в чат, одним сообщением.
async function sendPost(toChan) {
  if (busy) return; const text = (S.postText || '').trim(); if (!text) return toast('Пост пустой');
  if (tgPlain(text).length > 4096) return toast('Пост длиннее 4096 знаков, Telegram столько не берёт. Сократи его.');
  if (toChan && !(await sure(`Опубликовать пост в канале «${chan?.title || ''}»?`))) return;
  busy = true; meBox('<p class="note" role="status">Отправляю…</p>'); let d;
  try {
    let photo; if (COVER) photo = (await upTo('clips/oblozhka.jpg', await dataBlob(COVER), 'image/jpeg')).pathname;
    d = await mini({ act: 'text', text, to: toChan ? 'channel' : 'me', ...(photo ? { photo } : {}) });
  } catch (e) { d = { error: e.why || 'net' }; }
  busy = false;
  if (d.error) { if (d.error === 'channel') { chan = null; postFoot(); } return meBox(`<p class="note warn">${(toChan ? POST_ERR : ME_ERR)[d.error] || (d.error === 'long' ? 'Пост длиннее 4096 знаков. Сократи его.' : 'Не получилось отправить. Попробуй ещё раз.')}</p>`); }
  if (!toChan) { meBox('<div class="note">Пост в чате с ботом.</div><button class="btn alt wide" data-act="closeapp">Перейти в чат</button>'); return toast('Пост в чате с ботом'); }
  lastLink = d.link || ''; meBox(`<div class="note">Пост вышел в канале «${esc(d.title || chan?.title || '')}».</div>${lastLink ? '<button class="btn alt wide" data-act="openlink">Открыть пост</button>' : ''}`); toast('Пост опубликован');
}
// Утренние идеи: включить или выключить, тема блога берётся из поля выше.
async function setDaily(on) {
  const box = $('#dly'); if (on && !WH.c?.ok) { box.checked = false; return toast('Сначала расскажи, кто ты'); }
  box.disabled = true; let d; try { d = await mini({ act: 'daily', on, niche: (S.blog || '').trim().slice(0, 200) }); } catch { d = { error: 'net' }; }
  box.disabled = false;
  if (d.error) { box.checked = !on; return toast(d.error === 'long' ? 'Описание блога длинное, сократи до 200 знаков' : d.error === 'auth' ? POST_ERR.auth : 'Не получилось сохранить. Попробуй ещё раз.'); }
  daily = d.daily; toast(on ? 'Каждое утро пришлю 4 идеи в чат с ботом' : 'Утренние идеи выключены');
}

/* ---------- идеи ---------- */
// Сценарий по кадрам в черновик ролика (экран «Сценарий рилс» и раскладка поста). false: автор не стал заменять черновик.
async function takeScen(x) {
  if ((S.scenes.length || S.body.trim()) && !(await sure('Заменить текущий черновик этим сценарием?'))) return false;
  Object.assign(S, { topic: x.topic, format: FORMATS[x.format] ? x.format : 'answer', body: x.body, cta: x.cta, ownHook: x.hook, hook: x.hook, sources: x.sources || [], check: x.check || [], dest: 'reels', made: false });
  A.build(); const sh = x.shots || [];
  S.scenes.forEach((s, i) => { const k = s.role === 'hook' ? 0 : s.role === 'body' ? i : -1; if (sh[k]) Object.assign(s, { shot: sh[k].shot, say: sh[k].say || '' }); });
  save(); V.text(); toast('Сценарий в черновике. Сними кадры по подсказкам и добавь их на шаге «Фото и видео».'); return true;
}
// Идея в пост: тема и строки идут в «Твои мысли», автор дополняет и нажимает «Написать пост».
async function ideaPost(x) {
  const said = [x.hook, ...x.body.split('\n')].filter(Boolean).join('\n');
  if ((S.pSaid || '').trim() && S.pSaid.trim() !== said && !(await sure('Заменить текст в «Твоих мыслях»?'))) return;
  Object.assign(S, { pTopic: x.topic, pSaid: said, pAngle: 'auto', pCase: x.from && !x.from.theme ? { id: x.from.id, title: x.from.title } : null }); save(); go('post');
  toast(`Идея уже в «Твоих мыслях». Добавь что-то от себя и нажми «${S.postX ? 'Написать заново' : 'Написать пост'}».`);
}
async function useIdea(x, ask = true, dest = '') {
  if (ask && S.body.trim() && S.body.trim() !== x.body && !(await sure('Заменить текст, который уже записан?'))) return;
  Object.assign(S, { topic: x.topic, format: x.format, body: x.body, cta: x.cta, ownHook: x.hook, hook: x.hook, sources: x.sources || [], check: x.check || [], postCap: null, ...(dest ? { dest } : {}) }); save(); go('idea');
  toast(x.body.includes('…') ? 'Готово. Вместо многоточий впиши своё.' : x.check?.length ? 'Готово. Под текстом список того, что надо проверить.' : 'Готово. Поменяй текст под себя.');
}
const AI_ERR = { caseshort: 'Мало текста. Расскажи хотя бы, с чем пришёл клиент, как шла работа и что изменилось.', casenone: 'Не вижу в этом тексте случая из практики. Расскажи, с чем пришёл клиент, как шла работа и что изменилось.', caseempty: 'Кейс пустой. Заполни хотя бы одно поле: с чем пришёл клиент, как шла работа или что изменилось.', casefull: 'Сохранено 40 кейсов, больше пока не помещается. Удали лишние.', casegone: 'Этот кейс уже удалён. Нажми «Писать без кейса» или выбери другой.', caseok: 'В этом кейсе не отмечено, что клиент разрешил рассказать его историю. Открой кейс и поставь отметку, если разрешение есть.', aislow: 'Твой Claude не успел написать текст. Попробуй ещё раз.', changed: 'ИИ начал менять слова, поэтому оформление я не применил. Нажми «Оформить с ИИ» ещё раз.', long: 'Пост слишком длинный для оформления. Сократи его до 4096 знаков.', imgsetup: 'Рисование картинок ещё настраивается.', cfkey: 'Cloudflare не принял ключ для картинок, его нужно обновить.', day: 'На сегодня картинки закончились. Завтра будут новые.', quota: 'Общий запас картинок на сегодня закончился, новый будет в 5:00 по времени Казахстана. Чтобы рисовать сейчас, подключи свой Cloudflare ниже.', myquota: 'Запас твоего Cloudflare на сегодня закончился, новый будет в 5:00 по времени Казахстана. Чтобы рисовать больше, включи в Cloudflare платный тариф Workers Paid.', mykey: 'Твой Cloudflare не принял ключ. Отключи свой Cloudflare ниже и подключи заново.', draw: 'Не получилось нарисовать. Попробуй ещё раз или опиши иначе.', q: 'Опиши картинку чуть подробнее.', limit: 'Сейчас слишком много запросов. Попробуй чуть позже.', setup: 'ИИ-помощник ещё настраивается. Пока возьми готовую идею.', short: 'Мало текста. Вставь 3–5 постов целиком или ответь хотя бы на 3 вопроса.' };
const auth = () => ({ 'x-mk-code': encodeURIComponent(S.code), ...(INIT() ? { 'x-mk-init': INIT() } : {}) });
let asking = false, lastAI = {};
// Подключение своего Cloudflare: сначала ключ, потом, если Cloudflare не показал аккаунт, номер аккаунта.
async function cfSend(t) {
  const acc = CF.step === 'acc';
  if (acc ? !/^[0-9a-f]{32}$/i.test(t) : !/^[\w.-]{20,300}$/.test(t) || /^[0-9a-f]{32}$/i.test(t)) { CF.err = acc ? 'Скопирован не тот текст. На странице «REST API» скопируй Account ID.' : CF_ERR.cftoken; return cfShow(); }
  if (!acc) CF.tok = t;
  CF.busy = true; CF.err = ''; cfShow();
  const d = await imgCall({ act: 'connect', token: CF.tok, ...(acc ? { acc: t } : {}) });
  CF.busy = false;
  if (d.error === 'cfacc') { CF.step = 'acc'; CF.hand = false; CF.err = acc ? 'Этот номер аккаунта не подошёл. Скопируй Account ID ещё раз.' : ''; return cfShow(); }
  if (d.error) { if (d.error === 'cfbad') Object.assign(CF, { step: '', tok: '' }); CF.err = CF_ERR[d.error] || 'Не получилось подключить. Попробуй ещё раз.'; return cfShow(); }
  Object.assign(CF, { open: false, step: '', hand: false, tok: '', err: '' }); Object.assign(DRW, { own: true, left: d.left });
  cfShow(); toast('Cloudflare подключён. Картинки рисуются из твоего запаса.');
}
async function ask(body, wait, url = AI, where = '#aiBox') {
  if (asking) return null; asking = true; const box = $(where); if (wait) box.innerHTML = `<p class="note" role="status">${wait} ${CL.own && url === AI ? 'Claude думает дольше, обычно до двух минут.' : 'Обычно это занимает меньше минуты.'}</p>`;
  let d; try { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...auth() }, body: JSON.stringify(body) }); d = await r.json(); } catch { d = { error: 'net' }; }
  asking = false; if (url === AI && !d.error) { lastAI = { by: d.by, fell: d.fell }; if (d.fell && body.mode !== 'post') toast(fellText(d.fell).replace('Пост написал', 'Текст написал')); }
  if (!$(where)) return null; box.innerHTML = ''; if (!d.error) return url === AI && d.ideas ? d.ideas : d;
  if (d.error === 'access') { noAccess = true; box.innerHTML = accessNote(); return null; }
  box.innerHTML = d.error === 'code' ? `<div class="note"><label class="f" for="cd" style="margin-top:0">${S.code ? 'Код не подошёл, попробуй ещё раз' : 'Код доступа к ИИ-помощнику'}</label><input type="text" id="cd" autocomplete="off"><button class="btn wide" data-act="code">Продолжить</button></div>` : `<p class="note warn">${AI_ERR[d.error] || 'ИИ-помощник не ответил. Попробуй ещё раз.'}</p>`;
  return null;
}

/* ---------- языковой стиль ---------- */
// T.st: сохранённый стиль (undefined, пока не загрузили), T.draft: правки или собранный черновик, T.build: показать сборку заново.
const T = { st: undefined, draft: null, build: false, way: 'posts', qs: [], retry: 'toneLoad' };
const STYLE_URL = () => API + '/api/style';
const toneForm = d => `${T.draft ? `<div class="note">${T.st && !T.fresh ? 'Есть несохранённые правки.' : 'Вот что я услышал в твоих текстах. Поправь, если что-то не так, и сохрани.'}</div>` : '<p>Так я пишу для тебя идеи и текст для слайдов. Поправь, если что-то не так.</p>'}
  <label class="f">Как обращаться к зрителю</label>${sel([['ты', 'На «ты»'], ['вы', 'На «вы»']], d.address, 'toneAddr')}
  <label class="f">Как писать о тебе</label>${sel([['f', 'В женском роде'], ['m', 'В мужском роде'], ['', 'Не важно']], d.gender, 'toneGender')}
  <label class="f" for="t1">Как ты говоришь</label><textarea id="t1" data-tf="tone" rows="5" maxlength="700" placeholder="Например: короткие фразы, лёгкая ирония, начинаю с вопроса">${esc(d.tone)}</textarea>
  <label class="f" for="t2">Твои словечки и обороты</label><textarea id="t2" data-tf="words" rows="2" maxlength="400" placeholder="Через запятую">${esc(d.words)}</textarea>
  <label class="f" for="t3">Чего ты никогда не пишешь</label><textarea id="t3" data-tf="avoid" rows="2" maxlength="400" placeholder="Через запятую">${esc(d.avoid)}</textarea>
  <label class="f" for="t4">Пример твоей речи</label><textarea id="t4" data-tf="sample" rows="3" maxlength="700" placeholder="Две или три фразы так, как ты говоришь">${esc(d.sample)}</textarea>
  ${d.causes || d.science ? `<p class="mut">Особые правила: ${[d.causes && 'каждый текст начинается с поиска причины', d.science && 'факты о здоровье беру из научных исследований и даю ссылки'].filter(Boolean).join('; ')}.</p>` : ''}
  <div id="aiBox"></div>
  <button class="btn alt wide" data-act="toneRebuild">Собрать заново из постов или ответов</button>
  ${T.st ? '<button class="btn alt wide" data-act="toneDel" style="margin-top:10px">Удалить мой стиль</button>' : ''}`;
const toneBuilder = () => `<p>Я научусь писать идеи и текст для слайдов так, как говоришь ты: твоими словами, с твоим юмором и обращением к зрителю.</p>
  <label class="f">Как собрать</label>${sel([['posts', 'Прислать мои посты'], ['ask', 'Ответить на вопросы']], T.way, 'toneWay')}
  ${T.way === 'posts' ? `<label class="f" for="tp">Твои посты</label><textarea id="tp" data-in="tonePosts" rows="10" maxlength="9000" placeholder="Вставь 3–5 своих постов целиком: из Telegram, Instagram или блога. Чем живее текст, тем точнее стиль.">${esc(S.tonePosts)}</textarea>`
    : T.qs.map((q, i) => `<label class="f" for="tq${i}">${esc(q)}</label>${says(`tq-${i}`, q, `<textarea id="tq${i}" data-tq="${i}" rows="2" maxlength="600">${esc(S.toneAns[i] || '')}</textarea>`)}`).join('')}
  <p class="mut" style="margin-top:6px">Текст уйдёт во внешний ИИ-сервис, личных данных в нём не пиши.</p>
  <button class="btn wide" data-act="toneBuild">Собрать мой стиль</button><div id="aiBox"></div>
  ${T.st ? '<button class="btn alt wide" data-act="toneBack" style="margin-top:10px">Вернуться к моему стилю</button>' : ''}`;
V.tone = () => {
  if (T.st === undefined) { app.innerHTML = '<p class="note" role="status" id="tl">Загружаю твой стиль…</p><div id="aiBox"></div>'; return void TONE.toneLoad(); }
  const d = T.draft || T.st;
  app.innerHTML = d && !T.build ? toneForm(d) : toneBuilder();
  foot(d && !T.build ? '<button class="btn" data-act="toneSave">Сохранить стиль</button>' : '');
};
const toneEdit = () => (T.draft ||= { ...T.st });
const TONE = {
  async toneLoad() {
    T.retry = 'toneLoad'; const d = await ask({ act: 'get' }, '', STYLE_URL()); $('#tl')?.remove(); if (!d) return;
    T.st = d.style || null; T.qs = d.questions || []; S.toneOn = !!d.style; save(); if (screen === 'tone') V.tone();
  },
  toneWay(v) { T.way = v; V.tone(); },
  async toneBuild() {
    T.retry = 'toneBuild';
    const body = T.way === 'posts' ? { act: 'build', posts: S.tonePosts } : { act: 'build', answers: T.qs.map((q, i) => S.toneAns[i] || '') };
    if (T.way === 'posts' ? S.tonePosts.trim().length < 200 : body.answers.filter(a => a.trim()).length < 3) return toast(T.way === 'posts' ? 'Вставь хотя бы 2–3 поста целиком' : 'Ответь хотя бы на 3 вопроса');
    const d = await ask(body, 'Изучаю, как ты пишешь…', STYLE_URL()); if (!d?.draft) return;
    T.draft = d.draft; T.fresh = true; T.build = false; if (T.st) Object.assign(T.draft, { causes: T.st.causes, science: T.st.science }); V.tone(); scrollTo(0, 0); toast('Стиль собран. Проверь и сохрани.');
  },
  async toneSave() {
    T.retry = 'toneSave'; const d = await ask({ act: 'save', style: T.draft || T.st }, 'Сохраняю…', STYLE_URL()); if (!d?.style) return;
    T.st = d.style; T.draft = null; T.fresh = false; S.toneOn = true; save(); V.tone(); scrollTo(0, 0); toast('Стиль сохранён. Теперь идеи и тексты будут в нём.');
  },
  toneRebuild() { T.build = true; V.tone(); scrollTo(0, 0); },
  toneBack() { T.build = false; T.draft = null; V.tone(); },
  async toneDel() {
    if (!(await sure('Удалить твой языковой стиль? Идеи и тексты снова будут писаться обычным языком.'))) return;
    T.retry = 'toneDel'; const d = await ask({ act: 'delete' }, 'Удаляю…', STYLE_URL()); if (!d) return;
    T.st = null; T.draft = null; S.toneOn = false; save(); V.tone(); toast('Стиль удалён');
  },
  toneAddr(v) { toneEdit().address = v; T.fresh = false; V.tone(); },
  toneGender(v) { toneEdit().gender = v; T.fresh = false; V.tone(); },
};

/* ---------- один пост, три соцсети ---------- */
// Готовый пост канала раскладывается на ролик для Instagram и TikTok и 4 поста Threads на неделю (концепция стратега 22.12, раздел 5).
// S.spread: src (отпечаток текста поста), at (день раскладки), core (разбор), reels, threads, off (что автор снял галочкой), hook (выбранная первая фраза), dirty (сняли галочку после раскладки).
// SP.stage: '' | 'core' (разбор поста) | 'more' (ролик и Threads пишутся параллельно); SP.err: код ошибки.
const SP = { stage: '', err: '' };
const SP_KIND = { claim: 'Смелое утверждение', question: 'Вопрос', against: 'Мнение против совета', invite: 'Приглашение к разговору' };
const SP_SCOPE = { all: 'везде', own: 'твоя мысль', channel: 'только в канале', skip: 'не беру' };
const SP_LIST = [['scenes', 'Бытовые сцены'], ['advice', 'Советы'], ['disputes', 'Спорные места']];
const SP_ERR = { short: 'Пост слишком короткий: нужно хотя бы 200 знаков.', core: 'Сначала нажми «Разложить заново».' };
const SPREAD_I = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h6M10 12l9-6M10 12h9M10 12l9 6"/></svg>';
const spText = () => tgPlain(S.postText || '').trim();
const spSrc = t => { let h = 0; for (const c of t) h = (h * 31 + c.codePointAt(0)) | 0; return `${t.length}:${h}`; };
const spDay = n => { const d = new Date(S.spread.at); d.setDate(d.getDate() + n); return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'short' }); };
// разбор без того, что автор снял галочкой: это уходит во второй и третий запрос
const spCore = () => { const c = S.spread.core, off = S.spread.off || {}, f = k => (c[k] || []).filter((_, i) => !(off[k] || []).includes(i)); return { ...c, claims: f('claims'), scenes: f('scenes'), advice: f('advice'), disputes: f('disputes') }; };
const spIsOff = (k, i) => (S.spread.off?.[k] || []).includes(i);
async function spCall(body) {
  try { const r = await fetch(AI, { method: 'POST', headers: { 'content-type': 'application/json', ...auth() }, body: JSON.stringify({ mode: 'spread', text: spText(), ...body }) }); return await r.json(); } catch { return { error: 'net' }; }
}
const spDraw = () => { if (screen !== 'spread') return; const y = scrollY; V.spread(); scrollTo(0, y); };
const spWait = () => SP.stage ? `<p class="note" role="status">${SP.stage === 'core' ? 'Читаю пост: ищу главную мысль, причину и факты, смотрю, на что они опираются.' : 'Пишу ролик и посты Threads.'} ${CL.own ? 'Claude думает дольше, обычно до двух минут.' : 'Обычно это около минуты.'}</p>` : '';
const spErr = () => !SP.err ? '' : SP.err === 'code' ? `<div class="note"><label class="f" for="cd" style="margin-top:0">${S.code ? 'Код не подошёл, попробуй ещё раз' : 'Код доступа к ИИ-помощнику'}</label><input type="text" id="cd" autocomplete="off"><button class="btn wide" data-act="code">Продолжить</button></div>`
  : SP.err === 'access' ? accessNote() : `<p class="note warn" role="alert">${SP_ERR[SP.err] || AI_ERR[SP.err] || 'ИИ-помощник не ответил. Попробуй ещё раз.'}</p>`;
async function spRun(all) {
  if (SP.stage) return;
  const text = spText(); if (!text) return toast('Сначала напиши или вставь пост');
  SP.err = '';
  if (all || !S.spread?.core || S.spread.src !== spSrc(text)) {
    SP.stage = 'core'; spDraw();
    const d = await spCall({ part: 'core' });
    if (d.error) { SP.stage = ''; SP.err = d.error; if (d.error === 'access') noAccess = true; return spDraw(); }
    S.spread = { src: spSrc(text), at: Date.now(), core: d.core, off: {}, hook: 0, reels: null, threads: null }; save();
  }
  SP.stage = 'more'; spDraw();
  const core = spCore(), [r, t] = await Promise.all([spCall({ part: 'reels', core }), spCall({ part: 'threads', core })]);
  SP.stage = '';
  if (r.reels) Object.assign(S.spread, { reels: r.reels, hook: 0 });
  if (t.threads) S.spread.threads = t.threads;
  SP.err = r.error || t.error || ''; if (!SP.err) S.spread.dirty = false;
  const fell = r.fell || t.fell; if (fell) toast(fellText(fell).replace('Пост написал', 'Ролик и Threads написал'));
  save(); spDraw(); if (!SP.err) toast('Готово. Прочитай ролик и посты Threads и поправь, что не нравится.');
}
const spCount = t => { const e = $('#' + t.dataset.cid); if (!e) return; const n = t.value.length, m = +t.dataset.max; e.textContent = n > m ? `Лишних знаков: ${n - m}` : `${n} из ${m}`; e.className = n > m ? 'bad' : ''; };
const spField = (key, v, max, label, id) => `<textarea data-sp="${key}" data-max="${max}" data-cid="${id}" aria-label="${label}">${esc(v)}</textarea>`;
function spCoreHtml(c) {
  const claim = (x, i) => {
    const chip = x.scope === 'own' ? '' : `<span class="scope ${x.scope}">${SP_SCOPE[x.scope]}</span>`, info = `${chip}${esc(x.text)}${x.who ? `<br><span class="mut">${esc(x.who)}</span>` : ''}${x.why ? `<br><span class="mut">${x.scope === 'skip' ? 'Почему: ' : ''}${esc(x.why)}</span>` : ''}`;
    return x.scope === 'skip' ? `<div class="tg spi"><span>${info}</span></div>` : `<label class="tg spi"><span>${info}</span><input type="checkbox" data-spoff="claims-${i}" ${spIsOff('claims', i) ? '' : 'checked'} aria-label="Брать: ${esc(x.text)}"></label>`;
  };
  const items = (k, name) => c[k]?.length ? `<p class="sph">${name}</p>${c[k].map((s, i) => `<label class="tg spi"><span>${esc(s)}</span><input type="checkbox" data-spoff="${k}-${i}" ${spIsOff(k, i) ? '' : 'checked'} aria-label="Брать: ${esc(s)}"></label>`).join('')}` : '';
  return `<h2>Что я взял из поста</h2><p class="mut">Сними галочку с того, что не должно попасть в ролик и Threads.</p>
    <div class="note"><p style="margin:0 0 6px"><b>Главная мысль:</b> ${esc(c.idea)}</p>${c.cause ? `<p style="margin:0"><b>Причина:</b> ${esc(c.cause)}</p>` : ''}</div>
    ${c.claims.some(x => x.scope === 'own') ? `<p class="sph">Твои мысли</p>${c.claims.map((x, i) => x.scope === 'own' ? claim(x, i) : '').join('')}` : ''}
    ${c.claims.some(x => x.scope !== 'own') ? `<p class="sph">Факты и цифры</p>${c.claims.map((x, i) => x.scope === 'own' ? '' : claim(x, i)).join('')}<p class="mut">«Везде»: можно в ролик и Threads. «Только в канале»: факт верен с оговорками или тема требует специалиста. В ролик и Threads такое не идёт, там об этом можно только спросить. «Не беру»: у факта нет источника или источник его не подтверждает.</p>` : ''}
    ${SP_LIST.map(([k, n]) => items(k, n)).join('')}
    ${c.specialist?.length ? `<p class="mut">Темы, где нужен специалист, остаются только в канале: ${esc(c.specialist.join(', '))}.</p>` : ''}
    ${c.notes?.length ? `<div class="note warn"><b>Что стоит поправить в посте</b><ul style="margin:6px 0 0;padding-left:20px">${c.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul><p class="mut" style="margin:6px 0 0">Пост я не менял. Поправь его в канале, потом нажми «Разложить заново».</p></div>` : ''}
    <div id="spRedo">${S.spread.dirty && !SP.stage ? '<button class="btn wide" data-act="spreadRun">Переписать ролик и Threads без снятых пунктов</button>' : ''}</div>`;
}
function spReelsHtml(r) {
  const k = S.spread.hook || 0, first = r.hooks[k]?.text || r.hook, shots = r.shots.map((s, i) => i ? s : { ...s, text: first });
  return `<h2>Ролик для Instagram и TikTok</h2><p class="sph">Первая фраза ролика: выбери вариант</p>
    ${r.hooks.map((h, i) => `<button class="pick ${i === k ? 'on' : ''}" data-act="spHook" data-v="${i}"><span class="mut">Вариант ${i + 1}</span><br>${esc(h.text)}</button>`).join('')}
    <p class="mut">Сценарий написан под первый вариант. Если выберешь другой, проверь, что слова в первом кадре к нему подходят.</p>
    ${shots.map((s, i) => `<div class="sc shot"><div class="h"><span>Кадр ${i + 1}${i ? '' : ': первая фраза'}</span></div><p><b>Снять:</b> ${esc(s.shot)}</p><p><b>Надпись:</b> ${esc(s.text)}</p>${s.say ? `<p><b>Сказать:</b> ${esc(s.say)}</p>` : ''}</div>`).join('')}
    ${r.cta ? `<div class="sc shot"><div class="h"><span>В конце</span></div><p><b>Надпись:</b> ${esc(r.cta)}</p></div>` : ''}${srcOf(r)}
    <p class="mut" style="margin-top:8px">Кнопка внизу «Собрать ролик по сценарию» перенесёт сценарий в черновик ролика. Потом снимешь кадры по подсказкам и добавишь их на шаге «Фото и видео». Подпись и первый комментарий уже будут ждать на шаге «Публикация».</p>
    <div class="cap"><div class="h"><b>Подпись для Instagram и TikTok</b><span id="cspc"></span></div>${spField('caption', r.caption, 2200, 'Подпись для Instagram и TikTok', 'cspc')}<button class="btn alt wide" data-act="spCopy" data-v="caption">Скопировать подпись</button></div>
    ${r.first_comment ? `<div class="cap"><div class="h"><b>Первый комментарий</b><span id="cspf"></span></div>${spField('first_comment', r.first_comment, 2200, 'Первый комментарий', 'cspf')}<p class="mut" style="margin-top:6px">Источники к ролику. Когда ролик выйдет, оставь этот комментарий под ним и закрепи.</p><button class="btn alt wide" data-act="spCopy" data-v="first_comment">Скопировать комментарий</button></div>` : ''}`;
}
function spThreadsHtml(list) {
  return `<h2>Threads: ${list.length} ${plural(list.length, 'пост', 'поста', 'постов')} на неделю</h2>
    <div class="note">Скопируй каждый пост и в приложении Threads поставь его на нужный день отложенной публикацией. Так бесплатные публикации сервиса Postproxy останутся для роликов. В день выхода поста отвечай тем, кто тебе напишет: ответы в Threads видят и те, кто тебя ещё не читает.</div>
    ${list.map((x, i) => `<div class="cap"><div class="h"><b>${spDay(x.day)} · ${SP_KIND[x.kind]}</b><span id="csp${i}"></span></div><textarea data-spt="${i}" data-max="500" data-cid="csp${i}" aria-label="Пост Threads ${i + 1}">${esc(x.text)}</textarea>
      ${x.warn?.length ? `<p class="note warn">Проверь: ${esc(x.warn.join('; '))}.</p>` : ''}<button class="btn alt wide" data-act="spCopy" data-v="t${i}">Скопировать пост</button>
      ${x.chain.map((c, j) => `<p class="mut" style="margin:12px 0 6px">Продолжение ${j + 1}: опубликуй его ответом на свой первый пост, так получится цепочка.</p><textarea data-spt="${i}-${j}" data-max="500" data-cid="csp${i}-${j}" aria-label="Продолжение ${j + 1}">${esc(c)}</textarea><p class="mut" style="margin-top:6px"><span id="csp${i}-${j}"></span></p><button class="btn alt wide" data-act="spCopy" data-v="t${i}-${j}">Скопировать продолжение ${j + 1}</button>`).join('')}</div>`).join('')}`;
}
function spPlanHtml(list) {
  const rows = [[0, 'пост в канале'], [1, 'ролик в Instagram и TikTok (если нужен день на съёмку, выложи на день позже)'], ...list.map(x => [x.day, `Threads, ${SP_KIND[x.kind].toLowerCase()}`]), [7, 'продолжение в канале, ответы на вопросы из Threads и Instagram']];
  const days = [...new Set(rows.map(r => r[0]))].sort((a, b) => a - b);
  return `<h2>Календарь</h2><ul class="way">${days.map(d => `<li><b>${!d && new Date(S.spread.at).toDateString() === new Date().toDateString() ? `Сегодня, ${spDay(0)}` : spDay(d)}</b>: ${rows.filter(r => r[0] === d).map(r => r[1]).join('; ')}</li>`).join('')}</ul><p class="mut">Даты считаю от ${spDay(0)}. Если пост вышел в канале раньше, сдвинь все даты на столько же дней назад.</p>`;
}
V.spread = () => {
  const x = S.spread, text = spText(), stale = !!x && !!text && x.src !== spSrc(text);
  app.innerHTML = `<p>Разложу пост из канала на ролик для Instagram и TikTok и ещё на ${x?.threads?.length || 4} поста Threads на неделю вперёд. Сам пост не меняю.</p>
    ${!text ? '<p class="note warn">Пост пустой. Вернись на экран «Текст» и напиши или вставь пост.</p>' : !x ? '<div class="note">Сначала лучше опубликовать пост в канале: подпись к ролику и посты Threads отправляют читателя туда.</div><p class="mut">Текст поста уйдёт во внешний ИИ-сервис, он напишет ролик и посты.</p>' : ''}
    ${stale ? '<p class="note warn">Пост изменился с прошлого раза. Нажми «Разложить заново», чтобы ролик и Threads совпали с новым текстом.</p>' : ''}
    ${text && (!x || stale) && !SP.stage ? `<button class="btn wide" data-act="spreadRun" data-v="all">${stale ? 'Разложить заново' : 'Разложить пост'}</button>` : ''}
    <div id="spBox">${spWait()}${spErr()}</div>
    ${x?.core ? spCoreHtml(x.core) : ''}${x?.reels ? spReelsHtml(x.reels) : ''}${x?.threads ? spThreadsHtml(x.threads) + spPlanHtml(x.threads) : ''}
    ${x && text && !stale && !SP.stage ? '<button class="btn alt wide" data-act="spreadRun" data-v="all" style="margin-top:14px">Разложить заново</button>' : ''}`;
  app.querySelectorAll('[data-cid]').forEach(spCount);
  foot(x?.reels && !SP.stage ? '<button class="btn" data-act="spTake">Собрать ролик по сценарию</button>' : '');
};
const SPREAD = {
  spreadGo() { if (!spText()) return toast('Сначала напиши или вставь пост'); SP.err = ''; go('spread'); if (!S.spread) spRun(true); },
  spreadRun(v) { spRun(v === 'all'); },
  spHook(v) { S.spread.hook = +v; save(); spDraw(); },
  async spTake() {
    const r = S.spread?.reels; if (!r) return;
    const h = r.hooks[S.spread.hook || 0]?.text || r.hook, shots = r.shots.map((s, i) => i ? s : { ...s, text: h });
    if (!(await takeScen({ ...r, hook: h, shots, body: shots.slice(1).map(s => s.text).join('\n') }))) return;
    S.postCap = { caption: r.caption, first: r.first_comment, tags: r.tags }; S.caps = null; save();
  },
  async spCopy(v) {
    const r = S.spread, m = /^t(\d+)(?:-(\d+))?$/.exec(v), t = m ? (m[2] == null ? r.threads[+m[1]].text : r.threads[+m[1]].chain[+m[2]]) : r.reels[v];
    const done = m ? (m[2] == null ? 'Пост скопирован' : 'Продолжение скопировано') : v === 'caption' ? 'Подпись скопирована' : 'Комментарий скопирован';
    try { await navigator.clipboard.writeText(t); toast(done); }
    catch { const f = app.querySelector(m ? `[data-spt="${m[1]}${m[2] == null ? '' : '-' + m[2]}"]` : `[data-sp="${v}"]`); f?.focus(); f?.select(); toast('Текст выделен. Теперь скопируй его обычным способом.'); }
  },
};

/* ---------- кто ты ---------- */
// Карточка «Кто ты» вместо строки «О чём блог»: по ней ИИ предлагает темы и пишет тексты как этот специалист.
// WH.c: сохранённая карточка (undefined, пока не загрузили), WH.draft: черновик (собранный или из СНР), WH.mode: '' карточка, 'ask' рассказ о себе, 'edit' правка.
const WH = { c: undefined, draft: null, mode: '', no: false, retry: 'whoLoad', from: 'ideas' };
const WHO_F = [['who', 'Кто ты', 160, 2], ['clients', 'С кем работаешь и с чем к тебе приходят', 400, 3], ['methods', 'Как работаешь', 400, 3], ['skills', 'В чём разбираешься', 400, 3], ['topics', 'О чём пишешь', 400, 3]];
const whoCard = c => `<div class="sc">${WHO_F.filter(([k]) => c[k]).map(([k, l], i) => `<label class="f"${i ? '' : ' style="margin-top:0"'}>${l}</label><p style="margin:4px 0 0">${esc(c[k])}</p>`).join('')}</div>`;
const whoTop = () => WH.c?.ok ? `<div class="note"><b>${esc(WH.c.who || 'Твоя карточка «Кто ты»')}</b>${WH.c.topics ? `<br><span class="mut">О чём пишешь: ${esc(WH.c.topics)}</span>` : ''}</div><button class="btn alt wide" data-act="go" data-v="who">Изменить «Кто ты»</button>`
  : `<button class="go" data-act="go" data-v="who"><i>?</i><div><b>Кто ты</b><span>Расскажи о себе, и я буду предлагать темы под тебя</span></div></button>`;
const whoEd = () => (WH.draft ||= { ...WH.c });
V.who = () => {
  if (WH.c === undefined) { app.innerHTML = '<p class="note" role="status" id="wl">Загружаю…</p><div id="aiBox"></div>'; return void WHO.whoLoad(); }
  if (WH.mode === 'ask' || (!WH.c && !WH.draft)) {
    app.innerHTML = `<p>${WH.no ? 'Тогда расскажи' : 'Расскажи'} коротко о себе: кто ты, чем занимаешься, с кем работаешь и в чём разбираешься. Так я смогу предлагать темы и писать тексты под тебя.</p>
    <label class="f" for="wq">О себе</label>${says('in-whoText', 'о себе', `<textarea id="wq" data-in="whoText" rows="6" maxlength="3000" placeholder="Например: я психолог, работаю со взрослыми, которые устали от тревожности. Помогаю понять, откуда она берётся, и учу с ней справляться">${esc(S.whoText ?? S.blog ?? '')}</textarea>`)}
    <p class="mut" style="margin-top:6px">Текст уйдёт во внешний ИИ-сервис, поэтому не пиши здесь личных данных.</p>
    <button class="btn wide" data-act="whoBuild">Собрать карточку</button><div id="aiBox"></div>
    ${WH.c || WH.draft ? '<button class="btn alt wide" data-act="whoBack" style="margin-top:10px">Вернуться к карточке</button>' : ''}`;
    return;
  }
  if (WH.mode === 'edit') {
    const d = WH.draft || WH.c;
    app.innerHTML = `<p>Поправь, что нужно, и сохрани.</p>${WHO_F.map(([k, l, n, r]) => `<label class="f" for="wf-${k}">${l}</label><textarea id="wf-${k}" data-wf="${k}" rows="${r}" maxlength="${n}">${esc(d[k] || '')}</textarea>`).join('')}<div id="aiBox"></div>`;
    return foot('<button class="btn alt" data-act="whoBack">Отмена</button><button class="btn" data-act="whoSave">Сохранить</button>');
  }
  if (WH.draft) {
    const snr = WH.draft.src === 'snr';
    app.innerHTML = `<p>${snr ? 'Я собрал карточку по твоей диагностике СНР.' : 'Вот как я тебя понял.'}</p>${whoCard(WH.draft)}
    <p><b>${snr ? 'Это твоя экспертность? С ней работаем в Мастерконте?' : 'Всё верно?'}</b></p>
    <div class="row"><button class="btn" data-act="whoSave">Да, верно</button>${snr ? '<button class="btn alt" data-act="whoAsk" data-v="no">Нет, другая</button>' : ''}</div><div id="aiBox"></div>
    <button class="btn alt wide" data-act="whoEdit" style="margin-top:10px">Изменить</button>`;
    return;
  }
  app.innerHTML = `<p>Вот что я о тебе знаю. На это я опираюсь, когда предлагаю темы и пишу тексты.</p>${whoCard(WH.c)}<div id="aiBox"></div>
  <button class="btn alt wide" data-act="whoEdit">Изменить</button>
  <button class="btn alt wide" data-act="whoAsk" style="margin-top:10px">Рассказать о другой экспертности</button>
  <button class="btn alt wide" data-act="whoDel" style="margin-top:10px">Удалить карточку</button>`;
};
// На главной подсказываем начать с «Кто ты», пока карточки нет. whoIs нужен, чтобы ролики психолога были спокойными.
function whoSeen() { S.whoOk = !!WH.c?.ok; S.whoIs = WH.c?.ok ? WH.c.who || '' : ''; save(); }
async function whoPeek() {
  if (whoPeek.on || WH.c !== undefined || !AI || !(INIT() || S.code)) return; whoPeek.on = true;
  try { const r = await fetch(STYLE_URL(), { method: 'POST', headers: { 'content-type': 'application/json', ...auth() }, body: JSON.stringify({ act: 'who' }) }), d = await r.json(); if (r.ok && WH.c === undefined) { const was = S.whoOk; WH.c = d.who || null; if (!WH.c && d.snr) WH.draft = { ...d.snr, src: 'snr' }; whoSeen(); if (screen === 'home' && was !== S.whoOk) V.home(); } } catch {}
}
const WHO = {
  async whoLoad() {
    WH.retry = 'whoLoad'; const d = await ask({ act: 'who' }, '', STYLE_URL(), screen === 'ideas' ? '#whoBox' : '#aiBox'); $('#wl')?.remove(); if (!d) return;
    WH.c = d.who || null; whoSeen(); if (!WH.c && d.snr) WH.draft = { ...d.snr, src: 'snr' };
    if (screen === 'who' || screen === 'ideas') restyle();
  },
  whoAsk(v) { WH.mode = 'ask'; WH.no = v === 'no'; V.who(); scrollTo(0, 0); },
  whoEdit() { WH.mode = 'edit'; V.who(); scrollTo(0, 0); },
  whoBack() { WH.mode = ''; WH.no = false; if (WH.c) WH.draft = null; foot(''); V.who(); scrollTo(0, 0); },
  async whoBuild() {
    WH.retry = 'whoBuild'; const text = (S.whoText ?? S.blog ?? '').trim();
    if (text.replace(/\s/g, '').length < 15) return toast('Напиши о себе хотя бы пару фраз');
    const d = await ask({ act: 'whobuild', text }, 'Собираю карточку…', STYLE_URL()); if (!d?.draft) return;
    WH.draft = d.draft; WH.mode = ''; WH.no = false; V.who(); scrollTo(0, 0);
  },
  async whoSave() {
    WH.retry = 'whoSave'; const c = WH.draft || WH.c;
    if (!WHO_F.some(([k]) => (c[k] || '').trim())) return toast('Карточка пустая. Напиши хотя бы, кто ты');
    const d = await ask({ act: 'whosave', who: c }, 'Сохраняю…', STYLE_URL()); if (!d?.who) return;
    WH.c = d.who; WH.draft = null; WH.mode = ''; WH.no = false; S.ai = []; whoSeen(); go(WH.from); toast(WH.from === 'ideas' ? 'Готово. Теперь нажми «Придумать идеи».' : 'Готово. Теперь темы и тексты будут под тебя.');
  },
  async whoDel() {
    if (!(await sure('Удалить карточку «Кто ты»? Пока снова не расскажешь о себе, я буду предлагать темы для всех, а не под тебя.'))) return;
    WH.retry = 'whoDel'; const d = await ask({ act: 'whodel' }, 'Удаляю…', STYLE_URL()); if (!d) return;
    WH.c = null; WH.draft = null; WH.mode = ''; whoSeen(); V.who(); toast('Карточка удалена');
  },
};

/* ---------- «Мои кейсы» ---------- */
// CS.d: {use, items} с сервера (undefined, пока не загрузили), CS.q: собранные черновики по очереди, CS.ed: открытый кейс (есть id) или черновик.
// Тексты кейсов держим только в памяти окна и на сервере: в память браузера попадает лишь название выбранного кейса.
const CS = { d: undefined, q: [], n: 0, ed: null, text: '', dirty: false, cut: false, long: false, from: 'home', retry: 'csLoad' };
const CASES_URL = () => API + '/api/cases';
const CASE_F = [['title', 'О чём кейс', 70, 1, 'Например: бессонница после смены работы'], ['client', 'Кто это, без имени и примет', 160, 2, 'Например: женщина за тридцать, двое детей'], ['ask', 'С чем пришёл клиент', 500, 3, ''], ['did', 'Как шла работа', 700, 4, ''], ['got', 'Что изменилось', 500, 3, ''], ['quote', 'Слова клиента', 300, 2, 'Дословно, если помнишь']];
const FILE_ERR = { type: 'Такой файл я не читаю. Возьми Word (.docx) или текст (.txt), а из PDF скопируй текст в поле.', big: 'Файл слишком большой. Раздели его на части или скопируй текст в поле.', bad: 'Файл не открылся. Скопируй из него текст в поле.' };
const TALE = '<p class="mut" style="margin-top:6px">Историю клиента бери только с его согласия и без примет, по которым его узнают.</p>';
const caseRow = where => { const c = where === 'post' ? S.pCase : S.sCase; return !AI ? '' : c ? `<div class="note"><b>По кейсу «${esc(c.title)}»</b><br><span class="mut">Факты возьму из кейса. В «Твоих мыслях» можно добавить, на что обратить внимание.</span></div><button class="btn alt wide" data-act="csOff" data-v="${where}">Писать без кейса</button>` : `<button class="btn alt wide" data-act="go" data-v="cases" style="margin-top:10px">Выбрать из моих кейсов</button>`; };
const fromNote = x => x?.from?.title ? `<div class="note">${x.byCase ? 'Написано по кейсу' : 'Пример взят из кейса'} «${esc(x.from.title)}». Проверь две вещи: клиента в тексте не узнать, и всё было именно так.</div>` : '';
V.cases = () => {
  if (CS.d === undefined) { foot(''); app.innerHTML = '<p class="note" role="status" id="wl">Загружаю…</p><div id="aiBox"></div>'; return void CASE.csLoad(); }
  if (CS.ed) {
    const c = CS.ed, h = c.hints || {}, left = CS.q.length;
    app.innerHTML = `<p>${c.id ? 'Поправь, что нужно, и сохрани.' : CS.n > 1 ? `Нашёл случаев: ${CS.n}. Это ${CS.n - left + 1} из ${CS.n}. Проверь и сохрани.` : 'Вот что я понял. Проверь и сохрани.'}</p>
    ${CS.cut && !c.id ? '<div class="note warn">Текст длинный, я взял первые 12 000 знаков. Остальное загрузи вторым файлом.</div>' : ''}
    ${h.names?.length ? `<div class="note warn">Проверь, не осталось ли имён и названий: ${esc(h.names.join(', '))}. По ним клиента могут узнать.</div>` : ''}${h.nums?.length ? `<div class="note warn">Проверь цифры, в твоём тексте я их не нашёл: ${esc(h.nums.join(', '))}.</div>` : ''}
    ${CASE_F.map(([k, l, n, r, ph]) => `<label class="f" for="cf-${k}">${l}</label>${says('cf-' + k, l.toLowerCase(), `<textarea id="cf-${k}" data-cf="${k}" rows="${r}" maxlength="${n}" placeholder="${ph || (c.id ? '' : 'В тексте этого нет. Допиши или оставь пустым')}">${esc(c[k] || '')}</textarea>`)}`).join('')}
    <label class="tg" style="margin-top:12px"><span><b>Клиент разрешил рассказать его историю без имени</b><br><span class="mut">Без разрешения я возьму из кейса только тему, без подробностей.</span></span><input type="checkbox" id="csok" ${c.ok ? 'checked' : ''}></label>
    <div id="aiBox"></div>${c.id ? '<button class="btn alt wide" data-act="csDel">Удалить кейс</button>' : ''}`;
    return foot(`<button class="btn alt" data-act="csSkip">${c.id ? 'Отмена' : 'Не сохранять'}</button><button class="btn" data-act="csSave">Сохранить</button>`);
  }
  const L = CS.d.items; foot('');
  app.innerHTML = `<p>Добавь случаи из своей практики. Я оформлю каждый в кейс, а потом смогу писать по нему посты и брать из него живые примеры для тем.</p>
  <label class="drop">Загрузить кейсы<span>Файл Word (.docx) или текст (.txt). В одном файле может быть несколько случаев.</span><input type="file" id="csf" accept=".docx,.txt,.md,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"></label>
  <label class="f" for="cst">Или расскажи здесь</label>${says('cs-story', 'случай из практики', `<textarea id="cst" data-cs="story" rows="6" maxlength="12000" placeholder="С чем пришёл клиент, как шла работа, что изменилось и что клиент об этом сказал">${esc(CS.text)}</textarea>`)}
  <p class="mut" style="margin-top:6px">Имена, города и места работы убери заранее: текст уйдёт во внешний ИИ-сервис. Телефоны, почту и ссылки я вырежу до отправки.</p>
  <button class="btn wide" data-act="csBuild">Собрать кейс</button><div id="aiBox"></div>
  ${L.length ? `<h2>Сохранённые кейсы: ${L.length}</h2><label class="tg"><span>Брать из кейсов темы и примеры для текстов</span><input type="checkbox" id="csu" ${CS.d.use ? 'checked' : ''}></label>
  ${L.map((c, i) => [c, i]).reverse().map(([c, i]) => `<div class="sc idea"><b>${esc(c.title)}</b><p class="mut">${c.ok ? esc((c.got || c.ask || c.did).slice(0, 140)) : 'Беру только тему: разрешение клиента не отмечено'}</p>${c.ok ? `<div class="row"><button class="btn" data-act="csUse" data-v="post,${i}">Пост по кейсу</button><button class="btn alt" data-act="csUse" data-v="scenario,${i}">Сценарий</button></div>` : ''}<button class="btn alt wide" data-act="csOpen" data-v="${i}"${c.ok ? ' style="margin-top:10px"' : ''}>Открыть</button></div>`).join('')}` : ''}`;
};
// Похожие на имена слова: с большой буквы посреди фразы или перед возрастом («Марина, 38 лет»).
const nameLike = s => [...new Set([...s.matchAll(/(?<=[\p{Ll}\d,;»)] )\p{Lu}\p{Ll}{2,}|(?<!\p{L})\p{Lu}\p{Ll}{2,}(?=(?: \p{Lu}\p{Ll}+)?,? \d{2}(?:\D|$))/gu)].map(m => m[0]))].slice(0, 6);
const csGo = (v = '') => { V.cases(); if (screen === 'cases') scrollTo(0, 0); if (v) toast(v); };
const csNext = v => { CS.ed = CS.q[0] || null; CS.dirty = false; if (!CS.ed) { CS.n = 0; CS.cut = false; } csGo(v); };
const CASE = {
  async csLoad() { CS.retry = 'csLoad'; const d = await ask({ act: 'list' }, '', CASES_URL()); $('#wl')?.remove(); if (!d) return; CS.d = d; if (screen === 'cases') V.cases(); },
  async csBuild() {
    CS.retry = 'csBuild'; if (CS.text.replace(/\s/g, '').length < 40) return toast('Расскажи чуть подробнее: с чем пришёл клиент и что изменилось');
    const nm = nameLike(CS.text); if (nm.length && !(await sure(`Похоже, в тексте остались имена или названия: ${nm.join(', ')}. Отправить как есть?`))) return $('#cst')?.focus();
    const d = await ask({ act: 'build', text: CS.text }, 'Собираю кейс…', CASES_URL()); if (!d?.drafts?.length) return;
    CS.q = d.drafts; CS.n = d.drafts.length; CS.cut = !!d.cut || CS.long; CS.text = ''; CS.long = false; csNext();
  },
  async csSave() {
    CS.retry = 'csSave'; const c = CS.ed; if (!c) return; if (![c.ask, c.did, c.got].some(x => (x || '').trim())) return toast('Заполни хотя бы одно поле: с чем пришёл клиент, как шла работа или что изменилось');
    const { hints, ...rest } = c, d = await ask({ act: 'save', case: rest }, 'Сохраняю…', CASES_URL()); if (!d?.items) return;
    CS.d = d; if (!c.id) CS.q.shift(); for (const k of ['pCase', 'sCase']) if (S[k]?.id === d.id) { S[k] = c.ok ? { id: d.id, title: d.items.find(x => x.id === d.id).title } : null; save(); }
    csNext(CS.q.length && !c.id ? 'Кейс сохранён. Проверь следующий.' : 'Кейс сохранён');
  },
  async csSkip() {
    const c = CS.ed; if (c?.id ? CS.dirty && !(await sure('Закрыть без сохранения? Правки пропадут.')) : !(await sure('Не сохранять этот кейс?'))) return;
    if (!c?.id) CS.q.shift(); csNext();
  },
  csOpen(i) { CS.ed = { ...CS.d.items[+i] }; CS.dirty = false; csGo(); },
  async csDel() {
    const c = CS.ed; if (!c?.id || !(await sure('Удалить этот кейс? Вернуть его не получится.'))) return;
    CS.retry = 'csDel'; const d = await ask({ act: 'del', id: c.id }, 'Удаляю…', CASES_URL()); if (!d?.items) return;
    CS.d = d; for (const k of ['pCase', 'sCase']) if (S[k]?.id === c.id) S[k] = null; save(); csNext('Кейс удалён');
  },
  // Пост или сценарий по кейсу: тема из названия, мысли автора остаются, если он их не убрал.
  async csUse(v) {
    const [to, i] = v.split(','), c = CS.d.items[+i], post = to === 'post', said = post ? 'pSaid' : 'sSaid'; if (!c?.ok) return;
    if ((S[said] || '').trim() && await sure('В «Твоих мыслях» остался прошлый текст. Убрать его?')) S[said] = '';
    S[post ? 'pCase' : 'sCase'] = { id: c.id, title: c.title }; S[post ? 'pTopic' : 'sTopic'] = c.title; if (post) S.pAngle = 'auto'; save(); go(to);
    toast(`Кейс выбран. Нажми «${post ? S.postX ? 'Написать заново' : 'Написать пост' : S.scen ? 'Другой вариант' : 'Составить сценарий'}».`);
  },
  csOff(where) { S[where === 'post' ? 'pCase' : 'sCase'] = null; save(); const y = scrollY; V[where](); scrollTo(0, y); },
  async csBack() { if (CS.ed) return CASE.csSkip(); go(['post', 'scenario', 'ideas'].includes(CS.from) ? CS.from : 'home'); },
};
async function csFile(el) {
  const f = el.files[0]; el.value = ''; if (!f) return;
  let t; try { t = await (await import('./casefile.js?v=2612270906')).readCaseFile(f); } catch (e) { return toast(FILE_ERR[e.why] || FILE_ERR.bad); }
  if (screen !== 'cases' || CS.ed) return; if (t.replace(/\s/g, '').length < 40) return toast('В файле мало текста. Проверь, тот ли это файл.');
  CS.text = t.slice(0, 12000); CS.long = t.length > 12000; V.cases(); $('#cst')?.scrollIntoView({ block: 'center' }); toast('Текст из файла в поле. Убери имена и нажми «Собрать кейс».');
}
async function csUse(box) { box.disabled = true; const on = box.checked, d = await ask({ act: 'use', on }, '', CASES_URL()); box.disabled = false; if (!d?.items) { box.checked = !on; return; } CS.d = d; toast(on ? 'Буду брать темы и примеры из кейсов' : 'Теперь беру кейс, только когда ты его выбираешь'); }

/* ---------- диктовка ---------- */
let ear = null;
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
const STT_ERR = { access: 'Доступа к Мастерконту пока нет.', setup: 'Распознавание голоса ещё настраивается.', limit: 'Сейчас слишком много записей. Попробуй через минуту.', silent: 'Не расслышал речь. Попробуй ещё раз, чуть ближе к микрофону.', big: 'Запись слишком длинная. Раздели мысль на части покороче.', code: 'Распознавание работает, когда Мастерконт открыт из бота.' };
const mmss0 = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
async function sendVoice(wav) {
  let r, d; try { r = await fetch(API + '/api/stt', { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-mk-type': 'audio/wav', ...auth() }, body: wav }); d = await r.json().catch(() => ({})); } catch { d = { error: 'net' }; }
  if (d.lines) return d.lines; throw Object.assign(new Error(d.error || 'net'), { why: d.error || 'net' });
}
const KEYS = matchMedia('(pointer:coarse)').matches ? 'Есть другой способ: нажми «Перейти к полю», потом значок микрофона на клавиатуре.' : 'Или напиши текст в поле.';
const FAIL = { 'not-allowed': INIT() ? 'Нет доступа к микрофону. Разреши Telegram доступ к микрофону в настройках телефона или компьютера и попробуй снова.' : 'Нет доступа к микрофону. Разреши его для этого сайта в настройках браузера и попробуй снова.', 'audio-capture': 'Микрофон не найден. Проверь, подключён ли он и не занят ли другим приложением.', network: 'Нет связи со службой распознавания речи. Проверь интернет и попробуй снова.' };
function dict(v) {
  if (ear) return;
  const server = !!API && (!!INIT() || !browserCanListen); // встроенный браузер Telegram речь не распознаёт
  const idea = v === 'idea', [k, n] = v.split('-'), field = () => app.querySelector(idea ? '[data-in="body"]' : `[data-${k}="${n}"]`), many = idea || ['body', 'sSaid', 'pSaid', 'story'].includes(n), named = idea && !S.topic.trim();
  document.body.insertAdjacentHTML('beforeend', `<div class="sheet" id="ear" role="dialog" aria-modal="true" aria-labelledby="vt"><div class="box"><div class="h"><i id="vd"></i><b id="vt" aria-live="polite"></b></div>
    <p class="mut" id="vh"></p><div class="said" id="vx"></div><button class="btn alt wide" id="vm" data-act="earMore" hidden>Продолжить диктовку</button><button class="btn alt wide" id="vk" data-act="earKeys" hidden>Перейти к полю</button>
    <div class="row" style="margin-top:12px"><button class="btn alt" data-act="earNo">Отмена</button><button class="btn" id="vo" data-act="earOk" disabled>Готово</button></div>
    <button class="btn alt wide" id="vr" data-act="earAgain" hidden>Отправить ещё раз</button>
    <p class="mut" id="vp" style="margin:12px 0 0;font-size:13px">${server ? 'Запись уходит на сервер Мастерконта и в сервис распознавания Google Gemini. Мастерконт звук не хранит, остаётся только текст.' : 'Речь распознаёт браузер, для этого звук может уходить на серверы его разработчика, например Google или Apple. Мастерконт звук не хранит, остаётся только текст.'}</p></div></div>`);
  const hint = server ? (named ? 'Сначала назови тему и сделай паузу. Потом рассказывай по одной мысли. Когда закончишь, нажми «Готово».' : 'Говори. Когда закончишь, нажми «Готово».')
    : named ? 'Сначала назови тему и помолчи пару секунд. Потом рассказывай по одной мысли: после такой же паузы начнётся новый экран.' : many ? 'Рассказывай по одной мысли: после паузы в пару секунд начнётся новый экран.' : 'Говори, текст появится здесь.';
  const set = (t, h, on) => { $('#vt').textContent = t; $('#vh').textContent = h; $('#vd').className = on ? 'on' : ''; };
  let slow; const me = { v, idea, many, field, lines: [], server };
  if (server) {
    const r = record({
      send: sendVoice,
      onTick(t, p) { if (ear !== me || me.wait) return; $('#vt').textContent = `Слушаю ${mmss0(t)}`; $('#vd').style.transform = `scale(${1 + Math.min(1, p * 3) * 0.6})`; $('#vo').disabled = t < 1; },
      onState(st) {
        if (ear !== me) return; clearTimeout(slow);
        if (st === 'start') set('Включаю микрофон…', 'Если Telegram спросит про микрофон, разреши.', false);
        if (st === 'on') { set('Слушаю 0:00', hint, true); $('#vx').innerHTML = '<p class="mut">Текст появится после «Готово».</p>'; }
        if (st === 'wait') { set('Распознаю речь…', 'Обычно это занимает несколько секунд.', false); $('#vd').style.transform = ''; $('#vr').hidden = true; }
        if (st === 'max') { toast('Запись дошла до двух минут, распознаю'); earOk(); }
      },
      onFail(code) { if (ear !== me) return; set('Запись не включилась', `${FAIL[code] || 'Здесь запись звука недоступна.'} ${KEYS}`, false); $('#vk').hidden = false; $('#vp').hidden = true; },
    });
    ear = Object.assign(me, r, { end() { clearTimeout(slow); }, failed(why) { set('Не получилось распознать', STT_ERR[why] || 'Проверь интернет и нажми «Отправить ещё раз».', false); $('#vr').hidden = ['silent', 'big', 'code', 'setup', 'access'].includes(why); $('#vk').hidden = why !== 'setup'; $('#vo').disabled = true; } });
    $('#ear [data-act="earNo"]').focus(); return;
  }
  const l = listen({
    onText(lines, draft) { me.lines = lines; if (ear !== me) return; $('#vo').disabled = !lines.length; const x = $('#vx'); x.innerHTML = many ? lines.map((t, i) => `<p class="${draft && i === lines.length - 1 ? 'dr' : ''}">${named && !i ? '<small>Тема</small>' : ''}${esc(cap1(t))}</p>`).join('') : `<p class="${draft ? 'dr' : ''}">${esc(lines.join(' '))}</p>`; x.scrollTop = x.scrollHeight; },
    onState(s) {
      clearTimeout(slow); $('#vm').hidden = s !== 'quiet';
      if (s === 'on') set('Слушаю', hint, true);
      if (s === 'quiet') set('Пока тихо', me.lines.length ? 'Я перестал слушать. Можно продолжить диктовку или нажать «Готово».' : 'Я перестал слушать. Нажми «Продолжить диктовку» и говори чуть громче.', false);
      if (s === 'start') { set('Включаю микрофон…', 'Если браузер спросит про микрофон, разреши.', false); slow = setTimeout(() => { if (ear !== me) return; $('#vh').textContent = 'Микрофон пока не включился. ' + KEYS; $('#vk').hidden = false; }, 8000); }
    },
    onFail(code) { clearTimeout(slow); if (ear !== me) return; set(me.lines.length ? 'Диктовка прервалась' : 'Диктовка не включилась', `${me.lines.length ? 'Записанное не пропало, нажми «Готово». ' : ''}${FAIL[code] || 'Этот браузер не умеет распознавать речь. ' + (matchMedia('(pointer:coarse)').matches ? '' : 'Открой Мастерконт в Chrome или Safari.')} ${me.lines.length ? '' : KEYS}`, false); $('#vk').hidden = !!me.lines.length; $('#vm').hidden = true; $('#vp').hidden = true; },
  });
  ear = Object.assign(me, l, { end() { clearTimeout(slow); } }); $('#ear [data-act="earNo"]').focus();
}
function earNo() { if (!ear) return; const e = ear; ear = null; e.end(); e.cancel(); $('#ear').remove(); }
async function earOk(again) {
  const e = ear; if (!e || e.wait) return; e.wait = true; $('#vo').disabled = true; $('#vt').textContent = e.server ? 'Распознаю речь…' : 'Сохраняю текст…';
  let lines; try { lines = await (again ? e.again() : e.stop()); } catch (x) { if (ear === e) { e.wait = false; e.failed(x.why); } return; }
  if (ear !== e) return; earNo(); if (lines.length) put(e, lines); else if (e.server) toast('Запись получилась пустой. Попробуй ещё раз.');
}
const earAgain = () => earOk(true);
function put(e, lines) {
  const add = (was, t, sep) => was.trim() ? was.trimEnd() + sep + t : cap1(t);
  if (e.idea) {
    const L = lines.map(cap1); let msg = 'Записал. Проверь текст, его можно поправить.', aim = '';
    if (!S.topic.trim()) { if (L[0].length <= 70) { S.topic = L.shift().replace(/[.,;:]+$/, ''); if (!L.length && !S.body.trim()) msg = 'Тему записал. Теперь надиктуй, о чём рассказать.'; } else { msg = 'Записал. Осталось коротко назвать тему.'; aim = 'topic'; } }
    if (L.length) S.body = add(S.body, L.join('\n'), '\n');
    save(); V.idea(); if (aim) $(`[data-in="${aim}"]`).focus(); return toast(msg);
  }
  const f = e.field(); if (!f) return;
  let t = e.many ? add(f.value, lines.map(cap1).join('\n'), '\n') : add(f.value, lines.join(' '), ' '); const m = f.maxLength;
  if (m > 0 && t.length > m) { t = t.slice(0, m + 1).replace(/\s+\S*$/, '').slice(0, m); toast('Получилось длинно, конец не поместился. Проверь фразу.'); }
  f.value = t; f.dispatchEvent(new Event('input', { bubbles: true }));
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') earNo(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden || !ear || ear.wait) return; if (ear.server ? ear.seconds() >= 1 : ear.lines.length) earOk(); else earNo(); });

const A = {
  go, play: () => player.playing ? player.stop() : player.play(),
  async start(v) { if (['new', 'voice', 'ideas', 'carousel'].includes(v) && (S.scenes.length || S.topic.trim() || S.body.trim())) { if (!(await sure(`${v === 'carousel' ? 'Начать новую карусель' : 'Начать новый ролик'}? Нынешний черновик удалится вместе с текстом, фото и видео. Твой стиль останется.`))) return; Object.assign(S, { topic: '', body: '', cta: '', hook: '', ownHook: '', scenes: [], caps: null, sources: [], check: [], postCap: null }); media.forEach(m => m.url && URL.revokeObjectURL(m.url)); media = []; dropAll(); S.made = false; touch(); } if (v !== 'ideas') S.dest = v === 'carousel' ? 'carousel' : 'reels'; save(); go(v === 'ideas' ? v : 'idea'); if (v === 'voice') dict('idea'); },
  niche(v) { S.niche = v; save(); const y = scrollY; V.ideas(); scrollTo(0, y); },
  take(v) { const [to, id] = v.split(','), [k, i] = id.split('-'), x = (k === 'ai' ? S.ai : IDEAS[k])[i]; to === 'post' ? ideaPost(x) : useIdea(x, true, to); },
  async invent() { if (WH.c === undefined) return toast('Секунду, загружаю карточку'); if (!WH.c?.ok) { toast('Сначала расскажи, кто ты'); return go('who'); } const r = await ask({ mode: 'ideas', niche: WH.c.who, seen: S.ai.map(x => x.topic) }, 'Придумываю идеи…'); if (r) { S.ai = r; save(); if (screen === 'ideas') V.ideas(); } },
  async write() { if (!S.topic.trim()) return toast('Сначала напиши тему'); const r = await ask({ mode: 'text', topic: S.topic, said: S.body, format: S.format, niche: S.blog }, 'Пишу текст для слайдов…'); if (r && screen === 'idea') useIdea({ ...r[0], topic: S.topic, format: S.format }); },
  code() { const c = $('#cd').value.trim(); if (!c) return; S.code = c; save(); A[screen === 'ideas' ? 'invent' : screen === 'tone' ? T.retry : screen === 'who' ? WH.retry : screen === 'cases' ? CS.retry : screen === 'post' ? 'postWrite' : screen === 'scenario' ? 'scenWrite' : screen === 'spread' ? 'spreadRun' : screen === 'draw' ? 'draw' : 'write'](); },
  sFormat(v) { S.sFormat = v; save(); const y = scrollY; V.scenario(); scrollTo(0, y); },
  pAngle(v) { S.pAngle = v; save(); const y = scrollY; V.post(); scrollTo(0, y); },
  async scenWrite() {
    if (!S.sTopic?.trim()) return toast('Сначала напиши тему');
    const r = await ask({ mode: 'scenario', topic: S.sTopic, said: S.sSaid || '', format: S.sFormat || 'auto', niche: S.blog, caseId: S.sCase?.id }, 'Расписываю сценарий по кадрам…');
    if (r?.[0]?.shots?.length) { S.scen = { ...r[0], byCase: !!S.sCase }; save(); if (screen === 'scenario') { V.scenario(); $('#aiBox')?.nextElementSibling?.scrollIntoView({ behavior: 'smooth' }); } }
  },
  async scenTake() { if (S.scen && await takeScen(S.scen)) { S.postCap = null; save(); } },
  async postWrite() {
    if (!S.pTopic?.trim()) return toast('Сначала напиши тему');
    const r = await ask({ mode: 'post', topic: S.pTopic, said: S.pSaid || '', niche: S.blog, angle: S.pAngle || 'auto', caseId: S.pCase?.id }, 'Пишу пост…'); const x = r?.[0]; if (!x?.post) return;
    if ((S.postText || '').trim()) S.postOld = { text: S.postText, x: S.postX || null, joined: S.postJoined || '' };
    S.postX = { ...x, by: lastAI.by, fell: lastAI.fell, byCase: !!S.pCase }; S.postPrev = null; S.postText = S.postJoined = [x.hook && `**${x.hook}**`, x.post, x.cta].filter(Boolean).join('\n\n'); save(); if (screen === 'post') { V.post(); $('#ped')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  },
  async postCopy() { try { await navigator.clipboard.writeText(tgPlain(S.postText)); toast('Пост скопирован без оформления'); } catch { const t = $('#ped'); t.focus(); getSelection().selectAllChildren(t); toast('Пост выделен. Теперь скопируй его обычным способом.'); } },
  postMe: () => sendPost(false), postChan: () => sendPost(true),
  drawFrom(v) { DRW.from = v; go('draw'); },
  drawKind(v) { S.drawKind = v; save(); app.querySelectorAll('[data-act=drawKind]').forEach(b => b.classList.toggle('on', b.dataset.v === v)); },
  async draw() {
    const q = (S.drawQ || '').trim(); if (q.length < 3) return toast('Опиши, что нарисовать');
    const d = await ask({ act: 'draw', q, kind: S.drawKind || 'photo' }, 'Рисую картинку…', API + '/api/img');
    if (d?.left !== undefined) DRW.left = d.left; if (d?.own !== undefined) DRW.own = d.own; if (!d?.img) return cfShow();
    Object.assign(DRW, { img: d.img, alt: d.alt || q }); if (screen === 'draw') { V.draw(); $('#drw')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  },
  async drawUse() {
    if (!DRW.img) return; const m = await addFile(new File([await dataBlob(DRW.img)], `kartinka-${Date.now().toString(36)}.jpg`, { type: 'image/jpeg' }));
    if (!m) return toast('Не получилось добавить картинку. Попробуй ещё раз.');
    media.push(m); touch(); if (m.file) keepFile(m.id, m.file); m.file = null;
    toast('Картинка в «Фото и видео», последней'); go('media');
  },
  clOpen() { CL.open = true; CL.err = ''; clShow(); },
  // «Ключ скопирован»: как у Cloudflare, читаем буфер и сразу очищаем его; если телефон не даёт прочитать, показываем поле
  async clPaste() {
    let t = ''; try { t = (await navigator.clipboard.readText()).trim(); } catch {}
    if (!t) { CL.hand = true; CL.err = ''; clShow(); return $('#clin')?.focus(); }
    navigator.clipboard.writeText('').catch(() => {});
    clSend(t);
  },
  clSend() { const i = $('#clin'), t = (i?.value || '').trim(); if (i) i.value = ''; if (!t) return toast('Вставь скопированное в поле'); clSend(t); },
  async clOff() {
    if (!(await sure('Отключить свой Claude? Тексты снова будет писать бесплатный DeepSeek.'))) return;
    const d = await aiCall({ act: 'aidisconnect' }); if (d.error) return toast('Не получилось отключить. Попробуй ещё раз.');
    Object.assign(CL, { own: false, open: false, hand: false, err: '' }); clShow(); toast('Свой Claude отключён');
  },
  cfOpen() { CF.open = true; CF.err = ''; cfShow(); },
  cfReset() { Object.assign(CF, { step: '', hand: false, tok: '', err: '' }); cfShow(); },
  // «Ключ скопирован»: читаем буфер, сразу очищаем его; если телефон не даёт прочитать, показываем поле для вставки.
  async cfPaste() {
    let t = ''; try { t = (await navigator.clipboard.readText()).trim(); } catch {}
    if (!t) { CF.hand = true; CF.err = ''; cfShow(); return $('#cfin')?.focus(); }
    navigator.clipboard.writeText('').catch(() => {});
    cfSend(t);
  },
  cfSend() { const i = $('#cfin'), t = (i?.value || '').trim(); if (i) i.value = ''; if (!t) return toast('Вставь скопированное в поле'); cfSend(t); },
  async cfOff() {
    if (!(await sure('Отключить свой Cloudflare? Картинки снова будут рисоваться из общего запаса Мастерконта.'))) return;
    const d = await imgCall({ act: 'disconnect' }); if (d.error) return toast('Не получилось отключить. Попробуй ещё раз.');
    Object.assign(DRW, { own: false, left: d.left, day: d.day }); Object.assign(CF, { open: false, step: '', hand: false, tok: '', err: '' }); cfShow(); toast('Свой Cloudflare отключён');
  },
  drawCover() { if (!DRW.img) return; COVER = DRW.img; toast('Обложка готова. Пост выйдет с картинкой над текстом.'); go('post'); },
  coverOff() { COVER = ''; V.post(); },
  async drawMe() {
    if (busy || !DRW.img) return; busy = true; meBox('<p class="note" role="status">Отправляю…</p>'); let err = '';
    try { const up = await upTo('clips/kartinka.jpg', await dataBlob(DRW.img), 'image/jpeg'); const d = await mini({ act: 'slides', paths: [up.pathname], text: '' }); if (d.error) throw Object.assign(new Error(d.error), { why: d.error }); }
    catch (e) { err = ME_ERR[e.why] || 'Не получилось отправить. Попробуй ещё раз.'; }
    busy = false; if (err) return meBox(`<p class="note warn">${err}</p>`); meDone('Картинка'); toast('Картинка в чате с ботом');
  },
  async postTidy() {
    if (!(S.postText || '').trim()) return toast('Сначала напиши или вставь пост');
    const d = await ask({ mode: 'fmt', text: S.postText }, 'Оформляю пост…', AI, '#aiTidy'); if (!d?.text) return;
    S.postPrev = S.postText; S.postText = d.text; save(); V.post(); $('#ped')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); toast('Готово. Не понравилось? Нажми «Вернуть как было».');
  },
  // Прежний пост и новый меняются местами, поэтому вернуться можно в обе стороны.
  postBack() { const o = S.postOld; if (!o) return; S.postOld = { text: S.postText, x: S.postX || null, joined: S.postJoined || '', newer: !o.newer }; Object.assign(S, { postText: o.text, postX: o.x, postJoined: o.joined, postPrev: null }); save(); V.post(); $('#ped')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); toast(o.newer ? 'Вернул новый пост. Прежний тоже сохранён.' : 'Вернул прежний пост. Новый не пропал, к нему можно вернуться.'); },
  postUndo() { if (S.postPrev == null) return; S.postText = S.postPrev; S.postPrev = null; save(); V.post(); toast('Вернул как было'); },
  openurl(v) { try { TG().openLink(v); } catch { open(v, '_blank'); } },
  ...TONE,
  ...WHO, ...CASE, ...SPREAD,
  dict, earOk: () => earOk(), earAgain, earNo, earMore() { $('#vm').hidden = true; ear.more(); }, earKeys() { const f = ear.field; earNo(); f()?.focus(); },
  format(v) { S.format = v; save(); V.idea(); }, hook(v) { S.hook = v; S.ownHook = ''; save(); $('#hooks').innerHTML = hookBox(); },
  build() {
    if (!S.topic.trim()) return toast('Напиши, о чём ролик'); if (!bodyLines().length) return toast('Добавь хотя бы одну строку: о чём расскажем');
    if (S.ownHook?.trim()) S.hook = S.ownHook.trim(); else if (!hooks().includes(S.hook)) S.hook = hooks()[0];
    makeScenes(); go(S.dest === 'carousel' ? 'carousel' : 'text'); if (S.scenes.some(s => s.text.includes('…'))) toast('В тексте остались многоточия. Впиши вместо них своё.'); else if (S.check?.length) toast('Не забудь проверить факты из списка на экране «Тема».');
  },
  hl(v) { const [i, k] = v.split(',').map(Number), h = S.scenes[i].hl; S.scenes[i].hl = h.includes(k) ? h.filter(x => x !== k) : [...h, k]; touch(); $('#ws' + i).innerHTML = chips(i); if (screen === 'carousel') drawSlides(); },
  del(v) { S.scenes.splice(+v, 1); S.caps = null; touch(); restyle(); },
  add() { const c = S.scenes.findIndex(s => s.role === 'cta'), s = { role: 'body', text: '', hl: [] }; c < 0 ? S.scenes.push(s) : S.scenes.splice(c, 0, s); touch(); V[screen](); app.querySelector(`[data-sc="${S.scenes.indexOf(s)}"]`).focus(); },
  smv(v) { const [i, d] = v.split(',').map(Number);[S.scenes[i], S.scenes[i + d]] = [S.scenes[i + d], S.scenes[i]]; S.caps = null; touch(); restyle(); },
  bpic(v) { const [i, id] = v.split(','); S.scenes[+i].bid = id || undefined; touch(); restyle(); },
  pic(v) { const [i, id] = v.split(','); S.scenes[+i].pid = id === 'auto' ? undefined : id === 'none' ? '' : id; touch(); restyle(); },
  mv(v) { const [i, d] = v.split(',').map(Number);[media[i], media[i + d]] = [media[i + d], media[i]]; touch(); restyle(); },
  rm(v) { const [m] = media.splice(+v, 1); if (m.url) URL.revokeObjectURL(m.url); dropFile(m.id); touch(); restyle(); },
  tab(v) { tab = v; app.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); reopt(); },
  color(v) { S.color = v; touch(); restyle(); },
  pal(v) { S.pal = v; touch(); restyle(); },
  async font(v) { S.font = v; touch(); await loadFonts(S); restyle(); },
  async fx(v) { S.fx = v; S.lookMine = true; touch(); reopt(); feed(); hear(v); }, async cut(v) { S.cut = v; S.lookMine = true; touch(); reopt(); feed(); hear(v); },
  render, cancel: () => player.stop(), showfix() { $('#fix').hidden = false; $('#fix').scrollIntoView({ behavior: 'smooth' }); }, fix(v) { tab = v; go('edit'); },
  async share() { try { await navigator.share({ files: [result.file] }); } catch (e) { if (e.name !== 'AbortError') toast('Телефон не дал отправить. Нажми «Сохранить видео».'); } },
  dl: () => dl(result.blob, result.file.name),
  post, tome, lighter, slidesme, slideschan, social, openext(v) { if (!v) return; try { TG().openLink(v); } catch { open(v, "_blank"); } }, openlink() { if (lastLink) try { TG().openTelegramLink(lastLink); } catch { open(lastLink, '_blank'); } }, closeapp() { try { TG().close(); } catch {} }, chan() { chan = undefined; soc = undefined; repub(); resoc(); checkChan(); },
  openpost() { const l = result?.posted?.link; if (!l) return; try { TG().openTelegramLink(l); } catch { open(l, '_blank'); } },
  async voCopy() { try { await navigator.clipboard.writeText(S.vo); toast('Текст скопирован'); } catch { const f = app.querySelector('[data-vo]'); f.focus(); f.select(); toast('Текст выделен. Теперь скопируй его обычным способом.'); } },
  async pcCopy() { try { await navigator.clipboard.writeText(S.postCap.first); toast('Комментарий скопирован'); } catch { const f = app.querySelector('[data-pc]'); f.focus(); f.select(); toast('Комментарий выделен. Теперь скопируй его обычным способом.'); } },
  async copyId() { try { await navigator.clipboard.writeText(myId()); toast('Номер скопирован'); } catch { toast(`Твой номер: ${myId()}`); } },
  async copy(v) { try { await navigator.clipboard.writeText(S.caps[v]); toast('Подпись скопирована'); } catch { const t = app.querySelector(`[data-cap="${v}"]`); t.focus(); t.select(); toast('Подпись выделена. Теперь скопируй её обычным способом.'); } },
  async slides() {
    const cs = [...app.querySelectorAll('.slides canvas')], fs = await Promise.all(cs.map((c, i) => new Promise(r => c.toBlob(b => r(new File([b], `slide-${i + 1}.png`, { type: 'image/png' })), 'image/png'))));
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: fs })) { try { return await navigator.share({ files: fs }); } catch (e) { if (e.name === 'AbortError') return; } }
    fs.forEach((f, i) => setTimeout(() => dl(f, f.name), i * 350));
  },
};
for (const k of ['style', 'pos', 'music', 'trans', 'target', 'pace']) A[k] = v => { S[k] = k === 'target' ? +v : v; if (k === 'pace') { S.lookMine = true; S.soft = false; $('#softn')?.remove(); } touch(); restyle(); };
A.out = v => { S.out = v; touch(); outDraw(); restyle(); if (v === 'clean') A.tab('sound'); }; // под озвучку: сразу показываем текст, который читать
async function hear(id) { const b = await fxBuffer(id); if (!b) return; const ac = player.audio(); ac.resume(); const s = ac.createBufferSource(), g = ac.createGain(); g.gain.value = 0.7; s.buffer = b; s.connect(g); g.connect(ac.destination); s.start(); }
/* ---------- рилс из видео с разговором ---------- */
// Человек снимает себя и говорит как есть. Звук разбираем на телефоне (talk.js): где речь, где паузы и тянущиеся «э-э».
// Куски речи уходят на расшифровку (/api/talk), редактор решает, что оставить, а приложение склеивает видео и голос
// только по краям этих кусков, то есть в тишине. Видео никуда не уходит, только звук речи.
const TK = () => import('./talk.js?v=2612270906'), TP = () => import('./talkplay.js?v=2612270906');
const TALK_MAX = 180, TGAPS = [['0.08', 'Короче'], ['0.15', 'Обычно'], ['0.3', 'Длиннее']];
const TSTEPS = [['voice', 'Достаю звук из видео'], ['isl', 'Ищу паузы и заминки'], ['stt', 'Расшифровываю речь'], ['edit', 'Убираю лишнее и выбираю главное']];
const TALK_ERR = {
  access: 'Доступа к Мастерконту пока нет.',
  long: 'Видео длиннее 3 минут. Сними покороче или обрежь его в галерее.', silent: 'Не слышно речи. Проверь, что микрофон не закрыт, и сними ещё раз.',
  decode: 'Не получилось достать звук из этого видео. Попробуй снять заново прямо здесь, кнопкой «Снять видео».', big: 'Видео слишком большое. Сними покороче, до 3 минут.',
  limit: 'Сейчас слишком много записей. Попробуй через минуту.', setup: 'Расшифровка речи ещё настраивается.', code: 'Расшифровка работает, когда Мастерконт открыт из бота или по коду доступа.',
  net: 'Нет связи с сервером. Проверь интернет и нажми «Попробовать ещё раз».', stt: 'Сервис расшифровки не ответил. Нажми «Попробовать ещё раз».', ai: 'Сервис не ответил. Нажми «Попробовать ещё раз».',
  nokey: 'Поиск видео ещё не подключён.', stock: 'Фотобанк не ответил. Попробуй ещё раз.', q: 'Напиши, что показать.',
};
let TV = null, tp = null; // TV: текущее видео и всё, что о нём узнали; tp: проигрыватель разговорного рилса
const tErr = c => Object.assign(new Error(c), { code: c });
const FILL_RE = /(^|[\s,.!?…])(э+(-э+)*|эм+|м+(-м+)*|а+-а+)(?=[\s,.!?…]|$)/giu;
const capOf = s => String(s || '').replace(FILL_RE, '$1').replace(/^\s*(ну|вот|так|значит)\s*,\s*/i, '').replace(/\s+([,.!?…])/g, '$1').replace(/^[\s,.…]+/, '').replace(/\s{2,}/g, ' ').trim();
const vidDur = url => new Promise(ok => { const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true; v.src = url; v.onloadedmetadata = () => ok(isFinite(v.duration) ? v.duration : 0); v.onerror = () => ok(0); setTimeout(() => ok(0), 8000); });
// Расшифровка и решения редактора запоминаются для этого файла: выбрала то же видео снова, и ИИ не спрашиваем ещё раз.
const TCACHE = 'mkTalk1', tKey = f => `${f.name}|${f.size}`;
const tCacheGet = k => { try { const c = JSON.parse(localStorage.getItem(TCACHE)); return c?.k === k ? c : null; } catch { return null; } };
const tCacheSet = (k, d) => { try { localStorage.setItem(TCACHE, JSON.stringify({ k, ...d })); } catch {} };
async function talkApi(body, json) {
  let r, d; try { r = await fetch(API + '/api/talk', { method: 'POST', headers: { 'content-type': json ? 'application/json' : 'application/octet-stream', ...auth() }, body }); d = await r.json().catch(() => ({})); } catch { throw tErr('net'); }
  if (!r.ok) throw tErr(TALK_ERR[d.error] ? d.error : 'stt');
  return d;
}
// Куски речи подряд в одном теле: 4 байта длины заголовка, заголовок JSON, затем звук 16 бит. Длинную речь шлём реже (12 или 8 кГц).
async function talkBody(x16, isl) {
  const { resample } = await TK(), sec = isl.reduce((a, it) => a + it.e - it.s + 0.08, 0);
  const sr = sec <= 125 ? 16000 : sec <= 170 ? 12000 : 8000, x = sr === 16000 ? x16 : await resample(x16, 16000, sr);
  const parts = [], chunks = []; let o = 0;
  for (const it of isl) { const a = Math.max(0, Math.round((it.s - 0.03) * sr)), b = Math.min(x.length, Math.round((it.e + 0.05) * sr)); parts.push([o, b - a]); chunks.push(x.subarray(a, b)); o += b - a; }
  const head = new TextEncoder().encode(JSON.stringify({ sr, parts, at: isl.map(it => [it.s, it.e]) })), out = new Uint8Array(4 + head.length + o * 2), dv = new DataView(out.buffer);
  dv.setUint32(0, head.length, true); out.set(head, 4); let p = 4 + head.length;
  for (const c of chunks) for (let i = 0; i < c.length; i++, p += 2) dv.setInt16(p, Math.max(-1, Math.min(1, c[i])) * 32767, true);
  return out;
}
async function talkPick(file) {
  if (!file) return;
  if (!/video|\.(mov|mp4|m4v|webm)$/i.test(file.type + file.name)) return toast('Нужно видео.');
  tp?.free(); if (TV?.url) URL.revokeObjectURL(TV.url);
  TV = { file, url: URL.createObjectURL(file), stage: 'voice', err: '', mode: 'main', flip: [], capEdit: {}, gap: 0.15, zoom: true, music: 'none', hook: null, broll: null, bstate: '', bstock: false, grade: true };
  dbg('talk-file', { f: fsz(file) }); V.talk(); talkRun();
}
async function talkRun() {
  const run = TV, t0 = performance.now(), ms = () => Math.round(performance.now() - t0);
  const step = s => { if (TV !== run) throw tErr('stale'); TV.stage = s; TV.err = ''; if (screen === 'talk') V.talk(); };
  try {
    const { voiceOf, resample, islands } = await TK();
    if (!TV.voice) {
      step('voice');
      TV.dur = await vidDur(TV.url); if (TV.dur > TALK_MAX + 5) throw tErr('long');
      let v; try { v = await voiceOf(TV.file, dbg); } catch (e) { throw tErr(e.message === 'big' ? 'big' : 'decode'); }
      TV.voice = v.x; TV.sr = v.sr; TV.dur ||= v.x.length / v.sr; dbg('talk-voice', { how: v.how, sec: Math.round(TV.dur), ms: ms() });
    }
    if (!TV.isl) {
      step('isl'); await new Promise(r => setTimeout(r, 40)); // дать экрану обновиться
      TV.x16 = await resample(TV.voice, TV.sr, 16000);
      const R = islands(TV.x16, 16000); if (!R.islands.length) throw tErr('silent');
      TV.isl = R.islands; dbg('talk-isl', { n: R.islands.length, hes: R.islands.filter(i => i.hes).length, ms: ms() });
    }
    const key = tKey(TV.file), c = tCacheGet(key);
    if (c && c.n === TV.isl.length) { TV.segs = c.segs; TV.ed = c.ed; }
    if (!TV.segs) {
      step('stt');
      const d = await talkApi(await talkBody(TV.x16, TV.isl));
      TV.segs = TV.isl.map((it, i) => ({ text: d.segs?.[i]?.text || '', kind: d.segs?.[i]?.kind || 'noise', d: +(it.e - it.s).toFixed(2) }));
      dbg('talk-stt', { n: TV.segs.length, speech: TV.segs.filter(s => s.kind === 'speech').length, ms: ms() });
    }
    if (!TV.ed) {
      step('edit');
      TV.ed = await talkApi(JSON.stringify({ act: 'edit', segs: TV.segs, main: 45 }), true);
      dbg('talk-edit', { keep: TV.ed.keep?.length, main: TV.ed.main?.length, by: TV.ed.by, ms: ms() });
      tCacheSet(key, { n: TV.isl.length, segs: TV.segs, ed: TV.ed });
    }
    TV.x16 = null; step('done'); tBrLoad();
  } catch (e) {
    if (e.code === 'stale') return;
    if (TV === run) { TV.err = e.code || 'decode'; dbg('talk-err', { c: TV.err, stage: TV.stage, m: String(e.message).slice(0, 60) }); if (screen === 'talk') V.talk(); }
  }
}
// Что оставлено сейчас: основа («главное» или «всё без заминок») плюс фразы, которые человек переключил сам.
const tKeep = () => { const base = new Set(TV.mode === 'main' ? TV.ed.main : TV.ed.keep); return TV.isl.map((_, i) => base.has(i) !== TV.flip.includes(i)); };
const tCap = i => TV.capEdit[i] ?? TV.ed.cap?.[i] ?? capOf(TV.segs[i].text);
async function tFeed(keepT) {
  const { cutPlan } = await TK(), { captions } = await TP(), keep = tKeep();
  const plan = cutPlan(TV.isl, keep, { gap: TV.gap, dur: TV.dur });
  if (!plan.ranges.length) return null;
  const caps = !S.tsub ? [] : captions(TV.isl, plan, Object.fromEntries(TV.isl.map((_, i) => [i, keep[i] ? tCap(i) : ''])));
  await loadFonts(S);
  tp.set({ url: TV.url, voice: TV.voice, sr: TV.sr, plan, caps, look: { ...S, pos: S.pos || 'low', pace: 'calm' }, hook: S.tsub ? TV.hook ?? TV.ed.hook ?? '' : '', music: TV.music, vol: S.vol, zoom: TV.zoom, grade: TV.grade, broll: tBroll(plan, keep) });
  if (keepT != null) tp.seek(keepT);
  const s = $('#tst'); if (s) s.textContent = tStats(plan);
  return plan;
}
// Перебивки. Редактор выбирает фразы, где названо что-то видимое, и для каждой ищет 3 видео в бесплатном фотобанке (Pixabay).
// Человек выбирает вариант, ставит своё фото или видео, ищет своими словами или убирает перебивку.
const tMedia = B => !B || B.off ? null : B.own ? { kind: B.own.kind, src: B.own.url, own: true } : B.list?.[B.pick] || null;
function tBroll(plan, keep) {
  const out = [];
  for (const r of plan.ranges) for (const id of r.ids) {
    const B = TV.broll?.[id], m = keep[id] && tMedia(B); if (!m) continue;
    const it = TV.isl[id], os = r.at + Math.max(0, it.s - r.a), oe = r.at + Math.min(r.b - r.a, it.e - r.a), len = oe - os; if (len < 0.6) continue;
    const dur = Math.min(1.6, Math.max(0.8, len - 0.1)), at = os + Math.min(0.25, Math.max(0, len - dur) / 2);
    out.push({ i: id, at, dur: Math.min(dur, plan.total - at - 0.3), kind: m.kind, src: m.src, tone: B.mute ? 'muted' : 'plain', ss: m.own ? 0 : 0.4 });
  }
  // в первые 1,2 с только лицо, перебивки друг на друга не наезжают
  return out.filter(b => b.at >= 1.2 && b.dur >= 0.6).filter((b, i, a) => !i || b.at >= a[i - 1].at + a[i - 1].dur);
}
const tBrEntry = (x = {}) => ({ q: x.q || '', ru: x.ru || '', mute: x.tone === 'muted', list: x.list || [], pick: 0, page: 1, own: null, off: false });
async function tBrLoad() {
  const run = TV; if (!TV || TV.broll || TV.bstate === 'load') return;
  const key = tKey(TV.file), c = tCacheGet(key); let d = c?.br && (c.br.stock || Date.now() - (c.br.t || 0) < 36e5) ? c.br : null; // без фотобанка через час спрашиваем заново: вдруг ключ уже есть
  if (!d) {
    TV.bstate = 'load'; tBrDraw();
    const segs = TV.ed.keep.map(i => ({ i, text: tCap(i), d: +(TV.isl[i].e - TV.isl[i].s).toFixed(2) }));
    try { d = await talkApi(JSON.stringify({ act: 'broll', segs }), true); }
    catch (e) { if (TV !== run) return; TV.bstate = 'err'; dbg('talk-broll-err', { c: e.code }); tBrDraw(); return; }
    if (TV !== run) return;
    if (c) tCacheSet(key, { ...c, br: { ...d, t: Date.now() } });
  }
  TV.bstock = !!d.stock; TV.bsite = d.site || 'Pixabay'; TV.broll = Object.fromEntries((d.broll || []).map(b => [b.i, tBrEntry(b)])); TV.bstate = 'done';
  dbg('talk-broll', { n: d.broll?.length || 0, stock: TV.bstock, v: (d.broll || []).map(b => (b.list || []).length).join('') });
  if (screen === 'talk' && TV.stage === 'done') { const y = scrollY; V.talk(); scrollTo(0, y); }
}
function tBrHtml() {
  if (!TV?.ed) return '';
  if (TV.bstate === 'load') return `<p class="mut">Подбираю видео по твоим словам…</p>`;
  if (TV.bstate === 'err') return `<p class="mut">Не получилось подобрать перебивки.</p><button class="chip" data-act="tbretry">Попробовать ещё раз</button>`;
  const keep = tKeep(), ids = Object.keys(TV.broll || {}).map(Number).filter(i => keep[i]).sort((a, b) => a - b);
  const intro = `<p class="mut">На этих фразах на секунду-полторы вместо лица идёт видео по теме, голос продолжается.${TV.bstock ? '' : ' Видео из фотобанка появятся, когда подключим его бесплатный ключ, а пока можно поставить своё фото или видео.'}</p>`;
  const one = i => {
    const B = TV.broll[i], cur = tMedia(B), q = esc(B.ru || B.q || '');
    return `<div class="bri" id="br${i}"><p class="tt">${mmss(TV.isl[i].s)} · ${esc(tCap(i).slice(0, 70))}</p>
      <div class="brl">${B.list.map((v, k) => `<button class="brv${!B.off && !B.own && B.pick === k ? ' on' : ''}" data-act="tbpick" data-v="${i}:${k}" aria-label="Вариант ${k + 1}"><img src="${esc(v.img)}" alt="" loading="lazy">${v.kind === 'photo' ? '<i>фото</i>' : ''}</button>`).join('')}
      <label class="brv own${B.own ? ' on' : ''}">${B.own ? (B.own.kind === 'photo' ? `<img src="${B.own.url}" alt="">` : '') + '<i>своё</i>' : '<span>Своё фото или видео</span>'}<input type="file" accept="image/*,video/*" data-tbown="${i}" hidden></label></div>
      <div class="chips">${TV.bstock && B.q ? `<button class="chip" data-act="tbmore" data-v="${i}">Ещё варианты</button>` : ''}<button class="chip${B.off ? ' on' : ''}" data-act="tboff" data-v="${i}">Без перебивки</button></div>
      ${TV.bstock ? `<div class="row brq"><input type="text" data-tbq="${i}" placeholder="${q ? `Сейчас: ${q}. Найти другое` : 'Что показать? Например: чашка кофе'}" aria-label="Найти видео своими словами"><button class="btn alt" data-act="tbfind" data-v="${i}">Найти</button></div>` : ''}
      <label class="row"><input type="checkbox" data-tbmute="${i}" ${B.mute ? 'checked' : ''}><span>Приглушить цвет, если это «вредное»</span></label>
      ${cur?.by ? `<p class="mut">Автор: ${esc(cur.by)}, ${esc(cur.site || TV.bsite)}</p>` : ''}</div>`;
  };
  return intro + (ids.length ? ids.map(one).join('') : `<p class="mut">Пока перебивок нет. Добавь её на любую фразу кнопкой «+ перебивка».</p>`)
    + `<label class="row" style="margin-top:12px"><input type="checkbox" id="tgr" ${TV.grade ? 'checked' : ''}><span>Единый тёплый цвет и лёгкое затемнение по краям</span></label>`
    + (TV.bstock ? `<p class="mut">Видео и фото: <a href="${TV.bsite === 'Pexels' ? 'https://www.pexels.com' : 'https://pixabay.com'}" target="_blank" rel="noopener">${esc(TV.bsite)}</a>, бесплатно.</p>` : '');
}
function tBrDraw() { const el = $('#tbr'); if (!el) return; el.innerHTML = tBrHtml(); tBrBind(); }
function tBrBind() {
  app.querySelectorAll('[data-tbown]').forEach(inp => inp.onchange = e => {
    const f = e.target.files[0], i = +e.target.dataset.tbown; e.target.value = ''; if (!f) return;
    const kind = /^image\//.test(f.type) ? 'photo' : /^video\//.test(f.type) ? 'video' : ''; if (!kind) return toast('Нужно фото или видео.');
    const B = TV.broll[i]; if (B.own) URL.revokeObjectURL(B.own.url); B.own = { kind, url: URL.createObjectURL(f) }; B.off = false;
    dbg('talk-broll-own', { kind, f: fsz(f) }); tBrDraw(); tTouch();
  });
  app.querySelectorAll('[data-tbmute]').forEach(c => c.onchange = e => { TV.broll[+e.target.dataset.tbmute].mute = e.target.checked; tTouch(); });
  app.querySelectorAll('[data-tbq]').forEach(c => c.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); A.tbfind(e.target.dataset.tbq); } });
  const g = $('#tgr'); if (g) g.onchange = e => { TV.grade = e.target.checked; tTouch(); };
}
async function tBrFind(i, q, page) {
  const B = TV.broll[i]; if (B.busy) return; B.busy = true;
  try {
    const d = await talkApi(JSON.stringify({ act: 'stock', q, page }), true);
    if (!d.list?.length) { toast(page > 1 ? 'Больше вариантов нет.' : 'Ничего не нашлось. Попробуй другими словами.'); return; }
    Object.assign(B, { q, list: d.list, pick: 0, page, own: null, off: false }); dbg('talk-broll-find', { n: d.list.length, page }); tBrDraw(); tTouch();
  } catch (e) { toast(TALK_ERR[e.code] || TALK_ERR.stock); }
  finally { B.busy = false; }
}
function tStats(plan) {
  const keep = tKeep(), cut = TV.isl.map((_, i) => i).filter(i => !keep[i]), why = {};
  for (const i of cut) { if (TV.segs[i].kind === 'noise') continue; const w = TV.ed.cut?.find(c => c.i === i)?.why || (TV.ed.keep.includes(i) ? 'второстепенное' : 'лишнее'); why[w] = (why[w] || 0) + 1; }
  const list = Object.entries(why).map(([w, n]) => `${w}: ${n}`).join(', ');
  return `Было ${mmss(TV.dur)}, стало ${mmss(plan.total)}.${list ? ` Убрано: ${list}.` : ''} Паузы сжаты.`;
}
V.talk = () => {
  if (!AI) { app.innerHTML = `<div class="note">ИИ-помощник ещё не подключён, без него расшифровать речь не получится.</div>`; return; }
  if (!TV) {
    app.innerHTML = `<p>Сними себя и говори как есть. Паузы, «э-э», оговорки и повторы уберу, оставлю главное и добавлю титры из твоих слов.</p>
    <label class="drop">Снять видео<span>Откроется камера. Держи телефон вертикально, до 3 минут.</span><input type="file" id="tvc" accept="video/*" capture="user"></label>
    <label class="drop" style="margin-top:12px">Выбрать из галереи<span>Видео до 3 минут, лучше вертикальное.</span><input type="file" id="tvf" accept="video/*"></label>
    <div class="note">Если фраза не получилась, просто скажи её заново: оставлю последний вариант. Видео остаётся на телефоне, а звук речи уйдёт во внешний ИИ-сервис для расшифровки.</div>`;
    for (const id of ['tvc', 'tvf']) $('#' + id).onchange = e => { const f = e.target.files[0]; e.target.value = ''; dbg('pick', { screen: 'talk', how: id }); talkPick(f); };
    return;
  }
  if (TV.stage !== 'done') {
    const at = TSTEPS.findIndex(s => s[0] === TV.stage);
    app.innerHTML = `<div class="note">${TSTEPS.map(([, n], i) => `<p class="tsp ${i < at ? 'ok' : i === at ? (TV.err ? 'bad' : 'now') : ''}">${i < at ? '✓' : i === at ? (TV.err ? '✕' : '…') : '·'} ${n}</p>`).join('')}</div>
    ${TV.err ? `<div class="note warn">${TALK_ERR[TV.err] || TALK_ERR.decode}</div><button class="btn wide" data-act="tretry">Попробовать ещё раз</button><button class="btn alt wide" style="margin-top:10px" data-act="tagain">Выбрать другое видео</button>`
      : `<p class="mut">Обычно это занимает до минуты. Не закрывай Мастерконт.</p>`}`;
    return;
  }
  const keep = tKeep(), rows = TV.isl.map((it, i) => ({ it, i, s: TV.segs[i] })).filter(r => r.s.kind !== 'noise' || keep[r.i]);
  const why = i => TV.ed.cut?.find(c => c.i === i)?.why || (TV.ed.keep.includes(i) ? 'второстепенное' : 'лишнее');
  app.innerHTML = `<div class="stage"><canvas id="tcv" width="${W}" height="${H}"></canvas><button class="pl" data-act="tplay" aria-label="Смотреть"><i>▶</i></button></div>
  <div class="seek"><span id="now">0:00</span><input type="range" id="tsk" min="0" max="1000" value="0" aria-label="Перемотка"><span id="all"></span></div>
  <p class="mut" id="tst" style="text-align:center;margin-top:8px"></p>
  <h2>Титры</h2>${sel([['1', 'С титрами'], ['0', 'Без титров']], S.tsub ? '1' : '0', 'tsub')}${S.tsub ? '' : '<p class="mut" style="margin-top:8px">На видео не будет ни титров, ни заголовка: их можно добавить потом. Твой голос останется, а фразы попадут в подпись к публикации.</p>'}
  <h2>Что оставить</h2><div class="chips">${[['main', 'Главное'], ['all', 'Всё без заминок']].map(([k, n]) => `<button class="chip ${TV.mode === k ? 'on' : ''}" data-act="tmode" data-v="${k}">${n}</button>`).join('')}</div>
  <p class="mut" style="margin-top:8px">Нажми на кружок, чтобы убрать фразу или вернуть её. ${S.tsub ? 'Перечитай титры перед сборкой: слово я мог не расслышать. Поправишь текст, голос останется прежним.' : 'Слова можно поправить, голос от этого не изменится.'}</p>
  <div class="tl">${rows.map(({ it, i, s }) => `<div class="tr${keep[i] ? '' : ' off'}"><button class="tk" data-act="tkeep" data-v="${i}" aria-pressed="${keep[i]}" aria-label="${keep[i] ? 'Убрать фразу' : 'Вернуть фразу'}">${keep[i] ? '✓' : ''}</button><div><span class="tt">${mmss(it.s)}${keep[i] ? '' : ` · ${esc(why(i))}`}${keep[i] && TV.bstate === 'done' && !TV.broll?.[i] ? ` <button class="tba" data-act="tbadd" data-v="${i}">+ перебивка</button>` : ''}</span>${keep[i] ? `<textarea data-tcap="${i}" rows="1" aria-label="Титры фразы">${esc(tCap(i))}</textarea>` : `<p>${esc(s.text || '(без слов)')}</p>`}</div></div>`).join('')}</div>
  <h2>Перебивки</h2><div id="tbr">${tBrHtml()}</div>
  <h2>Заголовок в начале</h2><input id="thook" value="${esc(TV.hook ?? TV.ed.hook ?? '')}" placeholder="Без заголовка" maxlength="60" aria-label="Заголовок в начале ролика">${S.tsub ? '' : '<p class="mut" style="margin-top:6px">В ролике заголовка не будет, но он попадёт в подпись к публикации.</p>'}
  <h2>Паузы между фразами</h2><div class="chips">${TGAPS.map(([v, n]) => `<button class="chip ${String(TV.gap) === v ? 'on' : ''}" data-act="tgap" data-v="${v}">${n}</button>`).join('')}</div>
  <h2>Музыка под голосом</h2><div class="chips">${MUSIC_LIST.filter(m => m[0] !== 'own').map(([v, n]) => `<button class="chip ${TV.music === v ? 'on' : ''}" data-act="tmusic" data-v="${v}">${n}</button>`).join('')}</div>
  <label class="row" style="margin-top:14px"><input type="checkbox" id="tzm" ${TV.zoom ? 'checked' : ''} style="flex:0 0 auto;width:22px;height:22px"> <span>Чуть приближать кадр на склейках, чтобы скачок был незаметен</span></label>
  <button class="btn alt wide" style="margin-top:14px" data-act="go" data-v="style">Стиль надписей</button>
  <button class="btn alt wide" style="margin-top:10px" data-act="tagain">Выбрать другое видео</button>`;
  tMount();
  foot(`<button class="btn" data-act="trender">Собрать готовое видео</button>`);
};
async function tMount() {
  const { TalkPlayer } = await TP(), cv = $('#tcv'); if (!cv) return;
  if (!tp) { tp = new TalkPlayer(cv); if (player?.ac) tp.ac = player.ac; } else { tp.cv = cv; tp.ctx = cv.getContext('2d'); }
  tp.onTime = (t, all) => { const s = $('#tsk'); if (!s) return; s.value = t / all * 1000; $('#now').textContent = mmss(t); $('#all').textContent = mmss(all); };
  tp.onState = on => $('.pl')?.classList.toggle('on', on);
  $('#tsk').oninput = e => { tp.stop(); tp.seek(e.target.value / 1000 * tp.tl.total); };
  $('#tzm').onchange = e => { TV.zoom = e.target.checked; tTouch(); };
  $('#thook').oninput = e => { TV.hook = e.target.value; tTouch(); };
  tBrBind(); if (!TV.broll && TV.bstate !== 'load' && TV.bstate !== 'err') tBrLoad();
  await tFeed(tp.t);
}
let tTimer; const tTouch = () => { if (result?.talk) { dropResult(); result = null; } clearTimeout(tTimer); tTimer = setTimeout(() => tp && tFeed(tp.t), 250); };
async function tRender() {
  if (busy || !tp?.tl?.total) return;
  if (!Player.mime()) return toast('Этот браузер не умеет записывать видео. Открой в Safari или Chrome.');
  const scale = baseScale(); busy = true; tp.stop();
  app.querySelectorAll('.seek, .pl, .tl, .chips, h2, #thook, label.row, .btn.alt, #tst, .mut').forEach(e => e.hidden = true);
  app.insertAdjacentHTML('beforeend', `<div id="trp"><div class="prog"><i></i></div><p id="pt">Собираю ролик…</p><p class="mut">Не закрывай и не сворачивай экран: сборка идёт столько же, сколько длится ролик.</p></div>`);
  foot(`<button class="btn alt" data-act="tcancel">Остановить</button>`);
  tp.onTime = (t, all) => { const b = $('.prog i'); if (b) { b.style.width = t / all * 100 + '%'; $('#pt').textContent = `Собираю ролик: осталось ${Math.max(0, Math.ceil(all - t))} с`; } };
  let err; const sec = tp.tl.total;
  try {
    if (tp.bels?.length) { $('#pt').textContent = 'Загружаю перебивки…'; const miss = await tp.bWait(20000); if (miss) dbg('talk-broll-miss', { n: miss }); }
    const r = await tp.record({ scale }), ext = r.mp4 ? 'mp4' : 'webm';
    if (result?.url) URL.revokeObjectURL(result.url);
    result = { ...r, sec, talk: true, out: S.tsub ? '' : 'nosub', url: URL.createObjectURL(r.blob), file: new File([r.blob], `masterkont-reels.${ext}`, { type: r.blob.type }) }; S.made = true;
    const said = TV.isl.map((_, i) => i).filter(i => tKeep()[i]).map(tCap).join(' '), hook = (TV.hook ?? TV.ed.hook ?? '').trim();
    const tags = words(S.tags.replace(/[,;]/g, ' ')).map(w => '#' + w.replace(/^#+/, '')).filter(w => w.length > 1).slice(0, 5).join(' ');
    const j = a => a.filter(Boolean).join('\n\n'), short = said.length > 900 ? said.slice(0, said.lastIndexOf(' ', 900)) + '…' : said;
    S.caps = { ig: j([hook, short, tags]), tt: j([hook, tags]), tg: j([hook, short]) }; save(); keepResult();
    dbg('talk-render', { sec: Math.round(sec), mb: Math.round(r.blob.size / 1e5) / 10 });
  } catch (e) { err = e; }
  busy = false;
  if (err) { go('talk'); toast(err.message === 'hidden' ? 'Экран был свёрнут, сборка остановилась. Запусти ещё раз.' : err.message === 'cancel' ? 'Сборка остановлена.' : 'Не получилось собрать видео. Попробуй ещё раз.'); }
  else go('ok');
}
Object.assign(A, {
  tplay: () => tp && (tp.playing ? tp.stop() : tp.play()),
  tkeep(v) { const i = +v; TV.flip = TV.flip.includes(i) ? TV.flip.filter(x => x !== i) : [...TV.flip, i]; const y = scrollY, t = tp?.t; tTouch(); V.talk(); scrollTo(0, y); if (t != null) setTimeout(() => tp?.seek(t), 300); },
  tmode(v) { TV.mode = v; TV.flip = []; tTouch(); V.talk(); },
  tsub(v) { S.tsub = v === '1'; save(); const y = scrollY; tTouch(); V.talk(); scrollTo(0, y); },
  tgap(v) { TV.gap = +v; tTouch(); app.querySelectorAll('[data-act=tgap]').forEach(b => b.classList.toggle('on', b.dataset.v === v)); },
  tmusic(v) { TV.music = v; tTouch(); app.querySelectorAll('[data-act=tmusic]').forEach(b => b.classList.toggle('on', b.dataset.v === v)); },
  tretry() { if (TV) { TV.err = ''; V.talk(); talkRun(); } },
  async tagain() { if (TV && TV.stage === 'done' && !(await sure('Выбрать другое видео? Правки этого видео пропадут.'))) return; tp?.free(); if (TV?.url) URL.revokeObjectURL(TV.url); TV = null; V.talk(); },
  trender: tRender, tcancel: () => tp?.stop(),
  tbpick(v) { const [i, k] = v.split(':').map(Number), B = TV.broll[i]; Object.assign(B, { pick: k, off: false }); if (B.own) { URL.revokeObjectURL(B.own.url); B.own = null; } tBrDraw(); tTouch(); },
  tboff(v) { const B = TV.broll[+v]; B.off = !B.off; tBrDraw(); tTouch(); },
  stk() { STK = { q: '', en: '', hint: '', hints: null, kind: 'video', list: [], page: 1, busy: false, added: {}, load: {} }; V.media(); stHints(); },
  sthint(v) { const h = STK?.hints?.[+v]; if (!h || STK.busy) return; Object.assign(STK, { hint: v, q: h.ru, en: shortQ(h.q) }); stFind(1); },
  stfind() { STK.q = ($('#stq')?.value || '').trim(); if (!STK.q) return toast(TALK_ERR.q); stFind(1); },
  stmore() { stFind(STK.page + 1); },
  stkind(v) { if (STK.busy || STK.kind === v) return; STK.kind = v; STK.list = []; STK.q ? stFind(1) : stDraw(); },
  stadd(v) { stAdd(+v); },
  tbmore(v) { const B = TV.broll[+v]; tBrFind(+v, B.q, B.page + 1); },
  tbfind(v) { const q = app.querySelector(`[data-tbq="${v}"]`)?.value.trim(); if (!q) return toast(TALK_ERR.q); tBrFind(+v, q, 1); },
  tbadd(v) { const i = +v; TV.broll[i] = tBrEntry(); const y = scrollY; V.talk(); scrollTo(0, y); setTimeout(() => { $('#br' + i)?.scrollIntoView({ block: 'center' }); app.querySelector(`[data-tbq="${i}"]`)?.focus(); }, 50); },
  tbretry() { TV.bstate = ''; tBrLoad(); },
});

function restyle() { if (screen === 'edit') { const t = player.t; reopt(); feed(); player.seek(t); } else { const y = scrollY, x = $('.slides')?.scrollLeft; V[screen](); scrollTo(0, y); if (x) $('.slides').scrollLeft = x; } }

document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) A[b.dataset.act](b.dataset.v); });
document.addEventListener('paste', e => { const id = e.target?.id; if (id === 'cfin' || id === 'clin') setTimeout(() => A[id === 'cfin' ? 'cfSend' : 'clSend'](), 0); });
document.addEventListener('change', e => { if (e.target.matches('[data-color]')) A.color(e.target.value); if (e.target.id === 'dly') setDaily(e.target.checked);
  if (e.target.id === 'csf') csFile(e.target); if (e.target.id === 'csu') csUse(e.target); if (e.target.id === 'csok' && CS.ed) { CS.ed.ok = e.target.checked; CS.dirty = true; }
  if (e.target.dataset.spoff && S.spread) { const [k, i] = e.target.dataset.spoff.split('-'), o = S.spread.off ||= {}, l = o[k] ||= []; o[k] = e.target.checked ? l.filter(x => x !== +i) : [...l, +i]; S.spread.dirty = true; save(); const r = $('#spRedo'); if (r && !SP.stage) r.innerHTML = '<button class="btn wide" data-act="spreadRun">Переписать ролик и Threads без снятых пунктов</button>'; } });
document.addEventListener('input', e => {
  if (e.target.dataset.tcap != null && TV) { TV.capEdit[e.target.dataset.tcap] = e.target.value; tTouch(); return; }
  const t = e.target;
  if (t.dataset.in) { S[t.dataset.in] = t.value; save(); if (['topic', 'body'].includes(t.dataset.in)) { if (!S.ownHook && !hooks().includes(S.hook)) S.hook = hooks()[0] || ''; $('#hooks').innerHTML = hookBox(); } if (t.dataset.in === 'ownHook') app.querySelectorAll('.pick').forEach(p => p.classList.toggle('on', !t.value && p.dataset.v === S.hook)); if (t.dataset.in === 'handle') touch(); if (t.dataset.in === 'tags') { S.caps = null; save(); } if (t.dataset.in === 'blog' && daily?.on && S.blog.trim()) { clearTimeout(setDaily.t); setDaily.t = setTimeout(() => mini({ act: 'daily', on: true, niche: S.blog.trim() }).then(d => { if (d.daily) daily = d.daily; }), 1500); } }
  if (t.dataset.sc) { const s = S.scenes[t.dataset.sc], was = words(s.text), marked = s.hl.map(i => was[i]); s.text = t.value; const now = words(s.text); s.hl = now.length === was.length ? s.hl : now.map((w, i) => marked.includes(w) ? i : -1).filter(i => i >= 0); S.caps = null; touch(); $('#ws' + t.dataset.sc).innerHTML = chips(t.dataset.sc); lenNote(); if (screen === 'carousel') { clearTimeout(drawSlides.t); drawSlides.t = setTimeout(() => app.querySelectorAll('.slides canvas').length === S.scenes.filter(x => x.text.trim()).length ? drawSlides() : restyle(), 250); } }
  if (t.dataset.cap) { S.caps[t.dataset.cap] = t.value; save(); count(t); }
  if (t.dataset.tf) toneEdit()[t.dataset.tf] = t.value;
  if (t.dataset.wf) whoEd()[t.dataset.wf] = t.value;
  if (t.dataset.cs) { CS.text = t.value; if (!t.value) CS.long = false; }
  if (t.dataset.cf && CS.ed) { CS.ed[t.dataset.cf] = t.value; CS.dirty = true; }
  if (t.dataset.sp && S.spread?.reels) { S.spread.reels[t.dataset.sp] = t.value; save(); spCount(t); }
  if (t.dataset.spt && S.spread?.threads) { const [i, j] = t.dataset.spt.split('-'), x = S.spread.threads[+i]; if (j == null) x.text = t.value; else x.chain[+j] = t.value; save(); spCount(t); }
  if (t.dataset.tq) { S.toneAns[t.dataset.tq] = t.value; save(); }
  if (t.dataset.vo != null) { S.vo = t.value; save(); }
  if (t.dataset.pc && S.postCap) { S.postCap.first = t.value; save(); }
});
addEventListener('load', async () => {
  const tg = TG(); if (tg?.initData !== undefined) { try { tg.ready(); tg.expand(); tg.disableVerticalSwipes?.(); } catch {} }
  const id = new URLSearchParams(location.search).get('d'); // черновик, который бот прислал кнопкой «Открыть в Мастерконте»
  if (!id || !INIT() || sessionStorage.getItem('mkd') === id) return;
  sessionStorage.setItem('mkd', id); const d = await mini({ act: 'draft', d: id });
  if (d.idea) { Object.assign(S, { scenes: [], caps: null }); touch(); useIdea(d.idea, false); } else toast(d.error === 'auth' ? POST_ERR.auth : 'Черновик из бота не нашёлся. Напиши идею боту ещё раз.');
});
// скрипт Telegram грузится отдельно: ждём его до 5 с, иначе запуск не попадает в журнал
const dbgLoad = (k = 0) => INIT() ? dbg('load', { nav: performance.getEntriesByType?.('navigation')?.[0]?.type || '', ua: navigator.userAgent.slice(0, 160), mids: S.mids?.length || 0, tg: TG()?.version || '' }) : k < 20 && setTimeout(() => dbgLoad(k + 1), 250);
dbgLoad();
addEventListener('error', e => dbg('err', { m: String(e.message || '').slice(0, 200), at: `${e.filename || ''}:${e.lineno || ''}`.slice(-60) }));
addEventListener('unhandledrejection', e => dbg('rej', { m: String(e.reason?.message || e.reason || '').slice(0, 200) }));
document.addEventListener('visibilitychange', () => dbg('vis', { s: document.visibilityState, screen }));
// Внутри Telegram утренняя версия 20.12 успевала положить в память большие видео: один раз чистим память, чтобы окно не падало при запуске.
try { if (INIT() && !localStorage.getItem('mkIdb2')) { localStorage.setItem('mkIdb2', '1'); if (S.mids?.length) { S.mids = []; save(); } dropAll(); } } catch {}
restoreResult();
if (S.mids?.length) restoring = restoreMedia().catch(() => {}).finally(() => { restoring = null; if (['media', 'carousel', 'style'].includes(screen)) restyle(); else if (screen === 'edit') { outDraw(); feed(); } });
go('home'); loadFonts(S).then(() => { if (screen === 'edit') player?.draw(); if (screen === 'carousel') V.carousel(); });
window.__mk = { get S() { return S; }, get media() { return media; }, get talk() { return TV; }, get tp() { return tp; }, get player() { return player; }, get result() { return result; }, go };
