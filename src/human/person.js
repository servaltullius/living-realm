// 한 사람. 생김새와 옷차림(look)에서 몸을 만들고, 자세를 받아 화면에 올린다.
import { Drawable } from '../gpu/renderer.js';
import { Pose, BONE, BONE_COUNT, EYE, HEAD_AT } from './skeleton.js';
import { PART } from './extract.js';
import { growHair, growFaceHair } from './hair.js';
import { LAYER } from '../gpu/materials.js';
import { Wear } from './wear.js';
import { blank, keep, measure } from './nape.js';
import { Likeness } from './likeness.js';
import { dress } from './armor/suit.js';
import { clamp, dot, mad, quatRotate } from '../core/math.js';

const LONG = ['flowing', 'long']; // 어깨 아래로 내려와 흔들리는 머리 모양

/** 눈알 그물. 앞쪽에 각막이 볼록하다. a와 uv에 눈알 좌표를 담는다. */
function eyeMesh(gpu) {
  const N = 40, M = 28; const verts = [], idx = []; const R = 1.22;
  for (const [k, sx] of [['L', 1], ['R', -1]]) {
    const base = verts.length; const c = [sx * EYE[0], EYE[1], EYE[2]]; const at = HEAD_AT.map((x) => x * 100);
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
      const th = Math.pow(j / M, 1.25) * Math.PI * 0.62, ph = (i / N) * Math.PI * 2; const s = Math.sin(th), co = Math.cos(th); const rr = R * s;
      let p = [s * Math.cos(ph) * R, s * Math.sin(ph) * R, co * R], n = [s * Math.cos(ph), s * Math.sin(ph), co];
      if (rr < 0.68 && co > 0) { const z = 0.545 + Math.sqrt(Math.max(0, 0.80 * 0.80 - rr * rr)); const t = Math.min(1, Math.max(0, (0.68 - rr) / 0.12)); const k2 = t * t * (3 - 2 * t); p[2] = p[2] + (Math.max(z, p[2]) - p[2]) * k2; const cn = [p[0], p[1], p[2] - 0.545]; const l = Math.hypot(...cn); n = n.map((v, q) => v + (cn[q] / l - v) * k2); const l2 = Math.hypot(...n); n = n.map((v) => v / l2); }
      verts.push({ p: [(at[0] + c[0] + p[0]) / 100, (at[1] + c[1] + p[1]) / 100, (at[2] + c[2] + p[2]) / 100], n, e: p, b: BONE[`eye${k}`] });
    }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = base + j * (N + 1) + i, b = a + N + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); }
  }
  const buf = new ArrayBuffer(verts.length * 44), f = new Float32Array(buf), i16 = new Int16Array(buf), u8 = new Uint8Array(buf);
  verts.forEach((v, i) => { const o = i * 44; f.set(v.p, o / 4); for (let q = 0; q < 3; q++) i16[o / 2 + 6 + q] = v.n[q] * 32767; i16[o / 2 + 9] = 32767; u8[o + 20] = v.b; u8[o + 24] = 255; f[o / 4 + 9] = v.e[0]; f[o / 4 + 10] = v.e[1]; });
  return { vertex: gpu.vertex(new Uint8Array(buf), 'eye'), index: gpu.index(new Uint32Array(idx), 'eye'), indexCount: idx.length };
}

const cloth = (layer, color, scale, bump = 1, rough = 1, fuzz = 0.5) => [...color, LAYER[layer].id, scale, bump, rough, fuzz];
const fitWear = (w) => { const d = new Float32Array(8 * 8 + 4); w.slots.slice(0, 8).forEach((s, i) => d.set(s, i * 8)); d.set([w.mud?.[0] ?? 0.45, w.mud?.[1] ?? 0.7, 0, 0], 64); return d; };
/** 옷감 자리: 0 겉옷 1 속옷 2 바지 3 가죽 4 짙은 가죽 5 쇠 6 망토 7 치마나 모자 */
export const wearColors = (o) => ({ mud: o.mud, slots: [
  cloth(o.outerCloth ?? 'wool', o.outer, 8, 1.1, 1, 0.9), cloth('linen', o.linen ?? [0.62, 0.56, 0.45], 12, 0.9), cloth('wool', o.trousers, 8, 1.0, 1, 0.6),
  cloth('leather', o.leather, 5, 1.0, 1, 0), cloth('leather', o.leatherDark, 6, 1.0, 0.92, 0), cloth('iron', o.metal ?? [0.55, 0.52, 0.48], 14, 0.5, 1, 0), cloth(o.cloakCloth ?? 'wool', o.cloak ?? o.outer, 7, 1.2, 1, 0.9), cloth(o.extraCloth ?? 'wool', o.extra ?? o.outer, 8, 1.1, 1, 0.8),
] });

export class Person {
  /** look: { shape, skin, hair, face, wear, grain, likeness }. likeness는 구워 둔 얼굴의 폴더로, 있으면 얼굴과 머리칼을 코드로 빚지 않고 거기서 읽는다. grain은 얼굴(face)과 손(hands)과 옷(cloth)의 그물을 주인공보다 몇 배 성기게 짜는가다. */
  static async create(world, extractor, look, { only, face } = {}) {
    const p = new Person(world, look);
    if (look.likeness && (!only || only.includes('head'))) p.likeness = await Likeness.load(new URL(`../../${look.likeness}/`, import.meta.url), face); // face는 미리 받기 시작한 자료다
    await p.build(extractor, only);
    return p;
  }
  constructor(world, look) {
    this.world = world; this.look = look; this.pose = new Pose(); this.scale = look.scale ?? 1;
    this.pose.narrow = 0.10 * (look.shape.feminine ?? 0); this.pose.lower = look.likeness ? 0 : 0.14 + 0.03 * (look.shape.feminine ?? 0); this.pose.headSize = look.headSize ?? 1; this.position = [0, 0, 0]; this.drawables = []; this.tufts = []; this.share = 1; this.boneData = new Float32Array(BONE_COUNT * 24); this.first = true;
  }
  async build(ex, only) {
    const { gpu, renderer } = this.world; const { look } = this; const grain = { face: 1, hands: 1, cloth: 1, ...look.grain }; const shape = { ...look.shape, skirt: look.cloth?.skirt ? 1 : 0, plainBoots: look.armor ? 1 : 0 };
    this.bones = gpu.storage(this.boneData.byteLength, 'bones'); this.long = LONG.includes(look.hair.style); this.flow = look.hair.flow ?? 1;
    const cells = { head: 0.115, hands: 0.13, tunic: 0.46, trousers: 0.55, gear: 0.34, boots: 0.40, cowl: 0.46 }; if (look.armor) { delete cells.tunic; delete cells.gear; delete cells.cowl; cells.gloves = 0.15; } if (look.cloth && !look.cloth.cloak && !(shape.hood ?? 1)) delete cells.cowl; if (shape.hat) cells.hat = 0.34; for (const k of look.skip ?? []) delete cells[k]; if (this.likeness) delete cells.head;
    const part = {};
    await Promise.all(Object.entries(cells).filter(([k]) => !only || only.includes(k)).map(async ([k, cell]) => { part[k] = await ex.extract(PART[k], shape, cell * (k === 'head' ? grain.face : k === 'hands' ? grain.hands : grain.cloth)); }));
    const { head, hands, ...wear } = part;
    this.skinUniform = gpu.uniform(new Float32Array([...look.skin.tone, look.skin.rough ?? 0.52, look.skin.red ?? 0.7, look.shape.age ?? 0.15, look.skin.grime ?? 0.35, look.skin.lip ?? 0, ...look.hair.root, look.face.stubble ?? 0.8, ...look.skin.eye, look.skin.pupil ?? 0.21, look.face.browLift ?? 0, look.face.brow === 0 ? 0 : look.face.browThick ?? 1, look.shape.faceWidth, look.face.browTilt ?? 0]), 'skin');
    const wearU = gpu.uniform(fitWear(look.wear), 'wear');
    const skinGroup = renderer.group('skin', { 0: this.bones, 1: this.skinUniform }), eyeGroup = renderer.group('eye', { 0: this.bones, 1: this.skinUniform }), wearGroup = renderer.group('garment', { 0: this.bones, 1: wearU });
    const put = (family, mesh, group, o = {}) => { const d = new Drawable({ family, vertex: [mesh.vertex], index: mesh.index, indexCount: mesh.indexCount, group, radius: 1.3, label: o.label, ...o }); this.drawables.push(d); return d; };
    this.triangles = {};
    const skinMesh = ex.skinned([head, hands].filter(Boolean)); put('skin', skinMesh, skinGroup, { label: 'skin' });
    if (!this.likeness) put('eye', eyeMesh(gpu), eyeGroup, { castShadow: false, label: 'eye' });
    const wearMesh = ex.skinned(Object.values(wear)); if (wearMesh.indexCount) put('garment', wearMesh, wearGroup, { label: 'wear' });
    this.triangles = { skin: skinMesh.indexCount / 3, wear: wearMesh.indexCount / 3 };
    this.down = look.armor || this.likeness ? await gpu.compute('textures', 'down') : null; const suit = look.armor && !only ? dress(this.world, this.bones, look.shape, look.armor, this.down) : null; if (suit) { put('plate', suit.mesh, suit.group, { label: 'plate' }); this.triangles.plate = suit.mesh.indexCount / 3; }
    if (look.cloth && !only) { this.wear = new Wear(this, look.cloth, look.wear.slots); this.drawables.push(...this.wear.drawables); if (look.cloth.cloak && this.long) this.nape = { cloak: this.wear.sheets.at(-1).cloth, table: blank(), buffer: gpu.storage(blank(), 'nape') }; }
    const addHair = (h, o) => {
      if (!h.strands) return; const family = o.blend ? 'brow' : 'hair';
      const u = gpu.uniform(new Float32Array([...o.root, o.rough ?? 0.13, ...o.tip, BONE.chest, h.points, o.minPx ?? 0.85, o.grey ?? 0, o.wide ?? 1, 0, 0, 0, o.follow ? 1 : 0, 0, 0, 0, 0, o.woven ? 1 : 0, o.dots ? 1 : 0, o.grown ?? 0, o.tied ?? 0]), 'hair');
      const group = renderer.group(family, { 0: this.bones, 1: u, 2: gpu.storage(h.pts, 'hairPts'), 3: gpu.storage(h.info, 'hairInfo'), 4: (o.loose && this.nape?.buffer) || (this.world.bareNape ??= gpu.storage(blank(), 'nape')), 5: o.follow ?? (this.world.stillFlesh ??= gpu.storage(64, 'follow')) });
      const each = (h.points - 1) * 6, drawable = new Drawable({ family, vertex: [], index: null, indexCount: h.strands * each, group, radius: 1.3, maxCascade: 1, castShadow: o.shadow ?? true, label: family }); this.drawables.push(drawable); if (o.loose) (this.hairs ??= []).push(u); this.tufts.push({ drawable, uniform: u, strands: h.strands, each, wide: o.wide ?? 1 });
    };
    if (this.likeness) { await this.portray(ex, shape, cells, put, addHair, only, suit); return; }
    if (!head || (only && !only.includes('hair'))) return;
    const body = await ex.around(only ? [PART.head] : [PART.head, PART.tunic, ...(cells.cowl ? [PART.cowl] : []), ...(cells.gear ? [PART.gear] : [])], shape); const hat = cells.hat ? await ex.around([PART.hat], shape) : null; const { face, hair } = look;
    addHair(growHair(head, hair, body, hat), { ...hair, loose: true }); const short = { root: face.color ?? hair.root, tip: face.tip ?? hair.tip, grey: face.grey ?? hair.grey, rough: 0.16 };
    const f = growFaceHair(head, { ...face, seed: hair.seed, eyeOpen: shape.eyeOpen, wide: shape.faceWidth, feminine: shape.feminine }); addHair(f.face, { ...short, shadow: face.beard > 0 }); addHair(f.lashes, { ...short, tip: short.root, grey: 0, shadow: false });
  }
  /** 구워 둔 얼굴과 머리칼을 몸에 얹는다. */
  async portray(ex, shape, cells, put, addHair, only, suit) {
    const { gpu, renderer } = this.world, { likeness: l, look, bones } = this, { hair, face } = look; const worn = [PART.tunic, ...(cells.cowl ? [PART.cowl] : []), ...(cells.gear ? [PART.gear] : [])]; const [flesh, cloth] = await Promise.all([ex.around([PART.head], shape), only ? null : ex.around(worn, shape)]), at = HEAD_AT.map((x) => x * 100), wear = cloth && suit ? suit.over(cloth, at) : cloth; l.fit(flesh, suit?.under(at)); l.upload(gpu, this.down);
    const { meshes, moods, morphs, textures } = l, rough = (x) => gpu.uniform(new Float32Array([x, ...hair.root]), 'rough'); const flat = (part, u, color, detail) => renderer.group('face', { 0: bones, 1: u, 2: moods[part].buffer, 3: morphs[part], 4: color, 5: detail });
    put('face', meshes.head, flat('head', rough(face.rough ?? 1), textures.skin, textures.detail), { label: 'face' }); put('face', meshes.teeth, flat('teeth', rough(1), textures.teeth, textures.plain), { castShadow: false, label: 'teeth' });
    const gaze = renderer.group('gaze', { 0: bones, 1: this.skinUniform, 2: moods.head.buffer, 3: l.lids, 4: textures.eye }); for (const k of ['eyeLeft', 'eyeRight']) put('gaze', meshes[k], gaze, { castShadow: false, label: 'eye' });
    if (only && !only.includes('hair')) return; const short = { root: face.color ?? hair.root, tip: face.tip ?? hair.tip, grey: face.grey ?? 0, rough: 0.16, shadow: false, blend: true, minPx: 1.6 };
    const woven = l.meta.grooms.braids ? l.braids({ wide: (hair.wide ?? 1) * 1.25, body: wear }) : null, long = { ...hair, wide: 1, loose: true, dots: true }, down = { ...long, grown: 0.12, tied: woven?.tied };
    addHair(l.strands('hair', { wide: hair.wide, sprout: 0.2, body: wear }), down); addHair(l.strands('wisps', { sprout: 0.2, body: wear }), { ...down, shadow: false, blend: true, minPx: 1.6 }); if (woven) addHair(woven, { ...long, woven: true }); addHair(l.strands('brows', { wide: face.browWide, taper: 0.4 }), { ...short, follow: l.followOf('brows') }); addHair(l.strands('lashes', { wide: face.lashWide, taper: 0.15 }), { ...short, root: face.lash ?? short.root, tip: face.lash ?? short.root, grey: 0, follow: l.followOf('lashes') });
  }
  /** 자세를 그래픽 카드로 보내고 천을 dt만큼 움직인다. air: { wind(x, y, z, out), floor(x, z) } */
  update(dt, air) {
    this.pose.solve(); const half = this.boneData.length / 2, fresh = this.first; const m = this.pose.pack(this.scale, this.position); this.wear?.update(dt, air); // 허리에 찬 것은 치마를 움직인 다음에 자리가 정해진다
    if (this.first) { this.boneData.set(m, half); this.first = false; } else this.boneData.copyWithin(half, 0, half);
    this.boneData.set(m, 0); this.world.gpu.queue.writeBuffer(this.bones, 0, this.boneData); if (this.likeness) { if (fresh) this.likeness.fresh = true; this.likeness.send(); } this.drape(fresh); this.swing(dt, air);
    const c = [this.position[0], this.position[1] + 0.95 * this.scale, this.position[2]]; for (const d of this.drawables) d.center = c;
  }
  /** 망토의 겉을 새로 재어 긴 머리칼이 그 위에 얹히게 한다. */
  drape(fresh) { if (!this.nape) return; const { cloak, table } = this.nape, chest = BONE.chest * 12; if (!fresh) this.settle(false); measure(cloak, this.pose.matrices.subarray(chest, chest + 12), table); if (fresh) this.settle(false); this.world.gpu.queue.writeBuffer(this.nape.buffer, 0, table); }
  /** 지난 장의 망토 겉을 지금 것으로 맞춘다. */
  settle(send = true) { if (!this.nape) return; const { table, buffer } = this.nape; keep(table); if (send) this.world.gpu.queue.writeBuffer(buffer, 0, table); }
  /** 멈춘 동안 부른다. 지난 장의 자리를 지금 자리로 맞춰, 서 있는 몸이 움직이는 것처럼 번지지 않게 한다. */
  rest() {
    const { queue } = this.world.gpu, half = this.boneData.length / 2, x = this.sway?.shown; this.boneData.copyWithin(half, 0, half); queue.writeBuffer(this.bones, 0, this.boneData); this.wear?.rest(); this.likeness?.settle(); this.settle(); if (x) for (const u of this.hairs ?? []) queue.writeBuffer(u, 48, new Float32Array([...x, 0, ...x]));
  }
  /** 카메라까지의 거리(m)에 맞춰 그림자를 그 자리를 덮는 단계까지만 드리운다. 해 질 녘 그림자는 4m쯤 되므로 넉넉히 잡는다. 머리칼은 가까운 두 단계에만 그린다. */
  shade(far) { const last = far < 6 ? 1 : far < 40 ? 2 : 3; if (last === this.shaded) return; this.shaded = last; for (const d of this.drawables) d.maxCascade = d.family === 'hair' ? Math.min(last, 1) : last; }
  /** 멀리서는 머리칼을 share(0..1)만큼만, 그만큼 굵게 그린다. 심은 차례가 뒤섞여 있어 앞에서부터 잘라도 고르게 준다. */
  thin(share) {
    if (Math.abs(share - this.share) < 0.04 && (share < 1 || this.share === 1)) return; this.share = share; for (const t of this.tufts) { t.drawable.indexCount = Math.ceil(t.strands * share) * t.each; this.world.gpu.queue.writeBuffer(t.uniform, 44, new Float32Array([t.wide / Math.sqrt(share)])); }
  }
  /** 다른 곳에 새로 나타날 때 부른다. 지난 자리에서 이어지는 흔들림을 지운다. */
  appear() { this.first = true; if (this.wear) this.wear.fresh = true; if (this.sway) this.sway.at = null; }
  /** 머리칼 끝이 걸음과 바람에 늦게 따라오며 흔들린다. */
  swing(dt, air) {
    if (!this.long || !(dt > 0) || !air) return; const s = (this.sway ??= { x: [0, 0, 0], v: [0, 0, 0], at: null }), h = this.headPosition(), w = [0, 0, 0]; air.wind(...h, w); const was = s.at ?? h; s.at = h; const before = [...s.x]; const q = this.pose.worldQ[BONE.chest], ahead = quatRotate(q, [0, 0, 1]);
    const flow = this.flow; const goal = [0, 1, 2].map((i) => clamp((w[i] - (h[i] - was[i]) / dt) * [0.014, 0.010, 0.014][i] * flow, -0.07 * flow, 0.07 * flow)); const n = Math.max(1, Math.ceil(dt / 0.012)), d = dt / n; for (let k = 0; k < n; k++) for (let i = 0; i < 3; i++) { s.v[i] += ((goal[i] - s.x[i]) * 90 - s.v[i] * 7) * d; s.x[i] += s.v[i] * d; }
    const into = dot(s.x, ahead); const x = into > 0 ? mad(s.x, ahead, -into * 0.85) : s.x; for (const u of this.hairs ?? []) this.world.gpu.queue.writeBuffer(u, 48, new Float32Array([...x, 0, ...(s.shown ?? x)])); s.shown = x; // 등 쪽으로 파고들지 않게 한다
  }
  headPosition() { const h = this.pose.worldP[BONE.head]; return [h[0] * this.scale + this.position[0], h[1] * this.scale + this.position[1] + 0.085, h[2] * this.scale + this.position[2]]; }
}
