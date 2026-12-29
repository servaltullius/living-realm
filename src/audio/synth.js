// 소리의 재료. 녹음 없이 수식으로 표본 배열을 만드는 순수 함수만 둔다. 브라우저와 Node에서 똑같이 돈다.
// 만든 것은 { rate, data: [Float32Array], loop }이고 data가 둘이면 왼쪽과 오른쪽이다.
import { Random } from '../core/random.js';
import { TAU, clamp, lerp, saturate, smoothstep } from '../core/math.js';

export const FULL = 48000; // 바삭한 소리
const AIR = 32000;         // 새, 물, 불, 잎
const STRING = 24000;      // 뜯는 현
const LOW = 16000;         // 풀벌레, 벽 너머의 말소리와 가락

export const dB = (x) => 10 ** (x / 20);
const pick = (r, [a, b]) => a * (b / a) ** r.next(); // 진동수와 시간은 비율로 고르게 뽑는다
const make = (rate, seconds) => new Float32Array(Math.ceil(rate * seconds));

// ── 도구 ──────────────────────────────────────────────────────────────
/** 상태 변수 필터. run 뒤에 low, band, high를 읽는다. 진동수를 돌리는 중에 바꿔도 터지지 않는다. */
export class Filter {
  constructor(rate, hz, q = 0.707) { this.rate = rate; this.s1 = this.s2 = this.low = this.band = this.high = 0; this.set(hz, q); }
  set(hz, q = this.q) {
    this.q = q; const g = Math.tan((Math.PI * Math.min(hz, this.rate * 0.47)) / this.rate), k = 1 / q;
    this.k = k; this.a1 = 1 / (1 + g * (g + k)); this.a2 = g * this.a1; this.a3 = g * this.a2;
  }
  run(x) {
    const v3 = x - this.s2, v1 = this.a1 * this.s1 + this.a2 * v3, v2 = this.s2 + this.a2 * this.s1 + this.a3 * v3;
    this.s1 = 2 * v1 - this.s1; this.s2 = 2 * v2 - this.s2; this.low = v2; this.band = v1 * this.k; this.high = x - this.band - v2; return v2;
  }
  /** x를 통째로 걸러 띠만 out에 gain배로 더한다. 한 표본씩 돌리는 것보다 훨씬 빠르다. */
  addBand(x, out, gain) {
    const { a1, a2, a3 } = this, g = gain * this.k; let { s1, s2 } = this; for (let i = 0; i < x.length; i++) { const v3 = x[i] - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3; s1 = 2 * v1 - s1; s2 = 2 * v2 - s2; out[i] += v1 * g; } this.s1 = s1; this.s2 = s2;
  }
}

/** 곧 스러지는 울림 하나를 더한다. 흙 알갱이부터 종까지 두드린 것은 모두 이것의 모임이다. wrap이면 끝을 넘은 울림이 처음으로 돌아온다. */
function ring(out, rate, at, hz, decay, amp, phase = 0, wrap = false) {
  if (hz > rate * 0.46) return; const w = (TAU * hz) / rate, d = Math.exp(-1 / (decay * rate)), c = 2 * d * Math.cos(w), dd = d * d;
  let i = Math.round(at * rate), y1 = amp * Math.sin(phase), y2 = (amp * Math.sin(phase - w)) / d; const n = Math.ceil(decay * rate * 7);
  for (let k = 0; k < n; k++, i++) { if (i >= out.length) { if (!wrap) return; i -= out.length; } if (i >= 0) out[i] += y1; const y = c * y1 - dd * y2; y2 = y1; y1 = y; }
}

/**
 * 마르고 바삭한 터짐. 맑은 울림을 쓰면 물방울처럼 젖어 들리므로, 뾰족한 튐을 잘게 뿌려 색이 다른 넓은 필터로 거른다.
 * bursts는 [때, 세기, 길이(초), 튐의 수], colors는 [진동수, 날카로움, 세기]다. 터짐마다 두 색을 골라 섞는다.
 */
function crisp(out, rate, r, bursts, colors) {
  const lanes = colors.map(([hz, q, a]) => ({ x: new Float32Array(out.length), f: new Filter(rate, hz, q), a }));
  for (const [at, amp, long, n] of bursts) {
    const one = r.pick(lanes).x, two = r.pick(lanes).x, mix = r.next();
    for (let k = 0; k < n; k++) { const u = k ? -Math.log(1 - 0.98 * r.next()) * 0.35 : 0, i = Math.round((at + u * long) * rate), v = amp * r.sign() * (0.25 + 0.75 * r.next()) * Math.exp(-u * 1.2); if (i < 0 || i + 1 >= out.length) continue; one[i] += v * mix; two[i] += v * (1 - mix); one[i + 1] -= v * mix * 0.4; }
  }
  for (const { x, f, a } of lanes) f.addBand(x, out, a);
}

/** 되풀이되는 매끈한 흔들림 0..1. cycles는 한 바퀴 안의 마디 수다. */
function sway(r, cycles) {
  const v = Array.from({ length: Math.max(3, Math.round(cycles)) }, () => r.next()), n = v.length;
  return (t) => { const x = (((t % 1) + 1) % 1) * n, i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return v[i % n] + (v[(i + 1) % n] - v[i % n]) * u; };
}

/** 이어지는 꼬리를 앞머리에 겹쳐 이음매를 없앤다. 잡음끼리는 서로 무관하므로 세기의 제곱합을 지킨다. */
function seam(buf, length) {
  const out = buf.slice(0, length), over = buf.length - length;
  for (let i = 0; i < over; i++) { const a = ((i + 0.5) / over) * (Math.PI / 2); out[i] = buf[i] * Math.sin(a) + buf[length + i] * Math.cos(a); } return out;
}

/** 가장 큰 50ms의 세기를 loud(dB)로 맞추고 봉우리가 top(dB)을 넘지 않게 한다. */
function level(data, rate, loud, top = -1.5) {
  const w = Math.max(1, Math.round(rate * 0.05)); let peak = 0, best = 0, sum = 0;
  for (const ch of data) { sum = 0; for (let i = 0; i < ch.length; i++) { const x = ch[i]; peak = Math.max(peak, Math.abs(x)); sum += x * x; if (i >= w) sum -= ch[i - w] ** 2; best = Math.max(best, sum); } }
  const k = Math.min(dB(loud) / Math.sqrt(best / w || 1e-9), dB(top) / (peak || 1)); for (const ch of data) for (let i = 0; i < ch.length; i++) ch[i] *= k; return data;
}

/** hz보다 낮은 쏠림을 걷고 끝을 조용히 닫는다. tail이 0이면 되풀이되는 소리라서 필터를 끝부분으로 데워 이음매를 잇는다. */
function finish(out, rate, hz = 32, tail = 0.02) {
  const f = new Filter(rate, hz); if (!tail) for (let i = Math.max(0, out.length - rate); i < out.length; i++) f.run(out[i]); for (let i = 0; i < out.length; i++) { f.run(out[i]); out[i] = f.high; }
  const n = Math.min(out.length, Math.round(tail * rate)); for (let i = 0; i < n; i++) out[out.length - 1 - i] *= i / n; return out;
}
const shot = (out, rate, loud, hz, tail) => ({ rate, data: level([finish(out, rate, hz, tail)], rate, loud) });

/** 방의 울림. 길이가 서로 다른 메아리 여덟 줄을 섞는다. loop이면 끝의 울림이 처음으로 이어진다. */
export function room(x, rate, { size = 1, time = 0.6, bright = 2600, wet = 0.4, loop = false }) {
  const N = 8, lens = Int32Array.from([0.0113, 0.0137, 0.0171, 0.0199, 0.0233, 0.0271, 0.0307, 0.0353], (s) => Math.round(s * size * rate)), base = lens.map((_, k) => lens.subarray(0, k).reduce((a, b) => a + b, 0)), end = base.map((b, k) => b + lens[k]), at = base.slice(), mem = new Float32Array(end[N - 1]);
  const lp = new Float64Array(N), gain = Float64Array.from(lens, (l) => 10 ** ((-3 * l) / (time * rate))), a = 1 - Math.exp((-TAU * bright) / rate);
  const pass = (from, out) => {
    for (let i = from; i < x.length; i++) {
      let s = 0, o = 0; for (let k = 0; k < N; k++) { const v = mem[at[k]], l = lp[k] + (v - lp[k]) * a; lp[k] = l; s += l * gain[k]; o += k & 1 ? -v : v; }
      s = x[i] * 0.35 - (s * 2) / N; for (let k = 0; k < N; k++) { const j = at[k]; mem[j] = s + lp[k] * gain[k]; at[k] = j + 1 === end[k] ? base[k] : j + 1; } if (out) out[i] = x[i] * (1 - wet) + o * wet;
    }
  };
  if (loop) pass(Math.max(0, x.length - Math.round(time * rate)), null); const out = new Float32Array(x.length); pass(0, out); return out;
}

// ── 발소리 ────────────────────────────────────────────────────────────
// 땅마다 무엇이 얼마나 들리는지. thud는 몸무게의 낮은 울림, tock은 굽의 단단한 닿음, rub은 발바닥의 쓸림, slip은 알갱이가 미끄러지며 터지는 횟수와 세기와 길이, soft는 닿을 때의 무름, give는 발이 꺼지는 길이, toe는 앞꿈치가 뒤꿈치보다 큰 정도(dB), cap은 알갱이 하나가 튈 수 있는 세기(큰 돌 몇이 한 걸음을 삼키지 않게)다.
const GROUND = {
  dirt:   { thud: 0.19, thudHz: 74, tock: 0.018, rub: 0.20, rubHz: [480, 2180], slips: 20, slip: 0.50, slipMs: [1, 5], dust: 480, dustAmp: 0.09, colors: [[1250, 0.8, 1], [2400, 0.8, 1], [4200, 0.8, 0.75], [7200, 0.8, 0.4]], soft: 2.2, give: 1.3, loud: -24.5, toe: -8, cap: 0.105 },
  gravel: { thud: 0.14, thudHz: 80, tock: 0.012, rub: 0.16, rubHz: [750, 3300], slips: 24, slip: 1.0, slipMs: [3, 13], dust: 640, dustAmp: 0.15, colors: [[900, 1.1, 0.9], [1800, 1.0, 1.1], [3100, 0.9, 1.1], [5200, 0.8, 0.8], [8400, 0.7, 0.45]], soft: 3.4, give: 1.6, loud: -25, toe: -8, cap: 0.155 },
  grass:  { thud: 0.19, thudHz: 62, tock: 0, rub: 0.50, rubHz: [1000, 4200], slips: 8, slip: 0.17, slipMs: [0.6, 2.4], dust: 140, dustAmp: 0.045, colors: [[2100, 0.8, 1], [3800, 0.8, 1], [6600, 0.8, 0.6]], soft: 5, give: 1.9, loud: -27.5, toe: -8, cap: 0.12 },
  sand:   { thud: 0.19, thudHz: 60, tock: 0, rub: 0.66, rubHz: [480, 2600], slips: 6, slip: 0.14, slipMs: [0.6, 2], dust: 900, dustAmp: 0.06, colors: [[2000, 0.7, 1], [4200, 0.7, 1], [7400, 0.7, 0.6]], soft: 3.8, give: 1.9, loud: -27, toe: -7.5, cap: 0.10 },
};

/**
 * 몸무게가 실리는 모양. 발은 굴러가며 닿으므로 알갱이는 쿵 소리보다 늦게 차오르고 천천히 가라앉는다.
 * 이것이 빠르면 발소리가 아니라 터지는 소리로 들린다.
 */
const press = (r, toe, give, soft = 1) => {
  const rise = (toe ? r.range(0.026, 0.046) : r.range(0.022, 0.034)) * Math.sqrt(soft), fall = (toe ? r.range(0.040, 0.064) : r.range(0.030, 0.046)) * give, bump = toe ? 0 : r.range(0.15, 0.4), late = r.range(0.055, 0.085);
  return (t) => (t < 0 ? 0 : (t < rise ? smoothstep(0, rise, t) : Math.exp(-(t - rise) / fall)) * (1 - bump) + bump * Math.exp(-(((t - late) / 0.03) ** 2)));
};
/** 누르는 힘이 큰 때에 더 많이 뽑히는 시각. */
const during = (r, force, span) => () => { for (let i = 0; i < 40; i++) { const t = r.next() ** 1.3 * span; if (r.next() < force(t)) return t; } return r.next() * span * 0.3; };

/** 굽과 바닥이 닿을 때의 낮은 울림. 북소리처럼 맑아지지 않게 잡음을 섞어 밀고, 총소리처럼 터지지 않게 높은 쪽은 미리 걷는다. loose면 부서지는 땅이라 13ms에 걸쳐 천천히 실린다. */
function weight(out, rate, r, amp, hz, toe, soft = 1, loose = false) {
  const push = (loose ? (toe ? 0.022 : 0.018) * r.range(0.78, 1.12) : toe ? 0.018 : 0.013) * Math.sqrt(soft), k = r.range(0.86, 1.18), modes = [[hz * k, 1.5, 1], [hz * k * r.range(1.8, 2.2), 1.3, 0.75], [hz * k * r.range(3.3, 4.2), 1.2, toe ? 0.35 : loose ? 0.42 : 0.8]].map(([f, q, a]) => [new Filter(rate, f, q), a]), round = new Filter(rate, hz * 3.2, 0.6);
  const n = Math.min(out.length, Math.round(rate * 0.2)); for (let i = 0; i < n; i++) { const t = i / rate, x = t < push * 7 ? round.run(((loose ? 0.2 : 0.7) + 3.4 * (r.next() * 2 - 1)) * (t / push) * Math.exp(1 - t / push) * (loose ? smoothstep(0, 0.013, t) : 1)) : 0; let y = 0; for (const [f, a] of modes) { f.run(x); y += f.band * a; } out[i] += y * amp; }
}

/** 한 번 닿는 소리. toe가 참이면 앞꿈치다. */
function contact(r, kind, toe) {
  const g = GROUND[kind], rate = FULL, span = (toe ? 0.24 : 0.19) * Math.sqrt(g.give), out = make(rate, span * 1.5), loose = !!g.cap, force = press(r, toe, g.give * (loose ? r.range(0.92, 1.46) : 1), g.soft * (loose ? r.range(0.86, 1.38) : 1)), rich = r.range(0.45, 1.7), tint = r.range(0.80, 1.24); // 걸음마다 밟는 땅이 다르다
  weight(out, rate, r, g.thud * (loose ? (toe ? 0.45 : r.range(0.62, 1.16)) : toe ? 0.30 : 1), g.thudHz * (toe ? 1.12 : 1), toe, g.soft, loose);
  if (g.tock) { const n = Math.round(rate * 0.05), a = new Filter(rate, r.range(330, 520), 1.4), b = new Filter(rate, r.range(900, 1500), 1.2), fall = toe ? 0.006 : 0.0035; for (let i = 0; i < n; i++) { const x = (r.next() * 2 - 1) * Math.exp(-i / rate / fall) * Math.min(1, i / 30); a.run(x); b.run(x); out[i] += (a.band * 2.2 + b.band) * g.tock * (toe ? 0.35 : 1); } }
  const wide = new Filter(rate, g.rubHz[0], 0.6), high = new Filter(rate, g.rubHz[1], 0.55), uneven = sway(r, span * 60), slide = r.range(0.8, 1.25);
  for (let i = 0; i < out.length; i++) { const t = i / rate, f = force(t); if ((i & 63) === 0) high.set(g.rubHz[1] * slide * (0.75 + 0.5 * f)); wide.run(r.next() * 2 - 1); high.run(wide.high); out[i] += high.low * g.rub * f ** 0.9 * (0.45 + 0.9 * uneven(t / span)); }
  const when = during(r, force, span), bursts = []; for (let k = Math.round(g.slips * rich * (toe ? 1.15 : 1)); k > 0; k--) { const at = when(), ms = pick(r, g.slipMs); bursts.push([at, g.slip * (0.10 + r.next() ** 2.2) * (toe ? 0.8 : 1), ms / 1000, Math.round(3 + ms * r.range(2, 6))]); } for (let k = Math.round(g.dust * rich); k > 0; k--) bursts.push([when(), g.dustAmp * (0.1 + r.next() ** 3), 0.0004, 2]);
  if (kind === 'grass') for (let k = r.int(0, 7); k > 0; k--) bursts.push([when(), r.range(0.15, 0.6), pick(r, [0.0008, 0.004]), r.int(4, 14)]); // 마른 잎이 섞여 밟힌다
  const grit = loose ? make(rate, span * 1.5) : out; crisp(grit, rate, r, bursts, g.colors.map(([hz, q, a]) => [hz * tint, q, a * r.range(0.7, 1.2)]));
  if (loose) { const edge = new Filter(rate, r.range(3600, 5900), 0.61), rise = r.range(0.040, 0.080); for (let i = 0; i < out.length; i++) out[i] += g.cap * Math.tanh(edge.run(grit[i]) / g.cap) * smoothstep(0.010, rise, i / rate); }
  return shot(out, rate, g.loud + (toe ? g.toe : 0) + 2 * r.bell(), 34, 0.03);
}

/** 나무 바닥. 굽이 널을 두드리는 단단한 소리가 먼저고 그 아래 빈 곳이 짧게 운다. 음이 또렷하면 악기로, 낮은 울림이 크면 공 튀는 소리로 들리므로 울림을 짧고 어긋나게 두고 낮은 쪽을 줄인다. */
function plank(r, toe) {
  const rate = FULL, out = make(rate, 0.34), hard = toe ? r.range(0.0009, 0.0015) : r.range(0.00016, 0.00030), hit = make(rate, 0.03);
  for (let i = 0; i < hit.length; i++) { const t = i / rate; hit[i] = Math.exp(-((t - hard * 2.5) ** 2) / (hard * hard)) + (r.next() * 2 - 1) * (toe ? 0.10 : 0.55) * Math.min(1, t / 0.0003) * Math.exp(-t / (toe ? 0.007 : 0.0028)); }
  for (const [hz0, fall, a] of [[178, 0.009, 0.16], [241, 0.0085, 0.26], [322, 0.009, 0.42], [418, 0.009, 0.6], [547, 0.009, 0.7], [705, 0.008, 0.8], [921, 0.0072, 0.8], [1230, 0.0060, 0.8], [1640, 0.0048, 0.75], [2210, 0.0036, 0.7], [3050, 0.0028, 0.6], [4400, 0.0020, 0.5]]) { const hz = hz0 * r.range(0.95, 1.05), d = Math.exp(-1 / (fall * r.range(0.7, 1.3) * rate)), c = 2 * d * Math.cos((TAU * hz) / rate), gain = (a * r.range(0.35, 1.25) * Math.sin((TAU * hz) / rate)) / (1 + hard * rate * 0.12); let y1 = 0, y2 = 0; for (let i = 0; i < out.length; i++) { const y = c * y1 - d * d * y2 + (i < hit.length ? hit[i] * gain : 0); y2 = y1; y1 = y; out[i] += y; } }
  weight(out, rate, r, toe ? 0.3 : 0.45, 110, toe, 1.2); const when = during(r, press(r, toe, 1.1), 0.18), bursts = []; if (!toe) bursts.push([0.0006, 22, 0.0045, 30]); for (let k = r.int(18, 46); k > 0; k--) bursts.push([when(), (toe ? 0.6 : 1.5) * r.next() ** 2, pick(r, [0.0004, 0.002]), r.int(2, 6)]); crisp(out, rate, r, bursts, [[1600, 0.8, 1], [3000, 0.8, 1], [5600, 0.8, 0.6]]); // 널에 앉은 모래알
  return shot(out, rate, (toe ? -28 : -22) + 2.5 * r.bell(), 45, 0.05);
}

/** 낙엽을 밟는다. */
function litter(r) {
  const out = make(FULL, 0.44), when = during(r, press(r, true, 2.4, 3), 0.32), bursts = []; for (let k = r.int(12, 34); k > 0; k--) bursts.push([when(), 0.08 + 0.9 * r.next() ** 2.4, pick(r, [0.0008, 0.0055]), r.int(3, 18)]); for (let k = r.int(60, 160); k > 0; k--) bursts.push([when(), 0.06 * r.next(), 0.0004, 2]);
  crisp(out, FULL, r, bursts, [[1500, 1, 0.8], [2700, 0.9, 1], [4600, 0.8, 1], [7800, 0.8, 0.8]]); return shot(out, FULL, -27, 400, 0.04);
}

/** 옷이 스치는 소리. 천의 올이 걸리며 세기가 잘게 떨린다. */
function swish(r) {
  const rate = FULL, long = r.range(0.16, 0.34), out = make(rate, long + 0.04), body = new Filter(rate, r.range(900, 1700), 0.6), top = new Filter(rate, r.range(3200, 5600), 0.7), weave = new Filter(rate, r.range(45, 110), 0.7), at = r.range(0.3, 0.6);
  for (let i = 0; i < out.length; i++) { const u = i / rate / long, e = u < 1 ? (u < at ? smoothstep(0, at, u) : 1 - smoothstep(at, 1, u)) : 0, bite = Math.abs(weave.run(r.next() * 2 - 1)) * 8; body.run(r.next() * 2 - 1); if ((i & 127) === 0) top.set((2600 + 3000 * e) * 1.2); top.run(body.high); out[i] = top.low * e * e * (0.45 + bite); }
  return shot(out, rate, -30, 200, 0.02);
}

/** 붙었다 미끄러지는 소리. 가죽과 돌쩌귀가 같은 방법으로 운다. pace(0..1)가 1초의 튐 수, bodies가 울리는 통이다. */
function stick(r, rate, seconds, pace, bodies, rough, shape) {
  const out = make(rate, seconds), fs = bodies.map(([hz, q, a]) => [new Filter(rate, hz * r.range(0.94, 1.06), q), a]); let phase = 0, next = 1, kick = 0;
  for (let i = 0; i < out.length; i++) {
    const u = i / out.length; phase += pace(u) / rate; if (phase >= next) { phase -= next; next = 1 + rough * (r.next() * 2 - 1); kick = (0.55 + 0.9 * r.next()) * shape(u); }
    const x = kick * (1 + 0.4 * (r.next() * 2 - 1)); kick *= 0.82; let y = 0; for (const [f, a] of fs) { f.run(x); y += f.band * a; } out[i] = y;
  }
  return out;
}
function leather(r) {
  const long = r.range(0.09, 0.22), top = r.range(75, 150), up = r.next() < 0.5, out = stick(r, FULL, long, (u) => top * (up ? 0.55 + 0.5 * u : 1.05 - 0.5 * u), [[r.range(420, 640), 4, 1], [r.range(980, 1500), 5, 0.8], [r.range(2100, 3000), 4, 0.35]], 0.5, (u) => Math.sin(Math.PI * u) ** 1.5);
  return shot(out, FULL, -32, 180, 0.02);
}

// ── 연장 ──────────────────────────────────────────────────────────────
/** 모루를 치는 망치. 모루는 하나라서 울림의 높이는 늘 같고, 달군 쇠를 얼마나 비껴 치느냐에 따라 맑거나 둔하다. */
function anvil(r) {
  const rate = FULL, out = make(rate, 1.5), clear = r.range(0.05, 0.7), hit = (at, a) => {
    for (const [hz, fall, g] of [[655, 0.05, 0.45], [1184, 0.13, 0.40], [1660, 0.10, 0.36], [2137, 0.16, 0.42], [2891, 0.13, 0.42], [3290, 0.10, 0.36], [3762, 0.12, 0.40], [4430, 0.08, 0.34], [4988, 0.08, 0.34], [5700, 0.06, 0.30], [6235, 0.06, 0.28], [8120, 0.04, 0.24]]) { const amp = a * g * r.range(0.35, 1.2) * lerp(0.30, 1, clear); ring(out, rate, at, hz, fall * lerp(0.35, 1, clear), amp, r.next()); ring(out, rate, at, hz * 1.0031, fall * 0.8 * lerp(0.35, 1, clear), amp * 0.6, r.next()); }
    const dull = make(rate, 0.12); weight(dull, rate, r, 3.2 * a, 150, false, 0.25); crisp(dull, rate, r, [[0.0004, 7 * a, 0.004, 60], [0.002, 3 * a, 0.016, 60]], [[900, 0.8, 1], [2100, 0.8, 1], [4200, 0.8, 0.7]]); const j = Math.round(at * rate); for (let i = 0; i < dull.length; i++) out[j + i] += dull[i];
  };
  hit(0.002, 1); if (r.next() < 0.35) hit(r.range(0.15, 0.21), 0.16); return shot(out, rate, -20, 120, 0.2); // 망치가 튀어 한 번 더 닿기도 한다
}
/** 괭이가 흙을 찍고 당긴다. */
function hoe(r) {
  const rate = FULL, out = make(rate, 1.0), add = (s, at, a) => { const j = Math.round(at * rate); for (let i = 0; i < s.length && j + i < out.length; i++) out[j + i] += s[i] * a; }, drag = r.range(0.17, 0.24), long = r.range(0.34, 0.5), bursts = [];
  weight(out, rate, r, 2.2, 74, false, 0.8); add(contact(r, 'dirt', false).data[0], 0, 1.6); if (r.next() < 0.4) for (const hz of [2350, 3900, 5700]) ring(out, rate, 0.004, hz * r.range(0.94, 1.06), 0.012, 0.05, r.next()); // 날이 돌에 스친다
  for (let k = r.int(120, 220); k > 0; k--) { const u = r.next(); bursts.push([drag + u * long, 0.55 * Math.sin(Math.PI * u) * (0.1 + r.next() ** 2.4), pick(r, [0.0006, 0.004]), r.int(3, 14)]); } crisp(out, rate, r, bursts, [[620, 0.8, 1], [1300, 0.8, 1], [2600, 0.8, 0.7], [4800, 0.8, 0.35]]); return shot(out, rate, -23, 45, 0.1);
}
/** 비질 한 번. 싸리 가지 여럿이 저마다 땅을 긁는다. */
function sweep(r) {
  const rate = FULL, long = r.range(0.40, 0.52), out = make(rate, long + 0.12), body = new Filter(rate, 1500, 0.5), uneven = sway(r, 26), bursts = [], top = r.range(0.3, 0.5), force = (u) => smoothstep(0, top, u) * (1 - smoothstep(top, 1, u)) ** 0.8;
  for (let i = 0; i < out.length; i++) { const u = i / rate / long, f = u < 1 ? force(u) : 0; if ((i & 63) === 0) body.set(1300 + 2300 * f); body.run(r.next() * 2 - 1); out[i] = body.band * 0.16 * f * (0.4 + 0.9 * uneven(Math.min(1, u))); }
  for (let k = r.int(260, 380); k > 0; k--) { const u = r.next(); bursts.push([u * long, 0.5 * force(u) * (0.15 + r.next() ** 2), pick(r, [0.0004, 0.002]), r.int(2, 7)]); } crisp(out, rate, r, bursts, [[1200, 0.8, 0.7], [2400, 0.8, 1], [4300, 0.8, 0.8], [7200, 0.8, 0.4]]); return shot(out, rate, -27, 250, 0.04);
}

// ── 바람과 잎 ─────────────────────────────────────────────────────────
/** 바람의 몸. 넓은 잡음만 만들고 높낮이와 세기는 틀 때 바람에 맞춰 움직인다. */
function gusts(r) {
  const rate = LOW, length = 11 * rate, buf = new Float32Array(length + rate); let a = 0, b = 0, c = 0;
  for (let i = 0; i < buf.length; i++) { const x = r.next() * 2 - 1; a = 0.985 * a + 0.09 * x; b = 0.90 * b + 0.17 * x; c = 0.55 * c + 0.30 * x; buf[i] = a + b + c; } return { rate, loop: true, data: level([finish(seam(buf, length), rate, 110, 0)], rate, -16) }; // 아주 낮은 웅웅거림은 뺀다
}

/** 바람에 쓸리는 나무. 가지마다 제 때에 부풀었다 가라앉는다. dry는 마른 잎끼리 부딪는 잔 소리의 양, hiss는 쓸림의 양, tufts는 저마다 짧게 떠는 잎 무리의 [1초의 수, 세기]다. 무리가 없으면 고르게 부푸는 쓸림만 남아 파도로 들린다. */
function leaves(r, { seconds, dry, hiss, tufts, hz, loud }) {
  const rate = AIR, length = seconds * rate, buf = new Float32Array(length + rate);
  for (let b = 0; b < 4; b++) {
    const mid = new Filter(rate, 1000, 0.45), base = new Filter(rate, 260, 0.6), home = pick(r, hz), slow = sway(r, seconds * r.range(0.3, 0.55)), quick = sway(r, seconds * r.range(1.1, 1.9)); let e = 0, p0 = 0, p1 = 0, p2 = 0;
    for (let i = 0; i < buf.length; i++) { if ((i & 63) === 0) { const t = i / length; e = (0.5 + 0.5 * slow(t)) * (0.6 + 0.4 * quick(t)); mid.set(home * (0.7 + 0.75 * e)); } const x = r.next() * 2 - 1; p0 = 0.99765 * p0 + x * 0.099; p1 = 0.963 * p1 + x * 0.2965; p2 = 0.57 * p2 + x * 1.0527; base.run(p0 + p1 + p2 + x * 0.1848); mid.run(base.high); buf[i] += mid.band * e * hiss; }
  }
  const out = seam(buf, length); for (let k = Math.round(seconds * tufts[0]); k > 0; k--) {
    const n = Math.round(rate * pick(r, [0.048, 0.29])), from = r.int(0, length - 1), tone = new Filter(rate, pick(r, [1800, 5800]), 0.95), floor = new Filter(rate, 1300, 0.6), shake = sway(r, (n / rate) * r.range(24, 55)), a = tufts[1] * r.range(0.6, 3.6); let e = 0, goal = 0;
    for (let i = 0, j = from; i < n; i++) { if ((i & 31) === 0) { const u = i / n; goal = a * Math.sin(Math.PI * u) * (0.18 + 1.8 * shake(u) ** 2); } e += (goal - e) * 0.06; floor.run(r.next() * 2 - 1); tone.run(floor.high); out[j] += tone.band * e; if (++j === length) j = 0; }
  }
  const swell = sway(r, seconds * 0.5), beat = sway(r, seconds * 2.3), bursts = []; for (let k = Math.round(dry * seconds); k > 0; k--) { const t = r.next(); if (r.next() < (0.08 + swell(t) ** 1.5) * (0.35 + 0.65 * beat(t))) bursts.push([t * (seconds - 0.02), 0.63 * (0.04 + r.next() ** 5), pick(r, [0.0006, 0.004]), r.int(2, 8)]); }
  crisp(out, rate, r, bursts, [[1700, 0.9, 0.9], [2900, 0.9, 1], [4700, 0.8, 0.9], [7600, 0.8, 0.6]]); return { rate, loop: true, data: level([out], rate, loud) };
}

/** 마른 잎 하나가 땅을 긁으며 굴러간다. */
function skitter(r) {
  const rate = AIR, long = r.range(0.6, 1.7), out = make(rate, long + 0.3), bursts = []; let t = 0.02, run = 0;
  while (t < long) { if (run <= 0) { run = r.int(3, 12); t += r.range(0.02, 0.18); } run--; t += pick(r, [0.010, 0.050]); const u = clamp(t / long, 0, 1); bursts.push([t, (0.15 + 0.85 * r.next() ** 1.5) * smoothstep(0, 0.25, u) * (1 - smoothstep(0.45, 1.05, u)), pick(r, [0.002, 0.014]), r.int(5, 26)]); }
  crisp(out, rate, r, bursts, [[r.range(1100, 1700), 1.4, 0.8], [r.range(2200, 3200), 1.2, 1], [r.range(4200, 6200), 1, 0.8]]); return shot(out, rate, -27, 400, 0.05);
}

// ── 풀벌레와 새 ───────────────────────────────────────────────────────
/** 귀뚜라미가 날개를 한 번 비비는 소리. 음이 살짝 내려앉는다. */
function wing(rate, r, hz, long) {
  const out = make(rate, long), tooth = r.range(0.05, 0.16); let ph = r.next() * TAU;
  for (let i = 0; i < out.length; i++) { const u = i / out.length; ph += (TAU * hz * (1.012 - 0.030 * u)) / rate; out[i] = (Math.sin(ph) + 0.05 * Math.sin(2 * ph + 1) + (r.next() * 2 - 1) * 0.12) * Math.sin(Math.PI * u ** 0.72) ** 1.3 * (1 - tooth + tooth * Math.sin(ph * 0.043)); } return out;
}
/** 날갯짓을 두세 번 이어 한 울음을 낸다. 뒤로 갈수록 세진다. */
function chirp(outs, rate, r, wings, at, amps, pulses, gap) {
  for (let p = 0; p < pulses; p++) { const w = r.pick(wings), s = Math.round((at + p * gap * r.range(0.97, 1.03)) * rate), a = (0.45 + 0.55 * ((p + 1) / pulses)) * r.range(0.86, 1.1); outs.forEach((out, c) => { for (let i = 0, j = (s + c * 90) % out.length; i < w.length; i++) { out[j] += w[i] * a * amps[c]; if (++j === out.length) j = 0; } }); }
}
const flock = (rate, r, hz, gap) => Array.from({ length: 5 }, () => wing(rate, r, hz * r.range(0.995, 1.005), gap * r.range(0.44, 0.54)));
function cricket(r) {
  const rate = LOW, seconds = r.range(9, 12), out = make(rate, seconds), hz = r.range(3900, 4600), gap = r.range(0.036, 0.046), pace = r.range(0.42, 0.72), mood = sway(r, 5), lift = sway(r, 9), wings = flock(rate, r, hz, gap); let t = r.range(0, 0.3);
  while (t < seconds - 0.5) { const u = t / seconds; chirp([out], rate, r, wings, t, [(0.45 + 0.55 * lift(u)) * r.range(0.8, 1.05)], r.pick([3, 3, 4, 4, 4, 5]), gap * r.range(0.96, 1.05)); t += pace * (0.85 + 0.5 * mood(u)) * r.range(0.9, 1.12) + (r.next() < 0.07 ? r.range(0.5, 1.6) : 0); }
  return { rate, loop: true, data: level([room(out, rate, { size: 0.8, time: 0.22, bright: 5200, wet: 0.22, loop: true })], rate, -24) };
}
/** 멀리서 한데 섞인 풀벌레. 또렷한 한 마리는 없고 물결처럼 오르내린다. */
function chorus(r) {
  const rate = LOW, seconds = 12, data = [make(rate, seconds), make(rate, seconds)];
  for (let k = 0; k < 30; k++) {
    const side = r.next() * 0.5 * Math.PI, far = r.range(0.12, 1) ** 1.5, wave = sway(r, 5), gap = r.range(0.032, 0.048), pace = r.range(0.42, 0.95), wings = flock(rate, r, pick(r, [3400, 5000]), gap);
    for (let t = r.next() * pace; t < seconds; t += pace * r.range(0.88, 1.14)) { const a = far * wave(t / seconds); if (a > 0.05) chirp(data, rate, r, wings, t, [a * Math.cos(side), a * Math.sin(side)], r.int(2, 4), gap); }
  }
  return { rate, loop: true, data: level(data, rate, -24) };
}

/** 휘파람 같은 새소리의 한 마디. points는 [때, 진동수, 세기]이고 사이를 매끄럽게 잇는다. */
function whistle(out, rate, r, at, points, { warble = 0, depth = 0, breath = 0.03, second = 0.06 } = {}) {
  const s = Math.round(at * rate), long = points[points.length - 1][0], n = Math.round(long * rate), air = new Filter(rate, points[0][1], 6); let ph = 0, k = 0, wob = 0; const turn = r.next() * TAU;
  for (let i = 0; i < n && s + i < out.length; i++) {
    const t = i / rate; while (k < points.length - 2 && t > points[k + 1][0]) k++; const [ta, fa, aa] = points[k], [tb, fb, ab] = points[k + 1], u = smoothstep(ta, tb, t); wob += (r.next() * 2 - 1 - wob) * 0.004;
    const hz = fa * (fb / fa) ** u * (1 + depth * Math.sin(TAU * warble * t + turn) + wob * 0.05), a = (aa + (ab - aa) * u) * (1 + wob * 3); if ((i & 63) === 0) air.set(hz); ph += (TAU * hz) / rate; air.run(r.next() * 2 - 1);
    out[s + i] += (Math.sin(ph) + second * Math.sin(2 * ph + 0.7) + air.band * breath * 6) * a;
  }
}
/** 해 질 녘의 울새. 높고 가는 마디들이 물 흐르듯 이어지다 뚝 끊긴다. */
function robin(r) {
  const rate = AIR, out = make(rate, 3.2); let t = 0.02; const parts = r.int(4, 7);
  for (let i = 0; i < parts && t < 2.7; i++) {
    const hz = pick(r, [2600, 5600]), a = r.range(0.4, 1), kind = r.next();
    if (kind < 0.34) { const long = r.range(0.10, 0.26); whistle(out, rate, r, t, [[0, hz * r.range(0.8, 1.3), 0], [long * 0.25, hz, a], [long * 0.7, hz * r.range(0.72, 1.2), a * 0.8], [long, hz * r.range(0.7, 1.1), 0]]); t += long + r.range(0.03, 0.12); }
    else if (kind < 0.62) { const n = r.int(4, 9), beat = r.range(0.045, 0.075), slope = r.range(0.96, 1.03); for (let k = 0; k < n; k++) whistle(out, rate, r, t + k * beat, [[0, hz * slope ** k * 1.35, 0], [beat * 0.3, hz * slope ** k * 1.12, a * 0.7], [beat * 0.85, hz * slope ** k * 0.8, 0]]); t += n * beat + r.range(0.04, 0.14); }
    else if (kind < 0.90) { const n = r.int(4, 8), pts = [[0, hz, 0]]; let q = 0; for (let k = 0; k < n; k++) { q += r.range(0.016, 0.034); pts.push([q, hz * r.range(1.02, 1.2) * (1 - 0.02 * k), a * r.range(0.5, 0.85)]); q += r.range(0.014, 0.030); pts.push([q, hz * r.range(0.82, 0.96) * (1 - 0.02 * k), a * r.range(0.15, 0.4)]); } pts.push([q + 0.03, hz * 0.9, 0]); whistle(out, rate, r, t, pts); t += q + r.range(0.06, 0.16); } // 손으로 굴린 듯 고르지 않은 떨림
    else { const long = r.range(0.18, 0.34), top = r.range(4900, 5700); whistle(out, rate, r, t, [[0, top * 1.05, 0], [long * 0.25, top, a * 0.3], [long * 0.8, top * 0.93, a * 0.22], [long, top * 0.88, 0]]); t += long + r.range(0.06, 0.16); }
  }
  return shot(room(out, rate, { size: 1.6, time: 0.5, bright: 4200, wet: 0.2 }), rate, -22, 900, 0.05);
}
/** 잠자리에 드는 지빠귀의 '칭칭칭'. */
function blackbird(r) {
  const rate = AIR, n = r.int(4, 9), beat = r.range(0.19, 0.27), out = make(rate, n * beat + 0.3), hz = r.range(2500, 3100); let t = 0.01;
  for (let k = 0; k < n; k++) { const a = r.range(0.7, 1) * (k ? 1 : 0.6), h = hz * r.range(0.97, 1.03); whistle(out, rate, r, t, [[0, h * 1.5, 0], [0.008, h * 1.18, a], [0.030, h, a * 0.7], [0.075, h * 0.93, 0]], { breath: 0.08, second: 0.35 }); whistle(out, rate, r, t, [[0, h * 2.6, 0], [0.006, h * 2.3, a * 0.3], [0.03, h * 2.1, 0]], { breath: 0.1 }); t += beat * r.range(0.9, 1.1); }
  return shot(out, rate, -22, 900, 0.05);
}
/** 올빼미. 길게 한 번, 숨을 고르고 떨리는 긴 울음. 한 번으로 그칠 때도 있다. */
function owl(r, i) {
  const rate = LOW, long = i === 1 ? 1.6 : 5.8, out = make(rate, long), hz = r.range(720, 850), o = { breath: 0.06, second: 0.05 }, a = r.range(0.55, 0.85);
  whistle(out, rate, r, 0.05, [[0, hz * 0.93, 0], [0.12, hz * r.range(1, 1.03), 0.7], [a * 0.65, hz, 1], [a, hz * 0.89, 0]], o); if (i !== 1) {
    const t = r.range(1.9, 3.0), b = r.range(1.1, 1.7), n = r.int(1, 2); for (let k = 0; k < n; k++) whistle(out, rate, r, t + k * 0.21, [[0, hz * 0.94, 0], [0.05, hz * 0.97, 0.35 + 0.1 * k], [0.13, hz * 0.95, 0]], o);
    whistle(out, rate, r, t + n * 0.22 + 0.1, [[0, hz * 0.95, 0], [0.12, hz, 0.7], [b * 0.35, hz * 1.02, 0.9], [b * 0.78, hz * 0.97, 0.85], [b, hz * 0.86, 0]], { ...o, warble: r.range(11, 14.5), depth: r.range(0.010, 0.020) }); }
  return shot(out, rate, -22, 250, 0.1);
}

/**
 * 거친 목청. 까마귀와 개가 같은 방법으로 운다. 떨림의 때를 잘게 흐트러뜨리면(fray) 높은 겹음부터 잡음처럼 번져 쉰 소리가 난다.
 * 맑은 떨림에 잡음만 더하면 오리나 경적으로 들린다. twin은 어긋난 높이로 함께 떠는 둘째 목청, growl은 그르렁거림이다.
 * formants는 [진동수, 날카로움, 세기]이고 mouth(u)가 입을 벌리는 만큼 위로 옮긴다.
 */
function throat(out, rate, r, at, { long, hz, mouth, formants, fray, growl, twin = [1, 0], air, attack, close = 0.5, amp }) {
  const s = Math.round(at * rate), n = Math.min(Math.round(long * rate), out.length - s), fs = formants.map(([f, q, a]) => [new Filter(rate, f, q), a, f]), loose = new Filter(rate, fray[1], 0.7), rough = new Filter(rate, growl[1], 0.8); let p = 0, q = 0;
  const pulse = (x) => (x < 0.5 ? 2 * x - 6 * x * x : x < 0.62 ? -(1 - (x - 0.5) / 0.12) : 0);
  for (let i = 0; i < n; i++) {
    const u = i / n, f = hz(u) / rate, w = loose.run(r.next() * 2 - 1) * fray[0], g = 1 + rough.run(r.next() * 2 - 1) * growl[0]; p += f * (1 + w); q += f * twin[0] * (1 + w * 0.8); p -= Math.floor(p); q -= Math.floor(q);
    const x = Math.tanh(((pulse(p) * 2.2 + pulse(q) * 1.6 * twin[1]) * g + (r.next() * 2 - 1) * air * (p < 0.5 ? 1 : 0.35)) * 1.6); let y = 0; for (const [b, a, c] of fs) { if ((i & 63) === 0) b.set(c * mouth(u)); b.run(x); y += b.band * a; }
    out[s + i] += Math.tanh(y * 1.2) * smoothstep(0, attack, i / rate) * (1 - smoothstep(close, 1, u)) * amp;
  }
}
/** 까마귀. 부를 때마다 수와 길이와 높이가 다르다. */
function crow(r) {
  const rate = AIR, n = r.int(2, 4), out = make(rate, n * 0.85 + 0.6), base = r.range(400, 465), one = r.range(0.32, 0.44), ratio = r.range(1.26, 1.32), wide = r.range(0.94, 1.08); let t = 0.02;
  for (let k = 0; k < n; k++) { const long = one * r.range(0.82, 1.14) * (k === n - 1 ? 1.12 : 1), h = base * r.range(0.94, 1.06); throat(out, rate, r, t, { long, hz: (u) => h * (0.80 + 0.24 * smoothstep(0, 0.18, u) - 0.32 * smoothstep(0.3, 1, u)), mouth: (u) => wide * (0.80 + 0.26 * smoothstep(0, 0.22, u) - 0.28 * smoothstep(0.45, 1, u)), formants: [[1150, 1.8, 1.2], [1750, 2, 1], [2700, 2, 0.5], [4000, 1.6, 0.25]], fray: [r.range(0.5, 0.8), 120], growl: [r.range(1.2, 2), 80], twin: [ratio, 0.9], air: r.range(0.22, 0.4), attack: r.range(0.02, 0.04), amp: r.range(0.7, 1) }); t += long + r.pick([0.16, 0.22, 0.30, 0.46]) * r.range(0.9, 1.1); }
  return shot(out, rate, -20, 640, 0.05);
}
/** 개. 짧게 터지고 입을 다물며 꼬리가 남는다. */
function dog(r) {
  const rate = LOW, n = r.int(2, 5), out = make(rate, n * 0.75 + 0.6), base = r.range(270, 350), deep = r.range(0.82, 1.05); let t = 0.02;
  for (let k = 0; k < n; k++) { const long = r.range(0.17, 0.32), h = base * r.range(0.86, 1.14), peak = r.range(0.14, 0.34); throat(out, rate, r, t, { long, hz: (u) => h * (0.75 + 0.75 * smoothstep(0, peak, u) - 0.62 * smoothstep(peak, 0.9, u)), mouth: (u) => deep * (0.72 + 0.42 * smoothstep(0, 0.22, u) - 0.40 * smoothstep(0.35, 1, u)), formants: [[520, 1.5, 1], [980, 1.8, 1], [1750, 2, 0.6], [2900, 2, 0.3]], fray: [r.range(0.3, 0.7), 90], growl: [r.range(0.6, 1.4), 50], air: r.range(0.25, 0.5), attack: 0.014, close: 0.32, amp: r.range(0.65, 1) }); t += long + (r.next() < 0.3 ? r.range(0.45, 0.8) : r.range(0.16, 0.32)); }
  return shot(out, rate, -20, 130, 0.05);
}

/** 먼 마을의 종. 쇠의 여러 울림이 저마다 다른 빠르기로 스러지고 서로 어긋나 맥놀이가 생긴다. */
function bell(r) {
  const rate = LOW, out = make(rate, 7), base = 548;
  for (const [k, a, fall] of [[0.497, 0.34, 2.4], [1.008, 0.14, 1.1], [1.183, 0.24, 1.2], [2, 1, 1.3], [2.62, 0.12, 0.4], [3.011, 0.80, 0.7], [4.166, 0.6, 0.55], [5.433, 0.48, 0.36], [6.796, 0.36, 0.24], [8.215, 0.28, 0.16], [9.7, 0.22, 0.11], [11.3, 0.18, 0.08]]) { ring(out, rate, 0.005, base * k, fall, a * 0.6, r.next()); ring(out, rate, 0.005, base * k * (1 + r.range(0.0012, 0.0038)), fall * 0.9, a * 0.46, r.next()); }
  crisp(out, rate, r, [[0.004, 5, 0.006, 40]], [[1300, 0.8, 1], [2700, 0.8, 0.8]]);
  return shot(out, rate, -20, 90, 0.6);
}

// ── 물과 불 ───────────────────────────────────────────────────────────
/** 물방울 하나. 거품이 떠오르며 음이 올라간다. 작은 거품일수록 높고 빨리 죽는다. */
function bubble(out, rate, r, at, mm, amp) {
  const hz = 3260 / mm, fall = 1 / (0.13 * (1000 / mm) * 0.32 + 0.0072 * (mm / 1000) ** -1.5), rise = r.range(0.01, 0.12) / fall * 0.4, n = Math.min(Math.round(fall * 6 * rate), Math.round(rate * 0.25)); let ph = 0, i = Math.round(at * rate) % out.length;
  for (let k = 0; k < n; k++) { const t = k / rate; ph += (TAU * hz * (1 + rise * t)) / rate; out[i] += Math.sin(ph) * amp * Math.min(1, k / 16) * Math.exp(-t / fall); if (++i === out.length) i = 0; }
}
/** 호숫가의 잔물결. 밀려와 찰랑이고 자갈 사이로 빠진다. */
function shore(r) {
  const rate = AIR, seconds = 15, length = seconds * rate, wash = new Float32Array(length), out = new Float32Array(length); let t = 0.2; const laps = [];
  while (t < seconds - 0.6) { laps.push([t, 0.12 + 0.88 * r.next() ** 1.8, r.range(0.6, 1.7)]); t += r.next() < 0.3 ? r.range(0.25, 0.7) : r.range(1.1, 3.6); }
  const body = new Filter(rate, 600, 0.6), foam = new Filter(rate, 2400, 0.6), flutter = sway(r, seconds * 9), quick = sway(r, seconds * 27); let come = 0, back = 0, shake = 0;
  for (let i = -rate; i < length; i++) { // 처음 1초는 끝과 이어지게 필터를 데운다
    const j = (i + length) % length; if ((j & 63) === 0) { const at = j / rate, u = j / length; come = back = 0; for (const [s, a, w] of laps) for (const wrap of [-seconds, 0, seconds]) { const v = (at - s + wrap) / w; if (v > -0.1 && v < 2.6) { come += a * (v < 0.28 ? smoothstep(-0.05, 0.28, v) : Math.exp(-(v - 0.28) * 3.4)); back += a * Math.exp(-((v - 1.0) ** 2) * 7); } } body.set(330 + 520 * Math.min(1, come)); shake = 0.45 + 0.35 * flutter(u) + 0.35 * quick(u); }
    const x = r.next() * 2 - 1; body.run(x); foam.run(x); if (i >= 0) wash[i] = (body.band * (0.05 + come) * 0.8 + foam.band * (come ** 2 * 0.12 + back * 0.09)) * shake;
  }
  for (const [s, a, w] of laps) {
    for (let k = Math.round(26 * a * r.range(0.6, 1.4)); k > 0; k--) bubble(out, rate, r, s + w * (0.12 + 0.9 * r.next() ** 1.6), pick(r, [1.6, 7.5]), 0.16 * a * r.next() ** 2.2);
    for (let k = r.int(1, 4); k > 0; k--) bubble(out, rate, r, s + w * r.range(0.08, 0.5), pick(r, [6, 13]), 0.13 * a * r.range(0.3, 1));
    for (let k = Math.round(40 * a); k > 0; k--) ring(out, rate, s + w * (0.75 + 0.8 * r.next()), pick(r, [1600, 5200]), pick(r, [0.0004, 0.0018]), 0.05 * a * r.next() ** 3, 0.3, true);
  }
  for (let k = 0; k < seconds * 5; k++) bubble(out, rate, r, r.next() * seconds, pick(r, [2, 8]), 0.045 * r.next() ** 2); // 물결 사이의 잔 찰랑임
  for (let i = 0; i < length; i++) out[i] = out[i] * 0.75 + wash[i]; return { rate, loop: true, data: level([out], rate, -18) };
}

/** 화덕. 낮고 고른 불길 위로 나무가 드문드문 터진다. */
function fire(r) {
  const rate = AIR, seconds = 14, length = seconds * rate, buf = new Float32Array(length + rate), roar = new Filter(rate, 130, 0.5), draw = new Filter(rate, 420, 0.5), hiss = new Filter(rate, 2600, 0.5), slow = sway(r, 7), lick = sway(r, seconds * 6.5);
  let e = 0, h = 0; for (let i = 0; i < buf.length; i++) { if ((i & 63) === 0) { const t = i / length; e = (0.6 + 0.4 * slow(t)) * (0.35 + 0.65 * lick(t)); h = 0.75 + 0.25 * slow(t + 0.4); } const x = r.next() * 2 - 1; roar.run(x); draw.run(x); hiss.run(x); buf[i] = (roar.low * 1.5 + draw.band * 0.05) * e + hiss.band * 0.007 * h; }
  const out = seam(buf, length), hot = sway(r, 19), bursts = [], pops = [];
  for (let k = 0; k < seconds * 42; k++) {
    const t = r.next(); if (r.next() > 0.14 + hot(t) ** 2.2) continue; let at = t * (seconds - 0.4); const a = 0.10 + 1.6 * r.next() ** 5; bursts.push([at, a, pick(r, [0.0003, 0.0022]), r.int(1, 7)]); if (a > 0.7) pops.push([at, a * 0.5, 0.003, 26]);
    if (r.next() < 0.22) for (let m = r.int(3, 12); m > 0; m--) { at += pick(r, [0.003, 0.045]); bursts.push([at, a * r.range(0.08, 0.7), pick(r, [0.0002, 0.0014]), r.int(1, 4)]); }
  }
  crisp(out, rate, r, bursts, [[2100, 0.7, 0.8], [3700, 0.6, 1], [6200, 0.6, 1.2], [10500, 0.6, 1.2]]); crisp(out, rate, r, pops, [[330, 1, 1], [560, 1, 0.8]]); return { rate, loop: true, data: level([out], rate, -22) };
}

// ── 사람 ──────────────────────────────────────────────────────────────
const VOWELS = [[660, 1500, 2450], [500, 1480, 2480], [520, 1450, 2500], [480, 900, 2400], [350, 1150, 2350], [430, 1950, 2550], [330, 2150, 2750], [620, 1180, 2450], [560, 1650, 2500]];
const LOCUS = [[230, 850, 2200], [240, 1650, 2550], [240, 1950, 2350]]; // 입술, 혀끝, 목구멍 쪽에서 막힐 때

/**
 * 뜻을 알아들을 수 없는 말 한 마디. 5ms마다 목청의 높이와 입 모양을 적어 두고, 성대의 떨림을 입 모양으로 거른다.
 * plan은 [소리 낼 때의 세기, 숨, 스침, 높이, F1, F2, F3]이 늘어선 표다.
 */
function speech(r, plan, { size, breath, tense }) {
  const rate = LOW, frames = plan.length / 7, step = 20, n = frames * 4, out = new Float32Array(n * step), c = Float64Array.from(plan.slice(0, 7)), w = [118, 158, 204, 246].map((b) => Math.exp((-Math.PI * b * r.range(0.9, 1.1)) / rate)), y = new Float64Array(8), A = new Float64Array(4), B = new Float64Array(4), rub = new Filter(rate, 4600, 1.1);
  let ph = 0, kick = 1, lp = 0, lq = 0, drift = 0;
  for (let f = 0; f < n; f++) {
    // 입과 혀는 한 번에 옮겨 가지 못하고, 목청의 높이는 더 천천히 휜다. 높이가 마디마다 꺾이면 기계의 말로 들린다
    const row = (f >> 2) * 7; for (let k = 0; k < 7; k++) c[k] += (plan[row + k] - c[k]) * (k < 3 ? 0.127 : k === 3 ? 0.0193 : k === 4 ? 0.05 : 0.034); drift += (r.next() * 2 - 1 - drift) * 0.02;
    for (let k = 0; k < 4; k++) { const e = w[k]; B[k] = 2 * e * Math.cos((TAU * (k < 3 ? c[4 + k] : 3500) * size) / rate); A[k] = 1 - B[k] + e * e; }
    // 힘을 줄수록 목청이 짧게 닫혀 밝아진다
    const force = saturate(c[0] * (0.55 + 0.9 * tense)), open = lerp(0.78, 0.52, force), tilt = 1 - Math.exp((-TAU * lerp(320, 2000, force)) / rate), voice = c[0] * 0.62, air = c[1] * 0.094 + breath * c[0] * 0.05, pitch = (c[3] * (1 + drift * 0.1)) / rate;
    for (let i = 0; i < step; i++) {
      ph += pitch; if (ph >= 1) { ph -= 1; kick = 1 + 0.04 * (r.next() - 0.5); ph += (r.next() - 0.5) * 0.004; }
      const hush = r.next() * 2 - 1, flow = ph > 0 && ph < open ? 2 * ph - (3 * ph * ph) / open : 0; lp += (flow * kick - lp) * tilt; let x = (1.18 * lp - 0.73 * lq) * voice + hush * air; lq = lp;
      for (let k = 0; k < 4; k++) { const v = A[k] * x + B[k] * y[k * 2] - w[k] * w[k] * y[k * 2 + 1]; y[k * 2 + 1] = y[k * 2]; y[k * 2] = v; x = v; } rub.run(hush); out[f * step + i] = x + rub.band * c[2] * 0.12;
    }
  }
  return out;
}
/** 말 한 마디의 가락과 소리마디를 짠다. 낱말마다 빠르기가 다르고, 힘을 준 마디만 또렷하고 나머지는 뭉개진다. */
function phrase(r, hz, syllables, lively) {
  const plan = [], put = (ms, v) => { for (let k = Math.max(1, Math.round(ms / 5)); k > 0; k--) plan.push(...v); }, ask = r.next() < 0.22, pace = r.range(0.85, 1.2), bend = r.range(-0.08, 0.10); let accent = 0, left = r.int(1, 4), quick = r.range(0.75, 1.25);
  for (let s = 0; s < syllables; s++) {
    const u = s / Math.max(1, syllables - 1), last = s === syllables - 1, fresh = left-- <= 0; if (fresh) { left = r.int(0, 3); quick = r.range(0.7, 1.3); } accent = fresh || !s ? r.range(0.35, 1) : accent * r.range(0.1, 0.7);
    const h = hz * (1.14 - 0.28 * u + bend * Math.sin(u * 5) + accent * 0.34 * lively + (last ? (ask ? 0.28 : -0.12) * lively : 0)), loud = (0.45 + 0.55 * accent) * (last ? 0.7 : 1), v = r.pick(VOWELS).map((f, k) => lerp(f, VOWELS[1][k], accent > 0.45 ? 0.05 : 0.45)), long = r.range(88, 160) * (0.75 + 0.75 * accent) * (last ? 1.8 : 1) * pace * quick, kind = r.next(), L = LOCUS[r.int(0, 2)];
    // 흐름소리가 잦으면 물속에서 말하듯 울렁인다. 막히고 터지고 스치는 소리가 말을 또박또박하게 한다
    if (kind < 0.20) put(r.range(40, 70), [0.34 * loud, 0, 0, h, 270, L[1], 2350]); // 콧소리
    else if (kind < 0.42) { put(r.range(25, 45), [0.07, 0, 0, h * 0.96, ...L]); put(6, [0.4 * loud, 0.6, 0.30, h, L[0] + 180, L[1], L[2]]); } // 울리며 막힘
    else if (kind < 0.64) { put(r.range(38, 62), [0, 0, 0, h, ...L]); put(9, [0, 1.3, 0.75, h, L[0] + 220, L[1], L[2]]); put(r.range(15, 38), [0.12 * loud, 1.1, 0.06, h, ...v]); } // 터짐
    else if (kind < 0.82) put(r.range(55, 95), [0.02, 0.3, r.range(0.22, 0.6), h, 380, L[1], 2550]); // 스침
    else if (kind < 0.90) put(r.range(35, 55), [0.55 * loud, 0, 0, h * 0.98, 360, r.pick([1250, 2050]), 2600]); // 흐름
    const g = r.pick(VOWELS); put(long * 0.5, [loud, 0.12, 0, h, ...v]); put(long * 0.5, [loud * 0.85, 0.12, 0, h * r.range(0.93, 1.02), lerp(v[0], g[0], 0.35), lerp(v[1], g[1], 0.35), v[2]]);
    if (fresh && !last && r.next() < 0.16) put(r.range(60, 170), [0, 0.15, 0, h * 0.95, 480, 1450, 2450]); // 숨
  }
  put(90, [0, 0.25, 0, hz * 0.8, 480, 1450, 2450]); return plan;
}
/** 웃는다. 사람마다 빠르기가 다르고, 뒤로 갈수록 숨이 달려 느리고 낮아진다. */
function laugh(r, hz) {
  const plan = [], put = (ms, v) => { for (let k = Math.round(ms / 5); k > 0; k--) plan.push(...v); }, n = r.int(3, 9), v = r.pick([[680, 1350, 2500], [560, 1500, 2500], [480, 1250, 2450], [600, 1700, 2550]]), pace = r.range(0.8, 1.35), high = r.range(1.3, 1.75), peak = r.range(0.1, 0.45);
  for (let k = 0; k < n; k++) { const u = k / n, slow = pace * (1 + 0.7 * u * u), h = hz * (high - (high - 0.95) * u) * r.range(0.93, 1.08), a = Math.max(0.2, 1 - 1.4 * Math.abs(u - peak)) * r.range(0.7, 1.1); put(r.range(45, 100) * slow, [0.04, 1.0 * a, 0, h * 1.04, ...v]); put(r.range(55, 115) * slow, [a, 0.4, 0, h, ...v]); if (r.next() < 0.12) put(r.range(80, 200), [0, 0.5, 0, h, ...v]); } put(80, [0, 0.5, 0, hz, ...v]); return plan;
}
const MEN = [112, 126, 104, 138, 119], WOMEN = [196, 214, 182, 228];

/** 여관 안의 웅성거림. 사람마다 제 이야기를 하고 쉬고 웃는다. 방의 울림까지 넣어 둔다. */
function crowd(r) {
  const seconds = 21, length = seconds * LOW, mix = new Float32Array(length), folk = [...MEN, ...MEN.slice(0, 4), ...WOMEN];
  folk.forEach((hz, k) => {
    const man = k < 9, size = (man ? 1 : 1.16) * r.range(0.95, 1.05), near = pick(r, [0.3, 1]), h = hz * r.range(0.93, 1.08), tense = r.range(0.35, 0.85); let t = r.range(-1.5, 2.5);
    while (t < seconds - 0.6) { const fun = r.next() < 0.045, s = speech(r, fun ? laugh(r, h) : phrase(r, h * (1 + 0.12 * tense), r.int(3, 13), r.range(0.8, 1.6)), { size, breath: r.range(0.4, 1.2), tense }); let j = (Math.round(t * LOW) + length) % length; const a = near * r.range(0.7, 1.1) * (fun ? 0.95 : 1); for (let i = 0; i < s.length; i++) { mix[j] += s[i] * a; if (++j === length) j = 0; } t += s.length / LOW + (r.next() < 0.45 ? r.range(0.12, 0.6) : r.range(1, 4.2)); }
  });
  return { rate: LOW, loop: true, data: level([finish(room(mix, LOW, { size: 1.25, time: 0.55, bright: 2800, wet: 0.45, loop: true }), LOW, 170, 0)], LOW, -18) };
}
/** 길가에서 나누는 말. 가까이서 들리므로 입을 덜 벌린 낮은 말소리로 한다. */
function talk(r, woman) {
  const hz = r.pick(woman ? WOMEN : MEN) * r.range(0.96, 1.04), parts = r.int(1, 2), list = [], size = (woman ? 1.15 : 1) * r.range(0.96, 1.04), breath = r.range(0.9, 1.6), tense = r.range(0.25, 0.55);
  for (let k = 0; k < parts; k++) { list.push(speech(r, phrase(r, hz, r.int(4, 11), r.range(0.7, 1.3)), { size, breath, tense })); if (k < parts - 1) list.push(make(LOW, r.range(0.15, 0.4))); }
  const out = new Float32Array(list.reduce((n, a) => n + a.length, 0)); let i = 0; for (const a of list) { out.set(a, i); i += a.length; } for (let k = 0; k < 128; k++) out[k] *= k / 128; return shot(room(out, LOW, { size: 0.7, time: 0.16, bright: 3000, wet: 0.16 }), LOW, -22, 112, 0.05);
}
const guffaw = (r) => { const woman = r.next() < 0.35, s = speech(r, laugh(r, r.pick(woman ? WOMEN : MEN) * 1.1), { size: woman ? 1.15 : 1, breath: 1.2, tense: 0.8 }), out = make(LOW, s.length / LOW + 0.5); out.set(s); return shot(room(out, LOW, { size: 1.25, time: 0.55, bright: 2600, wet: 0.45 }), LOW, -20, 90, 0.1); };

/** 잔 부딪침. 질그릇과 주석 잔은 짧고 탁하게 울린다. */
function clink(r) {
  const rate = AIR, out = make(rate, 0.9), hits = r.next() < 0.4 ? r.int(2, 3) : 1, pewter = r.next() < 0.5, base = pewter ? r.range(1300, 2100) : r.range(900, 1500); let t = 0.004;
  for (let k = 0; k < hits; k++) { const a = r.range(0.5, 1), f = base * r.range(0.96, 1.05); for (const [m, d, g] of [[1, 1, 1], [1.57, 0.8, 0.7], [2.31, 0.6, 0.65], [3.4, 0.45, 0.45], [4.9, 0.3, 0.3]]) ring(out, rate, t, f * m * r.range(0.98, 1.02), (pewter ? 0.055 : 0.022) * d * r.range(0.7, 1.2), a * g * 0.4, 0.4); ring(out, rate, t, r.range(260, 420), 0.012, a * 0.5, 0.2); t += r.range(0.05, 0.19); }
  return shot(room(out, rate, { size: 1.25, time: 0.5, bright: 3600, wet: 0.35 }), rate, -22, 180, 0.1);
}
/** 여관 문. 쇠고리가 들리고 돌쩌귀가 울고, 잠시 뒤 닫혀 문틀을 친다. */
function door(r) {
  const rate = FULL, out = make(rate, 2.5), add = (s, at, a) => { const j = Math.round(at * rate); for (let i = 0; i < s.length && j + i < out.length; i++) out[j + i] += s[i] * a; };
  const iron = (at, a) => { const s = make(rate, 0.09); crisp(s, rate, r, [[0, 1, 0.0015, 8], [r.range(0.003, 0.009), 0.5, 0.002, 6]], [[1500, 1, 0.7], [3400, 1, 1], [6200, 0.8, 1]]); for (let k = 0; k < 11; k++) ring(s, rate, r.range(0, 0.003), pick(r, [1300, 7600]), pick(r, [0.0015, 0.008]), 0.12 * r.range(0.3, 1), 0.5); add(s, at, a); }; iron(0.01, 0.35); iron(r.range(0.06, 0.09), 0.5);
  const lift = r.range(0.6, 0.95), low = r.range(70, 110), high = low * r.range(1.9, 2.8), turn = sway(r, 6), hold = sway(r, 7); add(stick(r, rate, lift, (u) => low + (high - low) * Math.sin(Math.PI * u) ** 0.7 * (0.75 + 0.5 * turn(u * 0.9)), [[r.range(560, 760), 9, 0.8], [r.range(1050, 1350), 11, 1], [r.range(1750, 2200), 10, 0.75], [r.range(2700, 3500), 8, 0.4]], 0.13, (u) => Math.sin(Math.PI * u) ** 0.9 * smoothstep(0.12, 0.7, hold(u * 0.9))), 0.14, 0.13);
  const shut = 1.55 + r.range(-0.1, 0.12), wood = plank(r, false).data[0]; add(wood, shut, 1.7); const slam = make(rate, 0.3); weight(slam, rate, r, 0.7, 96, false, 1.5); add(slam, shut, 1); iron(shut + 0.010, 0.3); iron(shut + r.range(0.06, 0.10), 0.24); return shot(out, rate, -16, 40, 0.1);
}

/** 문 두드림 세 번. 손마디는 말랑해서 높은 소리가 적고, 두꺼운 문짝이 낮게 울린다. */
function knock(r) {
  const rate = FULL, out = make(rate, 1.1), gap = r.range(0.17, 0.22); let t = 0.004;
  for (const a of [0.8, 0.72, 1]) {
    for (const [hz, fall, g] of [[132, 0.030, 0.7], [208, 0.026, 1], [297, 0.021, 0.85], [431, 0.016, 0.6], [640, 0.010, 0.4], [980, 0.006, 0.22]]) ring(out, rate, t + r.range(0, 0.0008), hz * r.range(0.985, 1.015), fall * r.range(0.85, 1.15), a * g * r.range(0.8, 1.15) * 0.5, 0.25);
    crisp(out, rate, r, [[t, 0.9 * a, 0.0025, 14], [t + 0.004, 0.3 * a, 0.006, 8]], [[900, 0.8, 1], [1900, 0.9, 0.5]]); t += gap * r.range(0.94, 1.06);
  }
  return shot(out, rate, -19, 60, 0.1);
}

// ── 우물 ──────────────────────────────────────────────────────────────
/** 우물 안의 울림. 돌벽 사이를 오가며 낮게 남는다. */
const shaft = (x, rate) => room(x, rate, { size: 1.1, time: 0.9, bright: 1900, wet: 0.45 });
/** 두레박이 물에 떨어지고, 물을 안은 채 줄에 감겨 올라온다. */
function winch(r) {
  const rate = AIR, down = make(rate, 2.7), splash = new Filter(rate, 900, 0.6), at = 0.42;
  for (let i = Math.round(at * rate); i < down.length; i++) { const t = i / rate - at; splash.run(r.next() * 2 - 1); down[i] = splash.band * Math.min(1, t / 0.008) * Math.exp(-t / 0.10) * 0.55; if (t > 0.9) break; }
  for (let k = 0; k < 46; k++) bubble(down, rate, r, at + 0.02 + 0.75 * r.next() ** 1.8, pick(r, [2.5, 13]), 0.22 * r.next() ** 1.7); for (let k = 0; k < 26; k++) bubble(down, rate, r, 1.0 + 1.5 * r.next(), pick(r, [1.6, 5]), 0.10 * r.next() ** 2); // 올라오며 흘린 물이 우물로 떨어진다
  const out = shaft(down, rate), low = r.range(17, 23), turn = sway(r, 7), rope = stick(r, rate, 1.75, (u) => low * (0.8 + 0.6 * turn(u)), [[r.range(330, 430), 6, 1], [r.range(760, 980), 7, 0.6], [r.range(1500, 1900), 6, 0.25]], 0.35, (u) => (0.55 + 0.45 * turn(u * 0.8 + 0.3)) * smoothstep(0, 0.08, u) * smoothstep(1, 0.9, u)), j = Math.round(0.85 * rate); for (let i = 0; i < rope.length && j + i < out.length; i++) out[j + i] += rope[i] * 0.55;
  return shot(out, rate, -22, 70, 0.15);
}
/** 두레박의 물을 물통에 붓는다. 차오를수록 통 속의 빈 곳이 줄어 울림이 높아진다. */
function pour(r) {
  const rate = AIR, long = 1.7, out = make(rate, long + 0.45), wash = new Filter(rate, 700, 0.7), hollow = new Filter(rate, 300, 5), flutter = sway(r, 34), flow = (t) => smoothstep(0, 0.12, t) * smoothstep(long, long - 0.45, t);
  for (let i = 0; i < out.length; i++) { const t = i / rate, f = flow(t); if ((i & 63) === 0) { hollow.set(270 + 330 * (t / long) ** 1.4); wash.set(620 + 500 * (t / long)); } const x = (r.next() * 2 - 1) * f * (0.55 + 0.6 * flutter(t / long)); wash.run(x); hollow.run(x); out[i] = wash.band * 0.20 + hollow.band * 0.34; }
  for (let k = 0; k < 330; k++) { const t = r.next() * long; bubble(out, rate, r, t, pick(r, [1.5, 9]), 0.17 * flow(t) * r.next() ** 2); } for (let k = 0; k < 7; k++) bubble(out, rate, r, long - 0.15 + 0.5 * r.next(), pick(r, [2.2, 5]), 0.12 * r.range(0.3, 1)); // 끝에 몇 방울이 떨어진다
  return shot(out, rate, -21, 90, 0.08);
}

// ── 여관의 가락 ───────────────────────────────────────────────────────
// [음, 여덟분음표 수]. 0은 쉼표다. 화음은 마디마다 하나다. 이 마을을 위해 새로 지은 곡이다.
const TUNES = [
  { eighth: 0.205, bar: 6, chords: [38, 36, 43, 45, 38, 36, 45, 38], melody: [[69, 2], [74, 1], [74, 1], [76, 1], [77, 1], [76, 2], [72, 1], [72, 2], [69, 1], [71, 2], [67, 1], [69, 1], [71, 1], [72, 1], [69, 3], [69, 1], [67, 1], [65, 1], [69, 2], [74, 1], [74, 1], [76, 1], [77, 1], [79, 2], [76, 1], [72, 2], [76, 1], [74, 1], [72, 1], [69, 1], [72, 1], [71, 1], [67, 1], [69, 1], [67, 1], [64, 1], [62, 2], [0, 1]] },
  { eighth: 0.205, bar: 6, chords: [41, 36, 38, 45, 41, 36, 43, 38], melody: [[77, 2], [81, 1], [81, 1], [79, 1], [77, 1], [76, 2], [79, 1], [79, 1], [77, 1], [76, 1], [74, 2], [77, 1], [76, 1], [74, 1], [72, 1], [69, 2], [72, 1], [76, 3], [77, 2], [81, 1], [81, 1], [79, 1], [77, 1], [76, 1], [77, 1], [79, 1], [72, 2], [67, 1], [69, 1], [71, 1], [72, 1], [71, 1], [67, 1], [71, 1], [74, 5], [0, 1]] },
  { eighth: 0.30, bar: 6, chords: [45, 43, 41, 40, 45, 43, 40, 45], melody: [[69, 3], [72, 1], [71, 1], [69, 1], [67, 3], [71, 2], [74, 1], [72, 2], [69, 1], [65, 2], [69, 1], [68, 4], [64, 2], [69, 3], [72, 1], [74, 1], [76, 1], [74, 3], [71, 2], [67, 1], [68, 2], [71, 1], [64, 2], [68, 1], [69, 5], [0, 1]] },
];
const midi = (n) => 440 * 2 ** ((n - 69) / 12);

/** 활로 긋는 소리. 톱니 떨림을 나무 통으로 거르고 활털의 거친 결을 섞는다. */
function bow(out, rate, r, notes) {
  const string = new Float32Array(out.length); let ph = 0, hz = 0, amp = 0, bite = 0;
  notes.forEach(([at, long, note, loud], n) => {
    const s = Math.round(at * rate), m = Math.round((n + 1 < notes.length && notes[n + 1][0] - at - long < 0.02 ? long : long + 0.08) * rate), goal = midi(note) * r.range(0.997, 1.004), slur = n % 3 !== 0 && r.next() < 0.35; if (!hz) hz = goal; if (!slur) bite = 1;
    for (let i = 0; i < m && s + i < out.length; i++) {
      const t = i / rate; hz += (goal - hz) * 0.012; const vib = 1 + 0.005 * smoothstep(0.12, 0.35, t) * Math.sin(TAU * 5.4 * t), want = t < long ? loud * (0.8 + 0.2 * Math.sin((Math.PI * t) / long)) * (slur ? 1 : smoothstep(0, 0.035, t)) * (0.62 + 0.38 * Math.exp(-t / 0.16)) : 0; amp += (want - amp) * 0.004; bite *= 0.9994;
      const inc = (hz * vib * (1 + (r.next() - 0.5) * 0.02)) / rate; ph += inc; if (ph >= 1) ph -= 1; let saw = 2 * ph - 1; if (ph < inc) { const x = ph / inc; saw -= x + x - x * x - 1; } else if (ph > 1 - inc) { const x = (ph - 1) / inc; saw -= x * x + x + x + 1; }
      string[s + i] += (saw + (r.next() * 2 - 1) * (0.10 + 0.5 * bite)) * amp; out[s + i] += saw * 0.12 * amp;
    }
  });
  for (const [f, q, a] of [[285, 3, 0.9], [460, 3.5, 0.9], [680, 3, 0.8], [1150, 2, 0.7], [2300, 1.6, 0.55]]) new Filter(rate, f, q).addBand(string, out, a);
}
/** 나무 피리. 숨이 새는 소리와 첫 숨의 튐, 손가락으로 짧게 끊는 꾸밈음이 있다. */
function pipe(out, rate, r, notes) {
  const N = 4096, wave = new Float32Array(N); for (let i = 0; i < N; i++) { const a = (TAU * i) / N; wave[i] = Math.sin(a) + 0.34 * Math.sin(2 * a + 0.5) + 0.13 * Math.sin(3 * a) + 0.04 * Math.sin(4 * a); }
  notes.forEach(([at, long, note, loud], n) => {
    const s = Math.round(at * rate), m = Math.round((long + 0.05) * rate), goal = midi(note) * r.range(0.998, 1.004), cut = n && long > 0.35 && r.next() < 0.5 ? 0.045 : 0, air = new Filter(rate, goal, 5), chiff = new Filter(rate, goal * 2.6, 2); let ph = 0;
    for (let i = 0; i < m && s + i < out.length; i++) { const t = i / rate, e = smoothstep(0, 0.03, t) * (1 - smoothstep(long - 0.02, long + 0.05, t)), vib = Math.sin(TAU * 4.7 * t + n) * smoothstep(0.15, 0.4, t), hz = goal * (t < cut ? 1.122 : 1) * (1 + 0.0025 * vib); ph += (hz * N) / rate; if (ph >= N) ph -= N; const x = r.next() * 2 - 1; air.run(x); if (t < 0.12) chiff.run(x); out[s + i] += (wave[ph | 0] + air.band * 0.28 + chiff.band * 0.9 * Math.exp(-t / 0.018)) * e * loud * (1 + 0.10 * vib); }
  });
}
/** 여관 안에서 켜는 한 곡. 뜯는 현이 박을 짚고, 활과 피리가 가락을 주고받는다. */
function tune(r, order, pluck) {
  const rate = LOW; let start = 0.1; const fiddle = [], flute = [], strum = [], thump = [];
  order.forEach((k, round) => {
    const T = TUNES[k], e = T.eighth * r.range(0.985, 1.015); let t = start;
    for (const [note, n] of T.melody) { if (note) { const late = r.bell() * 0.008, on = t + late, strong = Math.round((t - start) / e) % 3 === 0; if (round % 3 !== 1) fiddle.push([on, n * e * 0.96, note, strong ? 0.24 : 0.18]); if (round % 3 !== 0) flute.push([on + r.range(-0.01, 0.018), n * e * 0.93, note + 12, (strong ? 0.15 : 0.115) * (note > 72 ? 0.72 : 1)]); } t += n * e; }
    const end = round === order.length - 1; T.chords.forEach((root, bar) => { for (const [beat, part] of end && bar === T.chords.length - 1 ? [[0, 0], [0, 2]] : [[0, 0], [2, 2], [3, 1], [5, 2]]) { const at = start + (bar * T.bar + beat) * e + r.bell() * 0.006; if (part < 2) strum.push([at, root + (part ? 7 : 12), r.range(0.85, 1.15) * (beat ? 0.85 : 1)]); else { const soft = r.range(0.36, 0.64), roll = r.range(0.007, 0.018); [12, 19, 24].forEach((up, s) => strum.push([at + s * roll, root + up, soft])); } if (beat % 3 === 0) thump.push(at); } }); start = t;
  });
  const long = start + 1.2, out = make(rate, long); bow(out, rate, r, fiddle); pipe(out, rate, r, flute); const kept = new Map(); for (const [at, note, a] of strum) { if (!kept.has(note)) kept.set(note, pluck(r, midi(note), { rate, seconds: 1.1, bright: 0.5, hold: 0.5 })); const s = kept.get(note), j = Math.round(at * rate); for (let i = 0; i < s.length && i + j < out.length; i++) out[i + j] += s[i] * a; }
  for (const at of thump) { const a = r.range(0.14, 0.22); ring(out, rate, at, 131, 0.03, a, 0.2); ring(out, rate, at, 236, 0.02, a * 0.8, 0.2); } // 발로 마룻바닥을 구른다
  return { rate, data: level([finish(room(out, rate, { size: 1.25, time: 0.6, bright: 3000, wet: 0.34 }), rate, 170, 0.6)], rate, -18) };
}

// ── 울림 ──────────────────────────────────────────────────────────────
/** 울림의 본. 높은 소리가 먼저 스러진다. early는 벽에서 바로 돌아오는 메아리의 [때, 세기]다. */
function space(r, { seconds, time, bright, build, early = [] }) {
  const rate = LOW * 2, data = [0, 1].map(() => {
    const out = make(rate, seconds), lp = [new Filter(rate, bright, 0.6), new Filter(rate, bright * 0.25, 0.6)];
    for (let i = 0; i < out.length; i++) { const t = i / rate, x = (r.next() * 2 - 1) * smoothstep(0, build, t); lp[0].run(x); lp[1].run(x); out[i] = lp[0].low * Math.exp((-6.9 * t) / (time * 0.5)) * 0.7 + lp[1].low * Math.exp((-6.9 * t) / time); }
    for (const [at, a] of early) { const s = Math.round(at * r.range(0.93, 1.07) * rate), f = new Filter(rate, bright * r.range(0.8, 1.4), 0.6), k = a * r.range(0.5, 1.2); for (let i = 0; i < 90 && s + i < out.length; i++) { f.run((r.next() * 2 - 1) * Math.exp(-i / 14)); out[s + i] += f.low * k; } } return finish(out, rate, 120, seconds * 0.3);
  });
  let sum = 0; for (const ch of data) for (const x of ch) sum += x * x; const k = 1 / Math.sqrt(sum / 2); for (const ch of data) for (let i = 0; i < ch.length; i++) ch[i] *= k; return { rate, data };
}

// ── 차림표 ────────────────────────────────────────────────────────────
const many = (n, f) => Array.from({ length: n }, (_, i) => (r) => f(r, i));
/**
 * 이름마다 변형을 만드는 함수의 목록. 먼저 쓰이는 것부터 적고 긴 가락은 맨 뒤에 둔다.
 * pluck은 뜯는 현을 만드는 함수이고 notes는 음악에 쓰이는 음이다(music.js).
 */
export const recipes = (pluck, notes) => ({
  yard: [(r) => space(r, { seconds: 0.55, time: 0.42, bright: 3800, build: 0.012, early: [[0.011, 1.5], [0.019, 1.2], [0.031, 1.0], [0.047, 0.8], [0.071, 0.5]] })],
  ...Object.fromEntries(Object.keys(GROUND).flatMap((g) => [[`${g}.heel`, many(9, (r) => contact(r, g, false))], [`${g}.toe`, many(9, (r) => contact(r, g, true))]])),
  'wood.heel': many(9, (r) => plank(r, false)), 'wood.toe': many(9, (r) => plank(r, true)),
  leaf: many(8, litter),
  cloth: many(9, swish), leather: many(6, leather),
  gusts: [gusts], leaves: [(r) => leaves(r, { seconds: 14, dry: 150, hiss: 0.8, tufts: [6, 0.62], hz: [600, 1700], loud: -20 })], dry: [(r) => leaves(r, { seconds: 11, dry: 330, hiss: 0.075, tufts: [11, 0.165], hz: [1500, 3400], loud: -22 })], skitter: many(7, skitter),
  valley: [(r) => space(r, { seconds: 2.4, time: 2.0, bright: 2200, build: 0.09 })],
  shore: [shore], fire: [fire], cricket: many(4, cricket), chorus: [chorus],
  crowd: [crowd], clink: many(7, clink), laugh: many(4, guffaw), man: many(7, (r) => talk(r, false)), woman: many(7, (r) => talk(r, true)), door: many(3, door), knock: many(3, knock), winch: many(2, winch), pour: many(2, pour),
  hammer: many(6, anvil), hoe: many(5, hoe), broom: many(7, sweep),
  robin: many(6, robin), blackbird: many(3, blackbird), crow: many(5, crow), owl: many(3, owl), dog: many(4, dog), bell: [bell],
  string: notes.map((n) => (r) => ({ rate: STRING, data: [pluck(r, midi(n), { rate: STRING, seconds: clamp(3.4 * (147 / midi(n)) ** 0.35, 2.2, 3.4) })] })),
  tune: [(r) => tune(r, [0, 0, 1, 1], pluck), (r) => tune(r, [2, 2], pluck)],
});

/** 이름과 번호가 같으면 언제나 같은 소리다. */
export function bake(list, name, i) {
  let seed = 7; for (const c of name) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0; return list[name][i](new Random((seed % 100003) + i * 131 + 1));
}
