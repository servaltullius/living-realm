// 그물과 그림으로 구워 둔 얼굴(tools/face/build.py)을 읽어 화면에 올리고, 표정에 따라 살과 눈썹과 속눈썹을 움직인다.
import { lidsFor } from './mood.js';
import { BONE, HEAD_AT } from './skeleton.js';
import { noise2, Random } from '../core/random.js';
import { add, clamp, cross, dot, lerp, mad, mul, norm, smoothstep, sub } from '../core/math.js';
import { picture } from '../gpu/picture.js';

const KIND = { '<f4': Float32Array, '<i2': Int16Array, '<u4': Uint32Array, u1: Uint8Array };
const GROOVE = 15; // strand.wgsl의 GROOVE와 같다
const LOOSE = 8; // mood.wgsl이 읽는 머리말의 칸 수
const SILVER = 1.5; // 올의 색 흔들림(info의 z)이 1을 넘으면 은실이다. strand.wgsl의 silver가 그린다
/** 땋은 머리에 끼운 은 장식. group은 plait.py의 WOVEN에서 몇 번째인가, at은 길이의 비율, knot이면 감은 고리가 아니라 겉에 얹은 매듭이다 */
const TRIMS = [0, 1].flatMap((g) => [{ group: g, at: 0.26, knot: true }, { group: g, at: 0.53, knot: true }, { group: g + 2, at: 0.3 }, { group: g + 2, at: 0.79 }]);
const BAND = [[-0.42, 0.17, 0.04], [0.42, 0.17, 0.04], [-0.31, 0.08, 0.02], [0.31, 0.08, 0.02], [-0.2, 0.15, -0.05], [-0.07, 0.15, -0.05], [0.07, 0.15, -0.05], [0.2, 0.15, -0.05]]; // 고리의 테와 바탕. 은실마다 [땋은 머리를 따라 놓인 자리, 굵기, 더 나온 만큼](cm)
const WEAVE = { strands: 3, turns: 6, high: 0.2, over: 0.035, wide: 0.1 }; // 바탕 위에 엇갈려 새긴 무늬
const KNOT = { size: 0.3, lobes: 2.5, deep: 0.42, over: 0.07, wide: 0.115 }; // 땋은 머리에 박은 매듭. 한 줄이 두 바퀴를 돌며 제 몸을 다섯 번 넘나든다
const cm = (p, i) => [(p[i] - HEAD_AT[0]) * 100, (p[i + 1] - HEAD_AT[1]) * 100, (p[i + 2] - HEAD_AT[2]) * 100];

/** 구운 자료. 그래픽 카드가 없는 곳에서도 읽을 수 있다. */
export class Likeness {
  constructor(meta, blob) { this.meta = meta; this.names = meta.expressions; this.blob = blob; this.now = new Float32Array(this.names.length); this.old = new Float32Array(this.names.length); this.fresh = true; this.stale = true; for (const [name, v] of Object.entries(lidsFor(meta.gaze, 0))) this.now[this.names.indexOf(name)] = v; }
  /** 구운 자료를 내려받는다. 인터넷으로 열면 수십 초가 걸릴 수 있어 tell(0..1)로 가장 큰 파일을 어디까지 받았는지 알린다. */
  static async fetch(url, tell) {
    const get = async (name) => { const res = await fetch(new URL(name, url)); if (!res.ok) throw new Error(`얼굴 자료를 읽지 못했습니다: ${name}`); return res; };
    const large = async (name, meta) => { // 서버가 줄여 보내면 머리말의 크기는 줄인 크기라, 끝 크기는 자료 목록에서 구한다
      const { arrays } = await meta, size = Math.max(...Object.values(arrays).map(({ at, type, count }) => at + count * KIND[type].BYTES_PER_ELEMENT)), body = (await get(name)).body.getReader(), all = []; let n = 0;
      for (;;) { const { done, value } = await body.read(); if (done) break; all.push(value); n += value.length; tell?.(Math.min(1, n / size)); }
      if (n < size) throw new Error(`얼굴 자료를 받다가 끊겼습니다: ${name}`); const out = new Uint8Array(n); let o = 0; for (const part of all) { out.set(part, o); o += part.length; } return out.buffer;
    };
    const image = async (name) => createImageBitmap(await (await get(`${name}.webp`)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const list = get('face.json').then((r) => r.json()), [meta, blob, skin, detail, eye, teeth] = await Promise.all([list, large('face.bin', list), ...['skin', 'detail', 'eye', 'teeth'].map(image)]);
    return { meta, blob, pictures: { skin, detail, eye, teeth } };
  }
  /** ahead는 미리 받기 시작한 fetch의 약속이다. */
  static async load(url, ahead = Likeness.fetch(url)) { const { meta, blob, pictures } = await ahead, l = new Likeness(meta, blob); l.pictures = pictures; return l; }
  array(name) { const { at, type, count } = this.meta.arrays[name]; return new KIND[type](this.blob, at, count); }

  /** 살의 점 v가 표정 mix만큼 옮겨 가는 거리(m)를 out에 적는다. mood.wgsl의 shift와 같은 셈이다. */
  shift(v, mix, out = [0, 0, 0]) {
    const M = this.names.length, P = (this.points ??= this.array('head.p')), D = (this.deltas ??= this.array('head.morph')), reach = this.meta.reach.head, i = v * 3; let x = 0, y = 0, z = 0;
    for (let e = 0; e < M; e++) {
      const w = mix[e]; if (!w) continue; const k = (v * M + e) * 6, s = reach[e] / 32767, tx = D[k] * s, ty = D[k + 1] * s, tz = D[k + 2] * s; if (e > 1) { x += tx * w; y += ty * w; z += tz * w; continue; }
      const c = this.meta.eyes[e].at, qx = P[i] - c[0], qy = P[i + 1] - c[1], qz = P[i + 2] - c[2], mx = qx + tx * w, my = qy + ty * w, mz = qz + tz * w, l = lerp(Math.sqrt(qx * qx + qy * qy + qz * qz), Math.sqrt((qx + tx) ** 2 + (qy + ty) ** 2 + (qz + tz) ** 2), w) / Math.sqrt(mx * mx + my * my + mz * mz);
      x += mx * l - qx; y += my * l - qy; z += mz * l - qz;
    }
    out[0] = x; out[1] = y; out[2] = z; return out;
  }

  /** 옷깃 아래로 이어지는 목과 가슴의 살을 이 몸의 살갗에 맞춘다. body는 extract.js의 around가 준 살의 거리다. */
  fit(body, under = null) {
    const from = this.array('head.p'), T = this.array('head.index'), N = this.array('head.n').slice(), P = from.slice(), n = P.length / 3, move = new Float32Array(n), low = HEAD_AT[1] - 0.11;
    // 무늬의 이음매에서 갈라진 점은 한 자리에 있으므로 함께 움직인다
    const twin = new Uint32Array(n), first = new Map(); for (let i = 0; i < n; i++) { twin[i] = i; if (P[i * 3 + 1] > low) continue; const k = `${P[i * 3]},${P[i * 3 + 1]},${P[i * 3 + 2]}`; if (first.has(k)) twin[i] = first.get(k); else first.set(k, i); }
    for (const i of first.values()) { const c = cm(P, i * 3), deep = smoothstep(-15, -21, c[1]); if (deep <= 0) continue; const d = body.d(c), most = lerp(2.5, 0.10, deep); move[i] = (clamp(d, -most - 0.15, most) - d) * smoothstep(-15, -17, c[1]); }
    // 옮기는 거리를 이웃끼리 고르게 해 살이 꺾이지 않게 한다
    const sum = new Float32Array(n), count = new Uint16Array(n), edges = []; for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = twin[T[t + k]], b = twin[T[t + ((k + 1) % 3)]]; if (P[a * 3 + 1] < low && P[b * 3 + 1] < low) edges.push(a, b); }
    for (let pass = 0; pass < 6; pass++) { sum.fill(0); count.fill(0); for (let e = 0; e < edges.length; e += 2) { const a = edges[e], b = edges[e + 1]; sum[a] += move[b]; sum[b] += move[a]; count[a]++; count[b]++; } for (const i of first.values()) if (count[i]) move[i] = move[i] * 0.4 + (sum[i] / count[i]) * 0.6; }
    for (const i of first.values()) if (move[i]) { const g = body.n(cm(P, i * 3)); for (let k = 0; k < 3; k++) P[i * 3 + k] += (g[k] * move[i]) / 100; }
    if (under) for (let pass = 0; pass < 3; pass++) for (const i of first.values()) { const c = cm(P, i * 3), out = under.d(c); if (out > 0) { const g = under.n(c); for (let k = 0; k < 3; k++) P[i * 3 + k] -= (g[k] * out) / 100; } }
    for (let i = 0; i < n; i++) if (twin[i] !== i) P.copyWithin(i * 3, twin[i] * 3, twin[i] * 3 + 3);
    // 살이 기운 만큼 방향도 돌린다
    const [was, now] = [from, P].map((p) => facing(p, T, twin, low)); for (let i = 0; i < n; i++) { const k = twin[i] * 3; if (P[i * 3 + 1] > low) continue; const v = [0, 1, 2].map((q) => N[i * 4 + q] / 32767 + now[k + q] - was[k + q]), l = Math.hypot(...v); for (let q = 0; q < 3; q++) N[i * 4 + q] = Math.round((v[q] / l) * 32767); }
    this.points = P; this.normals = N;
  }

  /** 땋은 머리에 끼운 은 장식. 은실을 감은 고리와 작은 매듭을 머리칼과 같은 꼴의 올로 만든다. 올마다 { points(cm), wide(cm), sway }를 준다. lines는 땋은 머리마다의 가운데 줄, around(g, i)는 g번째 땋은 머리의 i번째 점에 놓인 올들이다 */
  trims(lines, around, swayOf) {
    const { points: P } = this.meta.grooms.braids, made = [], turn = (k) => (2 * Math.PI * k) / (P - 1);
    for (const { group, at, knot } of TRIMS) {
      const { mid } = lines[group] ?? {}; if (!mid) continue; const i = Math.round(at * (P - 1)), m = mid[i], along = norm(sub(mid[i + 2], mid[i - 2])), near = [i - 1, i, i + 1].flatMap((k) => around(group, k)), sway = (i / (P - 1)) ** 2 * swayOf(group);
      const away = sub(m, [0, m[1], -1]), up = norm(mad(away, along, -dot(away, along))), side = cross(along, up), reach = (d) => near.map((p) => dot(sub(p, m), d)).sort((a, b) => a - b)[Math.floor(near.length * 0.97)];
      if (knot) {
        const face = mad(m, up, reach(up) + 0.12), put = (r, a, over) => mad(mad(mad(face, side, r * Math.cos(a)), along, r * Math.sin(a)), up, over), loop = (path) => Array.from({ length: P }, (_, k) => path(turn(k)));
        made.push({ points: loop((a) => put(KNOT.size * (1 + KNOT.deep * Math.cos(2 * KNOT.lobes * a)), 2 * a, KNOT.over * Math.sin(2 * KNOT.lobes * a))), wide: KNOT.wide, sway }, { points: loop((a) => put(0.05, a, 0.04)), wide: 0.13, sway }); continue;
      }
      const hull = Array.from({ length: P }, (_, k) => { const d = add(mul(side, Math.cos(turn(k))), mul(up, Math.sin(turn(k)))); return { d, far: reach(d) }; }), round = 0.8 * Math.max(...hull.map((h) => h.far));
      const lay = (wide, path) => made.push({ points: hull.map(({ d, far }, k) => { const [h, over] = path(turn(k)); return mad(mad(m, along, h), d, Math.max(far, round) + 0.1 + over); }), wide, sway });
      for (const [h, wide, over] of BAND) lay(wide, () => [h, over]);
      for (let j = 0; j < WEAVE.strands; j++) lay(WEAVE.wide, (a) => { const b = WEAVE.turns * a + (2 * Math.PI * j) / WEAVE.strands; return [WEAVE.high * Math.sin(b), WEAVE.over * Math.cos(2 * b)]; });
    }
    return made;
  }

  /** 땋은 머리(tools/face/plait.py)를 머리칼 셰이더의 꼴로 바꾼다. 점마다 굵기의 소수 부분이 폭, 정수 부분이 골에 묻힌 정도(0..GROOVE)다. 옷에 닿으면 한 갈래를 통째로 밀어내 꼬임이 풀리지 않게 한다. tied: 옆의 땋은 머리 둘이 뒤통수에서 만나는 높이(m). 그 위의 머리칼은 땋은 머리가 붙들고 있다 */
  braids({ wide = 1, body = null, seed = 9 } = {}) {
    const { strands: S, points: P } = this.meta.grooms.braids, place = this.array('braids.p'), info = this.array('braids.info'), shade = this.array('braids.shade'), group = this.array('braids.group'), rng = new Random(seed), pts = new Float32Array(S * P * 4), data = new Float32Array(S * 4); const at = (s, i, k) => (place[(s * P + i) * 3 + k] / 32767) * 80;
    const lines = []; for (let s = 0; s < S; s++) { const g = (lines[group[s]] ??= { mid: Array.from({ length: P }, () => [0, 0, 0]), far: new Float32Array(P), count: 0 }); g.count++; for (let i = 0; i < P; i++) for (let k = 0; k < 3; k++) g.mid[i][k] += at(s, i, k); }
    for (const g of lines) for (const m of g.mid) for (let k = 0; k < 3; k++) m[k] /= g.count; for (let s = 0; s < S; s++) { const g = lines[group[s]]; for (let i = 0; i < P; i++) { const m = g.mid[i]; g.far[i] += ((at(s, i, 0) - m[0]) ** 2 + (at(s, i, 1) - m[1]) ** 2 + (at(s, i, 2) - m[2]) ** 2) / g.count; } }
    for (const g of lines) { const free = body ? clear(g.mid, body, [...g.far].map((v) => 0.75 * Math.sqrt(v) + 0.15)) : g.mid; g.push = free.map((p, i) => p.map((v, k) => v - g.mid[i][k])); }
    for (let s = 0; s < S; s++) {
      const { push } = lines[group[s]]; for (let i = 0; i < P; i++) { const o = (s * P + i) * 4; for (let k = 0; k < 3; k++) pts[o + k] = HEAD_AT[k] + (at(s, i, k) + push[i][k]) / 100; pts[o + 3] = Math.round((shade[s * P + i] / 255) * GROOVE) + 0.999; }
      data.set([BONE.head, info[s * 2] * wide, rng.next() * 0.999, info[s * 2 + 1]], s * 4);
    }
    const sway = []; for (let s = 0; s < S; s++) sway[group[s]] ??= info[s * 2 + 1];
    const trims = this.trims(lines.map((g) => ({ mid: g.mid.map((m, i) => add(m, g.push[i])) })), (g, i) => { const list = []; for (let s = 0; s < S; s++) if (group[s] === g) list.push([0, 1, 2].map((k) => at(s, i, k) + lines[g].push[i][k])); return list; }, (g) => sway[g]);
    const T = trims.length, all = new Float32Array((S + T) * P * 4), about = new Float32Array((S + T) * 4); all.set(pts); about.set(data);
    trims.forEach((t, n) => { t.points.forEach((p, i) => all.set([...p.map((v, k) => HEAD_AT[k] + v / 100), 0.999], ((S + n) * P + i) * 4)); about.set([BONE.head, t.wide / 100, SILVER, t.sway], (S + n) * 4); });
    return { pts: all, info: about, points: P, strands: S + T, hairs: S, tied: HEAD_AT[1] + lines[0].mid.at(-1)[1] / 100 };
  }

  /** 가닥 묶음 하나를 머리칼 셰이더의 꼴로 바꾼다. 점마다 굵기의 소수 부분이 폭의 비율, 정수 부분이 다른 머리칼에 묻힌 정도(0..GROOVE)다. sprout: 이마 선에서 난 잔머리가 뿌리에서 가늘어지는 비율. 다른 올까지 가늘게 시작하면 가르마가 맨살 띠로 벌어진다. wide: 굵기의 배율, body: 파고들지 않을 옷 */
  strands(kind, { wide = 1, taper = 0.35, sprout = 1, body = null, seed = 5 } = {}) {
    const { strands: S, points: P } = this.meta.grooms[kind], place = this.array(`${kind}.p`), info = this.array(`${kind}.info`), shade = this.meta.arrays[`${kind}.shade`] ? this.array(`${kind}.shade`) : null, fine = this.meta.arrays[`${kind}.fine`] ? this.array(`${kind}.fine`) : null, rng = new Random(seed), pts = new Float32Array(S * P * 4), data = new Float32Array(S * 4);
    for (let s = 0; s < S; s++) {
      let row = []; for (let i = 0; i < P; i++) { const o = (s * P + i) * 3; row.push([place[o], place[o + 1], place[o + 2]].map((v) => (v / 32767) * 80)); }
      if (body) row = clear(row, body);
      row.forEach((p, i) => { const t = i / (P - 1); pts.set([HEAD_AT[0] + p[0] / 100, HEAD_AT[1] + p[1] / 100, HEAD_AT[2] + p[2] / 100, (shade ? Math.round((shade[s * P + i] / 255) * GROOVE) : 0) + 0.999 * lerp(1, taper, t * t) * (i ? 1 : lerp(1, sprout, fine ? fine[s] / 255 : 1))], (s * P + i) * 4); });
      const [r] = row, tuft = clamp(0.5 + 0.8 * noise2(r[0] * 1.2 + r[1] * 0.3, r[2] * 1.2 - r[1] * 0.5, seed), 0, 1); data.set([BONE.head, info[s * 2] * wide, clamp(lerp(rng.next(), tuft, 0.68), 0, 0.999), info[s * 2 + 1]], s * 4); // 가까이 난 올끼리 색이 비슷해야 다발이 보인다
    }
    return { pts, info: data, points: P, strands: S };
  }

  /** 그래픽 카드에 올릴 것을 만든다. */
  upload(gpu, down) {
    const M = this.names.length, up = (part, bone, mark, p = this.array(`${part}.p`), n = this.array(`${part}.n`)) => vertices(gpu, p, n, this.array(`${part}.uv`), this.array(`${part}.index`), bone, mark);
    const weight = this.array('head.bone'), mark = this.array('head.mark'), body = [BONE.chest, BONE.neck, BONE.head, BONE.head];
    const mood = (reach) => { const d = new Float32Array(LOOSE + M * 3); this.meta.eyes.forEach(({ at }, i) => d.set(at, i * 4)); d[3] = M; d.set(reach, LOOSE); return { data: d, buffer: gpu.storage(d, 'mood') }; };
    this.gpu = gpu; this.moods = { head: mood(this.meta.reach.head), teeth: mood(this.meta.reach.teeth) }; this.lids = gpu.uniform(64, 'lids');
    this.meshes = {
      head: up('head', (i) => [body, [weight[i * 3], weight[i * 3 + 1], weight[i * 3 + 2], 0]], (i) => mark.subarray(i * 4, i * 4 + 4), this.points, this.normals), teeth: up('teeth', () => [body, [0, 0, 255, 0]], () => [255, 0, 0, 255]),
      ...Object.fromEntries([['eyeLeft', BONE.eyeL], ['eyeRight', BONE.eyeR]].map(([k, b]) => [k, up(k, () => [[b, BONE.head, 0, 0], [255, 0, 0, 0]], () => [255, 0])])),
    };
    this.morphs = { head: gpu.storage(this.array('head.morph'), 'morph'), teeth: gpu.storage(this.array('teeth.morph'), 'morph') };
    this.textures = Object.fromEntries(Object.entries(this.pictures).map(([k, image]) => [k, picture(gpu, image, down, k)])); this.textures.plain = gpu.texture(1, 1, 'rgba8unorm', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST); gpu.queue.writeTexture({ texture: this.textures.plain }, new Uint8Array([128, 128, 70, 190]), {}, [1, 1]);
    for (const image of Object.values(this.pictures)) image.close(); this.pictures = null;
    this.followers = ['brows', 'lashes'].map((kind) => { const root = this.array(`${kind}.root`), data = new Float32Array(root.length * 16); for (let i = 7; i < data.length; i += 8) data[i] = 1; return { kind, root, data, buffer: gpu.storage(data, 'follow') }; });
  }
  followOf(kind) { return this.followers.find((f) => f.kind === kind).buffer; }

  /** 이번 장의 표정(names의 차례). 다음 send 때 화면에 올라간다. */
  express(values) { this.now.set(values); this.stale = true; }
  send() {
    const first = this.fresh; if (first) { this.old.set(this.now); this.fresh = false; this.stale = true; } if (!this.stale) return; const M = this.names.length, { queue } = this.gpu;
    for (const { data, buffer } of Object.values(this.moods)) { data.set(this.now, LOOSE + M); data.set(this.old, LOOSE + M * 2); queue.writeBuffer(buffer, 0, data); }
    queue.writeBuffer(this.lids, 0, new Float32Array(['upper', 'lower'].flatMap((edge) => this.meta.eyes.flatMap((eye) => [...this.lidline(eye, edge), eye.iris]))));
    for (const f of this.followers) { this.carry(f); if (first) this.carry(f); queue.writeBuffer(f.buffer, 0, f.data); } this.stale = this.now.some((v, i) => v !== this.old[i]); this.old.set(this.now);
  }
  /** 눈꺼풀 가장자리의 세 자리가 눈동자보다 얼마나 높은가(cm). */
  lidline(eye, edge) { return eye[edge].map((v) => (this.points[v * 3 + 1] + this.shift(v, this.now)[1] - eye.at[1]) * 100); }
  /** 지난 장의 표정을 지금 것으로 맞춘다. 멈춘 동안 얼굴이 번지지 않게 한다. */
  settle() { this.fresh = true; this.send(); }
  /** 눈썹과 속눈썹의 뿌리가 난 살을 따라가게 한다. 속눈썹은 눈꺼풀이 눈알을 돈 만큼 함께 돈다. 올마다 앞 여덟 칸이 지금 것, 뒤 여덟 칸이 지난 장의 것이다. */
  carry({ kind, root, data }) {
    const { points: P, now, meta } = this, turns = kind === 'lashes', q = [0, 0, 0];
    for (let s = 0, o = 0; s < root.length; s++, o += 16) {
      data.copyWithin(o + 8, o, o + 8); const v = root[s]; this.shift(v, now, q); data[o] = q[0]; data[o + 1] = q[1]; data[o + 2] = q[2]; if (!turns) continue;
      const c = meta.eyes[P[v * 3] > 0 ? 0 : 1].at, ax = P[v * 3] - c[0], ay = P[v * 3 + 1] - c[1], az = P[v * 3 + 2] - c[2], bx = ax + q[0], by = ay + q[1], bz = az + q[2]; // 눈알 가운데에서 본 뿌리의 앞뒤 방향
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, w = Math.sqrt((ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz)) + ax * bx + ay * by + az * bz, l = Math.sqrt(x * x + y * y + z * z + w * w); data[o + 4] = x / l; data[o + 5] = y / l; data[o + 6] = z / l; data[o + 7] = w / l;
    }
  }
}

/** y가 low보다 낮은 점마다, 닿은 삼각형들이 바라보는 방향. twin은 한 자리에 있는 점들의 대표다. */
function facing(p, index, twin, low) {
  const out = new Float32Array(p.length); for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [twin[index[t]] * 3, twin[index[t + 1]] * 3, twin[index[t + 2]] * 3]; if (p[a + 1] > low && p[b + 1] > low && p[c + 1] > low) continue; const g = cross([p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]]); for (const v of [a, b, c]) for (let k = 0; k < 3; k++) out[v + k] += g[k];
  }
  for (let i = 0; i < out.length; i += 3) { const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1; for (let k = 0; k < 3; k++) out[i + k] /= l; } return out;
}

/** 옷 속에 든 가닥을 밖으로 밀어낸다. 민 만큼을 앞뒤 점에 나눠 다발이 꺾이지 않고 휘어 넘어가게 한다. gaps: 점마다 옷에서 떨어질 거리(cm) */
function clear(row, body, gaps = row.map(() => 0.18)) {
  if (row.at(-1)[1] > -11) return row; const n = row.length, move = row.map((p, i) => { const deep = p[1] < -9 ? gaps[i] - body.d(p) : 0; return deep > 0 ? mul(body.n(p), deep) : null; }); if (!move.some(Boolean)) return row;
  for (let i = 0; i < n; i++) move[i] ??= [0, 0, 0]; const size = move.map((m) => Math.hypot(...m));
  for (let pass = 0; pass < 8; pass++) for (let j = 1; j < n; j++) { const i = pass % 2 ? n - j : j, a = move[i - 1], b = move[Math.min(n - 1, i + 1)], x = (a[0] + b[0]) * 0.48, y = (a[1] + b[1]) * 0.48, z = (a[2] + b[2]) * 0.48, l = Math.hypot(x, y, z); if (l > size[i]) { move[i] = [x, y, z]; size[i] = l; } }
  return row.map((p, i) => { if (!size[i]) return p; const q = add(p, move[i]), d = q[1] < -9 ? body.d(q) : 1; return d < gaps[i] ? mad(q, body.n(q), gaps[i] - d) : q; });
}

function vertices(gpu, p, n, uv, index, bone, mark) {
  const count = p.length / 3, buf = new ArrayBuffer(count * 44), f = new Float32Array(buf), i16 = new Int16Array(buf), u8 = new Uint8Array(buf);
  for (let i = 0; i < count; i++) { const o = i * 44, [j, w] = bone(i); f.set(p.subarray(i * 3, i * 3 + 3), o / 4); i16.set(n.subarray(i * 4, i * 4 + 4), o / 2 + 6); u8.set(j, o + 20); u8.set(w, o + 24); u8[o + 24 + w.indexOf(Math.max(...w))] += 255 - w[0] - w[1] - w[2] - w[3]; u8.set(mark(i), o + 32); f.set(uv.subarray(i * 2, i * 2 + 2), o / 4 + 9); }
  return { vertex: gpu.vertex(new Uint8Array(buf), 'likeness'), index: gpu.index(index, 'likeness'), indexCount: index.length };
}
