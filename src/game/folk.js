// 마을 사람들의 몸. 누가 어디서 무엇을 하는지는 sim/village.js가 정하고, 여기서는 그것을 걸음과 몸짓으로 옮겨 그린다.
import { Person } from '../human/person.js';
import { Motion } from '../human/motion.js';
import { Act } from '../human/act.js';
import { Gear } from '../human/gear.js';
import { FOLK } from '../human/looks.js';
import { SEAT_FRONT } from '../sim/paths.js';
import { clamp, damp, lerp } from '../core/math.js';

const RADIUS = 0.30;
const WORK = { smith: 'hammer', farmer: 'hoe', farmwife: 'broom', shopkeeper: 'broom', innkeeper: 'broom' }; // 일할 때 손에 드는 것
const EYES_ON = { hammer: 0.8, hoe: 0.05, broom: 0.05 }; // 일할 때 바라보는 높이(m)
const OFFHAND = { hammer: ['tongs'] }; // 왼손에 함께 드는 것

class Resident {
  constructor(world, data, person, seed) {
    const { look } = person; this.world = world; this.data = data; this.person = person; this.seed = seed; this.motion = new Motion(person, { seed, ...look.motion }); this.act = new Act({ habit: look.habit, side: data.carry === 'bucket' || seed % 2 ? 1 : -1, seed }); this.gears = new Map(); this.held = []; this.kind = null; this.shown = false; this.vel = [0, 0]; this.y = 0; this.head = [0, 0, 0];
  }
  /** 손에 든 것을 바꾼다. kind는 물건 이름이고 없으면 빈손이다. */
  hold(kind, scene) {
    if (kind === this.kind) return; if (this.shown) for (const g of this.held) scene.drawables.delete(g.drawable); this.kind = kind; const both = kind ? [kind, ...(OFFHAND[kind] ?? [])] : [];
    this.held = both.map((k) => { if (!this.gears.has(k)) this.gears.set(k, new Gear(this.world, k, this.seed)); const g = this.gears.get(k); g.fresh = true; return g; }); if (this.shown) for (const g of this.held) scene.drawables.add(g.drawable);
  }
  show(on, scene) { if (on === this.shown) return; this.shown = on; for (const d of [...this.person.drawables, ...this.held.map((g) => g.drawable)]) if (on) scene.drawables.add(d); else scene.drawables.delete(d); }

  update(dt, view, scene, ground, air) {
    const r = this.data, { person, motion } = this; if (!r.visible) { this.show(false, scene); this.last = null; return; }
    const sitting = r.action === 'sit' && r.seat, stand = sitting ? [r.seat.pos[0] + Math.sin(r.seat.yaw) * SEAT_FRONT, r.seat.pos[2] + Math.cos(r.seat.yaw) * SEAT_FRONT] : r.pos; const [x, z] = stand, h = ground(x, z);
    if (!this.last || Math.hypot(x - this.last[0], z - this.last[1]) > Math.max(0.5, dt * 8)) { this.y = h; this.vel = [0, 0]; this.last = [x, z]; motion.place([x, h, z], r.yaw, ground); person.appear(); for (const g of this.held) g.fresh = true; }
    const k = damp(0.03, dt); this.vel = this.vel.map((v, i) => lerp(v, (stand[i] - this.last[i]) / dt, k)); if (Math.hypot(...this.vel) < 0.03 && r.speed === 0) this.vel = [0, 0]; this.last = [x, z]; this.y = lerp(this.y, h, damp(0.04, dt)); Object.assign(this.head, [x, this.y + (sitting ? 1.15 : 1.58 * person.look.scale), z]);
    const work = r.action === 'work' ? WORK[r.id] ?? null : null, speak = r.action === 'talk' || sitting ? r.gesture : 0; this.act.set({ carry: work || sitting ? null : r.carry, speak, listen: r.action === 'talk' && speak < 0.1, sit: !!sitting, work }); this.hold(work ?? (sitting ? null : r.carry), scene);
    motion.update(dt, { pos: [x, this.y, z], vel: this.vel, yaw: sitting ? r.seat.yaw : r.yaw, ground, lookAt: (this.act.aiming ? null : r.lookAt) ?? (work ? [x + Math.sin(r.yaw) * 0.62, this.y + EYES_ON[work], z + Math.cos(r.yaw) * 0.62] : undefined), sit: sitting ? { pos: r.seat.pos } : undefined, act: (...a) => this.act.apply(...a) });
    // 멀수록 천을 성기게 계산하고 머리칼을 덜 그린다
    const d = [x - view.position[0], this.y + 1 - view.position[1], z - view.position[2]], far = Math.hypot(...d), ahead = d[0] * view.forward[0] + d[1] * view.forward[1] + d[2] * view.forward[2] > -2; for (const s of person.wear?.sheets ?? []) s.cloth.coarse = !ahead ? 4 : clamp(Math.floor(far / 9), 1, 4); person.thin(clamp(6 / far, 0.08, 1)); person.shade(far);
    person.update(dt, air); this.held.forEach((g, i) => g.update(dt, person, i ? 1 : work ? -1 : this.act.side, r.yaw, work ? Math.PI : 0)); this.show(true, scene);
  }
}

export class Folk {
  /** village의 주민마다 몸을 만든다. 그래픽 카드를 기다리는 동안 다음 사람을 시작한다. progress(만든 수, 모두)로 알린다. */
  static async create(world, extractor, village, ground, progress = () => {}) {
    const { residents } = village, list = new Array(residents.length); let next = 0, done = 0;
    const make = async () => { while (next < residents.length) { const i = next++, data = residents[i]; list[i] = new Resident(world, data, await Person.create(world, extractor, FOLK[data.id]), i + 2); await progress(++done, residents.length); } };
    await Promise.all([make(), make(), make()]); return new Folk(list, ground);
  }
  constructor(list, ground) { this.list = list; this.ground = ground; }
  /** view는 카메라 { position, forward }다. */
  update(dt, view, scene, air) { for (const r of this.list) r.update(dt, view, scene, this.ground, air); }
  /** 주인공이 비켜 가고 눈길을 주는 사람들. head는 계속 새로워진다. */
  bodies() { return this.list.filter((r) => r.data.visible).map((r) => ({ x: r.data.pos[0], z: r.data.pos[1], r: RADIUS, head: r.head })); }
}
