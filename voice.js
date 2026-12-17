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
