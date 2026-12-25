// 마을 사람들을 한 줄로 세워 보는 무대.
//   ?show=folk&who=smith,elder     who를 빼면 여덟 명 모두
// __lr.does('smith', { action: 'work' }) 로 시키고, __lr.view('이름', '누구', 'body', 장수) 로 찍는다. 할 수 있는 것은 village.js의 residents와 같다.
import { MeshBuilder } from '/src/gpu/mesh.js';
import { MAT } from '/src/gpu/materials.js';
import { Extractor } from '/src/human/extract.js';
import { FOLK } from '/src/human/looks.js';
import { Folk } from '/src/game/folk.js';

export const families = ['static', 'skin', 'eye', 'face', 'gaze', 'hair', 'brow', 'garment', 'cloth'];
const VIEWS = { face: [[0.28, 1.60, 0.92], [0, 1.56, 0], 0.34], body: [[0.9, 1.35, 3.1], [0, 0.92, 0], 0.62], back: [[-1.0, 1.5, -3.0], [0, 0.92, 0], 0.62], side: [[3.1, 1.3, 0.3], [0, 0.92, 0.1], 0.62] };
export async function show(world, scene, lr) {
  const ground = new MeshBuilder(); ground.use(MAT.dirt).quad([-40, 0, 40], [40, 0, 40], [40, 0, -40], [-40, 0, -40]); const who = new URLSearchParams(location.search).get('who')?.split(',') ?? Object.keys(FOLK);
  const residents = who.map((id, i) => ({ id, pos: [(i - (who.length - 1) / 2) * 1.5, 0], yaw: 0, speed: 0, action: 'stand', gesture: 0, lookAt: null, seat: null, carry: null, visible: true })); ground.use(MAT.timber ?? MAT.dirt); for (const r of residents) ground.box([r.pos[0], 0.22, -3.0], [0.5, 0.22, 0.17]); scene.drawables.add(ground.build(world));
  const t = performance.now(), folk = await Folk.create(world, await Extractor.create(world.gpu), { residents }, () => 0); lr.folkMs = Math.round(performance.now() - t); lr.folk = folk; const air = { wind: (x, y, z, o) => { o[0] = 0.5; o[1] = 0; o[2] = -0.4; }, floor: () => 0 }; const find = (id) => residents.find((r) => r.id === id);
  const step = (dt) => { for (const r of residents) { r.pos[0] += Math.sin(r.yaw) * r.speed * dt; r.pos[1] += Math.cos(r.yaw) * r.speed * dt; } const t1 = performance.now(); folk.update(dt, lr.camera, scene, air); lr.cpu = (lr.cpu ?? 0) * 0.95 + (performance.now() - t1) * 0.05; };
  /** 시킨다. sit: true면 뒤에 놓인 의자에 앉는다. */
  lr.does = (id, o, seconds = 1.5) => { for (const r of id ? [find(id)] : residents) { Object.assign(r, { action: 'stand', gesture: 0, seat: null, carry: null, speed: 0 }, o); if (o.action === 'sit') r.seat = { pos: [r.pos[0], 0.44, -3.0], yaw: 0 }; } for (let i = 0; i < seconds * 60; i++) step(1 / 60); };
  lr.view = async (name, id, view = 'body', count = 1, every = 6, w = 720, h = 900) => {
    lr.size(w, h); const r = find(id), [from, to, fov] = VIEWS[view], k = folk.list[residents.indexOf(r)].person.scale; const place = () => { const x = r.pos[0], z = r.action === 'sit' ? -2.8 : r.pos[1], dy = r.action === 'sit' ? -0.42 : 0; lr.look([from[0] + x, from[1] * k + dy, from[2] + z], [to[0] + x, to[1] * k + dy, to[2] + z], fov); scene.focus = { center: [x, view === 'face' ? to[1] * k + dy : 1, z], radius: view === 'face' ? 0.45 : 1.4 }; };
    place(); lr.onFrame = (dt) => { step(dt); const keep = lr.renderer.historyReset; place(); lr.renderer.historyReset = keep; }; lr.renderer.historyReset = true; let out; for (let i = 0; i < count; i++) out = await lr.shot(`${name}${count > 1 ? `_${String(i).padStart(2, '0')}` : ''}.png`, i ? every : 20); lr.onFrame = null; return { ...out, cpu: +lr.cpu.toFixed(2), ms: lr.folkMs };
  };
  step(1 / 60); return folk;
}
