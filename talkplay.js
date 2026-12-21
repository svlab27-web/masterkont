// Монтаж разговорного рилса: одно видео, из которого играем только оставленные отрезки подряд.
// Голос склеивается заранее из звуковой дорожки (без щелчков), видео догоняет его: два элемента <video> по очереди,
// пока один играет отрезок, второй уже стоит на начале следующего. На каждой склейке кадр слегка приближается,
// так зритель не замечает скачка («jump cut»). Титры из расшифровки, по 2–4 слова, в выбранном стиле.
// Перебивки: на некоторых фразах на 1–1,5 с вместо лица идёт видео или фото по теме (голос продолжается), с медленным приближением.
// «Вредное» можно приглушить по цвету. Единый тёплый цвет и затемнение по краям делают лицо и перебивки одной съёмкой.
import { Player, W, H, drawText, drawCover, wake, words } from './engine.js?v=2612212242';
import { musicBuffer } from './sound.js?v=2612212242';
import { joinAudio } from './talk.js?v=2612212242';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const syl = w => Math.max(1, (w.match(/[аеёиоуыэюяaeiouy]/giu) || []).length) + (/[,.!?…:;]$/.test(w) ? 0.6 : 0);

// Титры: каждый оставленный островок раскладываем по словам пропорционально слогам и собираем куски по 2–4 слова.
export function captions(isl, plan, cap) {
  const out = [];
  for (const r of plan.ranges) for (const id of r.ids) {
    const it = isl[id], list = words(cap[id] || ''); if (!it || !list.length) continue;
    const os = r.at + Math.max(0, it.s - r.a), oe = r.at + Math.min(r.b - r.a, it.e - r.a);
    const wts = list.map(syl), sum = wts.reduce((a, b) => a + b, 0); let t = os, chunk = [];
    const flush = end => { if (chunk.length) out.push({ text: chunk.map(c => c.w).join(' '), start: chunk[0].s, end, role: 'body', hl: [] }); chunk = []; };
    list.forEach((w, i) => {
      const d = (oe - os) * wts[i] / sum; chunk.push({ w, s: t }); t += d;
      const chars = chunk.reduce((a, c) => a + c.w.length + 1, 0), stop = /[.!?…]$/.test(w) || (/[,:;]$/.test(w) && chunk.length >= 2);
      if (stop || chunk.length >= 4 || chars > 20) {
        // короткий предлог или союз в конце куска не оставляем висеть: «энергию и» → «энергию» и «и вечером…»
        if (!stop && chunk.length > 1 && w.length <= 2 && i < list.length - 1) { const last = chunk.pop(); flush(last.s); chunk.push(last); }
        else flush(t);
      }
    });
    flush(oe);
  }
  // титр держим до следующего, если пауза короткая, чтобы надписи не мигали
  out.forEach((c, i) => { const n = out[i + 1]; c.end = n && n.start - c.end < 0.7 ? n.start : c.end + 0.25; c.dur = Math.max(0.3, c.end - c.start); });
  return out;
}

export class TalkPlayer extends Player {
  constructor(canvas) { super(canvas); this.els = []; this.vc = document.createElement('canvas'); this.vc.width = W; this.vc.height = H; this.vx = this.vc.getContext('2d'); }
  // p: {url, voice (Float32 моно), sr, plan, caps, look, hook, music, vol, zoom, grade, broll: [{at, dur, kind, src, tone, ss}]}
  set(p) {
    this.stop(); this.p = p; this.ver++;
    this.tl = { total: p.plan.total }; this.t = Math.min(this.t, Math.max(0, this.tl.total - 0.05)); this.setB(p.broll || []);
    const key = p.plan.ranges.map(r => `${r.a}-${r.b}`).join(',');
    if (key !== this.vkey) { this.vkey = key; this.vbuf = null; this.joined = joinAudio([p.voice], p.sr, p.plan.ranges)[0]; }
    if (this.url !== p.url) {
      this.url = p.url; this.els.forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); });
      this.els = [0, 1].map(() => { const v = document.createElement('video'); v.src = p.url; v.muted = true; v.playsInline = true; v.preload = 'auto'; return v; });
      this.good = false; const ver = this.ver;
      (async () => { for (const v of this.els) await wake(v); if (ver === this.ver && !this.playing) this.seek(this.t); })();
    }
    this.seek(this.t);
  }
  // перебивки: свои элементы <video>/<img>, грузятся заранее; пока кадр не готов, показываем лицо
  setB(list) {
    const key = list.map(b => b.src).join('|'); if (key === this.bkey) return; this.bkey = key;
    (this.bels || []).forEach(e => { if (e.tagName === 'VIDEO') { e.pause(); e.removeAttribute('src'); e.load(); } });
    this.bels = list.map(b => {
      if (b.kind === 'photo') { const i = new Image(); i.crossOrigin = 'anonymous'; i.decoding = 'async'; i.src = b.src; return i; }
      const v = document.createElement('video'); v.crossOrigin = 'anonymous'; v.muted = true; v.playsInline = true; v.preload = 'auto';
      // фотобанк при первом обращении к файлу иногда отдаёт его целиком, а не частями, и Safari такое не играет:
      // со второго раза файл уже лежит в ближайшем хранилище и отдаётся как надо, поэтому пробуем ещё два раза
      let n = 0; v.onerror = () => { if (n++ < 2) setTimeout(() => { if (this.bels?.includes(v)) { v.src = b.src; v.load(); } }, n * 2000); };
      v.src = b.src; return v;
    });
    const els = this.bels, vids = els.filter(e => e.tagName === 'VIDEO'); if (!vids.length) return;
    (async () => { for (const v of vids) { if (els !== this.bels || this.playing) return; await this.bWarm(v); } if (els === this.bels && !this.playing && this.p && this.tl) this.seek(this.t); })();
  }
  // Safari на айфоне не отдаёт кадр видео на холст, пока это видео ни разу не играло (на паузе рисуется чёрное):
  // запускаем каждое видео перебивки один раз без звука и сразу ставим на паузу
  async bWarm(v) {
    for (let k = 0; k < 2 && !v._warm; k++) {
      v.muted = true; v.playsInline = true; v._warming = true; // пока греется, bSync его не останавливает
      try { await Promise.race([v.play().then(() => { v._warm = true; }), new Promise(r => setTimeout(r, 5000))]); } catch {}
      v._warming = false; if (!this.playing) v.pause();
    }
  }
  bAt(t) { return (this.p.broll || []).findIndex(b => t >= b.at && t < b.at + b.dur); }
  bOk(e) { return e && (e.tagName === 'VIDEO' ? e.readyState >= 2 && !e.seeking && e.videoWidth && (e._warm || !e.paused) : e.complete && e.naturalWidth); }
  // ставим видео перебивок на нужное место: ближайшую заранее (за 0,8 с), текущую запускаем, остальные стоят
  bSync(t, playing) {
    (this.p.broll || []).forEach((b, i) => {
      const e = this.bels?.[i]; if (!e || e.tagName !== 'VIDEO' || e._warming) return;
      const want = (b.ss || 0) + clamp(t - b.at, 0, b.dur);
      if (t < b.at - 0.8 || t >= b.at + b.dur) { if (!e.paused) e.pause(); return; }
      if (playing && t >= b.at) {
        if (e.paused) { if (Math.abs(e.currentTime - want) > 0.15) e.currentTime = want; e.play().catch(() => {}); }
        else if (!e.seeking && Math.abs(e.currentTime - want) > 0.3) e.currentTime = want;
        return;
      }
      if (!e.paused) e.pause();
      if (!e.seeking && Math.abs(e.currentTime - want) > 0.05) { if (!playing) e.onseeked = () => { if (!this.playing) this.draw(); }; e.currentTime = want; }
    });
  }
  // перед сборкой ждём, пока перебивки загрузятся (не дольше ms): иначе в ролике на их месте останется лицо
  async bWait(ms = 15000) {
    const all = (this.bels || []).map(e => e.tagName === 'VIDEO'
      ? new Promise(r => { this.bWarm(e).then(() => { if (e.readyState >= 3) return r(); e.addEventListener('canplay', r, { once: true }); e.addEventListener('error', r, { once: true }); }); })
      : (e.decode ? e.decode().catch(() => {}) : Promise.resolve()));
    await Promise.race([Promise.all(all), new Promise(r => setTimeout(r, ms))]);
    return (this.bels || []).filter(e => !this.bOk(e) && !(e.tagName === 'VIDEO' && e.readyState >= 2)).length;
  }
  grade(ctx) { // тёплый тон и затемнение по краям; виньетку рисуем один раз
    if (!this.vig) {
      this.vig = document.createElement('canvas'); this.vig.width = W / 4; this.vig.height = H / 4; const g = this.vig.getContext('2d');
      const r = g.createRadialGradient(W / 8, H * 0.11, H * 0.06, W / 8, H * 0.11, H * 0.2); r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,0,0.42)');
      g.fillStyle = r; g.fillRect(0, 0, W / 4, H / 4);
    }
    ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(255,176,104,0.22)'; ctx.fillRect(0, 0, W, H); ctx.restore();
    ctx.drawImage(this.vig, 0, 0, W, H);
  }
  idx(t) { const R = this.p.plan.ranges; let j = R.length - 1; while (j > 0 && R[j].at > t + 1e-4) j--; return j; }
  src(j, t) { const r = this.p.plan.ranges[j]; return r.a + clamp(t - r.at, 0, r.b - r.a - 0.02); }
  // кадр видео рисуем в запасной холст, только когда он готов: если элемент ещё ищет кадр, остаётся прошлый
  frame(j) {
    const v = this.els[j % 2];
    if (v && v.readyState >= 2 && !v.seeking && v.videoWidth) {
      this.vx.fillStyle = '#000'; this.vx.fillRect(0, 0, W, H);
      drawCover(this.vx, v, v.videoWidth, v.videoHeight, W, H, this.p.zoom && j % 2 ? 1.09 : 1.0); this.good = true;
    }
  }
  draw() {
    if (!this.p) return;
    const ctx = this.ctx, t = this.t, j = this.idx(t), { look, hook } = this.p;
    const bi = this.bAt(t), b = this.p.broll?.[bi], be = this.bels?.[bi];
    if (b && this.bOk(be)) { // перебивка: кадр видео или фото на весь экран, медленно приближается
      const v = be.tagName === 'VIDEO', k = clamp((t - b.at) / b.dur, 0, 1);
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      drawCover(ctx, be, v ? be.videoWidth : be.naturalWidth, v ? be.videoHeight : be.naturalHeight, W, H, 1.0 + (v ? 0.06 : 0.1) * k);
      if (b.tone === 'muted') { ctx.save(); ctx.globalCompositeOperation = 'saturation'; ctx.globalAlpha = 0.5; ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, W, H); ctx.restore(); ctx.fillStyle = 'rgba(0,0,0,.07)'; ctx.fillRect(0, 0, W, H); }
      this.frame(j);
    } else {
      this.frame(j);
      if (this.good) ctx.drawImage(this.vc, 0, 0); else { ctx.fillStyle = '#111'; ctx.fillRect(0, 0, W, H); }
    }
    if (this.p.grade) this.grade(ctx);
    const box = { cx: W / 2, top: 270, bottom: 1250, width: 880, bare: false };
    if (hook && t < 2.6) { ctx.save(); ctx.globalAlpha = clamp((2.6 - t) / 0.3, 0, 1); drawText(ctx, { text: hook, role: 'hook', dur: 2.6, hl: [] }, t + 1, { ...look, pos: 'top', style: look.style === 'karaoke' || look.style === 'sub' ? 'card' : look.style }, { ...box, bottom: 760 }); ctx.restore(); }
    const c = this.p.caps.findLast(c => c.start <= t + 1e-3);
    if (c && t < c.end) drawText(ctx, c, t - c.start, { ...look, pos: look.pos || 'low' }, box);
    if (look.handle) {
      ctx.save(); ctx.font = `600 34px Onest`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,.92)';
      ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 12; ctx.fillText(look.handle, W / 2, H * 0.115); ctx.restore();
    }
    this.afterDraw?.();
  }
  seek(t) {
    if (!this.p) return;
    this.t = clamp(t, 0, this.tl.total - 0.02); const j = this.idx(this.t), v = this.els[j % 2], ver = this.ver;
    if (v && !this.playing) { v.onseeked = () => { if (!this.playing && ver === this.ver) this.draw(); }; v.currentTime = this.src(j, this.t); }
    if (!this.playing) this.bSync(this.t, false);
    this.draw(); this.onTime?.(this.t, this.tl.total);
  }
  async play({ rec = false } = {}) {
    if (!this.p?.plan.total) return;
    this.stop(); const ac = this.audio(); ac.resume(); const run = ++this.ver, p = this.p, R = p.plan.ranges, total = p.plan.total;
    if (!this.vbuf) { this.vbuf = ac.createBuffer(1, this.joined.length, p.sr); this.vbuf.copyToChannel(this.joined, 0); }
    const mb = p.music && p.music !== 'none' ? await musicBuffer(p.music) : null;
    if (run !== this.ver) return;
    if (this.t > total - 0.2 || rec) this.t = 0;
    // первый отрезок: ставим видео на место и ждём кадр; второй элемент заранее на начале следующего отрезка
    let cur = this.idx(this.t); const v0 = this.els[cur % 2];
    v0.currentTime = this.src(cur, this.t); const v1 = this.els[(cur + 1) % 2]; if (R[cur + 1]) v1.currentTime = R[cur + 1].a;
    await new Promise(r => { if (!v0.seeking && v0.readyState >= 2) return r(); v0.onseeked = r; setTimeout(r, 1500); });
    if (run !== this.ver) return;
    const bus = ac.createGain(), lim = ac.createDynamicsCompressor(); lim.threshold.value = -4; lim.ratio.value = 12; lim.attack.value = 0.002; bus.connect(lim);
    let dest; if (rec) { dest = ac.createMediaStreamDestination(); lim.connect(dest); } else lim.connect(ac.destination);
    this.nodes = [bus, lim]; this.srcs = [];
    const T0 = ac.currentTime + 0.08 - this.t; this.T0 = T0;
    const vs = ac.createBufferSource(), vg = ac.createGain(); vs.buffer = this.vbuf; vg.gain.value = 1; vs.connect(vg); vg.connect(bus); vs.start(T0 + this.t, this.t); this.srcs.push(vs);
    if (mb) { // музыка тихо под голосом, к концу затухает
      const s = ac.createBufferSource(), k = ac.createGain(); s.buffer = mb; s.loop = true; const g = (p.vol ?? 0.5) * 0.35;
      k.gain.setValueAtTime(g, T0 + this.t); k.gain.setValueAtTime(g, T0 + Math.max(this.t, total - 1.2)); k.gain.linearRampToValueAtTime(0.0001, T0 + total);
      s.connect(k); k.connect(bus); s.start(T0 + this.t, this.t % mb.duration); this.srcs.push(s);
    }
    this.playing = true; this.onState?.(true); cur = -1;
    return new Promise(done => {
      this._done = done;
      const tick = () => {
        if (run !== this.ver || !this.playing) return;
        this.t = Math.max(0, ac.currentTime - T0);
        if (this.t >= total) { this.t = total - 0.02; this.draw(); this.onTime?.(total, total); const d = this._done; this._done = null; this.stop(); d?.(true); return; }
        const j = this.idx(this.t), v = this.els[j % 2], want = this.src(j, this.t);
        if (j !== cur) { // склейка: играет следующий элемент, прошлый уходит готовить отрезок после него
          const o = this.els[(j + 1) % 2]; o.pause(); if (R[j + 1]) o.currentTime = R[j + 1].a;
          if (Math.abs(v.currentTime - want) > 0.08) v.currentTime = want;
          v.play().catch(() => {}); cur = j;
        } else if (!v.seeking && Math.abs(v.currentTime - want) > 0.25) v.currentTime = want; // видео отстало: догоняем
        this.bSync(this.t, true); this.draw(); this.onTime?.(this.t, total); this.raf = requestAnimationFrame(tick);
      };
      this.dest = dest; tick(); this.onReady?.(dest);
    });
  }
  stop() {
    if (this.playing) { this.playing = false; this.onState?.(false); }
    this.ver++; cancelAnimationFrame(this.raf);
    this.srcs?.forEach(s => { try { s.stop(); } catch {} }); this.nodes?.forEach(n => n.disconnect()); this.srcs = this.nodes = null;
    this.els.forEach(v => v.pause()); this.bels?.forEach(e => e.pause?.());
    const d = this._done; this._done = null; d?.(false);
  }
  free() { this.stop(); this.els.forEach(v => { v.removeAttribute('src'); v.load(); }); this.els = []; this.setB([]); this.url = null; this.joined = this.vbuf = null; }
}
