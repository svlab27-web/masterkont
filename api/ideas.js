// Серверная функция (Vercel): просит ИИ придумать идеи, текст для слайдов, сценарий ролика или пост языковым стилем автора. Ключ живёт только на сервере.
// Переменные окружения: AI_KEY, MK_CODE (код доступа), по желанию AI_URL и AI_MODEL.
import { askAI, loadStyle, MODES, tidyPost, TRY, TEXT_MODELS, chat } from './_ai.js';
import { who, whyNot, owners } from './_tg.js';
import { loadHist, saveHist } from './_hist.js';
const ORIGIN = 'https://svlab27-web.github.io', HOUR = 40, hits = [];

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', ORIGIN); res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'content-type,x-mk-code,x-mk-init'); res.setHeader('Access-Control-Allow-Methods', 'POST');
  const no = (c, error) => res.status(c).json({ error });
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return no(405, 'method');
  const { AI_KEY, MK_CODE } = process.env;
  if (!AI_KEY || !MK_CODE) return no(503, 'setup');
  const uid = who(req); // код доступа или, внутри Telegram, данные запуска из бота владельца
  if (!uid) return no(401, whyNot(req));
  // mode: ideas (4 идеи по теме блога niche), text (слайды), scenario (сценарий по кадрам), post (пост для канала): по теме topic и мыслям said.
  // Без mode, как раньше, это ideas.
  // fmt: оформить готовый текст поста text (жирный, плашки, абзацы), слова автора не меняются.
  const b = req.body && typeof req.body === 'object' ? req.body : {}, mode = b.mode || 'ideas';
  if (mode !== 'fmt' && !MODES.includes(mode)) return no(400, 'mode');
  if (mode === 'fmt' ? !String(b.text ?? '').trim() : mode === 'ideas' ? !String(b.niche ?? '').trim() : !String(b.topic ?? '').trim()) return no(400, 'empty');
  if (mode === 'fmt' && String(b.text).length > 6000) return no(400, 'long');
  const now = Date.now(); while (hits.length && now - hits[0] > 36e5) hits.shift();
  if (hits.length >= HOUR) return no(429, 'limit'); hits.push(now);
  if (mode === 'fmt') {
    try { return res.status(200).json({ text: await tidyPost(b.text) }); }
    catch (e) { if (e.code === 'changed') return no(422, 'changed'); console.error('tidy', e.name, e.message); return no(502, 'ai'); }
  }
  // Проба моделей (только первый владелец, только пост): model deepseek|gemini|gpt пишет пост целиком, в историю он не идёт.
  // given: [{role,content}…] готовое задание, тогда модель пишет только черновик по нему (одно задание для всех моделей).
  const test = b.test === 1 && uid === owners()[0] && mode === 'post';
  if (test && !TEXT_MODELS[b.model]) return no(400, 'model');
  if (test && Array.isArray(b.given)) {
    const given = b.given.filter(m => m && ['system', 'user'].includes(m.role) && typeof m.content === 'string').slice(0, 2), t0 = Date.now();
    if (given.length !== 2) return no(400, 'given');
    try { const draft = await TRY.run({ model: b.model, sub: b.sub }, () => chat(given, { timeout: 55000 })); return res.status(200).json({ draft, model: b.model, sub: b.sub, ms: Date.now() - t0 }); }
    catch (e) { console.error('try draft', b.model, e.message); return no(502, 'ai'); }
  }
  // angle: угол поста (angles.js) или auto. Для поста берём и прошлые посты, чтобы новый их не повторял, и запоминаем новый.
  const store = !!(process.env.BLOB_READ_WRITE_TOKEN || globalThis.__mkBlob);
  const [style, recent] = store ? await Promise.all([loadStyle(uid), mode === 'post' ? loadHist(uid) : []]) : [null, []];
  try {
    const run = () => askAI({ mode, niche: b.niche, topic: b.topic, said: b.said, format: b.format, seen: Array.isArray(b.seen) ? b.seen : [], style, angle: b.angle, recent });
    const probe = test ? { model: b.model, sub: b.sub } : null, t0 = Date.now();
    const ideas = probe ? await TRY.run(probe, run) : await run();
    if (probe) return res.status(200).json({ ideas, model: b.model, prompt: probe.prompt, draft: probe.draft, ms: Date.now() - t0 });
    if (mode === 'post' && store) await saveHist(uid, ideas[0], recent);
    return res.status(200).json({ ideas });
  }
  catch (e) { console.error('ai', e.name, e.message); return no(502, 'ai'); }
}
