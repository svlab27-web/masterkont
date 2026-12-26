// Запуск: npm test. Ролик без титров и ролик под озвучку: раскладка по времени и что рисуется в кадре. Без сети и браузера.
import test from 'node:test';
import assert from 'node:assert/strict';

const ctxMock = log => new Proxy({ measureText: s => ({ width: String(s).length * 20 }), createLinearGradient: () => (log.push('grad'), { addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), fillText: s => log.push(String(s)), canvas: { width: 0 } },
  { get: (t, k) => k in t ? t[k] : () => {}, set: (t, k, v) => (t[k] = v, true) });
globalThis.document = { createElement: () => ({ getContext: () => ctxMock([]) }) };
const { buildTimeline, drawFrame, needTime, voLines, voText, voFast } = await import(new URL('../engine.js', import.meta.url).href);

const media = [{ id: 'a', type: 'photo', img: { width: 1080, height: 1920 } }, { id: 'b', type: 'video', duration: 20, url: 'x', poster: { width: 1080, height: 1920 } }];
const scenes = [
  { role: 'hook', text: 'Почему нет сил зимой', hl: [2] }, { role: 'body', text: 'Проверь ферритин', hl: [1] },
  { role: 'body', text: 'И сон', hl: [], pid: '' }, { role: 'cta', text: 'Сохрани себе', hl: [] },
];
const P = { scenes, target: 35, pace: 'dyn', style: 'big', pos: 'low', trans: 'zoom', color: '#C8E6D0', handle: '@nik', bar: false };
const shown = (p, t) => { const log = []; drawFrame(ctxMock(log), buildTimeline(p, media), t, p, {}); return log; };

test('с титрами всё как раньше: призыв и экран «без фото» на фоне, на слове наезд', () => {
  const tl = buildTimeline(P, media), at = s => tl.shots.filter(x => x.start >= s.start - 1e-6 && x.start < s.start + s.dur - 1e-6);
  assert.ok(at(tl.scenes[3]).every(x => x.item === null)); assert.ok(at(tl.scenes[2]).every(x => x.item === null));
  assert.ok(tl.scenes[0].hit > 0); assert.deepEqual(buildTimeline({ ...P, subs: true }, media), tl);
});
test('без титров пустого фона нет ни на одном кадре, наезда на слове нет', () => {
  const tl = buildTimeline({ ...P, subs: false }, media);
  assert.ok(tl.shots.length >= 4 && tl.shots.every(x => x.item)); assert.ok(tl.scenes.every(s => s.hit == null)); assert.ok(tl.shots.every(x => x.fz == null));
  assert.ok(Math.abs(tl.total - 35) < 1e-6); assert.ok(Math.abs(tl.shots.reduce((a, s) => a + s.dur, 0) - 35) < 1e-6);
});
test('без титров выбранное вручную фото остаётся на своём экране', () => {
  const sc = scenes.map((s, i) => i === 3 ? { ...s, pid: 'b' } : s), tl = buildTimeline({ ...P, scenes: sc, subs: false }, media);
  assert.equal(tl.shots.at(-1).item.id, 'b');
});
test('без титров экран держится по словам вслух, с титрами по надписи', () => {
  const say = 'Зимой мало света, поэтому сил меньше, и это можно поправить простыми шагами уже на этой неделе';
  const sc = scenes.map((s, i) => i === 1 ? { ...s, say } : s), full = buildTimeline({ ...P, scenes: sc }, media), bare = buildTimeline({ ...P, scenes: sc, subs: false }, media);
  assert.ok(bare.scenes[1].dur > full.scenes[1].dur + 3); assert.ok(Math.abs(bare.total - 35) < 1e-6);
  assert.ok(Math.abs(bare.need - scenes.reduce((a, s, i) => a + needTime(i === 1 ? say : s.text, s.role), 0)) < 1e-6);
});
test('в кадре: с титрами слова есть, без титров только ник', () => {
  assert.ok(shown(P, 2).includes('Почему')); assert.ok(shown(P, 34).includes('Сохрани'));
  for (const t of [0, 2, 12, 20, 34]) assert.deepEqual(shown({ ...P, subs: false }, t), ['@nik']);
});
test('без фото и видео раскладка не ломается', () => {
  const tl = buildTimeline({ ...P, subs: false }, []); assert.ok(tl.shots.every(x => x.item === null)); assert.ok(Math.abs(tl.total - 35) < 1e-6);
});
test('текст для озвучки: слова вслух или надпись, секунды подряд без дыр и до конца ролика', () => {
  const sc = scenes.map((s, i) => i === 1 ? { ...s, say: ' Проверь ферритин\n вместе с врачом ' } : s), tl = buildTimeline({ ...P, scenes: sc, subs: false }, media), L = voLines(tl), rows = voText(L).split('\n\n');
  assert.deepEqual(L.map(l => l.t), ['Почему нет сил зимой', 'Проверь ферритин вместе с врачом', 'И сон', 'Сохрани себе']);
  const T = rows.map(r => r.match(/^(\d+:\d\d)–(\d+:\d\d) \S/)); assert.ok(T.every(Boolean));
  assert.equal(T[0][1], '0:00'); assert.equal(T.at(-1)[2], '0:35'); T.slice(1).forEach((t, i) => assert.equal(t[1], T[i][2]));
});
test('предупреждение, когда вслух за это время не успеть', () => {
  const L = n => [{ a: 0, b: 30, t: Array(n).fill('слово').join(' ') }];
  assert.equal(voFast(L(70), 30), false); assert.equal(voFast(L(80), 30), true);
});
