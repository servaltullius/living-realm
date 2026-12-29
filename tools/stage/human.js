// 사람을 가까이 보는 무대.
//   ?show=human&who=HERO&parts=head,hair&grain=1      who: HERO 또는 smith, farmer 같은 주민. parts: head, hair와 extract.js의 PART에 있는 부위. 구운 옷을 입은 주민은 shirt, vest, trousers처럼 wear.json에 적힌 이름도 쓴다
//   &look={"hair":{"tip":[0.1,0.05,0.03]}}               생김새의 일부를 바꿔 본다
// __lr.does({ carry: 'basket' }) 로 몸짓을 시킨다. 할 수 있는 것은 act.js의 set과 같다.
// __lr.face({ blinkL: 1, smileL: 0.4 }) 로 구워 둔 얼굴의 표정을 정한다. 이름은 tools/face/build.py에 있다.
// __lr.views('이름', ['front','quarter', ...]) 가 각도마다 한 장씩 찍는다.
import { MeshBuilder } from '/src/gpu/mesh.js';
import { MAT } from '/src/gpu/materials.js';
import { norm, sub, quatMul, quatX, quatY } from '/src/core/math.js';
import { Extractor } from '/src/human/extract.js';
import { Person } from '/src/human/person.js';
import { lidsFor } from '/src/human/mood.js';
import { BONE, REST } from '/src/human/skeleton.js';
import { Motion } from '/src/human/motion.js';
import { Act } from '/src/human/act.js';
import { Gear } from '/src/human/gear.js';
import * as LOOKS from '/src/human/looks.js';

export const families = ['static', 'skin', 'face', 'gaze', 'hair', 'brow', 'garment', 'cloth', 'plate', 'tabard'];
const q = new URLSearchParams(location.search);
const F = [0, 1.655, 0.04];
const FACED = { scale: 0.945, headSize: 1.08 }, FACE = new Set(['front', 'quarter', 'side', 'back', 'quarterR', 'ear', 'nose', 'eye', 'mouth', 'bust']); // 얼굴 시점들은 키와 머리가 이 크기인 사람에게 맞춘 것이다. 머리의 자리와 크기가 다르면 그만큼 옮기고 당긴다
// 카메라가 48cm 안으로 들어오면 게임이 몸을 성기게 비운다(frame.wgsl의 tooNear). 얼굴도 그보다 물러나 찍는다. 얼굴 전체는 1.9m에서 좁은 시야각으로 찍는다. 다가가 찍으면 코와 턱이 부풀어 보인다.
// quarter와 side는 기준 그림이 얼굴을 본 각도(29도와 79도)다. tools/face/hero_sheet.json의 found에서 왔다
const VIEWS = {
  front: [[0, 1.68, 1.93], F, 0.205], quarter: [[0.925, 1.68, 1.688], F, 0.205], side: [[1.855, 1.68, 0.404], F, 0.205], back: [[-0.5, 1.72, -1.0], F, 0.36], quarterR: [[-1.02, 1.66, 1.62], F, 0.205],
  ear: [[0.686, 1.703, 0.067], [0.07, 1.675, 0.0], 0.215], nose: [[0.35, 1.651, 0.602], [0.0, 1.645, 0.09], 0.193], eye: [[0.127, 1.693, 0.693], [0.032, 1.683, 0.08], 0.144], mouth: [[0.17, 1.626, 0.676], [0.0, 1.605, 0.08], 0.17], bust: [[0.45, 1.62, 1.9], [0, 1.45, 0], 0.5],
  body: [[1.3, 1.35, 3.6], [0, 0.93, 0], 0.60], bodyBack: [[-1.4, 1.5, -3.5], [0, 0.93, 0], 0.60], bodySide: [[3.7, 1.3, 0.2], [0, 0.93, 0], 0.60], legs: [[0.7, 0.8, 1.7], [0, 0.38, 0], 0.60], hand: [[0.75, 1.1, 0.62], [0.55, 0.97, 0.03], 0.42], torso: [[0.4, 1.35, 1.7], [0, 1.18, 0], 0.55],
};
export async function show(world, scene, lr) {
  const ground = new MeshBuilder(); ground.use(MAT.dirt).quad([-40, 0, 40], [40, 0, 40], [40, 0, -40], [-40, 0, -40]); scene.drawables.add(ground.build(world));
  const look = structuredClone(LOOKS[q.get('who') ?? 'HERO'] ?? LOOKS.OUTFITS[q.get('who')]?.look ?? LOOKS.FOLK[q.get('who')]); for (const [k, v] of Object.entries(JSON.parse(q.get('look') ?? '{}'))) look[k] = typeof v === 'object' && !Array.isArray(v) ? { ...look[k], ...v } : v; const coarse = Number(q.get('grain') ?? 1); look.grain = Object.fromEntries(['face', 'hands', 'cloth'].map((k) => [k, (look.grain?.[k] ?? 1) * coarse]));
  const ex = await Extractor.create(world.gpu); const t = performance.now();
  const p = await Person.create(world, ex, look, { only: q.get('parts')?.split(',') }); lr.personMs = Math.round(performance.now() - t);
  // 게임에서 서서 앞을 볼 때의 고개다(motion.js의 look과 neck). 뼈의 기본자세로 찍으면 턱이 들려 이마가 뒤로 눕고 턱뼈가 각져, 게임과 다른 얼굴이 찍힌다
  const nod = look.motion?.tuck ? (look.motion.tuck * Math.PI) / 180 + 0.05 * 0.75 : 0, neck = 0.55 * 0.10 + 0.45 * nod;
  if (nod) { p.pose.local[BONE.neck] = quatX(neck); p.pose.local[BONE.head] = quatX(nod - neck); } p.update(0, null); p.drawables.forEach((d) => scene.drawables.add(d)); lr.person = p;
  lr.face = (values) => { // 눈길 표정은 눈꺼풀만 움직이므로 눈알도 그만큼 돌린다
    const l = p.likeness, v = (n) => values[n] ?? 0, g = l.meta.gaze, down = v('lookDown') * g.lookDown - v('lookUp') * g.lookUp - nod, lids = lidsFor(g, down), free = 1 - Math.max(v('blinkL'), v('blinkR')), turn = quatMul(quatY(v('lookLeft') * g.lookLeft - v('lookRight') * g.lookRight), quatX(down)); p.pose.local[BONE.eyeL] = p.pose.local[BONE.eyeR] = turn; l.express(l.names.map((n) => (n in lids ? lids[n] * free : v(n)))); p.update(0, null); l.settle();
  };
  if (nod && p.likeness) lr.face({}); // 고개를 숙여도 눈은 앞을 본다. parts로 얼굴을 빼고 열 수도 있다
  lr.views = async (name, list, w = 720, h = 720, frames = 26) => {
    lr.size(w, h); const out = [];
    for (const v of list) { let [from, to, fov] = VIEWS[v]; const k0 = p.scale; from = [from[0], from[1] * k0, from[2]]; to = [to[0], to[1] * k0, to[2]]; const headY = p.pose.worldP[BONE.head][1] * k0; if (FACE.has(v)) { const r = p.pose.headSize * k0 / (FACED.headSize * FACED.scale), by = (q) => [q[0] * r, headY + (q[1] / k0 - REST[BONE.head][1]) * FACED.scale * r, q[2] * r]; from = by(from); to = by(to); } if (v === 'hand') { to = p.pose.worldP[BONE.handL].map((x, k) => x - [0, 0.07, 0][k]); from = [to[0] + 0.42, to[1] + 0.12, to[2] + 0.45]; } const near = Math.hypot(from[0] - to[0], from[1] - to[1], from[2] - to[2]) * fov < 0.5; scene.focus = near ? { center: [0, headY, 0], radius: 0.42 } : { center: [0, 1.0, 0], radius: 1.35 }; if (v === 'hand') scene.focus = { center: to, radius: 0.4 }; lr.look(from, to, fov); out.push(await lr.shot(`${name}_${v}.png`, frames)); }
    return { ms: lr.personMs, tri: p.triangles, last: out.at(-1), all: out.map((o) => o.gpuMs) };
  };
  // 움직임. go(계획, 초)는 그만큼 먼저 움직여 두고, film(이름, 장수, 간격, 각도)은 따라가며 여러 장을 찍는다.
  const motion = (lr.motion = new Motion(p, { seed: 3, ...look.motion })), pos = [0, 0, 0]; let clock = 0, plan = () => ({ v: [0, 0], yaw: 0 }); const flat = () => 0, air = { wind: (x, y, z, o) => { o[0] = 0.5; o[1] = 0; o[2] = -0.4; }, floor: flat };
  const step = (dt) => { clock += dt; const { v, yaw = 0, ...more } = plan(clock); pos[0] += v[0] * dt; pos[2] += v[1] * dt; motion.update(dt, { pos: [...pos], vel: v, yaw, ground: flat, act: (...a) => act.apply(...a), ...more }); p.update(dt, air, () => { gear?.update(dt, p, gear.side, yaw, gear.blade); return gear?.hangs ? gear : null; }); };
  const act = (lr.act = new Act({ habit: look.habit, side: -1, seed: 3 })); let gear = null; lr.does = (want) => { act.set(want); if (gear) scene.drawables.delete(gear.drawable); gear = null; const kind = want.work ?? want.carry; if (kind) { gear = new Gear(world, kind, 3); gear.side = want.work ? -1 : act.side; gear.blade = want.work ? Math.PI : 0; scene.drawables.add(gear.drawable); } };
  lr.go = (next, seconds = 2) => { plan = typeof next === 'function' ? next : () => ({ v: [0, next], yaw: 0 }); clock = 0; pos.fill(0); motion.place(pos, 0, flat); for (let i = 0; i < seconds * 60; i++) step(1 / 60); };
  lr.film = async (name, view, count = 1, every = 6, warm = 14, w = 720, h = 720) => {
    lr.size(w, h); const [from, to, fov] = VIEWS[view]; const place = () => { lr.camera.position = [from[0] + pos[0], from[1] + pos[1], from[2] + pos[2]]; lr.camera.forward = norm(sub(to, from)); lr.camera.fov = fov; const near = Math.hypot(...sub(from, to)) < 1.4; scene.focus = { center: [pos[0], near ? to[1] : 1.0, pos[2]], radius: near ? 0.45 : 1.35 }; };
    lr.renderer.historyReset = true; lr.onFrame = (dt) => { step(dt); place(); }; const out = []; for (let i = 0; i < count; i++) out.push(await lr.shot(`${name}_${count > 1 ? String(i).padStart(2, '0') : view}.png`, i ? every : warm)); lr.onFrame = null; return out.at(-1);
  };
  return p;
}
