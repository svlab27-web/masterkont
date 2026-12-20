// Распознавание речи через Google Gemini. Ключ GEMINI_KEY живёт только на сервере, модель можно сменить переменной STT_MODEL.
// Звук никуда не сохраняется: он идёт в Gemini и сразу забывается, остаётся только текст.
export const STT_TYPES = ['audio/wav', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/webm', 'audio/flac'];
const PROMPT = `Распознай русскую речь на записи дословно, ничего не добавляя от себя.
Каждую законченную мысль пиши с новой строки. Расставь знаки препинания.
Без пояснений, кавычек и пометок вроде «говорящий». Если речи не слышно, верни пустой ответ.`;

export async function transcribe(buf, type) {
  const { GEMINI_KEY, STT_MODEL = 'gemini-3.5-flash-lite', STT_URL = 'https://generativelanguage.googleapis.com/v1beta/models' } = process.env;
  if (!GEMINI_KEY) throw Object.assign(new Error('setup'), { code: 'setup' });
  const r = await fetch(`${STT_URL}/${STT_MODEL}:generateContent`, {
    method: 'POST', signal: AbortSignal.timeout(45000), headers: { 'content-type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
    body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: type, data: buf.toString('base64') } }, { text: PROMPT }] }], generationConfig: { temperature: 0 } }),
  });
  if (!r.ok) { const t = await r.text().catch(() => ''); throw Object.assign(new Error(`gemini ${r.status} ${t.slice(0, 200)}`), { code: r.status === 429 ? 'limit' : 'stt' }); }
  const d = await r.json();
  const text = (d.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').replace(/[«»"]/g, m => m === '"' ? '' : m);
  return text.split('\n').map(s => s.replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 60);
}
