// Монтаж разговорного рилса: одно видео, из которого играем только оставленные отрезки подряд.
// Голос склеивается заранее из звуковой дорожки (без щелчков), видео догоняет его: два элемента <video> по очереди,
// пока один играет отрезок, второй уже стоит на начале следующего. На каждой склейке кадр слегка приближается,
// так зритель не замечает скачка («jump cut»). Титры из расшифровки, по 2–4 слова, в выбранном стиле.
import { Player, W, H, drawText, drawCover, wake, words } from './engine.js?v=2612201204';
import { musicBuffer } from './sound.js?v=2612201204';
import { joinAudio } from './talk.js?v=2612201204';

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
  // p: {url, voice (Float32 моно), sr, plan, caps, look, hook, music, vol, zoom}
  set(p) {
    this.stop(); this.p = p; this.ver++;
    this.tl = { total: p.plan.total }; this.t = Math.min(this.t, Math.max(0, this.tl.total - 0.05));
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
    this.frame(j);
    if (this.good) ctx.drawImage(this.vc, 0, 0); else { ctx.fillStyle = '#111'; ctx.fillRect(0, 0, W, H); }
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
        this.draw(); this.onTime?.(this.t, total); this.raf = requestAnimationFrame(tick);
      };
      this.dest = dest; tick(); this.onReady?.(dest);
    });
  }
  stop() {
    if (this.playing) { this.playing = false; this.onState?.(false); }
    this.ver++; cancelAnimationFrame(this.raf);
    this.srcs?.forEach(s => { try { s.stop(); } catch {} }); this.nodes?.forEach(n => n.disconnect()); this.srcs = this.nodes = null;
    this.els.forEach(v => v.pause());
    const d = this._done; this._done = null; d?.(false);
  }
  free() { this.stop(); this.els.forEach(v => { v.removeAttribute('src'); v.load(); }); this.els = []; this.url = null; this.joined = this.vbuf = null; }
}
