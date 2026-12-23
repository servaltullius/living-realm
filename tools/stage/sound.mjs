// 소리를 하나씩 WAV로 뽑고 재는 도구.
//   node tools/stage/sound.mjs                  모든 소리를 만들어 크기, 봉우리, 이음매의 튐, 만드는 시간을 잰다
//   node tools/stage/sound.mjs robin fire       그 소리를 .shots/snd_<이름>.wav로 뽑는다. 변형은 차례로 이어 붙인다
//   node tools/stage/sound.mjs walk:gravel      그 땅을 걷는 발소리(run:gravel은 뛰는 소리)
//   node tools/stage/sound.mjs music:3          음악 한 번. 숫자는 씨앗이다
// 게임에서 섞여 들리는 소리는 tools/stage/sound.js의 listen으로 뽑는다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SOUNDS } from '../../src/audio/sound.js';
import { bake, Filter } from '../../src/audio/synth.js';
import { compose, NOTES } from '../../src/audio/music.js';
import { Random } from '../../src/core/random.js';
import { encodeWav } from './sound.js';

const SHOTS = fileURLToPath(new URL('../../.shots/', import.meta.url)), RATE = 48000; const db = (x) => (20 * Math.log10(x || 1e-9)).toFixed(1);
/** 48kHz로 옮긴다. */
const resample = (d, rate) => { const k = rate / RATE, out = new Float32Array(Math.floor((d.length - 1) / k)); for (let i = 0; i < out.length; i++) { const x = i * k, q = Math.floor(x); out[i] = d[q] + (d[q + 1] - d[q]) * (x - q); } return out; };
/** 귀의 민감도를 넣은 평균 크기(LUFS 어림). 가장 큰 0.4초와 전체를 준다. */
function loudness(channels, rate) {
  const w = Math.round(rate * 0.4), power = []; for (const d of channels) { const cut = new Filter(rate, 38, 0.5), shelf = new Filter(rate, 1500, 0.707); for (let i = 0; i < d.length; i++) { cut.run(d[i]); const x = cut.high; shelf.run(x); const y = x + shelf.high * 0.585; power[i] = (power[i] ?? 0) + y * y; } }
  let sum = 0, all = 0, best = 0; for (let i = 0; i < power.length; i++) { sum += power[i]; all += power[i]; if (i >= w) sum -= power[i - w]; best = Math.max(best, sum); } return { most: 10 * Math.log10(best / Math.min(w, power.length) + 1e-12) - 0.7, mean: 10 * Math.log10(all / power.length + 1e-12) - 0.7 };
}
/** 이음매에서 표본이 뛰는 크기를 다른 곳의 가장 큰 뜀에 견준다. 1보다 크면 튀는 소리가 난다. */
function seamJump(d) { let most = 0; for (let i = 1; i < d.length; i++) most = Math.max(most, Math.abs(d[i] - d[i - 1])); return Math.abs(d[0] - d[d.length - 1]) / most; }
function save(name, channels, rate) { mkdirSync(SHOTS, { recursive: true }); const file = `${SHOTS}snd_${name}.wav`; writeFileSync(file, encodeWav(channels, rate)); const l = loudness(channels, rate); console.log(`${file}  ${(channels[0].length / rate).toFixed(1)}초  평균 ${l.mean.toFixed(1)} LUFS  최대 ${l.most.toFixed(1)} LUFS  봉우리 ${db(channels.reduce((m, d) => d.reduce((a, x) => Math.max(a, Math.abs(x)), m), 0))} dBFS`); }
const add = (out, d, at, gain, rate = 1) => { const s = Math.round(at * RATE); for (let i = 0; ; i++) { const x = i * rate, q = Math.floor(x); if (q + 1 >= d.length || s + i >= out.length) return; out[s + i] += (d[q] + (d[q + 1] - d[q]) * (x - q)) * gain; } };

/** 게임의 footstep과 같은 짜임으로 걷는다. 뒤꿈치와 앞꿈치를 따로 골라 겹친다. */
function walk(surface, run, steps = 16) {
  const r = new Random(5), beat = run ? 0.36 : 0.53, out = new Float32Array((steps * beat + 0.8) * RATE), all = Object.fromEntries(['heel', 'toe'].map((p) => [p, SOUNDS[`${surface}.${p}`].map((_, i) => bake(SOUNDS, `${surface}.${p}`, i).data[0])])), last = { heel: -1, toe: -1 };
  for (let k = 0; k < steps; k++) { const t = 0.1 + k * beat + r.bell() * 0.022, tone = r.range(0.94, 1.06), gap = run ? r.range(0.028, 0.05) : r.range(0.09, 0.13); for (const [part, at, gain] of [['heel', t, 1], ['toe', t + gap, run ? 1 : r.range(0.62, 0.92)]]) { let i = last[part]; while (i === last[part]) i = r.int(0, all[part].length - 1); last[part] = i; add(out, all[part][i], at, gain * r.range(0.82, 1.14), tone * r.range(0.985, 1.015)); } } return out;
}
function music(seed) {
  const { notes, seconds } = compose(seed), out = [0, 1].map(() => new Float32Array(Math.ceil(seconds * RATE))), kept = new Map();
  for (const n of notes) { if (!kept.has(n.note)) { const s = bake(SOUNDS, 'string', NOTES.indexOf(n.note)); kept.set(n.note, resample(s.data[0], s.rate)); }; const cut = new Filter(RATE, 900 + 6500 * n.loud ** 1.5, 0.6), d = kept.get(n.note).map((x) => cut.run(x)); add(out[0], d, n.at, n.loud * (1 - n.pan)); add(out[1], d, n.at, n.loud * (1 + n.pan)); } return out;
}

const asked = process.argv.slice(2);
if (asked.length) for (const word of asked) {
  const [name, arg] = word.split(':');
  if (name === 'walk' || name === 'run') save(`${name}_${arg}`, [walk(arg, name === 'run')], RATE);
  else if (name === 'music') save(`music_${arg ?? 1}`, music(Number(arg ?? 1)), RATE);
  else if (SOUNDS[name]) { const parts = SOUNDS[name].map((_, i) => bake(SOUNDS, name, i)), { rate } = parts[0], wide = parts[0].data.length, gap = parts.length > 1 ? Math.round(rate * 0.35) : 0, out = Array.from({ length: wide }, () => new Float32Array(parts.reduce((n, p) => n + p.data[0].length + gap, 0))); let at = 0; for (const p of parts) { p.data.forEach((d, c) => out[c].set(d, at)); at += p.data[0].length + gap; } save(name, out, rate); }
  else { console.error(`그런 소리가 없습니다: ${name}\n있는 소리: ${Object.keys(SOUNDS).join(' ')}`); process.exitCode = 1; }
} else {
  let total = 0, bytes = 0; const rows = Object.keys(SOUNDS).map((name) => { const t = performance.now(), all = SOUNDS[name].map((_, i) => bake(SOUNDS, name, i)), ms = performance.now() - t; total += ms; const flat = all.flatMap((s) => s.data), l = all.map((s) => loudness(s.data, s.rate).most); bytes += flat.reduce((n, d) => n + d.byteLength, 0); if (flat.some((d) => d.some((x) => !Number.isFinite(x)))) throw new Error(`${name}: 셀 수 없는 값이 있습니다`); return { 이름: name, 변형: all.length, 초: +(all.reduce((n, s) => n + s.data[0].length / s.rate, 0) / all.length).toFixed(2), 'LUFS 최소': +Math.min(...l).toFixed(1), 'LUFS 최대': +Math.max(...l).toFixed(1), 봉우리: +db(Math.max(...flat.map((d) => d.reduce((m, x) => Math.max(m, Math.abs(x)), 0)))), 이음매: all[0].loop ? +Math.max(...flat.map(seamJump)).toFixed(3) : '', ms: +ms.toFixed(1) }; });
  console.table(rows); console.log(`모두 ${total.toFixed(0)}ms, ${(bytes / 2 ** 20).toFixed(1)}MB`);
}
