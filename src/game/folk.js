// 마을 사람들의 몸. 누가 어디서 무엇을 하는지는 sim/village.js가 정하고, 여기서는 그것을 걸음과 몸짓으로 옮겨 그린다.
import { Person, faceAt } from '../human/person.js';
import { Likeness } from '../human/likeness.js';
import { Motion } from '../human/motion.js';
import { Act, RISEN } from '../human/act.js';
import { Hands } from '../human/gear.js';
import { FOLK } from '../human/looks.js';
import { BONE, REST } from '../human/skeleton.js';
import { SEAT_FRONT } from '../sim/paths.js';
import { clamp, damp, lerp } from '../core/math.js';

const RADIUS = 0.30;
const READ = 9; // 이보다 멀면(m) 표정이 보이지 않는다
const WORK = { smith: 'hammer', farmer: 'hoe', farmwife: 'broom', shopkeeper: 'broom', innkeeper: 'broom' }; // 일할 때 손에 드는 것
const EYES_ON = { hammer: 0.8, hoe: 0.05, broom: 0.05 }; // 일할 때 바라보는 높이(m)
const OFFHAND = { hammer: ['tongs'] }; // 왼손에 함께 드는 것

class Resident {
  constructor(world, scene, data, person, seed) {
    const { look } = person; this.data = data; this.person = person; this.motion = new Motion(person, { seed, ...look.motion }); this.act = new Act({ habit: look.habit, side: data.carry === 'bucket' || seed % 2 ? 1 : -1, seed }); this.hands = new Hands(world, scene, seed); this.shown = false; this.vel = [0, 0]; this.y = 0; this.head = [0, 0, 0]; this.tall = (REST[BONE.hips][1] + this.motion.eyesUp) * look.scale; // 섰을 때의 눈높이(m)
  }
  show(on, scene) { if (on === this.shown) return; this.shown = on; this.hands.show(on); for (const d of this.person.drawables) if (on) scene.drawables.add(d); else scene.drawables.delete(d); }

  update(dt, view, scene, ground, air) {
    const r = this.data, { person, motion } = this; if (!r.visible) { this.show(false, scene); this.last = null; return; }
    const sitting = r.action === 'sit' && r.seat, stand = sitting ? [r.seat.pos[0] + Math.sin(r.seat.yaw) * SEAT_FRONT, r.seat.pos[2] + Math.cos(r.seat.yaw) * SEAT_FRONT] : r.pos; const [x, z] = stand, h = ground(x, z);
    if (!this.last || Math.hypot(x - this.last[0], z - this.last[1]) > Math.max(0.5, dt * 8)) { this.y = h; this.vel = [0, 0]; this.last = [x, z]; motion.place([x, h, z], r.yaw, ground); person.appear(); this.hands.settle(); this.act.settle(); }
    const k = damp(0.03, dt); this.vel = this.vel.map((v, i) => lerp(v, (stand[i] - this.last[i]) / dt, k)); if (Math.hypot(...this.vel) < 0.03 && r.speed === 0) this.vel = [0, 0]; this.last = [x, z]; this.y = lerp(this.y, h, damp(0.04, dt)); Object.assign(this.head, [x, this.y + (sitting ? 1.15 : this.tall), z]);
    const work = r.action === 'work' ? WORK[r.id] ?? null : null, kind = work ?? (sitting || motion.s.sit.x > RISEN ? null : r.carry), speak = r.action === 'talk' || sitting || r.attending || r.line ? r.gesture : 0; this.act.set({ carry: work ? null : r.reach?.item ?? (sitting ? null : r.carry), reach: r.reach?.left, speak, listen: (r.action === 'talk' || r.attending) && speak < 0.1, sit: !!sitting, work, pause: r.attending }); this.hands.hold(kind ? [kind, ...(OFFHAND[kind] ?? [])] : []);
    motion.update(dt, { pos: [x, this.y, z], vel: this.vel, yaw: sitting ? r.seat.yaw : r.yaw, ground, lookAt: (this.act.aiming ? null : r.lookAt) ?? (work ? [x + Math.sin(r.yaw) * 0.62, this.y + EYES_ON[work], z + Math.cos(r.yaw) * 0.62] : undefined), sit: sitting ? { pos: r.seat.pos } : undefined, act: (...a) => this.act.apply(...a) });
    // 멀수록 천을 성기게 계산하고 머리칼을 덜 그린다
    const d = [x - view.position[0], this.y + 1 - view.position[1], z - view.position[2]], far = Math.hypot(...d), ahead = d[0] * view.forward[0] + d[1] * view.forward[1] + d[2] * view.forward[2] > -2; for (const s of person.wear?.sheets ?? []) s.cloth.coarse = !ahead ? 4 : clamp(Math.floor(far / 9), 1, 4); person.thin(clamp(6 / far, 0.08, 1)); person.shade(far); if (person.likeness) person.likeness.calm = far > READ || !ahead;
    person.update(dt, air, () => this.hands.update(dt, person, work ? -1 : this.act.side, r.yaw, work ? Math.PI : 0)); this.show(true, scene);
  }
}

export class Folk {
  /** 마을 사람들의 얼굴을 내려받기 시작한다. tell(0..1)로 모두 합쳐 어디까지 받았는지 알린다. */
  static faces(tell = () => {}) {
    const looks = Object.entries(FOLK), part = looks.map(() => 0); return Object.fromEntries(looks.map(([id, look], i) => { const face = Likeness.fetch(faceAt(look), (n) => { part[i] = n; tell(part.reduce((a, b) => a + b) / part.length); }); face.catch(() => {}); return [id, face]; })); // 받다가 난 탈은 몸을 만들 때 알린다
  }
  /** village의 주민마다 몸을 만든다. 그래픽 카드를 기다리는 동안 다음 사람을 시작한다. progress(만든 수, 모두)로 알린다. */
  static async create(world, scene, extractor, village, ground, { faces = Folk.faces(), progress = () => {} } = {}) {
    const { residents } = village, list = new Array(residents.length); let next = 0, done = 0;
    const make = async () => { while (next < residents.length) { const i = next++, data = residents[i]; list[i] = new Resident(world, scene, data, await Person.create(world, extractor, FOLK[data.id], { face: faces[data.id] }), i + 2); await progress(++done, residents.length); } };
    await Promise.all([make(), make(), make()]); return new Folk(list, ground);
  }
  constructor(list, ground) { this.list = list; this.ground = ground; }
  /** view는 카메라 { position, forward }다. */
  update(dt, view, scene, air) { for (const r of this.list) r.update(dt, view, scene, this.ground, air); }
  /** 주인공이 비켜 가고 눈길을 주는 사람들. head는 계속 새로워진다. */
  bodies() { return this.list.filter((r) => r.data.visible).map((r) => ({ x: r.data.pos[0], z: r.data.pos[1], r: RADIUS, head: r.head })); }
}
