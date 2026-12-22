// Свой Claude Sonnet для текстов (решение Светланы 22.12 после слепого сравнения: Sonnet 71 и Opus 73 из 100, DeepSeek 33–40).
// По умолчанию тексты пишет бесплатный для пользователя DeepSeek. Кому его мало, подключает свой ключ Anthropic и платит Anthropic сам:
// ключ хранится зашифрованным в ai/{uid}.json, на время запроса он лежит в USER_AI (см. chat в _ai.js и ideas.js).
// Если Claude не ответил (кончились деньги, ключ отозван, перегрузка, отказ), текст пишет DeepSeek, а приложение говорит почему.
// Файл начинается с «_», поэтому Vercel не делает из него отдельный адрес.
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import Anthropic from '@anthropic-ai/sdk';
import { readJSON } from './_tg.js';

export const USER_AI = new AsyncLocalStorage(); // {key, fell} на время одного запроса пользователя
export const aiPath = uid => `ai/${uid}.json`;
export const KEY_RE = /^sk-ant-[\w-]{20,300}$/;
const secret = () => crypto.createHash('sha256').update(`mk-ai:${process.env.BOT_TOKEN}`).digest();
export function seal(s) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', secret(), iv), e = Buffer.concat([c.update(s, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), e].map(b => b.toString('base64')).join('.');
}
export function unseal(s) {
  try { const [iv, tag, e] = String(s).split('.').map(x => Buffer.from(x, 'base64')); const d = crypto.createDecipheriv('aes-256-gcm', secret(), iv); d.setAuthTag(tag); return Buffer.concat([d.update(e), d.final()]).toString('utf8'); }
  catch { return ''; }
}
export async function ownKey(uid) {
  try { const c = await readJSON(aiPath(uid)), k = c?.k ? unseal(c.k) : ''; return KEY_RE.test(k) ? k : ''; }
  catch (e) { console.error('ai key read', e.message); return ''; }
}
// fetch берём в момент вызова: так его подменяют тесты
const client = (key, maxRetries = 1) => new Anthropic({ apiKey: key, maxRetries, fetch: (...a) => globalThis.fetch(...a) });
// Проверка ключа без траты денег: список моделей. Возвращает '' (ключ рабочий) или код ошибки.
export async function checkKey(key) {
  try { await client(key, 0).models.list({ limit: 1 }, { timeout: 8000 }); return ''; }
  catch (e) { return e?.status === 401 || e?.status === 403 ? 'aibad' : 'ainet'; }
}
// Почему Claude не написал текст: код уходит в приложение, там понятное объяснение.
export function claudeWhy(e) {
  if (isTimeout(e)) return 'aislow';
  const st = e?.status;
  if (st === 401 || st === 403) return 'aikey';
  if (st === 402) return 'aibill';
  if (st === 429 || st === 529 || st >= 500) return 'aibusy';
  if (/^refusal/.test(e?.message || '')) return 'airefuse';
  return 'aierr';
}

export const claudeModel = () => process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const fail = why => Object.assign(new Error(why), { code: 'ai' });

// Claude отвечает текстом; JSON берём от первой «{» до последней «}» (вдруг обернул в ```json).
export function onlyJSON(t) {
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  return a >= 0 && b > a ? t.slice(a, b + 1) : t;
}

// messages как у DeepSeek: [{role:'system'|'user'|'assistant', content}]. Системные части идут в system.
// deep: главный текст поста и редактор, Claude думает (effort medium). Иначе служебный вызов без размышления.
export async function claude(messages, { key, json = true, max = 3000, timeout = 50000, deep = false } = {}) {
  const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n');
  const t0 = Date.now();
  const r = await client(key).beta.messages.create({
    model: claudeModel(),
    // русский текст у Claude занимает примерно вдвое больше токенов, чем у DeepSeek; размышлению свой запас
    max_tokens: max * 2 + (deep ? 8000 : 500),
    ...(system ? { system } : {}),
    messages: messages.filter(m => m.role !== 'system').map(m => ({ role: m.role, content: m.content })),
    thinking: deep ? { type: 'adaptive' } : { type: 'between_tools' },
    output_config: { effort: deep ? 'medium' : 'low' },
    // если Sonnet откажется писать (защитные фильтры), запрос сам повторит запасная модель Anthropic
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  }, { timeout });
  const u = r.usage || {};
  console.log('claude', r.model, deep ? 'deep' : 'light', u.input_tokens, u.output_tokens, Date.now() - t0);
  if (r.stop_reason === 'refusal') throw fail(`refusal ${r.stop_details?.category || ''}`);
  if (r.stop_reason === 'max_tokens') throw fail('max_tokens');
  const text = r.content.filter(b => b.type === 'text').map(b => b.text).join('');
  if (!text.trim()) throw fail('empty');
  return json ? onlyJSON(text) : text;
}

export const isTimeout = e => e instanceof Anthropic.APIConnectionTimeoutError || e?.name === 'TimeoutError';
