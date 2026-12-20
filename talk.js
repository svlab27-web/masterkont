// Разговорная запись: где речь, где паузы, где тянущиеся «э-э» и «м-м». Только звук, без распознавания.
// Работает и в браузере, и в Node (проверки). Вход: моно-звук Float32Array и частота (лучше 16 кГц).
// Итог: «островки» речи. Их потом расшифровывает ИИ, решает, что оставить, а склейка режет только по краям островков,
// то есть в тишине или на границе заминки. Поэтому слова не обрываются посередине.

const HOP = 0.01; // шаг анализа 10 мс
function fft(re, im) { // на месте, длина степень двойки
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
const pct = (arr, p) => { const s = Float64Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

// Признаки по кадрам: громкость в полосе речи (дБ), спектр по 20 полосам, высота тона и её надёжность.
export function features(x, sr) {
  const hop = Math.round(sr * HOP), N = sr >= 32000 ? 1024 : 512, n = Math.max(0, Math.floor((x.length - N) / hop) + 1);
  const win = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)));
  const bin = f => Math.round(f / sr * N), lo = bin(250), hi = bin(4000);
  const edges = Array.from({ length: 21 }, (_, i) => bin(150 * Math.pow(4500 / 150, i / 20)));
  const db = new Float32Array(n), bands = [], f0 = new Float32Array(n), vo = new Float32Array(n);
  const re = new Float64Array(N), im = new Float64Array(N), pmin = Math.floor(sr / 400), pmax = Math.ceil(sr / 70);
  for (let k = 0; k < n; k++) {
    const o = k * hop;
    for (let i = 0; i < N; i++) { re[i] = x[o + i] * win[i]; im[i] = 0; }
    fft(re, im);
    let e = 0; for (let i = lo; i <= hi; i++) e += re[i] * re[i] + im[i] * im[i];
    db[k] = 10 * Math.log10(e / (hi - lo + 1) + 1e-12);
    const b = new Float32Array(20);
    for (let j = 0; j < 20; j++) { let s = 0; for (let i = edges[j]; i < Math.max(edges[j] + 1, edges[j + 1]); i++) s += re[i] * re[i] + im[i] * im[i]; b[j] = Math.log10(s + 1e-12); }
    bands.push(b);
    // высота тона: нормированная автокорреляция на 40 мс окна (только если кадр громкий, иначе дорого и бессмысленно)
  }
  const top = pct(db, 0.9);
  const L = Math.round(sr * 0.04);
  for (let k = 0; k < n; k++) {
    if (db[k] < top - 25) continue;
    const o = k * hop; if (o + L + pmax >= x.length) continue;
    let best = 0, lag = 0, e0 = 0; for (let i = 0; i < L; i++) e0 += x[o + i] * x[o + i];
    for (let p = pmin; p <= pmax; p++) {
      let c = 0, e1 = 0; for (let i = 0; i < L; i++) { c += x[o + i] * x[o + i + p]; e1 += x[o + i + p] * x[o + i + p]; }
      const r = c / Math.sqrt(e0 * e1 + 1e-12); if (r > best) { best = r; lag = p; }
    }
    vo[k] = best; f0[k] = best > 0.5 ? sr / lag : 0;
  }
  return { n, db, bands, f0, vo, hop: HOP };
}

// Где речь: порог от уровня шума с запасом, с гистерезисом. Короткие провалы внутри слов (смычки «п», «т», «к») склеиваем.
export function speech(F, { fill = 0.16, min = 0.07 } = {}) {
  const { n, db } = F, floor = pct(db, 0.12), top = pct(db, 0.95), span = Math.max(12, top - floor);
  const on = floor + Math.max(7, span * 0.3), off = floor + Math.max(5, span * 0.2);
  const reg = []; let s = -1;
  for (let k = 0; k < n; k++) {
    if (s < 0 && db[k] > on) { s = k; while (s > 0 && db[s - 1] > off) s--; }
    else if (s >= 0 && db[k] < off) { reg.push([s, k]); s = -1; }
  }
  if (s >= 0) reg.push([s, n]);
  const out = [];
  for (const r of reg) { const p = out[out.length - 1]; if (p && (r[0] - p[1]) * HOP < fill) p[1] = r[1]; else out.push([...r]); }
  return { regs: out.filter(r => (r[1] - r[0]) * HOP >= min), floor, top, on, off };
}

// Тянущийся звук («э-э», «м-м», «ну-у»): голос есть, а спектр почти не меняется дольше четверти секунды.
// В обычной речи звуки сменяются каждые 50–120 мс. Меряем изменчивость спектра в окне 200 мс
// и сравниваем с обычной для этого человека и этой записи (у всех свой темп и свой шум).
export function steadiness(F) {
  const W = 10, n = F.n, nb = F.bands.map(v => { const m = v.reduce((s, x) => s + x, 0) / v.length; const d = Array.from(v, x => x - m); const l = Math.hypot(...d) || 1; return d.map(x => x / l); });
  const vr = new Float32Array(n).fill(9);
  for (let k = W; k < n - W; k++) {
    const m = new Float64Array(20); for (let i = k - W; i < k + W; i++) for (let j = 0; j < 20; j++) m[j] += nb[i][j];
    for (let j = 0; j < 20; j++) m[j] /= 2 * W;
    let s = 0; for (let i = k - W; i < k + W; i++) { let d = 0; for (let j = 0; j < 20; j++) d += (nb[i][j] - m[j]) ** 2; s += Math.sqrt(d); }
    vr[k] = s / (2 * W);
  }
  return vr;
}
export function holds(F, a, b, th, { min = 0.34, core = 0.1 } = {}) {
  // мягкий участок: звук ровнее обычной речи (до 1,5 порога), с разрывами до 30 мс;
  // заминкой считаем, если внутри есть ядро от 100 мс совсем ровного звука и весь участок длиннее 0,34 с
  const { vr, vo } = F, soft = k => k < b && vr[k] < th * 1.5 && vo[k] > 0.35, hard = k => vr[k] < th && vo[k] > 0.5;
  const runs = []; let s = -1;
  for (let k = a; k <= b; k++) {
    const q = soft(k) || (s >= 0 && (soft(k + 1) || soft(k + 2) || soft(k + 3)));
    if (q && s < 0) s = k; else if (!q && s >= 0) {
      let h = 0; for (let j = s; j < k; j++) h += hard(j);
      // окно 200 мс: ровный звук начинается раньше центра первого окна и кончается позже последнего
      const r = [Math.max(a, s - 5), Math.min(b, k + 5)];
      if (h * HOP >= core) {
        if ((r[0] - a) * HOP < 0.12) r[0] = a; // до края речи меньше 120 мс: это та же заминка
        if ((b - r[1]) * HOP < 0.12) r[1] = b;
        const p = runs[runs.length - 1];
        if (p && r[0] - p[1] < 8) p[1] = Math.max(p[1], r[1]); else runs.push(r);
      }
      s = -1;
    }
  }
  // границу двигаем в самое тихое место рядом (до 120 мс), если там почти тишина: так разрез не слышен
  const snap = k => { let m = k; for (let j = Math.max(a, k - 12); j <= Math.min(b - 1, k + 12); j++) if (F.db[j] < F.db[m]) m = j; return F.db[m] < F.cut ? m : k; };
  return runs.filter(r => (r[1] - r[0]) * HOP >= min).map(r => [r[0] > a ? snap(r[0]) : a, r[1] < b ? snap(r[1]) : b]);
}

// Где внутри длинного куска можно резать: самые тихие места длиной от 40 мс.
function dips(F, a, b, th) {
  const out = []; let s = -1;
  for (let k = a; k <= b; k++) {
    const q = k < b && F.db[k] < th;
    if (q && s < 0) s = k; else if (!q && s >= 0) { if ((k - s) * HOP >= 0.04 && s > a + 20 && k < b - 20) out.push([s, k, Math.min(...F.db.slice(s, k))]); s = -1; }
  }
  return out;
}

// Главное: островки речи [{s, e, hes}] в секундах. hes: похоже на заминку по звуку (решает всё равно ИИ по расшифровке).
export function islands(x, sr, opt = {}) {
  const F = features(x, sr), S = speech(F, opt), out = [];
  F.vr = steadiness(F); F.cut = Math.max(S.off + 3, S.top - 35); // «почти тишина» для разреза
  const voiced = []; for (const [a, b] of S.regs) for (let k = a; k < b; k++) if (F.vo[k] > 0.5 && F.vr[k] < 9) voiced.push(F.vr[k]);
  const th = Math.min(0.36, 0.62 * (voiced.length ? pct(voiced, 0.5) : 0.6));
  const push = (a, b, hes) => { if (b > a) out.push({ s: +(a * HOP).toFixed(3), e: +(b * HOP).toFixed(3), hes }); };
  for (const [a, b] of S.regs) {
    const hs = holds(F, a, b, th, opt); let p = a;
    for (const [h0, h1] of hs) {
      if ((h0 - p) * HOP < 0.08) { const last = out[out.length - 1]; if (h0 > p && last && !last.hes && Math.abs(last.e - p * HOP) < 0.02) last.e = +(h0 * HOP).toFixed(3); else if (h0 > p) push(p, h0, false); }
      else push(p, h0, false);
      push(h0, h1, true); p = h1;
    }
    if ((b - p) * HOP < 0.08 && out.length && out[out.length - 1].e >= p * HOP - 0.02 && !out[out.length - 1].hes) out[out.length - 1].e = +(b * HOP).toFixed(3);
    else push(p, b, false);
  }
  // длинные куски режем по тихим местам на части 1–4 с, чтобы можно было убрать оговорку без паузы
  const fine = [];
  for (const it of out) {
    if (it.hes || it.e - it.s <= 4.5) { fine.push(it); continue; }
    const a = Math.round(it.s / HOP), b = Math.round(it.e / HOP), cand = dips(F, a, b, S.off + 4).sort((x, y) => x[2] - y[2]);
    const cuts = [];
    for (const [d0, d1] of cand) { const m = (d0 + d1) >> 1; if ([a, b, ...cuts].every(c => Math.abs(c - m) * HOP >= 1)) cuts.push(m); if ((b - a) * HOP / (cuts.length + 1) <= 3) break; }
    cuts.sort((x, y) => x - y); let p = a;
    for (const c of [...cuts, b]) { fine.push({ s: +(p * HOP).toFixed(3), e: +(c * HOP).toFixed(3), hes: false }); p = c; }
  }
  return { islands: fine, floor: S.floor, top: S.top, th, dur: x.length / sr };
}

// План склейки: какие отрезки исходника играть подряд. pad: запас по краям, чтобы не съесть начало и хвост слова;
// gap: сколько тишины оставить между фразами (паузы длиннее сжимаем до неё).
export function cutPlan(isl, keep, { pad = [0.08, 0.1], gap = 0.18, dur = Infinity } = {}) {
  const k = isl.map((it, i) => ({ ...it, i })).filter(it => keep[it.i]);
  const ranges = [];
  for (let j = 0; j < k.length; j++) {
    const it = k[j], prevE = j ? k[j - 1].e : -Infinity, nextS = j < k.length - 1 ? k[j + 1].s : Infinity;
    // соседний островок, который выкидываем, режем ровно по границе: его звук не должен попасть
    const before = isl[it.i - 1], after = isl[it.i + 1];
    let a = Math.max(0, it.s - pad[0], before && !keep[it.i - 1] ? before.e : -Infinity);
    let b = Math.min(dur, it.e + pad[1], after && !keep[it.i + 1] ? after.s : Infinity);
    const last = ranges[ranges.length - 1];
    if (last && it.i === k[j - 1].i + 1 && it.s - prevE <= gap + pad[0] + pad[1]) { last.b = b; last.ids.push(it.i); continue; } // соседние и пауза короткая: играем подряд
    if (last && a - last.b < 0) a = last.b;
    if (last) { const room = it.s - prevE, want = Math.min(room, gap); const tail = Math.min(pad[1], want / 2); last.b = Math.min(last.b, prevE + tail); a = Math.max(a, it.s - (want - tail)); }
    ranges.push({ a: +a.toFixed(3), b: +b.toFixed(3), ids: [it.i] });
    void nextS;
  }
  let t = 0; for (const r of ranges) { r.at = +t.toFixed(3); t += r.b - r.a; }
  return { ranges, total: +t.toFixed(3) };
}

// Склейка звука: отрезки подряд, на стыках короткое затухание 8 мс, чтобы не было щелчков.
export function joinAudio(ch, sr, ranges, fade = 0.008) {
  const total = ranges.reduce((s, r) => s + Math.round((r.b - r.a) * sr), 0), out = ch.map(() => new Float32Array(total)), F = Math.round(fade * sr);
  let o = 0;
  for (const r of ranges) {
    const a = Math.round(r.a * sr), len = Math.round((r.b - r.a) * sr);
    for (let c = 0; c < ch.length; c++) {
      const src = ch[c], dst = out[c];
      for (let i = 0; i < len; i++) { const g = Math.min(1, i / F, (len - 1 - i) / F); dst[o + i] = (src[a + i] || 0) * g; }
    }
    o += len;
  }
  return out;
}

// Время в готовом ролике → время в исходнике.
export function srcTime(plan, t) { const r = plan.ranges.findLast(r => r.at <= t + 1e-6) || plan.ranges[0]; return r ? r.a + Math.min(t - r.at, r.b - r.a) : 0; }

// Звук в 16-битный WAV (для отправки на расшифровку).
export function wav16(x, sr) {
  const b = new ArrayBuffer(44 + x.length * 2), v = new DataView(b), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true);
  return new Uint8Array(b);
}

/* ---------- звук из видеофайла (только в браузере) ---------- */
// Safari на айфоне не всегда декодирует звук из .mov целиком (ошибка WebKit 228971), а читать весь файл в память
// тяжело для Telegram. Поэтому разбираем контейнер MP4/MOV сами: читаем только оглавление и звуковые кадры AAC,
// заворачиваем их в поток ADTS и отдаём браузеру на декодирование. Если не вышло, пробуем целиком.
const fourcc = (u, o) => String.fromCharCode(u[o], u[o + 1], u[o + 2], u[o + 3]);
async function topBoxes(file) {
  const out = []; let o = 0;
  while (o + 8 <= file.size && out.length < 64) {
    const h = new Uint8Array(await file.slice(o, o + 16).arrayBuffer()), v = new DataView(h.buffer);
    let size = v.getUint32(0); const type = fourcc(h, 4); let hl = 8;
    if (size === 1) { size = Number(v.getBigUint64(8)); hl = 16; } else if (size === 0) size = file.size - o;
    if (size < 8) break;
    out.push({ type, o, size, hl }); o += size;
  }
  return out;
}
function kids(u, o, end) { // дочерние коробки внутри [o, end)
  const out = [];
  while (o + 8 <= end) {
    const v = new DataView(u.buffer, u.byteOffset + o); let size = v.getUint32(0), hl = 8;
    if (size === 1) { size = Number(v.getBigUint64(8)); hl = 16; } else if (size === 0) size = end - o;
    if (size < 8 || o + size > end) break;
    out.push({ type: fourcc(u, o + 4), o, b: o + hl, e: o + size }); o += size;
  }
  return out;
}
const find = (u, box, path) => path.reduce((b, t) => b && kids(u, b.b, b.e).find(k => k.type === t), box);
function aacTrack(moov) {
  const u = moov, root = { b: 8, e: u.length }, mvhd = find(u, root, ['mvhd']);
  const mts = mvhd && (u[mvhd.b] === 1 ? new DataView(u.buffer, u.byteOffset + mvhd.b + 20).getUint32(0) : new DataView(u.buffer, u.byteOffset + mvhd.b + 12).getUint32(0));
  for (const trak of kids(u, root.b, root.e).filter(k => k.type === 'trak')) {
    const hdlr = find(u, trak, ['mdia', 'hdlr']); if (!hdlr || fourcc(u, hdlr.b + 8) !== 'soun') continue;
    const stbl = find(u, trak, ['mdia', 'minf', 'stbl']), stsd = stbl && find(u, stbl, ['stsd']); if (!stsd) continue;
    const ent = fourcc(u, stsd.b + 12); if (ent !== 'mp4a') continue;
    // AudioSpecificConfig ищем внутри esds (в .mov он лежит глубже, в коробке wave)
    let asc = null;
    for (let i = stsd.b; i < stsd.e - 4; i++) if (fourcc(u, i) === 'esds') {
      for (let j = i + 8; j < stsd.e - 2; j++) if (u[j] === 0x05) { // DecoderSpecificInfo
        let k = j + 1, len = 0; for (let n = 0; n < 4; n++) { const c = u[k++]; len = (len << 7) | (c & 0x7f); if (!(c & 0x80)) break; }
        if (len >= 2 && len < 64) { asc = u.slice(k, k + len); break; }
      }
      break;
    }
    if (!asc) continue;
    const mdhd = find(u, trak, ['mdia', 'mdhd']), dv = new DataView(u.buffer, u.byteOffset);
    const ts = u[mdhd.b] === 1 ? dv.getUint32(mdhd.b + 20) : dv.getUint32(mdhd.b + 12);
    const get = t => find(u, stbl, [t]);
    const stsz = get('stsz'), stsc = get('stsc'), stco = get('stco'), co64 = get('co64');
    const fixed = dv.getUint32(stsz.b + 4), cnt = dv.getUint32(stsz.b + 8);
    const sizes = Array.from({ length: cnt }, (_, i) => fixed || dv.getUint32(stsz.b + 12 + i * 4));
    const offs = stco ? Array.from({ length: dv.getUint32(stco.b + 4) }, (_, i) => dv.getUint32(stco.b + 8 + i * 4)) : Array.from({ length: dv.getUint32(co64.b + 4) }, (_, i) => Number(dv.getBigUint64(co64.b + 8 + i * 8)));
    const sc = Array.from({ length: dv.getUint32(stsc.b + 4) }, (_, i) => [dv.getUint32(stsc.b + 8 + i * 12), dv.getUint32(stsc.b + 12 + i * 12)]);
    const chunks = []; let s = 0;
    for (let c = 0; c < offs.length && s < cnt; c++) {
      const r = sc.findLast(x => x[0] <= c + 1), n = r ? r[1] : 1, list = sizes.slice(s, s + n);
      chunks.push({ o: offs[c], sizes: list }); s += n;
    }
    // список правок: сколько первых отсчётов кодер добавил «на разгон» (их надо пропустить), и пустота в начале
    let skip = 0, lead = 0; const elst = find(u, trak, ['edts', 'elst']);
    if (elst) {
      const ver = u[elst.b], n = dv.getUint32(elst.b + 4); let p = elst.b + 8;
      for (let i = 0; i < n; i++) {
        const dur = ver === 1 ? Number(dv.getBigUint64(p)) : dv.getUint32(p), mt = ver === 1 ? Number(dv.getBigInt64(p + 8)) : dv.getInt32(p + 4);
        p += ver === 1 ? 20 : 12;
        if (mt === -1) { lead += dur / (mts || ts); continue; }
        skip = mt / ts; break;
      }
    }
    return { asc, chunks, ts, skip, lead };
  }
  return null;
}
function adts(asc, frames) {
  const obj = asc[0] >> 3, fi = ((asc[0] & 7) << 1) | (asc[1] >> 7), chc = (asc[1] >> 3) & 15;
  if (obj < 1 || obj > 4 || fi > 12) throw new Error('aac-type');
  const total = frames.reduce((s, f) => s + f.length + 7, 0), out = new Uint8Array(total); let o = 0;
  for (const f of frames) {
    const L = f.length + 7;
    out.set([0xff, 0xf1, ((obj - 1) << 6) | (fi << 2) | (chc >> 2), ((chc & 3) << 6) | (L >> 11), (L >> 3) & 0xff, ((L & 7) << 5) | 0x1f, 0xfc], o);
    out.set(f, o + 7); o += L;
  }
  return out;
}
const SR_OUT = 48000;
async function decode(bytes) {
  const ac = new OfflineAudioContext(1, 1, SR_OUT);
  return await new Promise((ok, no) => { const p = ac.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ok, no); p?.catch?.(no); });
}
const mono = b => { const n = b.length, x = new Float32Array(n); for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i] / b.numberOfChannels; } return x; };
// Итог: голос моно 48 кГц, привязанный ко времени видео (0 = начало видео). how: каким путём достали (для журнала).
export async function voiceOf(file, log = () => {}) {
  let x, how = '';
  try {
    const top = await topBoxes(file), mv = top.find(b => b.type === 'moov');
    if (!mv || mv.size > 64 * 1048576) throw new Error('no-moov');
    const moov = new Uint8Array(await file.slice(mv.o, mv.o + mv.size).arrayBuffer()), tr = aacTrack(moov);
    if (!tr) throw new Error('no-aac');
    const frames = [];
    for (const c of tr.chunks) {
      const len = c.sizes.reduce((a, b) => a + b, 0), u = new Uint8Array(await file.slice(c.o, c.o + len).arrayBuffer()); let p = 0;
      for (const s of c.sizes) { frames.push(u.subarray(p, p + s)); p += s; }
    }
    const buf = await decode(adts(tr.asc, frames)); x = mono(buf);
    // Safari (CoreAudio) сам срезает начало потока ADTS, считая его разгоном кодера (обычно 2112 отсчётов), а Chrome нет.
    // Сколько срезал декодер, видно по длине: кадр AAC это ровно 1024 отсчёта. Остаток правки делаем сами, лишнее возвращаем тишиной.
    const rate = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350][((tr.asc[0] & 7) << 1) | (tr.asc[1] >> 7)] || 44100;
    const gone = Math.max(0, Math.min(0.2, (frames.length * 1024 - buf.length * rate / SR_OUT) / rate)), fix = tr.skip - gone;
    log('voice-trim', { skip: Math.round(tr.skip * 1000), gone: Math.round(gone * 1000) });
    const cut = Math.round(Math.max(0, fix) * SR_OUT), pre = Math.round((tr.lead + Math.max(0, -fix)) * SR_OUT);
    if (cut > 0) x = x.subarray(Math.min(cut, x.length));
    if (pre > 0) { const y = new Float32Array(x.length + pre); y.set(x, pre); x = y; }
    how = 'adts';
  } catch (e) {
    log('voice-demux', { m: String(e?.message || e?.name || e).slice(0, 60) });
    if (file.size > 400 * 1048576) throw new Error('big');
    x = mono(await decode(new Uint8Array(await file.arrayBuffer()))); how = 'whole';
  }
  return { x, sr: SR_OUT, how };
}
// Для анализа и расшифровки хватает 16 кГц: так в 3 раза меньше счёта и трафика.
export async function resample(x, from, to = 16000) {
  const n = Math.ceil(x.length * to / from), oc = new OfflineAudioContext(1, n, to), b = oc.createBuffer(1, x.length, from);
  b.copyToChannel(x, 0); const s = oc.createBufferSource(); s.buffer = b; s.connect(oc.destination); s.start();
  return (await oc.startRendering()).getChannelData(0);
}
