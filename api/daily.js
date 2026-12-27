// Идеи на сегодня: каждое утро Vercel Cron вызывает этот адрес (расписание в vercel.json, 3:00 UTC это 8:00 в Алматы).
// Каждому владельцу, кто включил утренние идеи в Мастерконте, бот присылает 4 идеи для его блога его языковым стилем,
// под сообщением кнопки: каждая открывает свою идею в Мастерконте черновиком.
// Переменные окружения: CRON_SECRET (Vercel сам присылает его в заголовке authorization), BOT_TOKEN, AI_KEY, BLOB_READ_WRITE_TOKEN.
import crypto from 'node:crypto';
import { askAI, loadStyle, loadWho } from './_ai.js';
import { loadCases } from './_cases.js';
import { tg, owners, esc, readJSON, writeJSON, prefsPath, saveDraft, draftUrl } from './_tg.js';

const short = (s, n = 28) => (s.length <= n ? s : `${s.slice(0, n).replace(/[\s,.:;!?]+\S*$/, '')}…`); // тема на кнопке коротко

// Один человек: идеи, черновики, сообщение. Возвращает true, если сообщение ушло.
async function morning(id) {
  const p = await readJSON(prefsPath(id));
  if (!p?.daily) return false;
  const me = await loadWho(id).catch(() => null); // карточка «Кто ты» вместо строки «О чём блог»
  if (!p.niche && !me?.ok) return false;
  const seen = Array.isArray(p.seen) ? p.seen : [];
  const box = await loadCases(id).catch(() => null); // темы из «Моих кейсов», если автор это не выключил
  const ideas = await askAI({ mode: 'ideas', niche: p.niche, seen, style: await loadStyle(id), who: me, cases: box?.use ? box.items : [] });
  const ids = await Promise.all(ideas.map(idea => saveDraft({ idea, from: 'daily' })));
  const list = ideas.map((x, i) => `${i + 1}. <b>${esc(x.topic)}</b>\nПервая фраза: ${esc(x.hook)}`).join('\n\n');
  await tg('sendMessage', {
    chat_id: id, parse_mode: 'HTML', link_preview_options: { is_disabled: true },
    text: `<b>Идеи на сегодня</b>\n\n${list}\n\nНажми на кнопку с темой, и идея откроется в Мастерконте. Выключить утренние идеи можно там же.`,
    reply_markup: { inline_keyboard: ideas.map((x, i) => [{ text: `Открыть: ${short(x.topic)}`, web_app: { url: draftUrl(ids[i]) } }]) },
  });
  // темы запоминаем, чтобы завтра были другие; сбой здесь не отменяет отправленное
  try { await writeJSON(prefsPath(id), { ...p, seen: [...ideas.map(x => x.topic), ...seen].slice(0, 20) }); } catch (e) { console.error('daily seen', id, e.message); }
  return true;
}

export default async function handler(req, res) {
  const { CRON_SECRET, BOT_TOKEN, AI_KEY, BLOB_READ_WRITE_TOKEN } = process.env;
  if (!CRON_SECRET) return res.status(503).json({ error: 'setup' });
  const got = Buffer.from(String(req.headers.authorization || '')), want = Buffer.from(`Bearer ${CRON_SECRET}`);
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return res.status(401).json({ error: 'secret' });
  if (req.method !== 'GET') return res.status(405).json({ error: 'method' });
  if (!BOT_TOKEN || !AI_KEY || !(BLOB_READ_WRITE_TOKEN || globalThis.__mkBlob)) return res.status(503).json({ error: 'setup' });
  // Все люди одновременно, чтобы уложиться в 60 секунд. Сбой у одного не мешает остальным.
  // Отвечаем только в конце: после ответа Vercel останавливает функцию.
  const done = await Promise.all(owners().map(id => morning(id).catch(e => { console.error('daily', id, e.name, e.code, e.message); return false; })));
  return res.status(200).json({ sent: done.filter(Boolean).length });
}
