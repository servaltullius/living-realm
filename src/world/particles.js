// 공중에 뜨는 것을 장면에 올린다. 움직임은 particles.wgsl이 시간의 식으로 정하고, 여기서는 알갱이의 자리표만 한 번 적는다.
import { Random } from '../core/random.js';
import { dot } from '../core/math.js';
import { Drawable } from '../gpu/renderer.js';
import { LAKE, PROPS, TREES } from './layout.js';

const SMOKE = 0, DUST = 1, GNAT = 2, LEAF = 3, FLAME = 4;
const DUSTS = 4200, SWARM = 26, LEAVES = 9;
/** 굴뚝 하나의 연기: [개수, 한살이(초), 짙기]. 굴뚝 가까이는 짧고 촘촘하게, 멀리는 길고 드물게 잇는다. */
const PUFFS = [[30, 6, 0.42], [40, 24, 0.85]];
/** 나무마다 우듬지의 높이와 반지름(m, 크기 1일 때), 잎 모양의 번호. */
const CROWNS = { oak: [7.0, 5.0, 1], maple: [6.5, 4.2, 0], birch: [7.5, 2.8, 2] };
/** 벌레가 꼬이는 물건. */
const LURES = ['well', 'haystack', 'trough', 'table', 'cart'];

export class Particles {
  /** chimneys는 굴뚝 끝의 자리 [x, y, z] 목록이다. scene.lights 가운데 flame이 있는 등불에는 불꽃을 단다. */
  static async create(world, scene, { chimneys = [], heightAt }) {
    const p = new Particles(), R = new Random(4099), rows = [], groups = []; p.airy = [];
    const group = (label, center, radius, draw, fill) => { const first = rows.length / 8; fill(); groups.push({ label, center, radius, draw, first, count: rows.length / 8 - first }); };
    chimneys.forEach(([x, y, z], i) => group('smoke', [x + 9, y + 5, z - 8], 21, {}, () => { const seed = i * 1.93 + 0.4, thick = R.range(0.75, 1.15); for (const [n, life, dense] of PUFFS) for (let j = 0; j < n; j++) rows.push(x, y, z, SMOKE, (j + R.range(-0.2, 0.2)) / n, seed, life, dense * thick); }));
    for (const t of TREES) { const c = CROWNS[t.kind]; if (!c) continue; const [x, z] = t.at, g = heightAt(x, z), r = c[1] * t.size, y = g + c[0] * t.size; group('leaves', [x + 5, y - 3, z - 4], r + 9, { maxDistance: 60 }, () => { for (let j = 0; j < LEAVES; j++) rows.push(x, y, z, LEAF, R.next() + j * 1.7, r, g, c[2] + 0.5); }); }
    const spots = [...PROPS.filter((q) => LURES.includes(q.kind)).map((q) => q.at), ...TREES.slice(0, 8).map((t) => [t.at[0] + R.range(2, 3.5) * R.sign(), t.at[1] + R.range(2, 3.5) * R.sign()]), ...[-6, 9, 24].map((x) => [x, LAKE.shoreZ - 5])];
    for (const [x, z] of spots) { const c = [x + R.bell() * 0.8, heightAt(x, z) + R.range(1.5, 2.3), z + R.bell() * 0.8]; p.airy.push(groups.length); group('gnats', c, 1.6, { maxDistance: 12 }, () => { for (let j = 0; j < SWARM; j++) rows.push(...c, GNAT, R.next(), R.next(), R.next(), 0); }); }
    p.airy.push(groups.length); group('dust', [0, 0, 0], 1e9, {}, () => { for (let j = 0; j < DUSTS; j++) rows.push(R.next(), R.next(), R.next(), DUST, 0.0011 + 0.0017 * R.next() ** 3, R.next(), 0, 0); });
    for (const l of scene.lights) if (l.flame) group('flame', l.pos, 0.3, { maxDistance: 120 }, () => rows.push(...l.pos, FLAME, R.next(), l.flame, 0, 0));
    const bind = world.renderer.group('particles', { 0: world.gpu.storage(new Float32Array(rows), 'particles') });
    p.drawables = groups.map((g) => { const d = new Drawable({ family: 'particles', vertex: [], indexCount: 6, instances: g.count, firstInstance: g.first, group: bind, center: g.center, radius: g.radius, castShadow: false, label: g.label, ...g.draw }); d.sortBias = -1; scene.drawables.add(d); return d; }); // 물 위에 겹쳐야 하므로 물보다 나중에 그린다
    p.airy = p.airy.map((i) => p.drawables[i]); p.scene = scene; return p;
  }
  /** 먼지와 벌레는 해가 떠 있고 해 쪽을 볼 때만 보이므로 그 밖에는 그리지 않는다. */
  update(_dt, camera) { const { dir } = this.scene.sun, on = dir[1] > -0.02 && dot(camera.forward, dir) > -0.25; for (const d of this.airy) d.visible = on; }
}
