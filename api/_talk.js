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
