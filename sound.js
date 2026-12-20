// Все звуки рождаются здесь, в коде: чужих записей нет, авторских прав ни у кого не нарушаем.
const SR = 48000;

function noise(ctx, dur) {
  const b = ctx.createBuffer(1, Math.ceil(dur * SR), SR), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(); s.buffer = b; return s;
}
function env(ctx, pts) {
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, 0);
  for (const [t, v] of pts) g.gain.linearRampToValueAtTime(Math.max(v, 0.0001), t);
  g.connect(ctx.destination); return g;
}
function tone(ctx, type, t0, dur, f0, f1, peak) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(ctx.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
function burst(ctx, t0, dur, type, f0, f1, peak, q = 0.8) {
  const n = noise(ctx, dur), f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.004, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  n.connect(f); f.connect(g); g.connect(ctx.destination); n.start(t0); n.stop(t0 + dur);
}
const boomAt = (c, t) => { tone(c, 'sine', t, 1.1, 130, 34, 0.95); burst(c, t, 0.09, 'lowpass', 1800, 300, 0.5); };
const whooshAt = (c, t, d = 0.55) => {
  const n = noise(c, d), f = c.createBiquadFilter(), g = c.createGain();
  f.type = 'bandpass'; f.Q.value = 1.1;
  f.frequency.setValueAtTime(260, t); f.frequency.exponentialRampToValueAtTime(4200, t + d * 0.55); f.frequency.exponentialRampToValueAtTime(700, t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.9, t + d * 0.5); g.gain.linearRampToValueAtTime(0.0001, t + d);
  n.connect(f); f.connect(g); g.connect(c.destination); n.start(t); n.stop(t + d);
};

const FX = {
  none: null,
  boom: [1.3, c => boomAt(c, 0.01)],
  whoosh: [0.6, c => whooshAt(c, 0)],
  riser: [2.1, c => {
    const n = noise(c, 0.9), f = c.createBiquadFilter(), g = env(c, [[0.85, 0.5], [0.9, 0]]);
    f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(300, 0); f.frequency.exponentialRampToValueAtTime(7000, 0.9);
    n.connect(f); f.connect(g); n.start(0); n.stop(0.9);
    boomAt(c, 0.9);
  }],
  bell: [1.6, c => { tone(c, 'sine', 0.01, 1.4, 1318, 1318, 0.45); tone(c, 'sine', 0.01, 0.9, 2637, 2637, 0.2); tone(c, 'sine', 0.01, 0.5, 3951, 3951, 0.1); }],
  pop: [0.2, c => tone(c, 'sine', 0.005, 0.11, 320, 980, 0.8)],
  camera: [0.35, c => { burst(c, 0.005, 0.05, 'highpass', 2200, 2200, 0.7); burst(c, 0.11, 0.07, 'bandpass', 1500, 900, 0.8); }],
  glitch: [0.5, c => { [0, 0.06, 0.1, 0.19, 0.24, 0.33].forEach((t, i) => tone(c, 'square', t + 0.005, 0.045, [220, 880, 140, 1320, 440, 90][i], [220, 880, 140, 1320, 440, 90][i], 0.28)); burst(c, 0.14, 0.06, 'highpass', 3000, 3000, 0.4); }],
  clock: [1.7, c => [0, 0.4, 0.8, 1.2].forEach((t, i) => { burst(c, t + 0.005, 0.035, 'bandpass', i % 2 ? 1900 : 2600, i % 2 ? 1900 : 2600, 0.9, 5); })],
};
export const FX_LIST = [['none', 'Без звука'], ['boom', 'Удар'], ['riser', 'Нарастание и удар'], ['whoosh', 'Вжух'], ['bell', 'Звоночек'], ['pop', 'Хлопок'], ['camera', 'Затвор камеры'], ['glitch', 'Помехи'], ['clock', 'Тиканье']];
export const CUT_LIST = [['none', 'Без звука'], ['whoosh', 'Вжух'], ['pop', 'Хлопок'], ['camera', 'Затвор камеры']];
export const MUSIC_LIST = [['none', 'Без музыки'], ['calm', 'Спокойный ритм'], ['drive', 'Бодрый ритм'], ['own', 'Своя музыка']];

const hz = m => 440 * 2 ** ((m - 69) / 12);
const CHORDS = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 64], [55, 59, 62, 67]]; // Am7 F C G
export const BPM = { calm: 84, drive: 116 }; // темп наших ритмов: по нему кадры меняются в такт
function bed(kind) {
  const bpm = BPM[kind], beat = 60 / bpm, bar = beat * 4, len = bar * 4;
  const c = new OfflineAudioContext(2, Math.round(len * SR), SR);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = kind === 'calm' ? 1400 : 2600; lp.connect(c.destination);
  const note = (type, f, t, d, v, atk = 0.01) => {
    const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + atk); g.gain.setValueAtTime(v, Math.max(t + atk, t + d * 0.5)); g.gain.linearRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(lp); o.start(t); o.stop(t + d);
  };
  CHORDS.forEach((ch, b) => {
    const t = b * bar;
    if (kind === 'calm') {
      ch.forEach(m => { note('triangle', hz(m), t, bar, 0.07, 0.3); note('sine', hz(m + 12), t, bar, 0.025, 0.5); });
      [0, 1.5, 2, 3.5].forEach((q, i) => note('sine', hz(ch[(i * 3) % 4] + 12), t + q * beat, beat * 0.9, 0.09));
      note('sine', hz(ch[0] - 12), t, beat * 1.8, 0.2); note('sine', hz(ch[0] - 12), t + beat * 2, beat * 1.6, 0.16);
    } else {
      for (let i = 0; i < 8; i++) { note('triangle', hz(ch[0] - 12), t + i * beat / 2, beat * 0.42, 0.2); note('sawtooth', hz(ch[[0, 2, 1, 3, 2, 1, 3, 2][i]] + 12), t + i * beat / 2, beat * 0.3, 0.05); }
      ch.forEach(m => note('triangle', hz(m), t, bar, 0.035, 0.05));
    }
    for (let q = 0; q < 4; q++) {
      const k = t + q * beat;
      if (kind === 'drive' || q % 2 === 0) tone(c, 'sine', k, 0.22, 120, 42, kind === 'calm' ? 0.28 : 0.5);
      if (q % 2 === 1) burst(c, k, 0.12, 'bandpass', 1700, 1500, kind === 'calm' ? 0.1 : 0.26);
      if (kind === 'drive') burst(c, k + beat / 2, 0.04, 'highpass', 7000, 7000, 0.14);
    }
  });
  return c.startRendering();
}
const cache = {};
export async function fxBuffer(id) {
  if (!FX[id]) return null;
  if (!cache[id]) cache[id] = (async () => {
    const c = new OfflineAudioContext(1, Math.round(FX[id][0] * SR), SR); FX[id][1](c);
    return c.startRendering();
  })();
  return cache[id];
}
export async function musicBuffer(id) {
  if (id !== 'calm' && id !== 'drive') return null;
  return cache['m' + id] ||= bed(id);
}
