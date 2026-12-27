// Серверная функция (Vercel): просит ИИ придумать идеи, текст для слайдов, сценарий ролика или пост языковым стилем автора. Ключ живёт только на сервере.
// Переменные окружения: AI_KEY, MK_CODE (код доступа), по желанию AI_URL и AI_MODEL.
import { askAI, loadStyle, loadWho, MODES, tidyPost, TRY, TEXT_MODELS, chat } from './_ai.js';
import { who, whyNot, owners, writeJSON, remove } from './_tg.js';
import { USER_AI, ownKey, checkKey, seal, aiPath, KEY_RE } from './_claude.js';
import { loadHist, saveHist } from './_hist.js';
import { loadCases } from './_cases.js';
import { PARTS, spreadCore, spreadReels, spreadThreads, cleanCore } from './_spread.js';
const ORIGIN = 'https://svlab27-web.github.io', HOUR = 40, hits = [], keyHits = [];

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
  const store = !!(process.env.BLOB_READ_WRITE_TOKEN || globalThis.__mkBlob);
  // Свой Claude Sonnet для текстов: {act:'ai'} → {own}; {act:'aiconnect', key} → {own:true} или ошибка aitext/aibad/ainet; {act:'aidisconnect'} → {own:false}.
  // Ключ проверяем у Anthropic (список моделей, денег не тратит) и только потом сохраняем зашифрованным; в журнал ключ не пишем.
  if (['ai', 'aiconnect', 'aidisconnect'].includes(b.act)) {
    if (!store || !process.env.BOT_TOKEN) return no(503, 'setup');
    if (b.act === 'ai') return res.status(200).json({ own: !!(await ownKey(uid)) });
    if (b.act === 'aidisconnect') { await remove(aiPath(uid)); console.log('ai disconnect', uid); return res.status(200).json({ own: false }); }
    const key = String(b.key ?? '').trim();
    if (!KEY_RE.test(key)) return no(400, 'aitext');
    const t = Date.now(); while (keyHits.length && t - keyHits[0] > 36e5) keyHits.shift();
    if (keyHits.length >= 20) return no(429, 'limit'); keyHits.push(t);
    const bad = await checkKey(key);
    console.log('ai connect', uid, bad || 'ok');
    if (bad) return no(bad === 'ainet' ? 502 : 400, bad);
    try { await writeJSON(aiPath(uid), { k: seal(key), at: new Date().toISOString() }); }
    catch (e) { console.error('ai connect save', e.message); return no(502, 'save'); }
    return res.status(200).json({ own: true });
  }
  // spread: «Один пост, три соцсети». part core разбирает пост text (и сверяет цифры), reels и threads пишут ролик и посты Threads по разбору core.
  if (mode === 'spread') {
    const text = String(b.text ?? '').replace(/\r/g, '').trim().slice(0, 4500), part = b.part;
    if (!PARTS.includes(part)) return no(400, 'part');
    if (text.replace(/\s/g, '').length < 200) return no(400, 'short');
    if (part !== 'core' && !b.core?.idea) return no(400, 'core');
    const now = Date.now(); while (hits.length && now - hits[0] > 36e5) hits.shift();
    if (hits.length >= HOUR) return no(429, 'limit'); hits.push(now);
    const [style, me, key] = store ? await Promise.all([loadStyle(uid), loadWho(uid).catch(() => null), ownKey(uid)]) : [null, null, ''], ctx = { key };
    const slow = !!key, timeout = slow ? 110000 : 55000, core = part === 'core' ? null : cleanCore(b.core);
    try {
      const out = await USER_AI.run(ctx, () => part === 'core' ? spreadCore({ text, style, who: me, timeout }) : part === 'reels' ? spreadReels({ text, core, style, who: me, timeout }) : spreadThreads({ text, core, style, who: me, timeout }));
      console.log('spread', part, JSON.stringify(part === 'core' ? { claims: out.claims.length, all: out.claims.filter(c => c.scope === 'all').length, skip: out.claims.filter(c => c.scope === 'skip').length, notes: out.notes.length, science: !!style?.science } : part === 'reels' ? { shots: out.shots.length, hooks: out.hooks.length, cap: out.caption.length } : { n: out.length, warn: out.filter(x => x.warn.length).length }));
      return res.status(200).json({ [part]: out, by: ctx.by || 'deepseek', ...(ctx.fell ? { fell: ctx.fell } : {}) });
    } catch (e) { console.error('spread', part, e.name, e.message); return no(502, ctx.fell === 'aislow' ? 'aislow' : 'ai'); }
  }
  if (mode !== 'fmt' && !MODES.includes(mode)) return no(400, 'mode');
  // «Мои кейсы»: caseId это кейс, по которому пишем; без него ИИ берёт из кейсов темы и примеры, если автор это не выключил
  const box = store && mode !== 'fmt' ? await loadCases(uid).catch(() => null) : null, kase = b.caseId && mode !== 'ideas' ? box?.items.find(c => c.id === b.caseId) : null;
  if (b.caseId && mode !== 'ideas' && mode !== 'fmt' && !kase) return no(400, 'casegone');
  if (kase && !kase.ok) return no(400, 'caseok');
  // карточка «Кто ты» нужна и идеям (вместо строки «О чём блог»), и текстам: пишем как этот специалист
  const me = store && mode !== 'fmt' ? await loadWho(uid).catch(() => null) : null;
  if (mode === 'fmt' ? !String(b.text ?? '').trim() : mode === 'ideas' ? !String(b.niche ?? '').trim() && !me?.ok : !String(b.topic ?? '').trim() && !kase) return no(400, 'empty');
  if (mode === 'fmt' && String(b.text).length > 6000) return no(400, 'long');
  const now = Date.now(); while (hits.length && now - hits[0] > 36e5) hits.shift();
  if (hits.length >= HOUR) return no(429, 'limit'); hits.push(now);
  if (mode === 'fmt') {
    try { return res.status(200).json({ text: await tidyPost(b.text, store ? await loadStyle(uid).catch(() => null) : null) }); }
    catch (e) { if (e.code === 'changed') return no(422, 'changed'); console.error('tidy', e.name, e.message); return no(502, 'ai'); }
  }
  // Проба моделей (только первый владелец, только пост): model deepseek|gemini|gpt пишет пост целиком, в историю он не идёт.
  // given: [{role,content}…] готовое задание, тогда модель пишет только черновик по нему (одно задание для всех моделей).
  const test = b.test === 1 && uid === owners()[0] && mode === 'post';
  if (test && !TEXT_MODELS[b.model]) return no(400, 'model');
  if (test && Array.isArray(b.given)) {
    const given = b.given.filter(m => m && ['system', 'user'].includes(m.role) && typeof m.content === 'string').slice(0, 2), t0 = Date.now();
    if (given.length !== 2) return no(400, 'given');
    try { const mine = { key: store ? await ownKey(uid) : '' }, draft = await USER_AI.run(mine, () => TRY.run({ model: b.model, sub: b.sub }, () => chat(given, { timeout: 100000, deep: true, think: b.think === 'low' ? 'low' : b.think === true, max: Math.min(Number(b.max) || 3000, 12000), temperature: Number.isFinite(b.temperature) ? b.temperature : 0.9 }))); return res.status(200).json({ draft, model: b.model, sub: b.sub, ms: Date.now() - t0 }); }
    catch (e) { console.error('try draft', b.model, e.message); return no(502, 'ai'); }
  }
  // angle: угол поста (angles.js) или auto. Для поста берём и прошлые посты, чтобы новый их не повторял, и запоминаем новый.
  // ctx: свой ключ Claude пользователя (если подключён), кто написал главный текст (by) и почему не Claude (fell)
  const [style, recent, key] = store ? await Promise.all([loadStyle(uid), mode === 'post' ? loadHist(uid) : [], ownKey(uid)]) : [null, [], ''], ctx = { key };
  try {
    const run = () => USER_AI.run(ctx, () => askAI({ mode, niche: b.niche, topic: b.topic, said: b.said, format: b.format, seen: Array.isArray(b.seen) ? b.seen : [], style, angle: b.angle, recent, who: me, kase, cases: box?.use ? box.items : [] }));
    const probe = test ? { model: b.model, sub: b.sub } : null, t0 = Date.now();
    const ideas = probe ? await TRY.run(probe, run) : await run();
    if (probe) return res.status(200).json({ ideas, model: b.model, prompt: probe.prompt, draft: probe.draft, ms: Date.now() - t0 });
    if (mode === 'post' && store) await saveHist(uid, ideas[0], recent);
    return res.status(200).json({ ideas, by: ctx.by || 'deepseek', ...(ctx.fell ? { fell: ctx.fell } : {}) });
  }
  catch (e) { console.error('ai', e.name, e.message); return no(502, ctx.fell === 'aislow' ? 'aislow' : 'ai'); }
}
