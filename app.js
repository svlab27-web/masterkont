import { Player, wake, buildTimeline, drawSlide, loadFonts, words, W, H } from './engine.js?v=2612200902';
import { FX_LIST, CUT_LIST, MUSIC_LIST, fxBuffer } from './sound.js?v=2612200902';
import { listen, record, browserCanListen } from './voice.js?v=2612200902';
import { NICHES, IDEAS } from './ideas.js?v=2612200902';

const $ = (s, r = document) => r.querySelector(s), app = $('#app'), bar = $('#bar');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c;
const KEY = 'masterkont1', AI = document.querySelector('meta[name="mk-ai"]')?.content || ''; // адрес ИИ-помощника, пусто: ещё не подключён
const API = AI ? new URL(AI).origin : '', TG = () => window.Telegram?.WebApp, INIT = () => TG()?.initData || ''; // INIT не пустой, только если Мастерконт открыт из бота
const sure = t => INIT() && TG().showConfirm ? new Promise(r => TG().showConfirm(t, r)) : Promise.resolve(confirm(t)); // в Telegram обычное окно подтверждения может не появиться
const mini = async body => { const r = await fetch(API + '/api/mini', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, init: INIT() }) }); const d = await r.json().catch(() => ({ error: 'net' })); return r.ok ? d : { error: d.error || 'net' }; };
const FRESH = { handle: '', tags: '', color: '#C8E6D0', format: 'steps', topic: '', body: '', cta: '', hook: '', scenes: [], target: 35, style: 'big', pos: 'low', trans: 'zoom', fx: 'riser', cut: 'whoosh', music: 'calm', vol: 0.5, keep: false, caps: null, niche: 'me', blog: '', code: '', ai: [], sources: [], check: [], tonePosts: '', toneAns: [], toneOn: false };
let S = { ...FRESH }; try { S = { ...FRESH, ...JSON.parse(localStorage.getItem(KEY)) }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
let media = [], own = null, ownName = '', result = null, player = null, screen = 'home', tab = 'text', busy = false;
const touch = () => { result = null; save(); }; // любая правка: ролик надо собрать заново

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
const autoHl = t => { const l = words(t); let b = l.findIndex(w => /\d/.test(w)); if (b < 0) { let m = 4; l.forEach((w, i) => { const n = w.replace(/[^a-zа-яё]/gi, '').length; if (n >= m) { m = n; b = i; } }); } return b < 0 ? [] : [b]; };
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
  S.scenes = out; S.caps = null; touch();
}
function makeCaps() {
  const t = r => S.scenes.filter(s => s.role === r && s.text.trim()).map(s => s.text.trim()), hook = t('hook')[0] || '', cta = t('cta')[0] || '', pts = t('body');
  const tags = words(S.tags.replace(/[,;]/g, ' ')).map(w => '#' + w.replace(/^#+/, '')).filter(w => w.length > 1).slice(0, 5).join(' ');
  const j = a => a.filter(Boolean).join('\n\n');
  S.caps = { ig: j([hook, pts.map(x => '• ' + x).join('\n'), cta, tags]), tt: j([hook, cta, tags]), tg: j([hook, pts.map(x => '• ' + x).join('\n'), cta]) }; save();
}

/* ---------- материалы ---------- */
let uid = 0;
async function addFile(file) {
  const id = 'm' + (++uid), url = URL.createObjectURL(file), isV = file.type.startsWith('video') || /\.(mov|mp4|m4v|webm)$/i.test(file.name);
  const toCanvas = (src, w, h, max) => { const k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c; };
  try {
    if (!isV) {
      const im = new Image(); im.src = url;
      try { await im.decode(); } catch (e) { // HEIC с айфона понимает только Safari, в остальных браузерах переводим в JPG прямо на устройстве
        if (!/hei[cf]/i.test(file.type + file.name)) throw e;
        const { heicTo } = await import('https://cdn.jsdelivr.net/npm/heic-to@1.6.7/dist/heic-to.min.js'), u = URL.createObjectURL(await heicTo({ blob: file, type: 'image/jpeg', quality: 0.92 }));
        im.src = u; await im.decode(); URL.revokeObjectURL(u);
      }
      const img = toCanvas(im, im.naturalWidth, im.naturalHeight, 2400); URL.revokeObjectURL(url); return { id, type: 'photo', name: file.name, img };
    }
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = no; setTimeout(no, 20000); v.load(); });
    if (!v.videoWidth) throw 0;
    await wake(v);
    await new Promise(ok => { v.onseeked = ok; v.currentTime = Math.min(1, v.duration * 0.15); setTimeout(ok, 3000); });
    if (v.requestVideoFrameCallback) await new Promise(ok => { v.requestVideoFrameCallback(ok); setTimeout(ok, 400); });
    const poster = toCanvas(v, v.videoWidth, v.videoHeight, 1920), duration = v.duration; v.removeAttribute('src'); v.load();
    return { id, type: 'video', name: file.name, url, duration, poster };
  } catch { URL.revokeObjectURL(url); return null; }
}

/* ---------- экраны ---------- */
const FLOW = ['idea', 'text', 'media', 'edit', 'ok', 'publish'];
const TITLES = { home: 'Мастерконт', idea: 'Тема', text: 'Текст на экране', media: 'Фото и видео', edit: 'Монтаж', ok: 'Проверка', publish: 'Публикация', carousel: 'Карусель', ideas: 'Идеи', tone: 'Языковой стиль' };
const srcBox = () => (S.check?.length ? `<div class="note warn"><b>Проверь перед публикацией</b><ul style="margin:6px 0 0;padding-left:20px">${S.check.map(c => `<li>${esc(c)}</li>`).join('')}</ul><p class="mut" style="margin:6px 0 0">Подтверждения этому я не нашёл. Проверь или убери из текста.</p></div>` : '') + (S.sources?.length ? `<div class="note"><b>Источники фактов</b><ol style="margin:6px 0 0;padding-left:20px">${S.sources.map(x => `<li><button type="button" class="lnk" data-act="openurl" data-v="https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(x.pmid)}/">${esc(x.title)}</button>${x.year ? ` (${esc(x.year)})` : ''}</li>`).join('')}</ol></div>` : '');
const sel = (list, cur, act) => `<div class="chips">${list.map(([v, n]) => `<button class="chip ${v === cur ? 'on' : ''}" data-act="${act}" data-v="${v}">${n}</button>`).join('')}</div>`;

const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>';
const BULB = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M8.5 15c-1.7-1.2-2.8-3-2.8-5.2a6.3 6.3 0 0 1 12.6 0c0 2.2-1.1 4-2.8 5.2z"/></svg>';
const mic = (k, name) => `<button class="mic" data-act="dict" data-v="${k}" aria-label="Надиктовать: ${name}">${MIC}</button>`;
const says = (k, name, field) => `<div class="fm">${field}${mic(k, name)}</div>`;

const V = {
  home() {
    const can = S.scenes.length > 1;
    app.innerHTML = `<h1>Я твой контент-конвейер</h1><p>От идеи до готового Reels и карусели, с подписями для публикации.</p>
    <button class="go main" data-act="start" data-v="new"><i>▶</i><div><b>Создать Reels</b><span>30–40 секунд из твоих фото и видео</span></div></button>
    <button class="go" data-act="start" data-v="voice"><i>${MIC}</i><div><b>Надиктовать идею</b><span>Расскажи вслух, я запишу и разложу по экранам</span></div></button>
    <button class="go" data-act="start" data-v="ideas"><i>${BULB}</i><div><b>Подобрать идею</b><span>Предложу темы и пример текста для слайдов</span></div></button>
    ${AI ? `<button class="go" data-act="go" data-v="tone"><i>Аа</i><div><b>Мой языковой стиль</b><span>${S.toneOn ? 'Пишу идеи и слайды так, как говоришь ты' : 'Научи меня писать так, как пишешь ты'}</span></div></button>` : ''}
    ${can ? `<button class="go" data-act="go" data-v="text"><i>✎</i><div><b>Продолжить черновик</b><span>${esc(S.scenes[0].text)}</span></div></button>` : ''}
    <button class="go" data-act="${can ? 'go' : 'start'}" data-v="carousel"><i>▤</i><div><b>Создать карусель</b><span>${can ? 'Слайды из текста твоего черновика' : 'Сначала соберём текст, из него сделаем слайды'}</span></div></button>
    <h2>Как это работает</h2><ol class="way"><li>Ты пишешь или диктуешь идею</li><li>Я предлагаю первую фразу и делю текст на экраны</li><li>Ты загружаешь фото и видео</li><li>Я собираю ролик со звуком и текстом</li><li>Ты утверждаешь или отправляешь на доработку</li><li>Я готовлю подписи для Instagram, TikTok и Telegram</li></ol>
    <h2>Твой стиль</h2><label class="f" for="hd">Подпись в ролике</label><input type="text" id="hd" data-in="handle" placeholder="@твой_аккаунт" value="${esc(S.handle)}" maxlength="32">
    <label class="f" for="tgs">Твои хештеги</label><input type="text" id="tgs" data-in="tags" placeholder="До пяти, через пробел" value="${esc(S.tags)}" maxlength="120"><p class="mut" style="margin-top:6px">Добавлю их в подписи для Instagram и TikTok.</p>
    <label class="f">Цвет бренда</label>${colors()}`;
  },
  idea() {
    const h = hooks();
    if (h.length && !h.includes(S.hook) && !S.ownHook) S.hook = h[0];
    app.innerHTML = `<button class="go" data-act="dict" data-v="idea"><i>${MIC}</i><div><b>Надиктовать идею</b><span>${S.topic.trim() ? 'После каждой мысли делай паузу на пару секунд' : 'Назови тему, сделай паузу и рассказывай'}</span></div></button>
    <button class="go" data-act="go" data-v="ideas"><i>${BULB}</i><div><b>Подобрать идею</b><span>Темы и пример текста для слайдов</span></div></button>
    <h2 style="margin-top:20px">О чём ролик?</h2>${says('in-topic', 'тема', `<input type="text" data-in="topic" placeholder="Например: ${FORMATS[S.format].t}" value="${esc(S.topic)}" maxlength="70" aria-label="Тема ролика">`)}
    <label class="f">Формат</label>${sel(Object.entries(FORMATS).map(([k, f]) => [k, f.n]), S.format, 'format')}
    <label class="f" for="bd">О чём расскажем</label>${says('in-body', 'о чём расскажем', `<textarea id="bd" data-in="body" rows="5" placeholder="${esc(FORMATS[S.format].ph)}">${esc(S.body)}</textarea>`)}<p class="mut">Одна строка станет одним экраном. Можно вставить готовый текст, я сам разобью его на экраны.</p>
    <label class="f" for="ct">Что сделать зрителю в конце</label>${says('in-cta', 'призыв в конце', `<input type="text" id="ct" data-in="cta" placeholder="Например: Напиши ПЛАН в комментариях" value="${esc(S.cta)}" maxlength="90">`)}
    <div id="hooks">${hookBox()}</div>${srcBox()}
    ${AI ? '<button class="btn alt wide" data-act="write">Предложить текст для слайдов</button><div id="aiBox"></div>' : ''}`;
    foot(`<button class="btn" data-act="build">Разбить на экраны</button>`);
  },
  ideas() {
    const card = (x, k) => `<div class="sc idea"><b>${esc(x.topic)}</b><p class="mut">${FORMATS[x.format].n}</p><ol>${[x.hook, ...x.body.split('\n'), x.cta].filter(Boolean).map(t => `<li>${esc(t)}</li>`).join('')}</ol>${x.tip ? `<p class="mut">${esc(x.tip)}</p>` : ''}<button class="btn alt wide" data-act="take" data-v="${k}">Взять эту идею</button></div>`;
    app.innerHTML = `${AI ? `<h2>Придумать под твой блог</h2><label class="f" for="bl">О чём твой блог и для кого</label>${says('in-blog', 'о чём блог', `<textarea id="bl" data-in="blog" rows="2" maxlength="200" placeholder="Например: учу взрослых английскому с нуля">${esc(S.blog)}</textarea>`)}
    <p class="mut" style="margin-top:6px">Этот текст уйдёт во внешний ИИ-сервис, личных данных в нём не пиши.</p><button class="btn wide" data-act="invent">${S.ai.length ? 'Придумать другие идеи' : 'Придумать идеи'}</button><div id="aiBox"></div>${S.ai.map((x, i) => card(x, 'ai-' + i)).join('')}` : ''}
    <h2>Готовые идеи</h2><p>Выбери направление. В каждой идее уже есть пример текста для слайдов, его можно менять под себя.</p>${sel(NICHES, S.niche, 'niche')}<div style="margin-top:14px">${IDEAS[S.niche].map((x, i) => card(x, S.niche + '-' + i)).join('')}</div>`;
  },
  text() {
    app.innerHTML = `<p>Нажми на слово, чтобы выделить его цветом. Нажми ещё раз, чтобы убрать выделение.</p>
    ${S.scenes.map((s, i) => `<div class="sc"><div class="h"><span>Экран ${i + 1}${s.role === 'hook' ? ': первая фраза' : s.role === 'cta' ? ': призыв в конце' : ''}</span>${s.role === 'body' ? `<button data-act="del" data-v="${i}">Убрать</button>` : ''}</div>
      ${says(`sc-${i}`, `текст экрана ${i + 1}`, `<textarea data-sc="${i}" aria-label="Текст экрана ${i + 1}">${esc(s.text)}</textarea>`)}<div class="ws" id="ws${i}">${chips(i)}</div></div>`).join('')}
    <button class="btn alt wide" data-act="add">Добавить экран</button><div id="len"></div>`;
    lenNote(); foot(`<button class="btn" data-act="go" data-v="media">Дальше: фото и видео</button>`);
  },
  media() {
    app.innerHTML = `<label class="drop">Выбрать фото и видео<span>Можно сразу несколько. Лучше вертикальные, от трёх штук.</span><input type="file" id="fl" accept="image/*,video/*" multiple></label>
    <div class="grid">${media.map((m, i) => `<div class="th" data-i="${i}"><b>${i + 1}</b>${m.type === 'video' ? `<em>${Math.round(m.duration)} с</em>` : ''}<div><button data-act="mv" data-v="${i},-1" aria-label="Поставить раньше" ${i ? '' : 'disabled'}>←</button><button data-act="rm" data-v="${i}" aria-label="Убрать">✕</button><button data-act="mv" data-v="${i},1" aria-label="Поставить позже" ${i < media.length - 1 ? '' : 'disabled'}>→</button></div></div>`).join('')}</div>
    <div class="note">${media.length ? 'Порядок здесь такой же, как в ролике. Поменять его можно стрелками.' : 'Файлы остаются на твоём устройстве и никуда не отправляются. Если закрыть приложение, их нужно будет выбрать снова, а текст сохранится.'}</div>`;
    app.querySelectorAll('.th').forEach((e, i) => { const s = media[i].img || media[i].poster, c = document.createElement('canvas'); c.width = 240; c.height = 373; const k = Math.max(240 / s.width, 373 / s.height); c.getContext('2d').drawImage(s, (240 - s.width * k) / 2, (373 - s.height * k) / 2, s.width * k, s.height * k); e.prepend(c); });
    $('#fl').onchange = async e => {
      const fs = [...e.target.files]; if (!fs.length) return; let bad = [];
      foot(`<button class="btn" disabled>Открываю файлы…</button>`);
      for (const [i, f] of fs.entries()) { if (fs.length > 1 && screen === 'media') foot(`<button class="btn" disabled>Открываю файл ${i + 1} из ${fs.length}…</button>`); const m = await addFile(f); m ? media.push(m) : bad.push(f.name); }
      touch(); if (screen !== 'media') return; V.media();
      if (bad.length) app.insertAdjacentHTML('beforeend', `<div class="note warn">Не открылось: ${esc(bad.join(', '))}. На айфоне помогает так: Настройки → Камера → Форматы → Наиболее совместимые, и снять заново. Или возьми файл в формате MP4 или JPG.</div>`);
    };
    foot(`<button class="btn" data-act="go" data-v="edit">${media.length ? 'Дальше: монтаж' : 'Продолжить без фото и видео'}</button>`);
  },
  edit() {
    app.innerHTML = `<div class="stage"><canvas id="cv" width="${W}" height="${H}"></canvas><button class="pl" data-act="play" aria-label="Смотреть"><i>▶</i></button></div>
    <div class="seek"><span id="now">0:00</span><input type="range" id="sk" min="0" max="1000" value="0" aria-label="Перемотка"><span id="all"></span></div>
    <div class="tabs">${[['text', 'Текст'], ['sound', 'Звук'], ['look', 'Вид']].map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${n}</button>`).join('')}</div><div id="opt">${opts()}</div>`;
    mount(); foot(`<button class="btn" data-act="render">Собрать готовое видео</button>`);
  },
  ok() {
    app.innerHTML = `<div class="stage"><video id="rv" src="${result.url}#t=0.1" controls playsinline></video></div>
    <p class="mut" style="text-align:center;margin-top:10px">${Math.round(result.sec)} сек · ${(result.blob.size / 1048576).toFixed(1)} МБ · ${result.mp4 ? 'MP4' : 'WebM'}</p>
    ${result.mp4 ? '' : '<div class="note warn">Этот браузер умеет записывать только WebM, а Instagram его не принимает. Открой Мастерконт в Safari или в свежем Chrome, там получится MP4.</div>'}
    <div id="fix" hidden><h2>Что доработать?</h2><div class="chips"><button class="chip" data-act="go" data-v="text">Текст</button><button class="chip" data-act="go" data-v="media">Фото и видео</button><button class="chip" data-act="fix" data-v="sound">Звук</button><button class="chip" data-act="fix" data-v="look">Вид и длину</button></div></div>`;
    foot(`<button class="btn alt" data-act="showfix">На доработку</button><button class="btn" data-act="go" data-v="publish">Утверждаю</button>`);
  },
  publish() {
    if (!S.caps) makeCaps();
    const C = [['ig', 'Instagram', 2200], ['tt', 'TikTok', 2200], ['tg', 'Telegram', 1024]], can = result && navigator.canShare?.({ files: [result.file] });
    app.innerHTML = `<h2>Готовый ролик</h2><div id="tgpub">${pubBox()}</div>${can ? `<button class="btn ${INIT() ? 'alt ' : ''}wide" data-act="share">Отправить в соцсеть</button><p class="mut" style="margin-top:8px">Откроется меню телефона: выбери Instagram, TikTok или Telegram. Подпись скопируй ниже.</p>` : ''}
    ${INIT() ? `<button class="btn alt wide" data-act="tome">Прислать ролик мне в чат</button><p class="mut" style="margin-top:8px">Внутри Telegram кнопка «Сохранить» не работает. Ролик придёт в чат с ботом, оттуда его можно сохранить.</p><div id="mebox"></div>` : '<button class="btn alt wide" data-act="dl">Сохранить видео</button>'}
    <h2>Подписи к публикации</h2>${C.map(([k, n, m]) => `<div class="cap"><div class="h"><b>${n}</b><span id="c${k}"></span></div><textarea data-cap="${k}" data-max="${m}" aria-label="Подпись для ${n}">${esc(S.caps[k])}</textarea><button class="btn alt wide" data-act="copy" data-v="${k}">Скопировать подпись</button></div>`).join('')}
    <div class="note">Публикацию в Instagram и TikTok подключим следующим шагом. Пока ролик для них можно сохранить или отправить через меню телефона.</div>`;
    app.querySelectorAll('[data-cap]').forEach(count); if (INIT() && chan === undefined) checkChan();
    foot(`<button class="btn alt" data-act="go" data-v="carousel">Сделать карусель</button><button class="btn" data-act="go" data-v="home">Готово</button>`);
  },
  carousel() {
    const sc = S.scenes.filter(s => s.text.trim());
    app.innerHTML = `<p>${sc.length} ${plural(sc.length, 'слайд', 'слайда', 'слайдов')} по тексту черновика. Листай вбок.</p><div class="slides">${sc.map(() => `<canvas width="1080" height="1350"></canvas>`).join('')}</div>
    <h2>Вид текста</h2>${sel(STYLES, S.style, 'style')}<h2>Цвет бренда</h2>${colors()}<button class="btn alt wide" data-act="go" data-v="text">Изменить текст</button>${media.length ? '' : '<button class="btn alt wide" data-act="go" data-v="media">Добавить фото на слайды</button>'}${INIT() ? '<p class="mut" style="margin-top:12px">В канал карусель уйдёт альбомом. Подпись возьмётся из поля Telegram на шаге «Публикация».</p>' : ''}<div id="mebox"></div>`;
    app.querySelectorAll('.slides canvas').forEach((c, i) => drawSlide(c.getContext('2d'), sc[i], i, sc.length, S, sc[i].role === 'cta' || !media.length ? null : media[i % media.length]));
    if (INIT()) { carFoot(); if (chan === undefined) checkChan(); } else foot(`<button class="btn" data-act="slides">Сохранить слайды</button>`);
  },
};
const STYLES = [['big', 'Крупно'], ['card', 'Плашка'], ['sub', 'Субтитры']];
const COLORS = ['#C8E6D0', '#C0392B', '#D9D3F0', '#BFD9F2', '#1F2A44', '#F3D3DC'];
const colors = () => `<div class="chips">${COLORS.map(c => `<button class="sw ${c === S.color ? 'on' : ''}" style="background:${c}" data-act="color" data-v="${c}" aria-label="Цвет ${c}"></button>`).join('')}<label class="sw own ${COLORS.includes(S.color) ? '' : 'on'}" title="Свой цвет"><input type="color" data-color value="${S.color}" aria-label="Свой цвет"></label></div>`;
const hookBox = () => { const h = hooks(); return h.length ? `<label class="f">Первая фраза</label>${h.map(x => `<button class="pick ${x === S.hook ? 'on' : ''}" data-act="hook" data-v="${esc(x)}">${esc(x.replaceAll('*', ''))}</button>`).join('')}${says('in-ownHook', 'своя первая фраза', `<input type="text" data-in="ownHook" placeholder="Или напиши свою" value="${esc(S.ownHook || '')}" maxlength="90" aria-label="Своя первая фраза">`)}` : ''; };
const chips = i => words(S.scenes[i].text).map((w, k) => `<button class="w ${S.scenes[i].hl.includes(k) ? 'on' : ''}" data-act="hl" data-v="${i},${k}" aria-pressed="${S.scenes[i].hl.includes(k)}">${esc(w)}</button>`).join('');
function lenNote() {
  const tl = buildTimeline(S, media), n = Math.round(tl.need), e = $('#len'); if (!e) return;
  e.innerHTML = tl.need > 42 ? `<div class="note warn">Текста много: чтобы его прочитать, нужно около ${n} секунд. Сократи фразы или убери экран, тогда ролик уложится в 40 секунд.</div>` : tl.need < 20 ? `<div class="note">Текста хватает примерно на ${n} ${plural(n, 'секунду', 'секунды', 'секунд')}. Для ролика на 30–40 секунд добавь ещё один или два экрана, иначе фразы будут висеть слишком долго.</div>` : `<div class="note">Чтобы прочитать этот текст, нужно около ${n} ${plural(n, 'секунды', 'секунд', 'секунд')}. Длину ролика выберешь на монтаже.</div>`;
}
function opts() {
  if (tab === 'text') return `<h2>Вид текста</h2>${sel(STYLES, S.style, 'style')}<h2>Где стоит текст</h2>${sel([['top', 'Сверху'], ['mid', 'По центру'], ['low', 'Ниже']], S.pos, 'pos')}<button class="btn alt wide" style="margin-top:20px" data-act="go" data-v="text">Изменить слова и выделение</button>`;
  if (tab === 'sound') return `<h2>Звук в начале</h2><p class="mut">Он звучит вместе с первой фразой. Нажми, чтобы послушать.</p>${sel(FX_LIST, S.fx, 'fx')}<h2>Звук при смене экрана</h2>${sel(CUT_LIST, S.cut, 'cut')}<h2>Музыка</h2>${sel(MUSIC_LIST, S.music, 'music')}
    ${S.music === 'own' ? `<label class="drop" style="margin-top:12px;padding:16px">${own ? esc(ownName) : 'Выбрать файл с музыкой'}<span>${own ? 'Нажми, чтобы заменить' : 'Пока файл не выбран, ролик будет без музыки. Бери музыку, на которую у тебя есть права.'}</span><input type="file" id="mu" accept="audio/*"></label>` : ''}
    ${S.music !== 'none' ? `<label class="f" for="vl">Громкость музыки</label><input type="range" id="vl" min="0" max="100" value="${Math.round(S.vol * 100)}">` : ''}
    ${media.some(m => m.type === 'video') ? `<label class="tg"><span>Оставить звук из моих видео</span><input type="checkbox" id="kp" ${S.keep ? 'checked' : ''}></label>` : ''}`;
  return `<h2>Длина ролика</h2>${sel([[30, '30 секунд'], [35, '35 секунд'], [40, '40 секунд']], S.target, 'target')}<h2>Смена кадров</h2>${sel([['zoom', 'Приближение'], ['slide', 'Сдвиг'], ['flash', 'Вспышка'], ['none', 'Без эффекта']], S.trans, 'trans')}<h2>Цвет бренда</h2>${colors()}`;
}
const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function mount() {
  player?.stop(); const old = player; player = new Player($('#cv')); if (old) { player.ac = old.ac; player.vids = old.vids; player.t = old.t; }
  player.onTime = (t, all) => { const s = $('#sk'); if (!s) return; s.value = t / all * 1000; $('#now').textContent = mmss(t); $('#all').textContent = mmss(all); };
  player.onState = on => $('.pl')?.classList.toggle('on', on);
  $('#sk').oninput = e => { player.stop(); player.seek(e.target.value / 1000 * player.tl.total); };
  bindOpt(); feed();
}
function feed() { player.set(buildTimeline(S, media), { ...S }, { hook: S.fx, cut: S.cut, music: S.music === 'own' && !own ? 'none' : S.music, own, vol: S.vol, keep: S.keep && media.some(m => m.type === 'video') }); }
function bindOpt() {
  const v = $('#vl'), k = $('#kp'), m = $('#mu');
  if (v) v.onchange = () => { S.vol = v.value / 100; touch(); feed(); };
  if (k) k.onchange = () => { S.keep = k.checked; touch(); feed(); };
  if (m) m.onchange = async () => { const f = m.files[0]; if (!f) return; try { own = await player.audio().decodeAudioData(await f.arrayBuffer()); ownName = f.name; touch(); reopt(); feed(); } catch { toast('Этот файл не открылся. Попробуй MP3 или M4A.'); } };
}
const reopt = () => { $('#opt').innerHTML = opts(); bindOpt(); };
const foot = h => { bar.innerHTML = h; };
function go(s) {
  if (busy) return;
  if (['ok', 'publish'].includes(s) && !result) s = 'edit';
  earNo(); player?.stop(); screen = s; foot(''); V[s](); window.scrollTo(0, 0);
  const i = FLOW.indexOf(s); $('#ttl').textContent = TITLES[s]; $('#stp').textContent = i >= 0 ? `Шаг ${i + 1} из ${FLOW.length}` : ''; $('#back').hidden = s === 'home';
}
$('#back').onclick = () => { if (screen === 'ideas') return go('idea'); const i = FLOW.indexOf(screen); go(i > 0 ? FLOW[i - 1] : 'home'); };
function count(t) { const e = $('#c' + t.dataset.cap), n = t.value.length, m = +t.dataset.max; e.textContent = n > m ? `Лишних знаков: ${n - m}` : `${n} из ${m}`; e.className = n > m ? 'bad' : ''; }

// Safari и Telegram на айфоне и маке (движок WebKit) не слушают настройку сжатия: ролик 35 с в 1080×1920 весит около 67 МБ,
// а Telegram принимает от бота до 50 МБ. Поэтому внутри Telegram на WebKit пишем в 720×1280. Chrome сжатие слушает.
const UA = navigator.userAgent, WEBKIT = /AppleWebKit/.test(UA) && !/Chrome\/|Edg\/|Firefox\//.test(UA);
const baseScale = () => (INIT() && WEBKIT ? 2 / 3 : 1);
async function render(v) {
  if (busy) return;
  const scale = +v > 0 && +v <= 1 ? +v : baseScale();
  if (!Player.mime()) return toast('Этот браузер не умеет записывать видео. Открой в Safari или Chrome.');
  busy = true; player.stop(); $('.tabs').hidden = true; $('.seek').hidden = true; $('.pl').hidden = true;
  $('#opt').innerHTML = `<div class="prog"><i></i></div><p id="pt">Собираю ролик…</p><p class="mut">Не закрывай и не сворачивай экран: сборка идёт столько же, сколько длится ролик.</p>`;
  foot(`<button class="btn alt" data-act="cancel">Остановить</button>`);
  player.onTime = (t, all) => { const b = $('.prog i'); if (b) { b.style.width = t / all * 100 + '%'; $('#pt').textContent = `Собираю ролик: осталось ${Math.max(0, Math.ceil(all - t))} с`; } };
  let err; try {
    const sec = player.tl.total, r = await player.record({ scale }), ext = r.mp4 ? 'mp4' : 'webm';
    if (result?.url) URL.revokeObjectURL(result.url);
    result = { ...r, sec, url: URL.createObjectURL(r.blob), file: new File([r.blob], `masterkont-reels.${ext}`, { type: r.blob.type }) };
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
let chan; // undefined: ещё не спрашивали; null: канал не подключён; {title}: подключён
const MB = 1048576, POST_ERR = {
  auth: 'Telegram не подтвердил, что это ты. Закрой Мастерконт и открой его снова из бота.',
  channel: 'Канал не подключён. Сделай бота администратором канала с правом публиковать сообщения.',
  rights: 'У бота нет права публиковать в этом канале. Проверь, что он администратор с правом публиковать сообщения.',
  big: 'Ролик слишком большой для Telegram: нужно до 50 МБ.', caption: 'Подпись для Telegram длиннее 1024 знаков. Сократи её.',
  timeout: 'Telegram долго не отвечал. Загляни в канал: если ролика там нет, нажми «Опубликовать» ещё раз.',
  upload: 'Ролик не загрузился. Проверь интернет и попробуй ещё раз.', net: 'Нет связи с сервером. Проверь интернет и попробуй ещё раз.',
};
function pubBox(err) {
  if (!INIT()) return `<div class="note">Публикация в канал работает, когда Мастерконт открыт из бота в Telegram.</div>`;
  if (result?.posted) return `<div class="note">Ролик вышел в канале «${esc(result.posted.title)}».</div><button class="btn alt wide" data-act="openpost">Открыть пост</button>`;
  if (chan === undefined) return `<p class="mut">Проверяю, подключён ли канал…</p>`;
  if (!chan) return `<div class="note">Канал ещё не подключён. Сделай бота администратором своего канала с правом публиковать сообщения или перешли боту любой пост из канала. Потом нажми «Проверить снова».</div><button class="btn alt wide" data-act="chan">Проверить снова</button>`;
  const why = !result.mp4 ? 'Telegram принимает ролик только в MP4, а этот браузер записал WebM.' : '';
  if (!why && result.blob.size > 50 * MB) return `${err ? `<p class="note warn">${err}</p>` : ''}${bigNote()}`;
  return `${err ? `<p class="note warn">${err}</p>` : ''}${why ? `<div class="note warn">${why}</div>` : `<button class="btn wide" data-act="post">Опубликовать в канал «${esc(chan.title)}»</button><p class="mut" style="margin-top:8px">Подпись возьмётся из поля Telegram ниже.</p>`}`;
}
const repub = err => { const b = $('#tgpub'); if (b && screen === 'publish') b.innerHTML = pubBox(err); };
async function checkChan() {
  let d; try { d = await mini({ act: 'state' }); } catch { d = { error: 'net' }; }
  chan = d.error ? (d.error === 'net' ? undefined : null) : d.channel; if (screen === 'carousel') carFoot();
  if (d.error === 'net') return repub(POST_ERR.net); repub(d.error === 'auth' ? POST_ERR.auth : '');
}
// Внизу карусели внутри Telegram: «В канал», если канал подключён, и «Мне в чат».
const carFoot = () => foot(chan ? `<button class="btn alt" data-act="slidesme">Мне в чат</button><button class="btn" data-act="slideschan">В канал</button>` : `<button class="btn" data-act="slidesme">Прислать слайды мне в чат</button>`);
async function post() {
  if (busy || !result || !chan) return;
  const cap = (S.caps?.tg || '').trim(); if (cap.length > 1024) return toast(POST_ERR.caption);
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
  const { upload } = await import('./vendor/blob-upload.js?v=2612200902');
  try { return await upload(name, file, { access: 'private', handleUploadUrl: API + '/api/mini', clientPayload: INIT(), multipart: file.size > 10 * MB, contentType: type, onUploadProgress: p => bar?.(p.percentage) }); }
  catch (e) { console.error(e); throw Object.assign(new Error('upload'), { why: /401|auth/i.test(e.message) ? 'auth' : 'upload' }); }
}

/* ---------- ролик и слайды «мне в чат»: внутри Telegram скачивание не работает ---------- */
const ME_ERR = { ...POST_ERR, rights: 'Бот не может написать тебе. Открой чат с ботом, нажми «Начать» и попробуй ещё раз.', timeout: 'Telegram долго не отвечал. Загляни в чат с ботом: если там пусто, попробуй ещё раз.', big: 'Файл слишком большой для Telegram.' };
const meBox = (html) => { const b = $('#mebox'); if (b) b.innerHTML = html; };
const meProg = (what) => meBox(`<div class="prog"><i></i></div><p id="mp">${what}</p><p class="mut">Не закрывай Мастерконт, пока не придёт.</p>`);
const meBar = p => { const i = $('#mebox .prog i'); if (i) i.style.width = p + '%'; };
const meText = () => { if (!S.caps) makeCaps(); const c = (S.caps.ig || '').trim(); return c ? `Подпись к публикации:\n\n${c}` : ''; };
const meDone = what => meBox(`<div class="note">${what} в чате с ботом. Там же подпись отдельным сообщением.</div><button class="btn alt wide" data-act="closeapp">Перейти в чат</button>`);
async function tome() {
  if (busy || !result) return;
  if (!result.mp4) return meBox(`<p class="note warn">Telegram принимает ролик только в MP4, а этот браузер записал WebM.</p>`);
  if (result.blob.size > 50 * MB) return meBox(bigNote());
  busy = true; meProg('Загружаю ролик…'); let err = '';
  try {
    const up = await upTo('clips/reels.mp4', result.file, 'video/mp4', meBar);
    $('#mp') && ($('#mp').textContent = 'Отправляю в чат…');
    const d = await mini({ act: 'publish', to: 'me', pathname: up.pathname, sec: result.sec, text: meText() });
    if (d.error) throw Object.assign(new Error(d.error), { why: d.error });
  } catch (e) { err = ME_ERR[e.why] || 'Не получилось отправить. Попробуй ещё раз.'; }
  busy = false; if (err) return meBox(`<p class="note warn">${err}</p>`); meDone('Ролик'); toast('Ролик в чате с ботом');
}
// Слайды карусели (до 10, столько берёт альбом Telegram) уходят в хранилище, возвращаются их пути.
async function upSlides() {
  const cs = [...app.querySelectorAll('.slides canvas')].slice(0, 10), paths = [];
  const fs = await Promise.all(cs.map(c => new Promise(r => c.toBlob(r, 'image/jpeg', 0.92))));
  for (const [i, f] of fs.entries()) {
    $('#mp') && ($('#mp').textContent = `Загружаю слайд ${i + 1} из ${fs.length}…`);
    paths.push((await upTo(`clips/slide-${i + 1}.jpg`, f, 'image/jpeg', p => meBar(((i + p / 100) / fs.length) * 100))).pathname);
  }
  return paths;
}
let lastLink = '';
async function sendSlides(toChan) {
  if (busy || !app.querySelector('.slides canvas')) return;
  if (!S.caps) makeCaps(); const cap = (S.caps.tg || '').trim();
  if (toChan && cap.length > 1024) return toast(POST_ERR.caption);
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

/* ---------- идеи ---------- */
async function useIdea(x, ask = true) {
  if (ask && S.body.trim() && S.body.trim() !== x.body && !(await sure('Заменить текст, который уже записан?'))) return;
  Object.assign(S, { topic: x.topic, format: x.format, body: x.body, cta: x.cta, ownHook: x.hook, hook: x.hook, sources: x.sources || [], check: x.check || [] }); save(); go('idea');
  toast(x.body.includes('…') ? 'Готово. Вместо многоточий впиши своё.' : x.check?.length ? 'Готово. Под текстом список того, что надо проверить.' : 'Готово. Поменяй текст под себя.');
}
const AI_ERR = { limit: 'Сейчас слишком много запросов. Попробуй чуть позже.', setup: 'ИИ-помощник ещё настраивается. Пока возьми готовую идею.', short: 'Мало текста. Вставь 3–5 постов целиком или ответь хотя бы на 3 вопроса.' };
const auth = () => ({ 'x-mk-code': encodeURIComponent(S.code), ...(INIT() ? { 'x-mk-init': INIT() } : {}) });
let asking = false;
async function ask(body, wait, url = AI) {
  if (asking) return null; asking = true; const box = $('#aiBox'); if (wait) box.innerHTML = `<p class="note" role="status">${wait} Обычно это занимает меньше минуты.</p>`;
  let d; try { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...auth() }, body: JSON.stringify(body) }); d = await r.json(); } catch { d = { error: 'net' }; }
  asking = false; if (!$('#aiBox')) return null; box.innerHTML = ''; if (!d.error) return url === AI ? d.ideas : d;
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

/* ---------- диктовка ---------- */
let ear = null;
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
const STT_ERR = { setup: 'Распознавание голоса ещё настраивается.', limit: 'Сейчас слишком много записей. Попробуй через минуту.', silent: 'Не расслышал речь. Попробуй ещё раз, чуть ближе к микрофону.', big: 'Запись слишком длинная. Раздели мысль на части покороче.', code: 'Распознавание работает, когда Мастерконт открыт из бота.' };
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
  const idea = v === 'idea', [k, n] = v.split('-'), field = () => app.querySelector(idea ? '[data-in="body"]' : `[data-${k}="${n}"]`), many = idea || n === 'body', named = idea && !S.topic.trim();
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
    ear = Object.assign(me, r, { end() { clearTimeout(slow); }, failed(why) { set('Не получилось распознать', STT_ERR[why] || 'Проверь интернет и нажми «Отправить ещё раз».', false); $('#vr').hidden = ['silent', 'big', 'code', 'setup'].includes(why); $('#vk').hidden = why !== 'setup'; $('#vo').disabled = true; } });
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
  async start(v) { if (['new', 'voice', 'ideas'].includes(v) && (S.scenes.length || S.topic.trim() || S.body.trim())) { if (!(await sure('Начать новый ролик? Текст черновика удалится, твой стиль останется.'))) return; Object.assign(S, { topic: '', body: '', cta: '', hook: '', ownHook: '', scenes: [], caps: null, sources: [], check: [] }); media.forEach(m => m.url && URL.revokeObjectURL(m.url)); media = []; touch(); } go(v === 'ideas' ? v : 'idea'); if (v === 'voice') dict('idea'); },
  niche(v) { S.niche = v; save(); const y = scrollY; V.ideas(); scrollTo(0, y); },
  take(v) { const [k, i] = v.split('-'); useIdea((k === 'ai' ? S.ai : IDEAS[k])[i]); },
  async invent() { if (!S.blog.trim()) return toast('Напиши, о чём твой блог'); const r = await ask({ mode: 'ideas', niche: S.blog, seen: S.ai.map(x => x.topic) }, 'Придумываю идеи…'); if (r) { S.ai = r; save(); if (screen === 'ideas') V.ideas(); } },
  async write() { if (!S.topic.trim()) return toast('Сначала напиши тему'); const r = await ask({ mode: 'text', topic: S.topic, said: S.body, format: S.format, niche: S.blog }, 'Пишу текст для слайдов…'); if (r && screen === 'idea') useIdea({ ...r[0], topic: S.topic, format: S.format }); },
  code() { const c = $('#cd').value.trim(); if (!c) return; S.code = c; save(); A[screen === 'ideas' ? 'invent' : screen === 'tone' ? T.retry : 'write'](); },
  openurl(v) { try { TG().openLink(v); } catch { open(v, '_blank'); } },
  ...TONE,
  dict, earOk: () => earOk(), earAgain, earNo, earMore() { $('#vm').hidden = true; ear.more(); }, earKeys() { const f = ear.field; earNo(); f()?.focus(); },
  format(v) { S.format = v; save(); V.idea(); }, hook(v) { S.hook = v; S.ownHook = ''; save(); $('#hooks').innerHTML = hookBox(); },
  build() {
    if (!S.topic.trim()) return toast('Напиши, о чём ролик'); if (!bodyLines().length) return toast('Добавь хотя бы одну строку: о чём расскажем');
    if (S.ownHook?.trim()) S.hook = S.ownHook.trim(); else if (!hooks().includes(S.hook)) S.hook = hooks()[0];
    makeScenes(); go('text'); if (S.scenes.some(s => s.text.includes('…'))) toast('В тексте остались многоточия. Впиши вместо них своё.'); else if (S.check?.length) toast('Не забудь проверить факты из списка на экране «Тема».');
  },
  hl(v) { const [i, k] = v.split(',').map(Number), h = S.scenes[i].hl; S.scenes[i].hl = h.includes(k) ? h.filter(x => x !== k) : [...h, k]; touch(); $('#ws' + i).innerHTML = chips(i); },
  del(v) { S.scenes.splice(+v, 1); S.caps = null; touch(); V.text(); },
  add() { const c = S.scenes.findIndex(s => s.role === 'cta'), s = { role: 'body', text: '', hl: [] }; c < 0 ? S.scenes.push(s) : S.scenes.splice(c, 0, s); touch(); V.text(); app.querySelector(`[data-sc="${S.scenes.indexOf(s)}"]`).focus(); },
  mv(v) { const [i, d] = v.split(',').map(Number);[media[i], media[i + d]] = [media[i + d], media[i]]; touch(); V.media(); },
  rm(v) { const [m] = media.splice(+v, 1); if (m.url) URL.revokeObjectURL(m.url); touch(); V.media(); },
  tab(v) { tab = v; app.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); reopt(); },
  color(v) { S.color = v; touch(); restyle(); },
  async fx(v) { S.fx = v; touch(); reopt(); feed(); hear(v); }, async cut(v) { S.cut = v; touch(); reopt(); feed(); hear(v); },
  render, cancel: () => player.stop(), showfix() { $('#fix').hidden = false; $('#fix').scrollIntoView({ behavior: 'smooth' }); }, fix(v) { tab = v; go('edit'); },
  async share() { try { await navigator.share({ files: [result.file] }); } catch (e) { if (e.name !== 'AbortError') toast('Телефон не дал отправить. Нажми «Сохранить видео».'); } },
  dl: () => dl(result.blob, result.file.name),
  post, tome, lighter, slidesme, slideschan, openlink() { if (lastLink) try { TG().openTelegramLink(lastLink); } catch { open(lastLink, '_blank'); } }, closeapp() { try { TG().close(); } catch {} }, chan() { chan = undefined; repub(); checkChan(); },
  openpost() { const l = result?.posted?.link; if (!l) return; try { TG().openTelegramLink(l); } catch { open(l, '_blank'); } },
  async copy(v) { try { await navigator.clipboard.writeText(S.caps[v]); toast('Подпись скопирована'); } catch { const t = app.querySelector(`[data-cap="${v}"]`); t.focus(); t.select(); toast('Подпись выделена. Теперь скопируй её обычным способом.'); } },
  async slides() {
    const cs = [...app.querySelectorAll('.slides canvas')], fs = await Promise.all(cs.map((c, i) => new Promise(r => c.toBlob(b => r(new File([b], `slide-${i + 1}.png`, { type: 'image/png' })), 'image/png'))));
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: fs })) { try { return await navigator.share({ files: fs }); } catch (e) { if (e.name === 'AbortError') return; } }
    fs.forEach((f, i) => setTimeout(() => dl(f, f.name), i * 350));
  },
};
for (const k of ['style', 'pos', 'music', 'trans', 'target']) A[k] = v => { S[k] = k === 'target' ? +v : v; touch(); restyle(); };
async function hear(id) { const b = await fxBuffer(id); if (!b) return; const ac = player.audio(); ac.resume(); const s = ac.createBufferSource(), g = ac.createGain(); g.gain.value = 0.7; s.buffer = b; s.connect(g); g.connect(ac.destination); s.start(); }
function restyle() { if (screen === 'edit') { const t = player.t; reopt(); feed(); player.seek(t); } else { const y = scrollY, x = $('.slides')?.scrollLeft; V[screen](); scrollTo(0, y); if (x) $('.slides').scrollLeft = x; } }

document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) A[b.dataset.act](b.dataset.v); });
document.addEventListener('change', e => { if (e.target.matches('[data-color]')) A.color(e.target.value); });
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.in) { S[t.dataset.in] = t.value; save(); if (['topic', 'body'].includes(t.dataset.in)) { if (!S.ownHook && !hooks().includes(S.hook)) S.hook = hooks()[0] || ''; $('#hooks').innerHTML = hookBox(); } if (t.dataset.in === 'ownHook') app.querySelectorAll('.pick').forEach(p => p.classList.toggle('on', !t.value && p.dataset.v === S.hook)); if (t.dataset.in === 'handle') touch(); if (t.dataset.in === 'tags') { S.caps = null; save(); } }
  if (t.dataset.sc) { const s = S.scenes[t.dataset.sc], was = words(s.text), marked = s.hl.map(i => was[i]); s.text = t.value; const now = words(s.text); s.hl = now.length === was.length ? s.hl : now.map((w, i) => marked.includes(w) ? i : -1).filter(i => i >= 0); S.caps = null; touch(); $('#ws' + t.dataset.sc).innerHTML = chips(t.dataset.sc); lenNote(); }
  if (t.dataset.cap) { S.caps[t.dataset.cap] = t.value; save(); count(t); }
  if (t.dataset.tf) toneEdit()[t.dataset.tf] = t.value;
  if (t.dataset.tq) { S.toneAns[t.dataset.tq] = t.value; save(); }
});
addEventListener('load', async () => {
  const tg = TG(); if (tg?.initData !== undefined) { try { tg.ready(); tg.expand(); tg.disableVerticalSwipes?.(); } catch {} }
  const id = new URLSearchParams(location.search).get('d'); // черновик, который бот прислал кнопкой «Открыть в Мастерконте»
  if (!id || !INIT() || sessionStorage.getItem('mkd') === id) return;
  sessionStorage.setItem('mkd', id); const d = await mini({ act: 'draft', d: id });
  if (d.idea) { Object.assign(S, { scenes: [], caps: null }); touch(); useIdea(d.idea, false); } else toast(d.error === 'auth' ? POST_ERR.auth : 'Черновик из бота не нашёлся. Напиши идею боту ещё раз.');
});
go('home'); loadFonts().then(() => { if (screen === 'edit') player?.draw(); if (screen === 'carousel') V.carousel(); });
window.__mk = { get S() { return S; }, get media() { return media; }, get player() { return player; }, get result() { return result; }, go };
