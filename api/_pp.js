// Автопостинг в Instagram, TikTok и Threads через Postproxy (postproxy.dev).
// Переменные окружения (вписывает только владелец): POSTPROXY_KEY (ключ API), POSTPROXY_GROUP_ID (группа соцсетей
// первого владельца из MK_TG_USERS), POSTPROXY_WEBHOOK_SECRET (секрет уведомлений, приходит при создании уведомления).
// Этап 2: у клиента своя группа, она хранится в socials/{номер в Telegram}.json как {group}.
import crypto from 'node:crypto';
import { owners, readJSON } from './_tg.js';

export const NETS = ['instagram', 'tiktok', 'threads'];
export const socialPath = id => `socials/${id}.json`;
// Пост Postproxy → кто его отправил: по нему уведомление находит, кому написать. Хранится неделю.
export const ppPostPath = id => `socialposts/${String(id).replace(/[^\w-]/g, '')}.json`;

export async function pp(method, path, body, { timeout = 20000 } = {}) {
  const form = body instanceof FormData;
  const r = await fetch(`https://api.postproxy.dev${path}`, {
    method, signal: AbortSignal.timeout(timeout),
    headers: { authorization: `Bearer ${process.env.POSTPROXY_KEY}`, ...(body && !form ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: form ? body : JSON.stringify(body) } : {}),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = [d.message, ...(Array.isArray(d.errors) ? d.errors : [])].filter(Boolean).map(String).join('; ') || `http ${r.status}`;
    throw Object.assign(new Error(msg), { code: r.status });
  }
  return d;
}

// Группа соцсетей человека или null, если автопостинг ему не подключён.
export async function groupOf(uid) {
  if (!process.env.POSTPROXY_KEY) return null;
  const own = await readJSON(socialPath(uid)); if (own?.group) return String(own.group);
  return String(uid) === owners()[0] && process.env.POSTPROXY_GROUP_ID ? process.env.POSTPROXY_GROUP_ID : null;
}

// Подключённые соцсети группы: {instagram: '@имя', ...}. Только активные профили из трёх наших площадок.
export async function profilesOf(group) {
  const d = await pp('GET', `/api/profiles?profile_group_id=${encodeURIComponent(group)}`, null, { timeout: 8000 });
  const out = {};
  for (const p of d.data || []) if (NETS.includes(p.platform) && p.status === 'active' && !out[p.platform]) out[p.platform] = p.username ? '@' + p.username : p.name || p.platform;
  return out;
}

// Подпись уведомления: заголовок X-Postproxy-Signature вида «t=время,v1=hex», HMAC-SHA256 от «время.тело» секретом уведомлений.
// Старше 10 минут не принимаем, чтобы старое уведомление нельзя было прислать повторно.
export function checkSig(raw, header, secret = process.env.POSTPROXY_WEBHOOK_SECRET, now = Date.now()) {
  if (!secret || typeof header !== 'string') return false;
  const kv = Object.fromEntries(header.split(',').map(s => s.trim().split('=')).filter(x => x.length === 2));
  const t = Number(kv.t); if (!kv.v1 || !Number.isFinite(t) || Math.abs(now / 1000 - t) > 600) return false;
  const calc = Buffer.from(crypto.createHmac('sha256', secret).update(`${kv.t}.`).update(raw).digest('hex')), got = Buffer.from(kv.v1);
  return calc.length === got.length && crypto.timingSafeEqual(calc, got);
}

// Состояние поста по площадкам: [{platform, status, link, error}]. status: processing, published, failed.
export async function postState(id) {
  const d = await pp('GET', `/api/posts/${encodeURIComponent(id)}`, null, { timeout: 8000 });
  return (d.platforms || []).map(p => ({ platform: p.platform, status: p.status, link: p.permalink || null, error: p.error || null }));
}
