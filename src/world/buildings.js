// 마을의 건물을 모두 짓는다. 자리와 크기는 layout.js가, 짓는 법은 building/ 아래의 파일이 정한다.
import { Random } from '../core/random.js';
import { MeshBuilder, Instances } from '../gpu/mesh.js';
import { BUILDINGS, fromBuilding } from './layout.js';
import { Kit } from './building/kit.js';
import { house } from './building/house.js';
import { inn } from './building/inn.js';
import { smithy } from './building/smithy.js';
import { shed } from './building/shed.js';

const PLANS = { house, inn, smithy, shed };

const INDOORS = 1; // 문턱 안쪽에 두는 바닥의 깊이(m)

/**
 * layout.js의 건물을 지어 scene에 올린다. heightAt(x, z)는 땅 높이다.
 * chimneys 연기가 나오는 자리, doors 문턱 앞의 자리와 바깥을 보는 방향, colliders 막힌 상자, shields 카메라만 막는 지붕과 내민 층, floorAt(x, z) 건물이 만든 발 디딜 높이, windows 창 목록과 불 켜고 끄기.
 */
export function buildBuildings(world, scene, heightAt, list = BUILDINGS) {
  const chimneys = [], doors = {}, colliders = [], shields = [], floors = [], panes = [], glass = new Instances();
  /** 디딤돌, 툇마루, 작업장 바닥처럼 땅보다 높은 발 디딜 자리의 높이. 없으면 -Infinity. */
  const floorAt = (x, z) => { let y = -Infinity; for (const f of floors) { const dx = x - f.x, dz = z - f.z; if (f.y <= y || Math.abs(dx) > f.reach || Math.abs(dz) > f.reach) continue; if (Math.abs(dx * f.c - dz * f.s) <= f.hx && Math.abs(dx * f.s + dz * f.c) <= f.hz) y = f.y; } return y; };
  for (const b of list) {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), base = heightAt(...b.at), at = ([x, y, z]) => { const p = fromBuilding(b, x, z); return [p[0], base + y, p[1]]; }, turn = ([x, y, z]) => [x * c + z * s, y, z * c - x * s];
    const ground = (x, z) => heightAt(...fromBuilding(b, x, z)) - base, kit = new Kit(new Random(b.seed * 101 + 7)), out = { windows: [], doors: [], chimneys: [], lights: [], solids: [], floors: [] };
    PLANS[b.kind](kit, b, ground, out);
    const place = new Instances().add([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, b.at[0], base, b.at[1], 1]).upload(world.gpu, `place-${b.id}`);
    const mid = kit.min.map((v, i) => (v + kit.max[i]) / 2), radius = Math.hypot(...kit.max.map((v, i) => v - mid[i]));
    scene.drawables.add(kit.build(world, 'build', { label: b.id, instances: place, center: at(mid), radius }));
    chimneys.push(...out.chimneys.map(at)); if (out.doors[0]) { const d = turn(out.doors[0].out); doors[b.id] = { pos: at(out.doors[0].at), yaw: Math.atan2(d[0], d[2]) }; }
    for (const o of out.solids) colliders.push({ at: fromBuilding(b, ...o.at), half: o.half, yaw: b.yaw, height: o.height, seeThrough: o.seeThrough });
    for (const q of kit.shields) shields.push({ center: at(q.center), half: q.half, axes: q.axes.map(turn) });
    for (const f of out.floors) { const p = fromBuilding(b, ...f.at); floors.push({ x: p[0], z: p[1], c, s, hx: f.half[0], hz: f.half[1], reach: Math.hypot(...f.half), y: base + f.y }); }
    if (doors[b.id]) { // 문턱 안쪽도 문턱과 같은 높이다. 비워 두면 드나드는 사람의 뒷발이 땅으로 꺼져 깊이 웅크린다
      const { pos: [x, , z], yaw } = doors[b.id], ds = Math.sin(yaw), dc = Math.cos(yaw), hx = 0.7, hz = INDOORS / 2; floors.push({ x: x - ds * (hz - 0.02), z: z - dc * (hz - 0.02), c: dc, s: ds, hx, hz, reach: Math.hypot(hx, hz), y: floorAt(x, z) });
    }
    for (const w of out.windows) { const x = turn(w.x), z = turn(w.out), p = at(w.at); glass.add([x[0] * w.w, x[1] * w.w, x[2] * w.w, 0, 0, w.h, 0, 0, z[0], z[1], z[2], 0, ...p, 1], [1, 1, 1], w.seed, w.lit ? 1 : 0, w.pane); panes.push({ building: b.id, pos: p, out: z, w: w.w, h: w.h, lit: !!w.lit }); }
    for (const l of out.lights) scene.lights.push({ ...l, pos: at(l.pos), ...(l.dir ? { dir: turn(l.dir) } : {}) });
  }
  const pane = new MeshBuilder(); pane.quad([-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0]); glass.upload(world.gpu, 'windows');
  scene.drawables.add(pane.build(world, 'window', { label: 'windows', instances: glass, center: [0, 0, 0], radius: 1e9, draw: { castShadow: false } }));
  return { chimneys, doors, colliders, shields, floorAt, windows: { list: panes, light: (i, v) => { glass.setGlow(i, v); panes[i].lit = v > 0; } } };
}
