// Рилс из видео с разговором, серверная часть. Звук режет и меряет само приложение (talk.js), сюда приходят
// только куски речи («островки») по порядку. Шаг 1: Gemini дословно расшифровывает каждый кусок, с «э-э» и обрывами.
// Шаг 2: редактор (DeepSeek) по тексту решает, какие куски оставить: убирает заминки, оговорки, повторы и реплики не по теме,
// отдельно отмечает главные смыслы и готовит титры теми же словами. Порядок речи не меняется.
import { chat } from './_ai.js';

export const KINDS = ['speech', 'filler', 'noise'];
const STT = `Перед тобой короткие отрезки одной разговорной записи на русском языке, по порядку. Перед каждым отрезком его номер в квадратных скобках.
Для каждого отрезка запиши дословно всё, что слышно: и заминки (э, э-э, эм, м-м, ну), и оборванные слова (пиши как слышно, с дефисом: «расска-»), и повторы. Ничего не исправляй, не сокращай и не додумывай. Расставь знаки препинания.
Отрезки нарезаны по паузам, поэтому слово на краю отрезка может быть обрезано: пиши только то, что слышно в этом отрезке.
Поле kind: "speech", если есть хоть одно настоящее слово; "filler", если только заминка без слов (э, м, ну, вот, так); "noise", если речи нет (шум, вдох, смех).
Если речи нет, text пустой. Верни ответ для каждого номера.`;

function wav(pcm, sr) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

// pcm: 16-битный моно звук всех кусков подряд; parts: [[смещение в отсчётах, длина в отсчётах], ...]
export async function transcribe(pcm, sr, parts) {
  const { GEMINI_KEY, TALK_STT_MODEL, STT_MODEL = 'gemini-3.5-flash-lite', STT_URL = 'https://generativelanguage.googleapis.com/v1beta/models' } = process.env;
  if (!GEMINI_KEY) throw Object.assign(new Error('setup'), { code: 'setup' });
  const content = [{ text: STT }];
  parts.forEach(([o, n], i) => { content.push({ text: `[${i}]` }, { inline_data: { mime_type: 'audio/wav', data: wav(pcm.subarray(o * 2, (o + n) * 2), sr).toString('base64') } }); });
  const schema = { type: 'OBJECT', properties: { segs: { type: 'ARRAY', items: { type: 'OBJECT', properties: { i: { type: 'INTEGER' }, text: { type: 'STRING' }, kind: { type: 'STRING', enum: KINDS } }, required: ['i', 'text', 'kind'] } } }, required: ['segs'] };
  const r = await fetch(`${STT_URL}/${TALK_STT_MODEL || STT_MODEL}:generateContent`, {
    method: 'POST', signal: AbortSignal.timeout(50000), headers: { 'content-type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
    body: JSON.stringify({ contents: [{ parts: content }], generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: schema } }),
  });
  if (!r.ok) { const t = await r.text().catch(() => ''); throw Object.assign(new Error(`gemini ${r.status} ${t.slice(0, 200)}`), { code: r.status === 429 ? 'limit' : 'stt' }); }
  const d = await r.json(), raw = (d.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  let segs = []; try { segs = JSON.parse(raw).segs || []; } catch { throw Object.assign(new Error('gemini json'), { code: 'stt' }); }
  // кусок, который Gemini пропустил, не выкидываем молча: редактор увидит «(не расслышано)» и по правилу «сомневаешься, оставь» решит сам
  const out = parts.map((_, i) => ({ i, text: '(не расслышано)', kind: 'speech' }));
  if (segs.filter(s => Number.isInteger(s?.i) && s.i < parts.length).length < parts.length * 0.8) throw Object.assign(new Error('gemini missed'), { code: 'stt' });
  for (const s of segs) if (Number.isInteger(s?.i) && out[s.i]) out[s.i] = { i: s.i, text: String(s.text || '').replace(/\s+/g, ' ').trim().slice(0, 400), kind: KINDS.includes(s.kind) ? s.kind : 'speech' };
  return out;
}

// Заминки, которые в титрах не пишем. «Ну», «вот», «так» убираем только как отдельные слова с запятой или в начале.
const FILL = /(^|[\s,.!?…])(э+(-э+)*|эм+|м+(-м+)*|а+-а+)(?=[\s,.!?…]|$)/giu;
export const capText = s => String(s || '').replace(FILL, '$1').replace(/^\s*(ну|вот|так|значит)\s*,\s*/i, '').replace(/\s+([,.!?…])/g, '$1').replace(/([,.!?…])\1+/g, '$1').replace(/^[\s,.…]+/, '').replace(/\s{2,}/g, ' ').trim();
const fillerOnly = s => !capText(s).replace(/[\s,.!?…-]/g, '');

const EDIT = `Ты монтажёр коротких вертикальных роликов. Человек снял себя на телефон и говорил как есть: с паузами, заминками, оговорками и повторами. Запись уже нарезана на отрезки по паузам, у каждого номер, длительность и дословный текст. Резать можно только между отрезками, внутри нельзя.
Реши, какие отрезки оставить, чтобы получилась гладкая связная речь тем же голосом и теми же словами.
Правила:
1. Порядок не меняй.
2. Заминки («э», «м», «ну», «вот» без смысла) убери.
3. Повтор: если человек начал фразу, остановился и сказал её заново, оставь последний полный вариант, а ранние попытки убери целиком, даже если они почти совпадают.
4. Оговорки и поправки убери: оборванные слова, «нет, подождите», «точнее», «то есть», если после них идёт исправленный вариант.
5. Реплики не по теме убери: «секунду», «машина едет», «так, начинаем», «ой», смех, обращения к тем, кто рядом.
6. Не убирай отрезок, если без него фраза станет неполной или изменится смысл. Сомневаешься, оставь. Если отрезок начинается или кончается заминкой, а в середине есть смысл, оставь его.
7. keep: номера всех оставленных отрезков (чистая версия, всё по теме).
8. main: главные смыслы, часть keep, для ролика ${'{MAIN}'}. Обязательно: первая фраза, которая цепляет или ставит вопрос; причина или суть; вывод или совет; призыв, если он есть. Убирай второстепенные примеры, отступления и то, что сказано дважды разными словами. Каждая оставленная фраза должна быть законченной. Если keep и так короче, main совпадает с keep.
9. cut: для каждого убранного отрезка причина одним словом: "заминка", "повтор", "оговорка", "не по теме", "шум".
10. cap: для каждого отрезка из keep текст титров: те же слова и в том же порядке, что сказаны, без заминок «э» и «м», с правильной пунктуацией. Не перефразируй и не добавляй слов. Оборванное на краю слово не пиши.
11. hook: заголовок на первые секунды ролика, 2–6 слов, взятых из сказанного. Если подходящих слов нет, пустая строка.
Ответь JSON: {"keep":[номера],"main":[номера],"cut":[{"i":номер,"why":"причина"}],"cap":[{"i":номер,"t":"текст"}],"hook":"…","topic":"тема одной строкой"}`;

// segs: [{i, text, kind, d (длительность, с)}]; main: сколько секунд хотим в «главном»
export async function edit(segs, { main = 45 } = {}) {
  const lines = segs.map(s => `[${s.i}] ${s.d.toFixed(1)} с: ${s.kind === 'noise' ? '(без речи)' : s.text || '(пусто)'}`).join('\n');
  const total = segs.filter(s => s.kind === 'speech').reduce((a, s) => a + s.d, 0);
  const fallback = () => {
    const keep = segs.filter(s => s.kind === 'speech' && !fillerOnly(s.text)).map(s => s.i);
    return { keep, main: keep, cut: segs.filter(s => !keep.includes(s.i)).map(s => ({ i: s.i, why: s.kind === 'noise' ? 'шум' : 'заминка' })), cap: Object.fromEntries(keep.map(i => [i, capText(segs[i].text)])), hook: '', topic: '', by: 'rules' };
  };
  if (!process.env.AI_KEY) return fallback();
  let x;
  try {
    const sys = EDIT.replace('{MAIN}', `примерно на ${main} секунд (сейчас речи ${Math.round(total)} с)`);
    x = JSON.parse(await chat([{ role: 'system', content: sys }, { role: 'user', content: `<отрезки>\n${lines}\n</отрезки>` }], { temperature: 0.2, max: 4000, timeout: 45000 }));
  } catch (e) { console.error('talk edit', e.message); return fallback(); }
  const ok = new Set(segs.map(s => s.i)), ids = a => [...new Set((Array.isArray(a) ? a : []).map(Number).filter(i => ok.has(i)))].sort((a, b) => a - b);
  // страховка: шум и чистые заминки не оставляем, даже если редактор ошибся
  const keep = ids(x.keep).filter(i => segs[i].kind === 'speech' && !fillerOnly(segs[i].text));
  if (!keep.length) return fallback();
  let mainIds = ids(x.main).filter(i => keep.includes(i)); if (!mainIds.length) mainIds = keep;
  const cap = {}; for (const c of Array.isArray(x.cap) ? x.cap : []) if (keep.includes(Number(c?.i))) cap[Number(c.i)] = capText(c.t).slice(0, 300);
  for (const i of keep) if (!cap[i]) cap[i] = capText(segs[i].text);
  const why = {}; for (const c of Array.isArray(x.cut) ? x.cut : []) if (ok.has(Number(c?.i))) why[Number(c.i)] = String(c.why || '').slice(0, 20);
  const cut = segs.filter(s => !keep.includes(s.i)).map(s => ({ i: s.i, why: why[s.i] || (s.kind === 'noise' ? 'шум' : fillerOnly(s.text) ? 'заминка' : 'лишнее') }));
  return { keep, main: mainIds, cut, cap, hook: String(x.hook || '').replace(/[«»"]/g, '').slice(0, 60), topic: String(x.topic || '').slice(0, 120), by: 'ai' };
}

// Перебивки: на фразах, где названо что-то видимое (еда, предмет, действие), на 1–1,5 секунды вместо лица идёт видео
// по теме, голос продолжается. Редактор выбирает фразы и пишет запрос для фотобанка, видео ищем в бесплатном фотобанке (Pixabay, запасной Pexels).
const BROLL = `Ты монтажёр коротких вертикальных роликов. Автор говорит в камеру. Подбери перебивки: моменты, где на 1–1,5 секунды вместо лица показываем видео по теме, а голос продолжается.
Тебе даны оставленные фразы по порядку: номер, длительность, текст.
Правила:
1. Перебивка ставится на фразу, где названо то, что можно показать: еда, продукт, предмет, действие, место, состояние человека (устал, не может уснуть). На общие фразы («это важно», «давайте разберём») перебивку не ставь.
2. Не ставь на первую и на последнюю фразу: в начале и в конце зритель видит лицо автора.
3. Примерно одна перебивка на 4–6 секунд речи, всего не больше 6. Две подряд можно, если фразы про разное.
4. q: запрос для поиска стокового видео на английском, 2–4 слова: конкретный предмет или действие крупным планом, например "croissant breaking closeup", "boiled eggs pot", "tired woman desk night". Лучше предмет, чем лицо другого человека.
5. tone: "muted", если автор говорит об этом как о вредном или о проблеме; "bright", если как о полезном или о решении; иначе "plain".
6. ru: что показываем, 1–3 слова по-русски.
Ответь JSON: {"broll":[{"i":номер,"q":"…","tone":"…","ru":"…"}]}`;
const TONES = ['muted', 'bright', 'plain'];

// segs: [{i, text, d}], только оставленные фразы
export async function broll(segs) {
  if (!process.env.AI_KEY || segs.length < 3) return [];
  const lines = segs.map(s => `[${s.i}] ${s.d.toFixed(1)} с: ${s.text}`).join('\n');
  let x; try { x = JSON.parse(await chat([{ role: 'system', content: BROLL }, { role: 'user', content: `<фразы>\n${lines}\n</фразы>` }], { temperature: 0.3, max: 1500, timeout: 30000 })); }
  catch (e) { console.error('talk broll', e.message); return []; }
  const ok = new Set(segs.map(s => s.i)), first = segs[0].i, last = segs[segs.length - 1].i, seen = new Set();
  return (Array.isArray(x.broll) ? x.broll : []).map(b => ({ i: Number(b?.i), q: String(b?.q || '').replace(/[^\p{L}\p{N} -]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60), tone: TONES.includes(b?.tone) ? b.tone : 'plain', ru: String(b?.ru || '').slice(0, 30) }))
    .filter(b => ok.has(b.i) && b.i !== first && b.i !== last && b.q && !seen.has(b.i) && seen.add(b.i)).slice(0, 6);
}

// Фотобанк: Pixabay (ключ PIXABAY_KEY), если его нет, Pexels (PEXELS_KEY). Pexels с 20.12.2026 новые ключи не выдаёт.
// Каждый вариант: {id, kind: video|photo, src, img (превью), w, h, dur, by (автор), page (страница), site}.
// Файл из фотобанка для браузера, если фотобанк не отдаёт его браузеру напрямую. Только адреса фотобанков, до 4 МБ.
const STOCK_HOSTS = ['pixabay.com', 'cdn.pixabay.com', 'images.pexels.com', 'videos.pexels.com'];
export async function stockFile(url) {
  let u; try { u = new URL(String(url || '')); } catch { throw Object.assign(new Error('url'), { code: 'q' }); }
  if (u.protocol !== 'https:' || !STOCK_HOSTS.includes(u.hostname)) throw Object.assign(new Error('host'), { code: 'q' });
  const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0 (Masterkont)' }, signal: AbortSignal.timeout(15000) });
  if (!STOCK_HOSTS.includes(new URL(r.url).hostname)) throw Object.assign(new Error('host'), { code: 'q' }); // переадресация увела с фотобанка
  const type = r.headers.get('content-type') || '', len = +r.headers.get('content-length') || 0;
  if (!r.ok || !/^(image|video)\//.test(type)) throw Object.assign(new Error(`file ${r.status} ${type}`), { code: 'stock' });
  if (len > 4.2e6) throw Object.assign(new Error('file big'), { code: 'big' });
  const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > 4.2e6) throw Object.assign(new Error('file big'), { code: 'big' });
  return { type, buf };
}
export const stockSite = () => process.env.PIXABAY_KEY ? 'Pixabay' : process.env.PEXELS_KEY ? 'Pexels' : '';
export async function stock(q, opt) {
  const site = stockSite(); if (!site) throw Object.assign(new Error('setup'), { code: 'nokey' });
  return site === 'Pixabay' ? pixabay(q, opt) : pexels(q, opt);
}
// Pixabay: сначала вертикальные видео (берём Full HD 1080×1920), потом горизонтальные 4K (режем по центру, файл до 25 МБ),
// если видео мало, вертикальные фото. Pixabay просит хранить ответы сутки и не слать лишних запросов: кэш в памяти.
const PXC = new Map();
// kind: 'video' только видео, 'photo' только фото, иначе видео и, если их мало, фото.
// lite: для выбора в ролик горизонтальное видео берём Full HD, а не 4K: в ролике оно всё равно идёт полосой по ширине.
async function pixabay(q, { page = 1, n = 3, kind = '', lite = false } = {}) {
  const { PIXABAY_KEY, PIXABAY_URL = 'https://pixabay.com' } = process.env;
  const lang = /[а-яё]/i.test(q) ? '&lang=ru' : '', get = async path => {
    const c = PXC.get(path); if (c && Date.now() - c.t < 864e5) return c.d;
    const r = await fetch(`${PIXABAY_URL}${path}&key=${encodeURIComponent(PIXABAY_KEY)}`, { signal: AbortSignal.timeout(9000) });
    if (r.status === 400 && /out of valid range/i.test(await r.clone().text())) return { hits: [] }; // страницы кончились
    if (!r.ok) throw Object.assign(new Error(`pixabay ${r.status}`), { code: r.status === 429 ? 'limit' : 'stock' });
    const d = await r.json(); PXC.set(path, { t: Date.now(), d }); if (PXC.size > 300) PXC.delete(PXC.keys().next().value);
    return d;
  };
  const qq = encodeURIComponent(q), vids = [];
  const v = kind === 'photo' ? {} : await get(`/api/videos/?q=${qq}&per_page=50&page=${page}&safesearch=true${lang}`);
  for (const x of v.hits || []) {
    if ((x.duration || 0) < 3) continue;
    const all = Object.values(x.videos || {}).filter(f => f?.url && f.width > 0 && f.height > 0);
    const tall = all.filter(f => f.height > f.width).sort((a, b) => a.height - b.height);
    let f = tall.find(f => f.height >= 1600 && f.height <= 2560) || tall.filter(f => f.height <= 1600).pop(), rank = 0;
    if (!f) {
      const ok = all.filter(f => f.size > 0 && f.size <= 25e6).sort((a, b) => a.size - b.size); rank = 1;
      f = (lite && ok.find(f => f.height >= 1080 && f.height <= 1440)) || ok.find(f => f.height >= 2160);
    }
    if (!f) continue;
    const img = x.videos?.small?.thumbnail || x.videos?.tiny?.thumbnail || f.thumbnail || '';
    vids.push({ rank, it: { id: `v${x.id}`, kind: 'video', src: f.url, img, w: f.width, h: f.height, dur: x.duration, by: String(x.user || '').slice(0, 60), page: x.pageURL, site: 'Pixabay' } });
  }
  const out = vids.sort((a, b) => a.rank - b.rank).slice(0, n).map(v => v.it);
  if (out.length >= n || kind === 'video') return out;
  const p = await get(`/api/?q=${qq}&image_type=photo&orientation=vertical&per_page=20&page=${page}&safesearch=true${lang}`);
  for (const x of p.hits || []) {
    if (!x.largeImageURL) continue;
    const k = 1280 / Math.max(x.imageWidth || 1, x.imageHeight || 1);
    out.push({ id: `p${x.id}`, kind: 'photo', src: x.largeImageURL, img: x.webformatURL || x.largeImageURL, w: Math.round((x.imageWidth || 720) * Math.min(1, k)), h: Math.round((x.imageHeight || 1280) * Math.min(1, k)), by: String(x.user || '').slice(0, 60), page: x.pageURL, site: 'Pixabay' });
    if (out.length >= n) break;
  }
  return out;
}
// Видео из Pexels: вертикальные, не короче 3 с; файл берём Full HD, если есть (качество важнее), иначе HD.
// Если видео мало, добавляем фото. Ответ: [{id, kind, src, img, w, h, dur, by, page}]
const thumb = u => String(u || '').split('?')[0] + '?auto=compress&cs=tinysrgb&w=240';
async function pexels(q, { page = 1, n = 3, kind = '' } = {}) {
  const { PEXELS_KEY, PEXELS_URL = 'https://api.pexels.com' } = process.env;
  const loc = /[а-яё]/i.test(q) ? '&locale=ru-RU' : '', get = async path => {
    const r = await fetch(`${PEXELS_URL}${path}`, { headers: { Authorization: PEXELS_KEY }, signal: AbortSignal.timeout(9000) });
    if (!r.ok) throw Object.assign(new Error(`pexels ${r.status}`), { code: r.status === 429 ? 'limit' : 'stock' });
    return r.json();
  };
  const qq = encodeURIComponent(q), out = [];
  const v = kind === 'photo' ? {} : await get(`/videos/search?query=${qq}&orientation=portrait&per_page=${Math.max(10, n)}&page=${page}${loc}`);
  for (const x of v.videos || []) {
    const files = (x.video_files || []).filter(f => f.file_type === 'video/mp4' && f.height > f.width && f.link).sort((a, b) => a.height - b.height);
    const f = files.find(f => f.height >= 1600 && f.height <= 2560) || files.filter(f => f.height <= 1600).pop() || files[0];
    if (!f || (x.duration || 0) < 3) continue;
    out.push({ id: `v${x.id}`, kind: 'video', src: f.link, img: thumb(x.image), w: f.width, h: f.height, dur: x.duration, by: String(x.user?.name || '').slice(0, 60), page: x.url, site: 'Pexels' });
    if (out.length >= n) return out;
  }
  if (kind === 'video') return out;
  const p = await get(`/v1/search?query=${qq}&orientation=portrait&per_page=${Math.max(6, n)}&page=${page}${loc}`);
  for (const x of p.photos || []) {
    const base = String(x.src?.original || '').split('?')[0]; if (!base) continue;
    out.push({ id: `p${x.id}`, kind: 'photo', src: `${base}?auto=compress&cs=tinysrgb&fit=crop&w=1080&h=1920`, img: thumb(base), w: 1080, h: 1920, by: String(x.photographer || '').slice(0, 60), page: x.url, site: 'Pexels' });
    if (out.length >= n) break;
  }
  return out;
}
