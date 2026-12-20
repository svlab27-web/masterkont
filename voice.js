// Диктовка: распознаёт сам браузер (Web Speech API). Пауза в речи начинает новую строку.
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const ANDROID = /Android/i.test(navigator.userAgent), GAP = 1500, QUIET = 3;
const FATAL = ['not-allowed', 'service-not-allowed', 'audio-capture', 'network', 'language-not-supported'];
const split = s => s.trim().split(/\s+/).filter(Boolean);

// onText(строки, черновик последней фразы), onState('start' | 'on' | 'quiet'), onFail(код)
export function listen({ onText, onState, onFail }) {
  let done = [], now = [], rec = null, over = false, stopping = null, empty = 0, timer;
  const all = () => [...done, ...now].filter(Boolean);
  const finish = () => { if (over) return; over = true; clearTimeout(timer); try { rec?.abort(); } catch {} stopping?.(all()); };
  function session() {
    if (over) return;
    let last = 0, n = 0, cuts = [], seen = false; const kept = []; // n: слов в незаконченной фразе, cuts: где в ней были паузы
    const r = rec = new SR();
    // На Android непрерывный режим повторяет фразы, поэтому там слушаем по одной фразе и запускаем снова.
    r.lang = 'ru-RU'; r.interimResults = true; r.continuous = !ANDROID; r.maxAlternatives = 1;
    r.onstart = () => { if (rec === r && !over && !stopping) onState('on'); };
    r.onresult = e => {
      if (rec !== r || over) return;
      const t = Date.now(), gap = last && t - last > GAP, R = [...e.results], fin = R.filter(x => x.isFinal).map(x => split(x[0].transcript));
      // Незаконченную фразу браузер отдаёт несколькими частями, склеиваем их в одну.
      const tail = split(R.filter(x => !x.isFinal).map(x => x[0].transcript).join(' ')), out = [];
      while (kept.length < fin.length) { kept.push(cuts); cuts = []; n = 0; }
      if (gap && n > 1 && tail.length > n) cuts.push(n); // долгая пауза внутри фразы (так бывает на айфоне)
      n = tail.length; last = t;
      const cut = (w, c) => { let from = 0; for (const k of [...c, w.length]) if (k > from && k <= w.length) { out.push(w.slice(from, k).join(' ')); from = k; } };
      fin.forEach((w, i) => cut(w, kept[i])); cut(tail, cuts); const draft = tail.length > 0;
      now = out; if (out.length) { seen = true; empty = 0; }
      onText(all(), draft);
    };
    r.onerror = e => { if (rec === r && !over && FATAL.includes(e.error)) { done = all(); now = []; over = true; clearTimeout(timer); stopping ? stopping(all()) : onFail(e.error); } };
    r.onend = () => {
      if (rec !== r || over) return;
      done = all(); now = []; onText(done, false);
      if (stopping) return finish();
      if (!seen && ++empty >= QUIET) { rec = null; return onState('quiet'); }
      timer = setTimeout(session, 120);
    };
    try { r.start(); } catch { over = true; onFail('service-not-allowed'); }
  }
  if (!SR) { over = true; setTimeout(() => onFail('none')); } else { onState('start'); session(); }
  return {
    stop: () => over || !rec ? (clearTimeout(timer), over = true, Promise.resolve(all())) : new Promise(ok => { stopping = ok; clearTimeout(timer); try { rec.stop(); } catch {} setTimeout(finish, 1500); }),
    cancel() { over = true; clearTimeout(timer); try { rec?.abort(); } catch {} },
    more() { empty = 0; onState('start'); session(); },
  };
}

// Диктовка через сервер: внутри Telegram браузер речь не распознаёт. Пишем звук в WAV 16 кГц моно (его понимает любой сервис
// распознавания, 32 КБ в секунду), после «Готово» отправляем целиком. send(blob) возвращает строки текста.
export const browserCanListen = !!SR;
export function record({ onState, onTick, onFail, send, max = 110 }) {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx, stream, proc, src, chunks = [], n = 0, over = false, rate = 48000, wav = null;
  const sec = () => n / rate;
  const shut = () => { try { proc && (proc.onaudioprocess = null); src?.disconnect(); proc?.disconnect(); } catch {} stream?.getTracks().forEach(t => t.stop()); ctx?.close().catch(() => {}); };
  const fail = code => { if (over) return; over = true; shut(); onFail(code); };
  if (!AC || !navigator.mediaDevices?.getUserMedia) { over = true; setTimeout(() => onFail('none')); return { stop: () => Promise.resolve([]), cancel() {}, more() {} }; }
  ctx = new AC(); rate = ctx.sampleRate; onState('start');
  let autoStop = null;
  navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(s => {
    if (over) return s.getTracks().forEach(t => t.stop());
    stream = s; ctx.resume?.(); src = ctx.createMediaStreamSource(s); proc = ctx.createScriptProcessor(4096, 1, 1);
    proc.onaudioprocess = e => {
      if (over) return; const d = e.inputBuffer.getChannelData(0); chunks.push(new Float32Array(d)); n += d.length;
      let p = 0; for (let i = 0; i < d.length; i += 16) p = Math.max(p, Math.abs(d[i]));
      onTick(sec(), p); if (sec() >= max) autoStop?.();
    };
    src.connect(proc); proc.connect(ctx.destination); onState('on');
  }).catch(e => fail(e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'not-allowed' : e?.name === 'NotFoundError' ? 'audio-capture' : 'not-allowed'));
  function encode() { // склеиваем, переводим в 16 кГц и в 16-битный WAV
    const all = new Float32Array(n); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
    const k = rate / 16000, len = Math.floor(n / k), pcm = new DataView(new ArrayBuffer(44 + len * 2));
    const str = (at, s) => [...s].forEach((ch, i) => pcm.setUint8(at + i, ch.charCodeAt(0)));
    str(0, 'RIFF'); pcm.setUint32(4, 36 + len * 2, true); str(8, 'WAVE'); str(12, 'fmt '); pcm.setUint32(16, 16, true); pcm.setUint16(20, 1, true); pcm.setUint16(22, 1, true);
    pcm.setUint32(24, 16000, true); pcm.setUint32(28, 32000, true); pcm.setUint16(32, 2, true); pcm.setUint16(34, 16, true); str(36, 'data'); pcm.setUint32(40, len * 2, true);
    for (let i = 0; i < len; i++) { const a = Math.floor(i * k), b = Math.min(n, Math.floor((i + 1) * k)); let v = 0; for (let j = a; j < b; j++) v += all[j]; v = Math.max(-1, Math.min(1, v / Math.max(1, b - a))); pcm.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
    chunks = []; return new Blob([pcm], { type: 'audio/wav' });
  }
  const me = {
    seconds: sec,
    // Останавливает запись и распознаёт. При сбое бросает ошибку с полем why; запись остаётся, again() пробует ещё раз.
    async stop() { if (!wav) { if (over && !n) return []; over = true; shut(); if (sec() < 0.7) return []; wav = encode(); } onState('wait'); return send(wav); },
    again() { return wav ? (onState('wait'), send(wav)) : Promise.resolve([]); },
    cancel() { over = true; wav = null; chunks = []; shut(); },
    more() {},
  };
  autoStop = () => { autoStop = null; onState('max'); };
  return me;
}
