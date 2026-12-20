// Монтаж: раскладка сцен по времени, рисование кадра, проигрывание и запись готового видео.
import { fxBuffer, musicBuffer } from './sound.js?v=2612201253';
export const W = 1080, H = 1920;
const BODY = 'Onest'; // мелкие подписи: ник, номер слайда
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = x => 1 - (1 - clamp(x, 0, 1)) ** 3;
export const words = s => s.trim().split(/\s+/).filter(Boolean);

// Наборы шрифтов: только с кириллицей (проверено по Google Fonts 19.12.2026, все под свободной лицензией OFL).
export const FONTS = {
  wide: { n: 'Широкий', head: ['Unbounded', 800], body: ['Onest', 700] },
  mont: { n: 'Классика', head: ['Montserrat', 900], body: ['Montserrat', 700], css: 'Montserrat:wght@700;900' },
  tight: { n: 'Строгий', head: ['Inter Tight', 800], body: ['Manrope', 700], css: 'Inter+Tight:wght@800&family=Manrope:wght@700' },
  narrow: { n: 'Узкий', head: ['Oswald', 700], body: ['Manrope', 700], css: 'Oswald:wght@700&family=Manrope:wght@700' },
  serif: { n: 'Журнальный', head: ['Playfair Display', 800], body: ['Manrope', 700], css: 'Playfair+Display:wght@800&family=Manrope:wght@700' },
  bold: { n: 'Ударный', head: ['Dela Gothic One', 400], body: ['Onest', 700], css: 'Dela+Gothic+One' },
};
export const fontOf = look => FONTS[look?.font] || FONTS.wide;
const fam = f => `"${f[0]}"`;
export async function loadFonts(look) {
  const F = fontOf(look), id = 'mkf-' + look?.font;
  if (F.css && !document.getElementById(id)) {
    const l = Object.assign(document.createElement('link'), { id, rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?family=${F.css}&display=swap` });
    document.head.append(l); await new Promise(r => { l.onload = l.onerror = r; setTimeout(r, 6000); });
  }
  const t = 'Текст Aa 123';
  await Promise.allSettled([`${F.head[1]} 80px ${fam(F.head)}`, `${F.body[1]} 60px ${fam(F.body)}`, `600 40px ${BODY}`].map(f => document.fonts.load(f, t)));
}
const lum = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function inkOn(hex) { // тёмный или белый текст поверх цвета бренда
  const L = lum(hex);
  return (L + 0.05) / 0.0627 > 1.05 / (L + 0.05) ? '#16203A' : '#FFFFFF';
}

// Палитры из исследования трендов 19.12.2026, контраст по WCAG проверен. Главное слово на фоне палитры выделяется
// плашкой цвета acc с текстом on (mode plaque) или цветом самого слова (mode text). Поверх фото и видео всегда плашкой.
export const PALETTES = {
  aqua: { n: 'Аква', bg: '#0E2F33', ink: '#F0EEE9', acc: '#85CED1', mode: 'text' },
  cloud: { n: 'Облако и хурма', bg: '#F0EEE9', ink: '#1C1B1A', acc: '#FF5C34', on: '#1C1B1A', mode: 'plaque' },
  cobalt: { n: 'Кобальт', bg: '#F7F3EA', ink: '#10131F', acc: '#2340C8', mode: 'text' },
  energy: { n: 'Энергия', bg: '#1D1440', ink: '#FFFFFF', acc: '#FF5F1F', mode: 'text' },
  pink: { n: 'Поп-пинк', bg: '#F2B8CF', ink: '#1B2340', acc: '#1B2340', on: '#F2B8CF', mode: 'plaque' },
  clay: { n: 'Глина', bg: '#EFE6DA', ink: '#2E2A24', acc: '#C28C6E', on: '#2E2A24', mode: 'plaque' },
  plum: { n: 'Слива и васаби', bg: '#351E28', ink: '#F0EEE9', acc: '#E9F056', mode: 'text' },
  choco: { n: 'Шоколад и аква', bg: '#3B2418', ink: '#F5EDE3', acc: '#85CED1', mode: 'text' },
  classic: { n: 'Классика субтитров', bg: '#14161A', ink: '#FFFFFF', acc: '#FFD300', mode: 'text' },
  graphite: { n: 'Графит', bg: '#101418', ink: '#FFFFFF', acc: '#00C2FF', mode: 'text' },
  palazzo: { n: 'Палаццо', bg: '#1A3E97', ink: '#FFFFFF', acc: '#FFC24D', mode: 'text' },
};
// Свой цвет бренда: как раньше, фон из него, на тёмном цвете плашка белая.
export function paletteOf(look) {
  const p = PALETTES[look?.pal];
  if (p) return { ...p, on: p.on || inkOn(p.acc) };
  const c = /^#[0-9a-f]{6}$/i.test(look?.color) ? look.color : '#C8E6D0', dark = inkOn(c) === '#FFFFFF';
  return { own: true, bg: dark ? mix(c, -0.45) : '#16203A', glow: c, ink: '#FFFFFF', acc: dark ? '#FFFFFF' : c, on: dark ? c : inkOn(c), mode: 'plaque', card: c, cardInk: inkOn(c) };
}
export const STYLES = [['big', 'Крупно'], ['card', 'Плашка'], ['sub', 'Субтитры'], ['karaoke', 'Караоке'], ['caps', 'Капсом']];
function mix(hex, k) { // k<0 темнее
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${c.map(v => Math.round(v * (1 + k))).join(',')})`;
}

/* ---------- время ---------- */
export const needTime = (text, role) => Math.max(role === 'hook' ? 2.6 : 2.4, words(text).length * 0.36 + 1.1);
export function buildTimeline(p, media) {
  const sc = p.scenes.filter(s => s.text.trim());
  if (!sc.length) return { total: 0, need: 0, scenes: [], shots: [] };
  const need = sc.map(s => needTime(s.text, s.role)), sum = need.reduce((a, b) => a + b, 0), k = p.target / sum;
  // лишнее время отдаём основным экранам: первая фраза и призыв не должны висеть
  const edge = s => s.role === 'body' || k <= 1 ? 0 : 1, eK = Math.min(k, 1.45);
  const eSum = sc.reduce((a, s, i) => a + (edge(s) ? need[i] * eK : 0), 0), bSum = sc.reduce((a, s, i) => a + (edge(s) ? 0 : need[i]), 0);
  const kk = bSum ? (p.target - eSum) / bSum : 0;
  let t = 0;
  const scenes = sc.map((s, i) => { const d = need[i] * (edge(s) && bSum ? eK : bSum ? kk : k), r = { ...s, start: t, dur: d }; t += d; return r; });
  // кадры: каждой сцене минимум один; лишние материалы и длинные сцены дробим
  const body = scenes.filter(s => s.role !== 'cta');
  const cnt = new Map(body.map(s => [s, 1]));
  const long = body.reduce((a, s) => a + s.dur, 0);
  // кадр держим не дольше трёх с половиной секунд, иначе ролик скучнеет
  const want = media.length ? Math.max(body.length, Math.min(14, Math.max(media.length, Math.ceil(long / 3.5)))) : body.length;
  for (let n = body.length; n < want; n++) {
    const s = body.reduce((a, b) => b.dur / cnt.get(b) > a.dur / cnt.get(a) ? b : a);
    if (s.dur / (cnt.get(s) + 1) < 1.1) break;
    cnt.set(s, cnt.get(s) + 1);
  }
  const shots = [], used = {}; let m = 0;
  for (const s of scenes) {
    // pid: фото или видео, выбранное для экрана вручную; '' значит «без фото»; нет или файл не найден: подбирается само
    const n = cnt.get(s) || 1, pin = s.pid === '' ? null : s.pid ? media.find(x => x.id === s.pid) : undefined;
    for (let i = 0; i < n; i++) {
      const item = !media.length ? null : pin !== undefined ? pin : s.role === 'cta' ? null : media[m++ % media.length];
      const d = s.dur / n, sh = { start: s.start + i * d, dur: d, item, offset: 0, close: 0, n: shots.length };
      if (item?.type === 'video') {
        const u = used[item.id] || 0, room = Math.max(0.01, item.duration - d);
        sh.offset = item.duration > d ? (u % room) : 0; used[item.id] = u + d;
      } else if (item) { sh.close = (used[item.id] || 0) % 2; used[item.id] = (used[item.id] || 0) + 1; } // повтор фото: крупнее
      shots.push(sh);
    }
  }
  return { total: t, need: sum, scenes, shots };
}

/* ---------- текст ---------- */
function layout(ctx, list, hl, { font, weight, max, min, width, lines, lh, broad }) {
  let size = max, rows, sp;
  for (; ; size -= 4) {
    ctx.font = `${weight} ${size}px ${font}`; sp = ctx.measureText(' ').width * (broad ? 0.85 : 1);
    const gap = i => sp + (hl.includes(i) !== hl.includes(i + 1) ? size * 0.16 : 0); // у подложки оставляем воздух
    rows = [[]]; let x = 0, wide = false;
    list.forEach((w, i) => {
      const ww = ctx.measureText(w).width; if (ww > width) wide = true;
      // короткое слово не оставляем висеть в конце строки
      if (x && x + ww > width) { rows.push([]); x = 0; }
      rows.at(-1).push({ w, i, x, ww, hl: hl.includes(i) }); x += ww + gap(i);
    });
    for (let r = 0; r < rows.length - 1; r++) { // перенос предлогов на следующую строку
      const last = rows[r].at(-1), next = rows[r + 1];
      if (rows[r].length > 2 && last.w.length <= 2 && /^[а-яёa-z\d]/i.test(last.w)) {
        const nw = next.reduce((a, b) => a + b.ww, last.ww) + [last, ...next.slice(0, -1)].reduce((a, b) => a + gap(b.i), 0);
        if (nw <= width) { rows[r].pop(); next.unshift(last); let nx = 0; next.forEach(q => { q.x = nx; nx += q.ww + gap(q.i); }); }
      }
    }
    if ((rows.length <= lines && !wide) || size <= min) break;
  }
  const rh = size * lh;
  rows.forEach(r => { const l = r.at(-1); r.width = l.x + l.ww; });
  return { rows, size, rh, h: rows.length * rh, w: Math.max(...rows.map(r => r.width)), sp };
}
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

export function drawText(ctx, sc, t, look, box) {
  // t: секунды от начала сцены; box: {cx, top, bottom, width, bare}; bare: под текстом фон палитры, а не фото или видео
  const P = paletteOf(look), F = fontOf(look), bare = !!box.bare, hook = sc.role === 'hook', cta = sc.role === 'cta';
  const style = cta ? (look.style === 'caps' ? 'caps' : 'big') : STYLES.some(s => s[0] === look.style) ? look.style : 'big';
  const caps = style === 'caps', kar = style === 'karaoke', card = style === 'card', boxed = card || style === 'sub', head = !['sub', 'karaoke'].includes(style), f = head ? F.head : F.body;
  const list = words(caps ? sc.text.toLocaleUpperCase('ru') : sc.text), hl = sc.hl || [];
  const L = layout(ctx, list, hl, { font: fam(f), weight: f[1], broad: f[0] === 'Unbounded', min: 40, lh: caps ? 1.14 : 1.32, lines: caps ? 4 : kar ? 3 : hook ? 5 : 6,
    max: caps ? (hook ? 150 : 128) : card ? 72 : kar ? 76 : !head ? (hook ? 80 : 66) : hook ? 104 : cta ? 88 : 80, width: box.width - (boxed || kar ? 120 : 30) });
  const cardBg = P.own ? P.card : P.bg, cardInk = P.own ? P.cardInk : P.ink, ink = card ? cardInk : bare ? P.ink : '#fff';
  // главное слово: плашкой (bg) или цветом самого слова (только fg)
  const mark = card ? (P.own ? { bg: cardInk, fg: P.card } : P.mode === 'plaque' ? { bg: P.acc, fg: P.on } : { fg: P.acc })
    : bare && style !== 'sub' && P.mode === 'text' ? { fg: P.acc } : { bg: P.acc, fg: P.on };
  const pop = bare || lum(P.acc) >= 0.2 ? P.acc : '#FFD300'; // караоке: слово, которое звучит сейчас
  ctx.font = `${f[1]} ${L.size}px ${fam(f)}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const pad = boxed ? 56 : 0, bh = L.h + pad * 2;
  const y0 = cta || look.pos === 'mid' || !look.pos ? (box.top + box.bottom - bh) / 2 : look.pos === 'top' ? box.top : box.bottom - bh;
  const left = card ? box.cx - box.width / 2 : null;
  const step = Math.min(0.17, (sc.dur * 0.45) / Math.max(1, list.length));
  if (boxed) {
    const a = ease(t / 0.25), bw = card ? box.width : L.w + pad * 2;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(0, (1 - a) * 40);
    ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 12;
    ctx.fillStyle = card ? cardBg : 'rgba(16,24,44,.82)';
    rr(ctx, box.cx - bw / 2, y0, bw, bh, 34); ctx.fill(); ctx.restore();
  }
  const now = kar && t < 50 ? Math.floor(clamp(t / Math.max(0.5, sc.dur * 0.92), 0, 0.999) * list.length) : -1;
  L.rows.forEach((row, r) => {
    const x0 = left !== null ? left + 60 : box.cx - row.width / 2, cy = y0 + pad + (r + 0.5) * L.rh;
    // подложка под главными словами: соседние слова держим на одной подложке
    if (mark.bg && !kar) for (let i = 0; i < row.length; i++) if (row[i].hl) {
      let j = i; while (row[j + 1]?.hl) j++;
      const a = ease((t - 0.1 - row[i].i * step) / 0.22);
      if (a > 0) {
        const x = x0 + row[i].x - L.size * 0.17, w = row[j].x + row[j].ww - row[i].x + L.size * 0.34, h = L.size * 1.22;
        ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = mark.bg;
        rr(ctx, x, cy - h / 2, w * (0.3 + 0.7 * a), h, L.size * 0.2); ctx.fill(); ctx.restore();
      }
      i = j;
    }
    row.forEach(q => {
      const a = kar ? ease(t / 0.2) : ease((t - 0.1 - q.i * step) / 0.25); if (a <= 0) return;
      const x = x0 + q.x, y = cy + L.size * 0.03, hot = kar ? q.i === now || (now < 0 && q.hl) : q.hl;
      ctx.save(); ctx.globalAlpha = a; if (!kar) ctx.translate(0, (1 - a) * 26);
      if (kar && q.i === now) { ctx.translate(x + q.ww / 2, y); ctx.scale(1.05, 1.05); ctx.translate(-x - q.ww / 2, -y); }
      if (kar && !bare) { ctx.lineJoin = 'round'; ctx.lineWidth = L.size * 0.16; ctx.strokeStyle = 'rgba(0,0,0,.92)'; ctx.strokeText(q.w, x, y); }
      else if (!bare && !boxed && !(hot && mark.bg)) { ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 4; }
      ctx.fillStyle = kar ? (hot ? pop : ink) : hot ? mark.fg : ink;
      ctx.fillText(q.w, x, y); ctx.restore();
    });
  });
  return { y0, bh };
}

/* ---------- картинка ---------- */
const tiny = document.createElement('canvas'); tiny.width = 36; tiny.height = 64;
export function brandBg(ctx, w, h, look, t = 0) {
  const P = paletteOf(look), glow = P.own ? P.glow : P.acc;
  ctx.fillStyle = P.bg; ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w * (0.5 + 0.18 * Math.sin(t * 0.5)), h * (0.38 + 0.06 * Math.cos(t * 0.4)), 40, w / 2, h * 0.45, h * 0.62);
  g.addColorStop(0, glow + (P.own ? '66' : '30')); g.addColorStop(1, glow + '00'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}
export function drawCover(ctx, src, sw, sh, w, h, zoom = 1, pan = 0) {
  if (sw / sh > 1.15) { // горизонтальный кадр: целиком по ширине, фон размыт
    const tx = tiny.getContext('2d'), s = Math.max(36 / sw, 64 / sh);
    tx.drawImage(src, (36 - sw * s) / 2, (64 - sh * s) / 2, sw * s, sh * s);
    ctx.save(); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(tiny, 0, 0, w, h); ctx.fillStyle = 'rgba(16,24,44,.35)'; ctx.fillRect(0, 0, w, h);
    const k = Math.max(w / sw, (h * 0.46) / sh) * zoom, dw = sw * k, dh = sh * k, vh = Math.min(dh, h * 0.5), y = (h - vh) / 2;
    ctx.beginPath(); ctx.rect(0, y, w, vh); ctx.clip(); ctx.drawImage(src, (w - dw) / 2 + pan * w, (h - dh) / 2, dw, dh); ctx.restore(); return;
  }
  const k = Math.max(w / sw, h / sh) * zoom, dw = sw * k, dh = sh * k;
  const x = clamp((w - dw) / 2 + pan * w, w - dw, 0), y = clamp((h - dh) * 0.42, h - dh, 0);
  ctx.drawImage(src, x, y, dw, dh);
}
function drawShot(ctx, sh, t, look, vids) {
  const p = clamp((t - sh.start) / sh.dur, 0, 1.2), it = sh.item;
  if (!it) return brandBg(ctx, W, H, look, t);
  const dir = sh.n % 2 ? 1 : -1, v = vids?.[sh.n];
  if (it.type === 'video') {
    const ok = v && v.readyState >= 2 && v.videoWidth;
    ok ? drawCover(ctx, v, v.videoWidth, v.videoHeight, W, H, 1.02) : drawCover(ctx, it.poster, it.poster.width, it.poster.height, W, H, 1.02);
  } else drawCover(ctx, it.img, it.img.width, it.img.height, W, H, (sh.close ? 0.3 : 0) + (dir > 0 ? 1.04 + p * 0.1 : 1.14 - p * 0.1), dir * (p - 0.5) * 0.03);
}
export function drawFrame(ctx, tl, t, look, vids) {
  const i = Math.max(0, tl.shots.findLastIndex(s => s.start <= t + 1e-4)), sh = tl.shots[i], prev = tl.shots[i - 1];
  const D = 0.3, q = clamp((t - sh.start) / D, 0, 1);
  ctx.save();
  if (prev && q < 1 && look.trans !== 'none') {
    const e = ease(q);
    if (look.trans === 'slide') {
      ctx.save(); ctx.translate(-e * W, 0); drawShot(ctx, prev, t, look, vids); ctx.restore();
      ctx.save(); ctx.translate((1 - e) * W, 0); drawShot(ctx, sh, t, look, vids); ctx.restore();
    } else if (look.trans === 'zoom') {
      const z = 1.35 - 0.35 * e; ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2); drawShot(ctx, sh, t, look, vids); ctx.restore();
      ctx.globalAlpha = 1 - e; drawShot(ctx, prev, t, look, vids); ctx.globalAlpha = 1;
    } else { drawShot(ctx, sh, t, look, vids); ctx.fillStyle = `rgba(255,255,255,${(1 - e) * 0.85})`; ctx.fillRect(0, 0, W, H); }
  } else drawShot(ctx, sh, t, look, vids);
  ctx.restore();
  const sc = tl.scenes.findLast(s => s.start <= t + 1e-4) || tl.scenes[0];
  if (sh.item && ['big', 'caps'].includes(look.style)) {
    const a = look.pos === 'low' ? [0.45, 0.85] : look.pos === 'top' ? [0, 0.5] : [0.2, 0.75], g = ctx.createLinearGradient(0, H * a[0], 0, H * a[1]);
    g.addColorStop(0, look.pos === 'top' ? 'rgba(10,16,32,.5)' : 'rgba(10,16,32,0)'); g.addColorStop(0.5, 'rgba(10,16,32,.42)'); g.addColorStop(1, look.pos === 'low' ? 'rgba(10,16,32,.5)' : 'rgba(10,16,32,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  // безопасная зона Reels: сверху 270 px и снизу 672 px закрывают кнопки и подпись соцсети, справа колонка кнопок
  drawText(ctx, sc, t - sc.start, look, { cx: W / 2 - (look.pos === 'low' && sc.role !== 'cta' ? 30 : 0), top: 270, bottom: 1250, width: 880, bare: !sh.item });
  if (look.handle) {
    ctx.save(); ctx.font = `600 34px ${BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 12; ctx.fillText(look.handle, W / 2, sc.role === 'cta' ? H * 0.8 : H * 0.115); ctx.restore();
  }
}

/* ---------- карусель ---------- */
export function drawSlide(ctx, sc, i, n, look, item) {
  const w = 1080, h = 1350;
  if (item) {
    const s = item.type === 'video' ? item.poster : item.img; drawCover(ctx, s, s.width, s.height, w, h, 1.02);
    ctx.fillStyle = 'rgba(10,16,32,.42)'; ctx.fillRect(0, 0, w, h);
  } else brandBg(ctx, w, h, look, i);
  drawText(ctx, { ...sc, dur: 1 }, 99, look, { cx: w / 2, top: 170, bottom: 1180, width: 900, bare: !item });
  ctx.font = `600 32px ${BODY}`; ctx.textBaseline = 'middle'; ctx.fillStyle = item ? 'rgba(255,255,255,.92)' : paletteOf(look).ink;
  ctx.textAlign = 'left'; ctx.fillText(look.handle || '', 84, 84);
  ctx.textAlign = 'right'; ctx.fillText(`${i + 1} из ${n}`, w - 84, 84);
  if (i < n - 1) ctx.fillText('листай →', w - 84, h - 78);
}

// Образец для экрана «Стиль»: первая фраза поверх фото или на фоне палитры.
export function drawSample(ctx, sc, look, item) {
  if (item) {
    const s = item.type === 'video' ? item.poster : item.img; drawCover(ctx, s, s.width, s.height, W, H, 1.02);
    if (['big', 'caps'].includes(look.style)) { ctx.fillStyle = 'rgba(10,16,32,.32)'; ctx.fillRect(0, 0, W, H); }
  } else brandBg(ctx, W, H, look, 0);
  drawText(ctx, { ...sc, dur: 1 }, 99, look, { cx: W / 2, top: 270, bottom: 1250, width: 880, bare: !item });
}

/* ---------- проигрывание и запись ---------- */
// Айфон не отдаёт кадры видео, пока его не запустить: включаем без звука и сразу ставим на паузу.
export async function wake(v) {
  if (v.readyState >= 2) return;
  const was = v.muted; v.muted = true; v.playsInline = true;
  try { await Promise.race([v.play(), new Promise(r => setTimeout(r, 4000))]); } catch {} // в режиме экономии заряда запуск могут запретить
  if (!v._on) v.pause(); v.muted = was;
}
export class Player {
  constructor(canvas) { this.cv = canvas; this.ctx = canvas.getContext('2d'); this.t = 0; this.vids = {}; this.playing = false; this.ver = 0; }
  set(tl, look, snd) {
    this.stop(); this.tl = tl; this.look = look; this.snd = snd; this.t = Math.min(this.t, Math.max(0, tl.total - 0.05)); this.ver++;
    const old = this.vids, fresh = [], ver = this.ver; this.vids = {};
    for (const sh of tl.shots) if (sh.item?.type === 'video') {
      const o = old[sh.n]; let v;
      if (o && o._id === sh.item.id) { v = o; delete old[sh.n]; }
      else { v = document.createElement('video'); v.src = sh.item.url; v.playsInline = true; v.muted = true; v.preload = 'auto'; v._id = sh.item.id; fresh.push([v, sh.offset]); }
      if (Math.abs(v.currentTime - sh.offset) > 0.05) v.currentTime = sh.offset;
      this.vids[sh.n] = v;
    }
    Object.values(old).forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); });
    this.seek(this.t);
    (async () => { for (const [v, at] of fresh) { if (this.playing || !v.src) continue; await wake(v); if (!this.playing && ver === this.ver) { v.currentTime = at; this.seek(this.t); } } })();
  }
  draw() { if (this.tl?.total) { drawFrame(this.ctx, this.tl, this.t, this.look, this.vids); this.afterDraw?.(); } }
  shotAt(t) { return this.tl.shots.findLast(s => s.start <= t + 1e-4) || this.tl.shots[0]; }
  seek(t) {
    if (!this.tl?.total) return;
    this.t = clamp(t, 0, this.tl.total - 0.02); const sh = this.shotAt(this.t), v = this.vids[sh.n], ver = this.ver;
    if (v && !this.playing) { v.onseeked = () => { if (!this.playing && ver === this.ver) this.draw(); }; v.onloadeddata = v.onseeked; v.currentTime = Math.min(sh.offset + this.t - sh.start, Math.max(0, sh.item.duration - 0.05)); }
    this.draw(); this.onTime?.(this.t, this.tl.total);
  }
  audio() { this.ac ||= new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 48000 }); return this.ac; }
  async play({ rec = false } = {}) {
    if (!this.tl?.total) return;
    this.stop(); const ac = this.audio(); ac.resume(); const run = ++this.ver;
    const { hook, cut, music, own, vol, keep } = this.snd, tl = this.tl;
    // айфон разрешает звук видео только если его «разбудили» прямо по нажатию
    if (keep) for (const v of Object.values(this.vids)) { v.muted = false; const p = v.play(); p?.then(() => { if (!v._on) v.pause(); }).catch(() => {}); }
    const [hb, cb, mb] = await Promise.all([fxBuffer(hook), fxBuffer(cut), music === 'own' ? own : musicBuffer(music)]);
    if (run !== this.ver) return;
    if (this.t > tl.total - 0.2 || rec) this.t = 0;
    const first = this.shotAt(this.t), fv = this.vids[first.n];
    for (const sh of tl.shots) { const v = this.vids[sh.n]; if (v) { v._on = false; v.currentTime = sh === first ? Math.min(sh.offset + this.t - sh.start, sh.item.duration - 0.05) : sh.offset; } }
    if (fv) await new Promise(r => { if (!fv.seeking && fv.readyState >= 2) return r(); fv.onseeked = r; setTimeout(r, 1500); });
    if (run !== this.ver) return;
    const bus = ac.createGain(), lim = ac.createDynamicsCompressor(); lim.threshold.value = -6; lim.ratio.value = 12; lim.attack.value = 0.002; bus.connect(lim);
    let dest; if (rec) { dest = ac.createMediaStreamDestination(); lim.connect(dest); } else lim.connect(ac.destination);
    this.nodes = [bus, lim]; this.srcs = [];
    const T0 = ac.currentTime + 0.08 - this.t; this.T0 = T0;
    const put = (b, at, g) => { if (!b || at < this.t - 0.01) return; const s = ac.createBufferSource(), k = ac.createGain(); s.buffer = b; k.gain.value = g; s.connect(k); k.connect(bus); s.start(T0 + at); this.srcs.push(s); };
    put(hb, 0, 0.8); tl.scenes.slice(1).forEach(s => put(cb, Math.max(0, s.start - 0.08), 0.45));
    if (mb) {
      const s = ac.createBufferSource(), k = ac.createGain(); s.buffer = mb; s.loop = true; const v = vol * (keep ? 0.45 : 1) * (music === 'own' ? 0.8 : 1.8);
      k.gain.setValueAtTime(v, T0 + this.t); k.gain.setValueAtTime(v, T0 + Math.max(this.t, tl.total - 1.2)); k.gain.linearRampToValueAtTime(0.0001, T0 + tl.total);
      s.connect(k); k.connect(bus); s.start(T0 + this.t, this.t % mb.duration); this.srcs.push(s);
    }
    this.vg = {};
    for (const [n, v] of Object.entries(this.vids)) {
      v.muted = !keep;
      if (keep) { v._src ||= ac.createMediaElementSource(v); const g = ac.createGain(); g.gain.value = 0; v._src.disconnect(); v._src.connect(g); g.connect(bus); this.vg[n] = g; this.nodes.push(g); }
    }
    this.playing = true; this.onState?.(true);
    return new Promise(done => {
      this._done = done;
      const tick = () => {
        if (run !== this.ver || !this.playing) return;
        this.t = Math.max(0, ac.currentTime - T0);
        if (this.t >= tl.total) { this.t = tl.total - 0.02; this.draw(); this.onTime?.(tl.total, tl.total); const d = this._done; this._done = null; this.stop(); d?.(true); return; }
        const cur = this.shotAt(this.t);
        for (const sh of tl.shots) {
          const v = this.vids[sh.n]; if (!v) continue;
          const near = sh === cur;
          if (near && !v._on) { v._on = true; v.loop = sh.item.duration < sh.dur; v.play().catch(() => {}); if (this.vg[sh.n]) this.vg[sh.n].gain.setTargetAtTime(1, ac.currentTime, 0.03); }
          if (!near && v._on && this.t > sh.start + sh.dur + 0.3) { v._on = false; v.pause(); }
          if (!near && v._on && this.vg[sh.n]) this.vg[sh.n].gain.setTargetAtTime(0, ac.currentTime, 0.04);
        }
        this.draw(); this.onTime?.(this.t, tl.total); this.raf = requestAnimationFrame(tick);
      };
      this.dest = dest; tick(); this.onReady?.(dest);
    });
  }
  stop() {
    if (this.playing) { this.playing = false; this.onState?.(false); }
    this.ver++; cancelAnimationFrame(this.raf);
    this.srcs?.forEach(s => { try { s.stop(); } catch {} }); this.nodes?.forEach(n => n.disconnect()); this.srcs = this.nodes = null;
    Object.values(this.vids).forEach(v => { v.pause(); v._on = false; });
    const d = this._done; this._done = null; d?.(false);
  }
  static mime() {
    if (!window.MediaRecorder) return null;
    return ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.4D0028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || null;
  }
  // scale < 1: запись в уменьшенном кадре. Safari и Telegram на айфоне и маке не слушают настройку сжатия,
  // и размер файла зависит только от размера кадра: 720×1280 весит примерно вдвое меньше, чем 1080×1920.
  async record({ scale = 1 } = {}) {
    const type = Player.mime(); if (!type) throw new Error('no-recorder');
    let src = this.cv;
    if (scale < 1) {
      src = document.createElement('canvas'); src.width = Math.round(W * scale / 2) * 2; src.height = Math.round(H * scale / 2) * 2;
      const sx = src.getContext('2d'); sx.imageSmoothingQuality = 'high';
      this.afterDraw = () => sx.drawImage(this.cv, 0, 0, src.width, src.height); this.afterDraw();
    }
    const vs = src.captureStream(30); let mr; const parts = [];
    const onHide = () => { if (document.hidden) { this._hidden = true; this.stop(); } }; this._hidden = false;
    document.addEventListener('visibilitychange', onHide);
    this.onReady = dest => {
      const st = new MediaStream([...vs.getVideoTracks(), ...dest.stream.getAudioTracks()]);
      mr = new MediaRecorder(st, { mimeType: type, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 192_000 });
      mr.ondataavailable = e => e.data.size && parts.push(e.data); mr.start(1000);
    };
    try {
      const ok = await this.play({ rec: true });
      if (mr && mr.state !== 'inactive') await new Promise(r => { mr.onstop = r; mr.stop(); });
      if (!ok) throw new Error(this._hidden ? 'hidden' : 'cancel');
      const mp4 = type.startsWith('video/mp4');
      return { blob: new Blob(parts, { type: mp4 ? 'video/mp4' : 'video/webm' }), mp4, scale, w: src.width, h: src.height };
    } finally { this.onReady = null; this.afterDraw = null; document.removeEventListener('visibilitychange', onHide); vs.getTracks().forEach(t => t.stop()); }
  }
}
