// 저녁의 느린 가락. 뜯는 현 하나로 켜고, 틀 때마다 순서와 꾸밈과 숨 고르는 길이가 달라진다.
import { Random } from '../core/random.js';
import { TAU, clamp, lerp } from '../core/math.js';
import { Filter } from './synth.js';

/** 류트 통의 울림. [진동수, 날카로움, 세기] */
const BODY = [[118, 9, 0.85], [207, 13, 0.75], [305, 15, 0.55], [470, 14, 0.44], [742, 12, 0.32], [1250, 8, 0.24], [2200, 6, 0.14]];

/**
 * 손끝으로 뜯은 현 하나. 줄을 한 점에서 당겼다 놓은 모양을 지연선에 넣고, 돌 때마다 높은 소리부터 조금씩 잃는다.
 * bright(0..1)는 뜯는 세기, hold는 여운의 길이다.
 */
export function pluck(r, hz, { rate = 24000, seconds = 3.4, bright = 0.3, hold = 1 } = {}) {
  const n = Math.ceil(rate * seconds), string = new Float32Array(n), at = r.range(0.13, 0.19), long = clamp(4.4 * (147 / hz) ** 0.22, 1.6, 6) * hold;
  // 줄은 위아래와 앞뒤로 따로 떤다. 앞뒤 떨림은 작지만 오래 남는다.
  for (const [detune, share, stay] of [[1, 0.68, 0.6], [1 + r.range(0.0004, 0.0010), 0.34, 1]]) {
    const f = hz * detune, w = (TAU * f) / rate, a = clamp(lerp(0.40, 0.20, bright) * (hz / 220) ** -0.45, 0.08, 0.5), lag = Math.atan2(a * Math.sin(w), 1 - a * Math.cos(w)) / w, total = rate / f - lag;
    let size = Math.floor(total - 0.3); const part = total - size, c = (1 - part) / (1 + part), line = new Float64Array(size), g = 10 ** (-3 / (long * stay * f));
    const soft = 1 - Math.exp((-TAU * lerp(1100, 4200, bright)) / rate); let s1 = 0, s2 = 0; const edge = at * size; for (let k = 0; k < size * 3; k++) { const x = (k % size < edge ? 1 - at : -at) + (r.next() * 2 - 1) * 0.05; s1 += (x - s1) * soft; s2 += (s1 - s2) * soft; line[k % size] = s2; }
    let i = 0, lp = 0, x1 = 0, y1 = 0; for (let k = 0; k < n; k++) { const x = line[i], y = c * x + x1 - c * y1; x1 = x; y1 = y; lp = (1 - a) * y + a * lp; line[i] = lp * g; if (++i === size) i = 0; string[k] += x * share; }
  }
  const touch = new Filter(rate, 900, 0.8), out = new Float32Array(n), close = Math.round(rate * 0.25), rise = rate * 0.0018;
  for (let i = 0; i < n; i++) { if (i < rate * 0.03) touch.run((r.next() * 2 - 1) * Math.exp(-i / (rate * 0.004))); string[i] = string[i] * Math.min(1, i / rise) + (i < rate * 0.03 ? touch.band * 0.3 : 0); out[i] = string[i] * 0.42; }
  for (const [f, q, a] of BODY) new Filter(rate, f * r.range(0.99, 1.01), q).addBand(string, out, a * 0.8); for (let i = 1; i <= close; i++) out[n - i] *= i / close;
  let sum = 0; const m = Math.min(n, Math.round(rate * 0.4)); for (let i = 0; i < m; i++) sum += out[i] * out[i]; const k = 0.075 / Math.sqrt(sum / m); for (let i = 0; i < n; i++) out[i] *= k; return out;
}

// 마디는 세 박이다. 가락은 [음, 박], 받침은 마디마다 [낮은 음, 가운데 음, 위 음].
const PHRASES = {
  A: { low: [[50, 57, 65], [48, 55, 64], [41, 53, 60], [45, 52, 60]], tune: [[69, 2], [72, 1], [67, 2], [64, 1], [65, 1], [67, 1], [69, 1], [64, 3]] },
  B: { low: [[50, 57, 65], [43, 55, 62], [48, 55, 64], [45, 52, 60]], tune: [[69, 2], [72, 1], [74, 2], [76, 1], [72, 1], [71, 1], [67, 1], [69, 3]] },
  C: { low: [[38, 57, 62], [45, 57, 64], [43, 55, 62], [41, 53, 60]], tune: [[74, 1.5], [76, 0.5], [77, 1], [76, 2], [72, 1], [74, 1], [71, 1], [67, 1], [69, 3]] },
  D: { low: [[41, 53, 60], [48, 55, 60], [43, 50, 59], [38, 50, 57]], tune: [[65, 2], [69, 1], [67, 1], [65, 1], [64, 1], [62, 2], [60, 1], [62, 3]] },
};
const FORMS = [['A', 'D'], ['A', 'B', 'D'], ['C', 'D'], ['A', 'B', 'C', 'D'], ['B', 'C', 'D']];
/** 이 가락에 쓰이는 음. 음마다 현 소리를 하나씩 미리 만든다. */
export const NOTES = [...new Set(Object.values(PHRASES).flatMap((p) => [...p.low.flat(), ...p.tune.flatMap(([n]) => [n, n + 12 <= 81 ? n + 12 : n])]))].sort((a, b) => a - b);

/** 한 번 켤 가락을 짠다. notes는 { at(초), note, loud(0..1), pan }이고 때의 순서로 늘어선다. */
export function compose(seed) {
  const r = new Random(seed * 17 + 3), beat = r.range(0.80, 0.94), notes = [], add = (at, note, loud, pan) => notes.push({ at, note, loud: loud * (note < 44 ? 0.78 : 1), pan }); // 가장 낮은 줄은 바람 속에서 웅웅거리지 않게 살살 뜯는다
  let t = 0.2;
  const [root, fifth, third] = PHRASES.D.low[3]; [root, fifth, third, 62].forEach((n, k) => add(t + k * beat * 0.72, n, 0.34 + 0.05 * k, -0.15)); t += beat * 5;
  const form = r.pick(FORMS); form.forEach((name, order) => {
    const { low, tune } = PHRASES[name], end = order === form.length - 1, lift = name !== 'C' && order > 0 && r.next() < 0.3 ? 12 : 0, sway = r.range(0, TAU); let b = 0;
    const when = (x) => t + beat * (x + 0.14 * Math.sin((x / 12) * TAU + sway) + (x > 9 ? (x - 9) ** 2 * (end ? 0.10 : 0.05) : 0)); // 마디가 끝날수록 느려진다
    for (const [note, long] of tune) { const n = note + (lift && NOTES.includes(note + lift) ? lift : 0), strong = b % 3 === 0, on = when(b) + 0.028 + r.bell() * 0.014; if (long >= 2 && r.next() < 0.28 && NOTES.includes(n - 2)) { add(on - 0.09, n - 2, 0.26, 0.12); } add(on, n, (strong ? 0.48 : 0.41) * r.range(0.88, 1.08) * (n > 70 ? 0.82 : 1), 0.12); b += long; }
    low.forEach(([a, m, h], bar) => { const x = bar * 3; add(when(x) + r.bell() * 0.01, a, r.range(0.40, 0.50), -0.18); if (r.next() < 0.85) add(when(x + 1) + r.bell() * 0.016, m, r.range(0.24, 0.34), -0.1); if (r.next() < 0.72) add(when(x + (r.next() < 0.5 ? 2 : 1.5)) + r.bell() * 0.016, h, r.range(0.22, 0.32), -0.02); });
    if (end) [38, 50, 57, 62].forEach((n, k) => add(when(12) + 0.5 + k * r.range(0.20, 0.27), n, 0.34 - 0.03 * k, -0.1)); t = when(12) + beat * r.range(1.2, 2.8);
  });
  notes.sort((a, b) => a.at - b.at); return { notes, seconds: notes[notes.length - 1].at + 4 };
}
