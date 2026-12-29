// 주민의 저녁. 누가 어디로 가서 무엇을 하는지와, 부딪히지 않고 걷는 몸의 움직임을 정한다. 그리는 일은 모른다.
// 사람마다 저녁을 적은 각본(제너레이터)이 한 프레임에 한 걸음씩 나아간다. 각본은 끝나지 않는다. 문 안에 들어간 사람은 다른 볼일로 다시 나온다.
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/math.js';
import { Random, noise2 } from '../core/random.js';
import { BUILDINGS, LAKE, PROPS, ROADS, SIGHTS, SQUARE, fromBuilding } from '../world/layout.js';
import { PIER, heightAt, shoreDistance } from '../world/terrain.js';
import { BODY, SUNSET, planPath, survey } from './paths.js';
import { FAVORS, Memory } from './memory.js';
import { atDoor, hail, rumor } from './words.js';

/** pace는 걷는 빠르기(m/s), home은 사는 집, likes는 쉴 때 고르는 것의 무게다. */
const CAST = [
  { id: 'smith', name: '브란', role: '대장장이', home: 'smithy', pace: 1.28, likes: { inn: 3, sit: 3, chat: 3, well: 1, sunset: 0.4 } },
  { id: 'farmer', name: '오르빈', role: '농부', home: 'farm', pace: 1.14, likes: { inn: 3, sit: 4, chat: 2, well: 1, sunset: 0.5 } },
  { id: 'farmwife', name: '마렌', role: '농부', home: 'farm', pace: 1.22, likes: { inn: 2, sit: 3, chat: 4, well: 2, sunset: 0.7 } },
  { id: 'woodcutter', name: '토르벤', role: '나무꾼', home: 'h1', pace: 1.38, likes: { inn: 4, sit: 3, chat: 2, well: 1, sunset: 0.4 } },
  { id: 'fisher', name: '헤이크', role: '어부', home: 'h9', pace: 1.08, likes: { inn: 3, sit: 3, chat: 2, well: 0.5, sunset: 2 } },
  { id: 'shopkeeper', name: '리사벳', role: '가게 주인', home: 'shop', pace: 1.32, likes: { inn: 2, sit: 2, chat: 4, well: 2, sunset: 0.8 } },
  { id: 'innkeeper', name: '고르단', role: '여관 주인', home: 'inn', pace: 1.2, likes: { inn: 4, sit: 2, chat: 3, well: 1, sunset: 0.2 } },
  { id: 'elder', name: '이소르', role: '노인', home: 'h5', pace: 0.95, likes: { inn: 2, sit: 6, chat: 3, well: 2, sunset: 0.8 } },
];
/** 문을 드나드는 선. [옆, 앞]은 문턱에서 바깥을 보는 좌표(m)다. 여관은 왼쪽 문짝만 열려 있다. */
const DOORWAYS = { inn: [[-0.22, 0.95], [-0.22, -0.06]] }, DOORWAY = [[0, 0.85], [0, -0.06]];
const TOUCH = 2 * BODY; // 두 사람의 가운데가 이보다 가까워지지 않는다(m)
const FAN = [0, -0.16, 0.16, -0.34, 0.34, -0.56, 0.56, -0.82, 0.82, -1.15, 1.15, -1.6, 1.6]; // 비켜 갈 때 살피는 방향(rad). 음수가 오른쪽이다
const HAIL = [2.0, 4.4]; // 마주 오는 이를 불러 세우는 거리(m)
const SWEEP = 0.34, HASTE = 1.45; // 비질하며 옮기는 빠르기와 가장 바쁜 걸음(m/s)
const DRIFT = 0.35; // 돌아서는 사람이 가던 쪽으로 더 밀려가는 시간(초)
const EARSHOT = 5, EYESHOT = 12, WALL = -0.7; // 거절하는 말이 들리는 거리와 건네는 모습이 보이는 거리(m). 둘 사이를 이보다 깊이 가로막는 것은 집뿐이고 우물이나 울타리 너머는 보인다
const TATTLE = 0.4; // 말할 차례가 왔을 때 주인공 소식을 꺼내는 비율
const HAILED = 150; // 같은 사람이 주인공에게 다시 먼저 말을 건네기까지(초)

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), heading = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]), building = (id) => BUILDINGS.find((b) => b.id === id);
/** yaw를 보고 선 사람의 [왼쪽, 앞] 좌표를 세계 자리로 */
const local = ([x, z], yaw, side, front) => { const s = Math.sin(yaw), c = Math.cos(yaw); return [x + c * side + s * front, z - s * side + c * front]; };
/** 무게에 견주어 하나를 뽑는다. */
const draw = (rng, list, weight) => { const w = list.map(weight); let r = rng.next() * w.reduce((a, b) => a + b, 0); return list[Math.max(0, w.findIndex((v) => v > 0 && (r -= v) <= 0))]; };

// ── 몸 ─────────────────────────────────────────────────────────────────
/** 화면이 읽는 주민의 모습과, 그것을 움직이는 법. 자리는 보이는 동안 끊기지 않는다. */
class Resident {
  #town; #tag; #path = null; #veer = 0; #lane = 0; #sway = 0;
  constructor(town, { id, name, role, pace }, tag) {
    this.id = id; this.name = name; this.role = role;
    this.pos = [0, 0]; this.yaw = 0; this.speed = 0; this.turn = 0; // turn은 도는 빠르기(rad/s)
    this.action = 'inside'; this.gesture = 0; this.lookAt = null; this.seat = null; this.carry = null; this.reach = null; this.visible = false;
    this.line = null; this.lineLeft = 0; this.attending = false; // 소리 내어 한 말과 그 말이 남는 시간, 주인공과 마주 이야기하는 중인가
    this.pace = pace; this.#town = town; this.#tag = tag * 7 + 1;
  }
  /** 몸이 차지한 자리. 앉으면 발이 아니라 엉덩이다. */
  get body() { return this.seat ? [this.seat.pos[0], this.seat.pos[2]] : this.pos; }
  get head() { const [x, z] = this.body; return [x, this.seat ? this.seat.pos[1] + 0.74 : heightAt(x, z) + 1.55, z]; }
  /** 보이지 않는 동안 옮겨 놓는다. */
  place(pos, yaw) { this.pos = [...pos]; this.yaw = wrapAngle(yaw); this.speed = this.turn = this.#sway = 0; }
  /** 곁에 들리게 한마디 한다. */
  say(text, seconds = 1.6 + text.length * 0.07) { this.line = text; this.lineLeft = seconds; }
  /** 사람마다 다르게 천천히 오르내리는 -1..1 값 */
  drift(rate) { return noise2(this.#town.time * rate, this.#tag); }

  /** (x, z)에 서도 되나. 이미 겹쳐 있으면 멀어지는 쪽은 된다. through면 건물과 물건은 따지지 않는다. */
  #fits(x, z, through) {
    if (!through) { const { net } = this.#town, c = net.clearance(x, z); if (c < BODY - 1e-3 && c < net.clearance(...this.pos)) return false; }
    return this.#town.others(this).every((o) => { const d = Math.hypot(x - o.x, z - o.z); return d >= TOUCH || d >= Math.hypot(this.pos[0] - o.x, this.pos[1] - o.z); });
  }
  /** (dx, dz)만큼 옮긴다. 막히면 겉을 따라 미끄러지고, 그래도 안 되면 그대로 있는다. 실제로 움직인 거리를 돌려준다. */
  #shift(dx, dz, through = false) {
    const want = Math.hypot(dx, dz), [x0, z0] = this.pos; if (want < 1e-7) return 0; let x = x0 + dx, z = z0 + dz;
    if (!this.#fits(x, z, through)) {
      for (const o of this.#town.others(this)) { const ex = x - o.x, ez = z - o.z, d = Math.hypot(ex, ez); if (d < TOUCH && d > 1e-6) { x = o.x + (ex / d) * TOUCH * 1.0005; z = o.z + (ez / d) * TOUCH * 1.0005; } }
      if (!through) [x, z] = this.#town.net.push(x, z, BODY); const k = Math.min(1, want / (Math.hypot(x - x0, z - z0) || 1)); x = lerp(x0, x, k); z = lerp(z0, z, k); if (!this.#fits(x, z, through)) return 0;
    }
    this.pos = [x, z]; return Math.hypot(x - x0, z - z0);
  }
  /** yaw 쪽으로 돈다. 도는 빠르기에는 한도가 있고, 그 빠르기가 붙는 데도 시간이 든다. 남은 각을 돌려준다. */
  #spin(dt, yaw) {
    const off = yaw === null ? 0 : wrapAngle(yaw - this.yaw), most = lerp(2.9, 1.9, clamp(this.speed / 1.2, 0, 1)), goal = Math.abs(off) < 0.015 ? 0 : clamp(off * 4.2, -most, most);
    this.turn += clamp(goal - this.turn, -11 * dt, 11 * dt); this.yaw = wrapAngle(this.yaw + this.turn * dt); return Math.abs(off);
  }
  /** 바라는 쪽과 빠르기로 한 걸음. 많이 돌아야 하면 늦춘다. */
  #stride(dt, yaw, pace, through = false) {
    const goal = pace * lerp(1, 0.1, smoothstep(0.6, 1.7, this.#spin(dt, yaw))); this.speed += clamp(goal - this.speed, (-this.pace / 0.5) * dt, (this.pace / 0.62) * dt); if (goal === 0 && this.speed < 0.02) this.speed = 0;
    const moved = this.#shift(Math.sin(this.yaw) * this.speed * dt, Math.cos(this.yaw) * this.speed * dt, through); if (moved < this.speed * dt * 0.98) this.speed = lerp(this.speed, moved / dt, damp(0.08, dt));
  }

  /**
   * 막힌 곳과 사람을 살펴 실제로 걸을 쪽과 빠르기를 고른다. 곧장 가는 것이 가장 싸고, 곧 부딪힐수록 비싸다.
   * 갈 곳까지 남은 거리(left) 너머는 보지 않는다. partner는 다가갈 사람이라 피하지 않는다.
   */
  #steer(yaw, pace, left, partner = null) {
    const { net } = this.#town, [x, z] = this.pos, look = Math.min(1.5, left), soon = Math.min(3, (left + 0.3) / Math.max(pace, 0.2)), near = this.#town.others(this).filter((o) => o.who !== partner && Math.hypot(o.x - x, o.z - z) < 1.5 + pace * 3);
    const reach = (h) => { for (let d = 0.25; d < look; d += 0.3) if (net.clearance(x + Math.sin(h) * d, z + Math.cos(h) * d) < BODY + 0.03) return (d - 0.25) / look; return 1; };
    if (!near.length && reach(yaw) === 1) { this.#veer *= 0.9; return [yaw, pace]; }
    const mx = Math.sin(this.yaw) * this.speed, mz = Math.cos(this.yaw) * this.speed; let best = Infinity, out = null, veer = 0;
    for (const a of FAN) {
      const h = yaw + a, sx = Math.sin(h), cz = Math.cos(h), free = reach(h);
      for (const f of a ? [1, 0.5] : [1, 0.5, 0]) {
        const v = pace * f; let cost = Math.abs(a) * 0.55 + (1 - f) * 0.95 + (a > 0 ? 0.05 : 0) + Math.abs(a - this.#veer) * 0.16 + (1 - free) * 2.6 * f;
        for (const o of near) { // 마주 걷는 이는 저쪽도 절반을 비켜 준다고 본다
          const px = o.x - x, pz = o.z - z, share = o.walks ? 2 : 1, vx = share * sx * v - (share - 1) * mx - o.vx, vz = share * cz * v - (share - 1) * mz - o.vz, R = TOUCH + o.room, b = px * vx + pz * vz, c = px * px + pz * pz - R * R;
          if (c < 0) { if (b > 0) cost += (3 * Math.min(1, -c * 3) + 0.4) * f; continue; }
          const q = vx * vx + vz * vz, disc = b * b - q * c; if (b <= 0 || disc <= 0) continue; const t = (b - Math.sqrt(disc)) / q; if (t < soon) cost += 4.2 * (1 - t / 3) ** 2;
        }
        if (cost < best) { best = cost; out = [h, v]; veer = a; }
      }
    }
    this.#veer = veer; return out;
  }

  /** 걸을 길을 받는다. arrive가 거짓이면 끝에서 멈추지 않는다. */
  take(points, arrive = true) { const run = [0]; for (let i = 1; i < points.length; i++) run.push(run[i - 1] + dist(points[i - 1], points[i])); this.#path = { points, run, i: 0, s: 0, arrive }; }
  /** 길을 따라 한 걸음 걷고, 남은 거리를 돌려준다. */
  follow(dt, pace) {
    const path = this.#path, { points, run, arrive } = path, last = points.at(-1), end = run.at(-1); let near = Infinity;
    for (let i = path.i; i < Math.min(points.length - 1, path.i + 4); i++) { const a = points[i], b = points[i + 1], l = run[i + 1] - run[i], t = clamp(((this.pos[0] - a[0]) * (b[0] - a[0]) + (this.pos[1] - a[1]) * (b[1] - a[1])) / (l * l || 1), 0, 1), d = Math.hypot(lerp(a[0], b[0], t) - this.pos[0], lerp(a[1], b[1], t) - this.pos[1]); if (d < near - 1e-6) { near = d; path.s = run[i] + l * t; path.i = i; } }
    const left = Math.max(end - path.s, dist(this.pos, last)); if (left < 0.10) { this.rest(dt); return left; }
    // 조금 앞을 보고 걷되, 저마다 길 가운데에서 오른쪽으로 비낀다. 떠날 때와 닿을 때, 좁은 곳에서는 가운데로 돌아온다
    const s = Math.min(end, path.s + 0.75 + this.speed * 0.45); let i = path.i; while (i < points.length - 2 && run[i + 1] < s) i++; const a = points[i], b = points[i + 1] ?? a, t = clamp((s - run[i]) / (run[i + 1] - run[i] || 1), 0, 1), mid = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
    const wide = (0.32 + 0.42 * noise2(s * 0.07, this.#tag)) * smoothstep(0, 3, path.s) * smoothstep(0.5, 3.5, left), side = local(mid, heading(a, b), -wide, 0); this.#lane = lerp(this.#lane, this.#town.net.roomAt(...side) > 0.75 ? 1 : 0, damp(0.25, dt));
    const to = left < 0.9 ? last : [lerp(mid[0], side[0], this.#lane), lerp(mid[1], side[1], this.#lane)], ease = arrive ? Math.min(pace, Math.max(0.16, Math.sqrt(2 * this.pace * Math.max(0, left - 0.06)))) : pace; this.#stride(dt, ...this.#steer(heading(this.pos, to), ease, left)); return left;
  }
  /** partner에게 다가간다. gap까지 남은 거리를 돌려준다. */
  approach(dt, partner, gap) { const left = dist(this.pos, partner.pos) - gap, to = heading(this.pos, partner.pos); if (left <= 0) this.rest(dt, to); else this.#stride(dt, ...this.#steer(to, Math.min(this.pace, 0.3 + left * 0.9), left, partner)); return left; }
  /** 걷는 mate의 옆(side, 왼쪽이 양수)에 맞추어 걷는다. 좁은 곳에서는 뒤로 처진다. */
  beside(dt, mate, side) {
    const spot = local(mate.pos, mate.yaw, side * 0.95, 0), wide = this.#town.net.roomAt(...spot) > 0.6, at = wide ? spot : local(mate.pos, mate.yaw, side * 0.2, -1.1), back = (at[0] - this.pos[0]) * Math.sin(mate.yaw) + (at[1] - this.pos[1]) * Math.cos(mate.yaw), to = local(at, mate.yaw, 0, 1.3);
    this.#stride(dt, ...this.#steer(heading(this.pos, to), clamp(mate.speed + back * 0.7, 0, Math.min(HASTE, this.pace * 1.12)), 1.5));
  }
  /** 멈추어 선다. yaw를 주면 그쪽으로 돌아선다. 걸어오는 주인공이 곧 닿을 것 같으면 옆으로 비켜선다. */
  rest(dt, yaw = null) {
    if (this.speed > 0.05 && !this.#sway || this.seat || this.action === 'work') { this.#stride(dt, yaw, 0); return; } this.#spin(dt, yaw);
    const p = this.#town.player, dx = this.pos[0] - p.pos[0], dz = this.pos[1] - p.pos[1], s = Math.sin(p.yaw), c = Math.cos(p.yaw), ahead = dx * s + dz * c, side = dx * c - dz * s, near = !this.attending && p.speed > 0.3 && ahead > 0 && ahead < 0.7 + p.speed * 1.1 && Math.abs(side) < 0.78;
    this.#sway = lerp(this.#sway, near ? (side < 0 ? -0.75 : 0.75) : 0, damp(0.1, dt)); if (!near && Math.abs(this.#sway) < 0.03) this.#sway = 0; this.speed = this.#sway ? this.#shift(c * this.#sway * dt, -s * this.#sway * dt) / dt : 0;
  }
  /** 문턱과 의자 앞처럼 정해진 선을 곧게 간다. yaw를 주면 몸은 그쪽을 본 채로 옮긴다. stop이 거짓이면 멈추지 않고 지난다. 다 가면 참이다. */
  tread(dt, to, { pace = this.pace, yaw = null, stop = true } = {}) {
    const left = dist(this.pos, to), goal = stop ? Math.min(pace, 0.06 + left * 2.6) : pace; if (left < 0.012 || (!stop && left < this.speed * dt * 1.5)) return true;
    if (yaw === null && left > 0.3) { this.#stride(dt, heading(this.pos, to), goal, true); return false; }
    this.#spin(dt, yaw); this.speed += clamp(goal - this.speed, -2.6 * dt, 2 * dt); const l = Math.min(left, Math.max(0.05, this.speed) * dt); if (!this.#shift(((to[0] - this.pos[0]) / left) * l, ((to[1] - this.pos[1]) / left) * l, true)) this.speed = 0; return false;
  }
}

// ── 이야기 ──────────────────────────────────────────────────────────────
/** 둘 이상이 나누는 이야기. 한 사람씩 말하고 나머지는 그를 본다. */
class Talk {
  constructor(town, minds, seconds) { this.rng = town.rng.fork(town.tick); this.minds = []; this.left = seconds; this.beat = this.rng.range(0.2, 0.9); this.speaker = null; this.away = null; this.town = town; this.tale = null; minds.forEach((m) => this.join(m)); this.last = this.rng.pick(minds); town.talks.add(this); }
  get over() { return this.left <= 0 || this.minds.length < 2; }
  join(mind) { mind.talk = this; this.minds.push(mind); }
  leave(mind) { if (mind === this.speaker) this.tale = null; mind.talk = null; mind.focus = null; this.minds = this.minds.filter((m) => m !== mind); }
  /** 꺼낸 소식이 끝까지 들렸다. 듣던 사람이 알게 되고, 가까이 있으면 주인공을 돌아본다. */
  pass() { const { speaker, tale, town } = this; this.tale = null; for (const m of this.minds) if (town.memory.tell(speaker.def.id, m.def.id, tale.deed)) m.peek(); }
  /** 한 사람이 주인공과 말하는 동안 나머지는 말을 멈추고 두 사람을 본다. */
  listen(dt) { const centre = this.minds.find((m) => m.guest); for (const m of this.minds) if (m !== centre) { m.body.gesture = lerp(m.body.gesture, 0, damp(0.16, dt)); m.focus = m.body.gesture > 0.3 ? null : centre.body.head; } }
  update(dt) {
    const { rng, town } = this; if (!this.over && this.minds.some((m) => m.guest)) return this.listen(dt); this.left -= dt; if (this.over) { this.tale = null; this.minds.forEach((m) => this.leave(m)); return; }
    if ((this.beat -= dt) < 0) { // 말이 끝나면 잠깐 쉬고, 대개 다른 사람이 받는다
      if (this.speaker) { if (this.tale) this.pass(); this.last = this.speaker; this.speaker = null; this.beat = rng.range(0.25, 1.3); } else { this.speaker = rng.next() < 0.82 ? rng.pick(this.minds.filter((m) => m !== this.last)) : this.last; this.beat = rng.range(1.8, 7.5); const tale = town.memory.gossip(this.speaker.def.id, this.minds.map((m) => m.def.id)); if (tale && rng.next() < TATTLE) { this.tale = tale; const { body } = this.speaker; body.say(rumor(body.id, this.tale)); this.beat = body.lineLeft; this.speaker.peek(); } }
      this.away = rng.next() < 0.22 ? rng.pick(this.minds) : null;
    }
    const centre = this.speaker ?? this.last; for (const m of this.minds) { const b = m.body, to = m !== centre ? centre : m !== this.last && this.minds.includes(this.last) ? this.last : this.minds.find((o) => o !== m); b.gesture = lerp(b.gesture, m === this.speaker ? 0.72 + 0.28 * b.drift(0.7) : 0, damp(0.16, dt)); m.focus = this.away === m ? null : to.body.head; }
  }
}

// ── 마음 ────────────────────────────────────────────────────────────────
/** 한 사람의 저녁. 각본의 yield는 다음 프레임까지 쉰다는 뜻이고, 그 값은 흐른 시간(초)이다. */
class Mind {
  constructor(town, body, def, rng) {
    Object.assign(this, { town, body, def, rng }); this.inside = null; this.recent = []; this.met = new Map(); // met은 누구와 언제 이야기했나
    this.focus = null; this.glance = null; this.calm = rng.range(0.5, 3); this.noticed = false; // 하던 일이 보게 하는 곳, 잠깐 눈을 돌린 곳, 다음 눈길까지의 시간, 가까이 온 주인공을 알아챘나
    this.talk = null; this.call = null; this.open = false; this.mate = null; // 나누는 이야기, 길에서 불러 세운 일, 지금 불러도 되나, 뒤따라오는 짝
    this.guest = false; this.voice = 0; this.stepping = false; this.resting = false; this.summons = false; this.visited = false; this.errand = null; this.hailed = -HAILED; // 주인공과 이야기하는 중인가, 그때 말하는 정도, 문턱이나 의자로 옮기는 중인가, 집 안에서 쉬는 중인가, 문을 두드린 소리를 들었나, 나와서 만났나, 이야기 끝에 하러 갈 일, 먼저 말을 건넨 때
    this.script = this.live(); this.script.next();
  }
  update(dt) {
    const { body } = this; if (this.guest) this.attend(dt); else this.script.next(dt); if (body.line && (body.lineLeft -= dt) < 0) body.line = null; if (this.guest) { this.gaze(dt); return; }
    if (body.action === 'walk' || body.action === 'stand') body.action = body.speed > 0.05 ? 'walk' : 'stand'; if (!this.talk) body.gesture = lerp(body.gesture, body.line ? 0.7 : 0, damp(0.15, dt)); this.gaze(dt);
  }

  // ── 주인공과 ──
  /** 지금 말을 걸 수 있나. 문턱을 넘거나 의자에 앉는 중에는 잠깐 안 된다. */
  get free() { return this.body.visible && !this.guest && !this.stepping; }
  /** 하던 일을 그대로 두고 주인공과 마주한다. 각본은 멈춰 있다가 이야기가 끝나면 이어진다. */
  receive() { const { body } = this; this.guest = this.visited = body.attending = true; this.was = body.action; this.voice = 0; body.line = null; }
  /** 이야기를 마친다. errand(마음)를 주면 하던 일을 접고 그것부터 한다. */
  release(errand = null) { const { body } = this; this.guest = body.attending = false; if (!body.seat) body.action = this.was; this.focus = null; this.glance = () => this.town.heroHead; this.calm = 1.2; if (errand) { this.errand = errand; this.talk?.leave(this); } }
  attend(dt) {
    const { body, town } = this, to = heading(body.body, town.player.pos); if (body.seat) body.rest(dt, body.seat.yaw); else { const busy = this.was === 'work' && Math.abs(wrapAngle(to - body.yaw)) < 1.1; body.rest(dt, busy ? null : to); if (this.was !== 'work' && body.speed < 0.05) body.action = 'talk'; } // 일하던 사람은 연장을 쥔 채 고개만 돌리고, 등지고 있었으면 돌아선다
    body.gesture = lerp(body.gesture, this.voice, damp(0.14, dt)); this.focus = town.heroHead; this.glance = null;
  }
  /** 이야기에 나온 주인공이 보이면 슬쩍 돌아본다. */
  peek() { if (this.town.sees(this, 1.9, 14)) { this.glance = () => this.town.heroHead; this.calm = this.rng.range(1.0, 1.9); } }

  /** 눈길. 가까이 온 주인공, 이야기 상대나 하던 일, 지나가는 사람과 풍경을 본다. */
  gaze(dt) {
    const { body, town, rng } = this; if (!body.visible) { body.lookAt = null; return; } const hero = () => town.heroHead, sees = (p, wide, far) => { const at = [p[0], p[2]], d = dist(body.body, at); return d > 0.5 && d < far && Math.abs(wrapAngle(heading(body.body, at) - body.yaw)) < wide; }, near = dist(body.body, town.player.pos);
    if (this.guest) { body.lookAt = [...hero()]; return; } if (near > 4.5) this.noticed = false; else if (!this.noticed && sees(hero(), 1.9, 3)) { this.noticed = true; const word = this.talk || town.time - this.hailed < HAILED ? null : hail(town.memory, this.def.id); if (word) { this.hailed = town.time; body.say(word); this.glance = hero; this.calm = body.lineLeft; } else if (rng.next() < (this.talk ? 0.35 : 0.72)) { this.glance = hero; this.calm = rng.range(1.2, 2.8); } }
    this.calm -= dt; if (this.glance && (this.calm < 0 || !sees(this.glance(), 1.9, 60))) { this.glance = null; this.calm = rng.range(1.5, 6); }
    if (!this.glance && !this.talk && this.calm < 0) {
      const people = town.minds.filter((m) => m !== this && m.body.visible && sees(m.body.head, 1.2, 8)), views = town.sights.filter((s) => sees(s, 1.0, 40));
      if (people.length && rng.next() < 0.6) { const { body: o } = rng.pick(people); this.glance = () => o.head; this.calm = rng.range(0.8, 2.2); } else { const s = views.length ? rng.pick(views) : null; if (s) this.glance = () => s; this.calm = rng.range(1.2, 3.2); }
    }
    const at = this.glance?.() ?? this.focus; body.lookAt = at && [...at];
  }

  // ── 몸 놀리기 ──
  /** seconds초 동안 서 있는다. until()이 참이 되면 곧 끝나고 참을 돌려준다. */
  *hold(seconds, yaw = () => null, until = () => false) { for (let t = 0; t < seconds; ) { if (until()) return true; const dt = yield; t += dt; this.body.rest(dt, yaw()); } return false; }
  *face(yaw) { const { body } = this; yield* this.hold(3, () => yaw, () => Math.abs(wrapAngle(yaw - body.yaw)) < 0.05 && body.speed < 0.05); }
  /** 문턱이나 의자 앞의 정해진 자리로 곧게 간다. 6초 안에 못 가면 거짓이다. */
  *step(to, how) { this.stepping = true; try { for (let t = 0; t < 6; ) { const dt = yield; t += dt; if (this.body.tread(dt, to, how)) return true; } return false; } finally { this.stepping = false; } }

  /** to까지 걷는다. 못 가면 거짓이다. door를 주면 그 문이 빌 때까지 앞에서 기다린다. friendly면 마주친 이와 이야기할 수 있다. 새 볼일이 생기면 그만두는데, sure면 끝까지 간다. */
  *go(to, { pace = 1, door = null, arrive = true, friendly = true, sure = false } = {}) {
    const { body, town, rng } = this; if (!body.visible) yield* this.leave(); let avoid = [], waited = 0;
    for (let tries = 0; tries < 6; tries++) {
      yield* this.hold(5, undefined, () => town.mayPlan()); const path = planPath(body.pos, to, town.net, avoid); avoid = []; if (dist(path.at(-1), to) > 0.6) { yield* this.hold(rng.range(0.8, 2)); continue; }
      body.take(path, arrive); let best = Infinity, still = 0;
      while (still < 1.8) { // 이만큼 나아가지 못하면 선 사람을 돌아가는 길을 다시 찾는다
        if (this.errand && !sure) return false;
        this.open = friendly && door?.by !== this; const dt = yield; this.open = false; if (this.call) { yield* this.answer(); break; }
        if (door && dist(body.pos, to) < 2.6) { door.by ??= this; if (door.by !== this) { body.rest(dt, heading(body.pos, to)); if ((waited += dt) > 20) return false; continue; } }
        const left = body.follow(dt, body.pace * pace * (1 + 0.04 * body.drift(0.2))); if (left < (arrive ? 0.10 : 0.45)) return true; if (left < best - 0.25) { best = left; still = 0; } else still += dt;
      }
      if (still >= 1.8) { avoid = town.others(body).filter((o) => !o.walks && Math.hypot(o.x - body.pos[0], o.z - body.pos[1]) < 3); if (avoid.some((o) => dist([o.x, o.z], to) < TOUCH)) return false; }
    }
    return false;
  }
  /** 문으로 들어가 seconds초를 안에서 보낸다. 누가 문을 막고 있으면 그만두고 거짓을 돌려준다. */
  *enter(id, seconds) {
    if (this.inside !== id) {
      const door = this.town.doors[id], [gate, ...sill] = door.way;
      try { if (!(yield* this.go(gate, { door, arrive: false })) || door.by !== this || !(yield* this.square(door))) return false; for (const p of sill) if (!(yield* this.step(p, { stop: false }))) { yield* this.step(gate); return false; } this.vanish(id); } finally { if (door.by === this) door.by = null; }
    }
    yield* this.stay(seconds); return true;
  }
  /** 문과 나란히 선다. 벽을 따라 걸어온 사람은 돌아서는 동안에도 옆으로 밀려가, 그대로 문턱을 넘으면 문틀에 몸이 스친다. 이미 나란하면 멈추지 않는다. 못 서면 거짓이다. */
  *square({ way: [gate, ...sill] }) {
    const { body } = this, into = heading(gate, sill.at(-1)), s = Math.sin(into), c = Math.cos(into), off = () => { const x = body.pos[0] - gate[0], z = body.pos[1] - gate[1]; return [x * c - z * s, x * s + z * c]; }; // [옆으로, 문 쪽으로] 벗어난 거리
    if (Math.abs(off()[0] + Math.sin(body.yaw - into) * body.speed * DRIFT) < 0.3) return true; yield* this.face(into); return yield* this.step(local(gate, into, 0, clamp(off()[1], 0, 0.35)), { yaw: into });
  }
  /** 들어갈 때까지 되풀이해서 간다. 손에 든 것은 안에 두고 나온다. */
  *bring(id, seconds) { while (!(yield* this.enter(id, 0))) { if (this.errand) return; yield* this.hold(this.rng.range(1, 3)); } this.body.carry = null; yield* this.stay(seconds); }
  vanish(id) { const { body } = this; Object.assign(body, { visible: false, action: 'inside', speed: 0, turn: 0, gesture: 0 }); this.inside = id; this.focus = this.glance = null; }
  /** 안에 머문다. 마당이 비면 하나둘 일찍 나온다. 누가 문을 두드리면 나가 본다. */
  *stay(seconds) {
    this.resting = true; try { for (let t = 0; t < seconds && !this.summons; ) { const dt = yield; t += dt; if (t > 8 && this.town.lonely && this.rng.next() < dt * 0.07) return; } } finally { this.resting = false; }
    if (this.summons) yield* this.answerDoor();
  }
  /** 문을 두드린 주인공에게 나가서 말을 걸기를 기다린다. */
  *answerDoor() {
    const { body, town } = this, hero = () => heading(body.pos, town.player.pos); this.summons = this.visited = false; yield* this.leave(); body.say(atDoor(town.memory, this.def.id)); this.hailed = town.time; this.focus = town.heroHead; yield* this.hold(14, hero, () => this.visited || !!this.errand); this.focus = null; yield* this.hold(0.8, hero);
  }
  /** 안에 있던 사람이 문 앞이 비기를 기다려 나온다. */
  *leave(action = 'stand', pace = this.body.pace) {
    const { body, town } = this, door = town.doors[this.inside], line = [...door.way].reverse(); while (door.by || town.others(body).some((o) => line.some((p) => Math.hypot(o.x - p[0], o.z - p[1]) < TOUCH + 0.25))) yield;
    door.by = this; body.place(line[0], door.yaw); body.carry ??= town.burden(this); body.visible = true; body.action = action; this.inside = null; for (const p of line.slice(1)) while (!(yield* this.step(p, { stop: false, pace }))); door.by = null;
  }

  // ── 함께하기 ──
  /** 서서 나누는 이야기가 끝날 때까지. 둘은 똑바로 맞서지 않고 마당 쪽으로 어깨를 열고 서며, 이따금 자세를 고친다. 비켜 주느라 벌어지면 다시 다가선다. */
  *converse(talk, partner) {
    const { body, rng } = this, to = () => heading(body.pos, partner.body.pos), side = wrapAngle(heading(between(body.pos, partner.body.pos, 0.5), SQUARE.center) - to()) < 0 ? -1 : 1; let open = rng.range(0.15, 0.4), left = rng.range(4, 10), apart = false; body.action = 'talk';
    while (this.talk === talk) { const dt = yield; if ((left -= dt) < 0) { left = rng.range(5, 13); open = rng.range(0.05, 0.6); } const d = dist(body.pos, partner.body.pos); apart = d > (apart ? 1.3 : 1.55); if (apart) body.approach(dt, partner.body, 1.2); else body.rest(dt, to() + side * open); }
    body.action = 'stand'; this.met.set(partner, this.town.time); yield* this.hold(rng.range(0.2, 0.9));
  }
  /** 길에서 마주친 사람과 선 자리에서 이야기한다. */
  *answer() {
    const { body, call } = this, other = call.minds.find((m) => m !== this); this.focus = other.body.head;
    for (let t = 0; t < 4 && other.call === call && call.ready.size < 2; ) { const dt = yield; t += dt; if (body.approach(dt, other.body, 1.12) < 0.25 && Math.abs(wrapAngle(heading(body.pos, other.body.pos) - body.yaw)) < 0.5) call.ready.add(this); }
    this.focus = null; if (call.ready.size === 2 && dist(body.pos, other.body.pos) < 1.7) { call.talk ??= new Talk(this.town, call.minds, this.rng.range(9, 24)); yield* this.converse(call.talk, other); } this.call = null;
  }
  /** 갈 만한 약속. 너무 멀거나, 기다리는 이가 나보다 한참 늦게 닿을 곳은 뺀다. */
  invitation() {
    const { town, body } = this, from = this.inside ? town.doors[this.inside].way[0] : body.pos;
    return town.meetings.find((m) => { const mine = dist(from, m.spot.b) / body.pace; return !m.guest && m.host !== this && town.time - (m.host.met.get(this) ?? -99) > 60 && mine < 21 && dist(m.host.body.pos, m.spot.a) / m.host.body.pace < mine + 10; });
  }
  /** 약속한 자리에 서서 상대가 닿기를 기다린다. 둘 다 와서 마주 보면 참이다. until()이 참이면 그만둔다. */
  *await(plan, other, seconds, until = () => false) {
    const { body, town } = this, close = () => { const o = other()?.body; return o?.visible && dist(o.pos, body.pos) < 5 ? o : null; }, yaw = () => { const o = close(); this.focus = o ? o.head : null; return o ? heading(body.pos, o.pos) : heading(body.pos, SQUARE.center) + 0.4 * body.drift(0.16); };
    for (let t = 0; t < seconds && !plan.over && !this.errand && !until(); ) { const dt = yield; t += dt; body.rest(dt, yaw()); const o = close(); if (o && dist(o.pos, body.pos) < 1.7 && body.speed < 0.05 && Math.abs(wrapAngle(heading(body.pos, o.pos) - body.yaw)) < 0.3) plan.here.add(this); if (plan.here.size === 2) { this.focus = null; return true; } }
    this.focus = null; return false;
  }
  /** 마당에서 만나 이야기한다. 기다리는 사람이 있으면 그리로 가고, 없으면 자리를 잡고 기다린다. 이야기가 끝나고 함께 걸어가기도 한다. */
  *chat() {
    const { town, rng, def } = this, plan = this.invitation();
    if (plan) {
      const { host } = plan; plan.guest = this;
      try {
        if (!(yield* this.go(plan.spot.b, { friendly: false })) || !(yield* this.await(plan, () => host, 16))) return false;
        plan.talk ??= new Talk(town, [host, this], plan.seconds); yield* this.converse(plan.talk, host);
      } finally { plan.over = true; }
      if (plan.along) yield* this.accompany(host, plan.along); return true;
    }
    const spot = town.freeSpot('talk', rng); if (!spot) return false; const mine = { host: this, guest: null, here: new Set(), spot, talk: null, seconds: rng.range(16, 48), along: null, over: false }; spot.by = this; town.meetings.push(mine);
    try {
      if (!(yield* this.go(spot.a, { friendly: false }))) return false; const guest = () => mine.guest; let met = yield* this.await(mine, guest, rng.range(12, 22), guest); if (!met && mine.guest) met = yield* this.await(mine, guest, 26); if (!met) return false;
      const home = mine.guest.def.home === def.home ? def.home : 'inn'; if (rng.next() < 0.6) { mine.along = home; this.mate = mine.guest; } mine.talk ??= new Talk(town, [this, mine.guest], mine.seconds); yield* this.converse(mine.talk, mine.guest);
    } finally { mine.over = true; spot.by = null; town.meetings.splice(town.meetings.indexOf(mine), 1); }
    if (mine.along) { yield* this.enter(mine.along, rng.range(28, 80)); this.mate = null; } return true;
  }
  /** 앞장선 leader의 곁에서 문 앞까지 나란히 걷고, 뒤따라 들어간다. */
  *accompany(leader, id) {
    const { body, rng, town } = this, mate = leader.body, gate = town.doors[id].way[0]; yield* this.hold(rng.range(0.3, 0.7)); const s = (body.pos[0] - mate.pos[0]) * Math.cos(mate.yaw) - (body.pos[1] - mate.pos[1]) * Math.sin(mate.yaw), side = s < 0 ? -1 : 1;
    for (let t = 0; t < 90 && !this.errand && leader.mate === this && mate.visible && dist(mate.pos, gate) > 3; ) { const dt = yield; t += dt; body.beside(dt, mate, side); } yield* this.enter(id, rng.range(28, 80));
  }

  // ── 쉬기 ──
  /** 의자에 앉는다. 누가 앉은 자리 곁을 더 좋아한다. */
  *sit(seconds) {
    const { town, rng, body } = this, from = this.inside ? town.doors[this.inside].way[0] : body.pos, free = town.net.seats.filter((s) => !s.by && dist(s.way.at(-1), town.player.pos) > 0.75); if (!free.length) return false;
    const seat = draw(rng, free, (s) => (town.net.seats.some((o) => o.by && o.group === s.group) ? 3.2 : 1) / (1 + (dist(from, s.way[0]) / 28) ** 2)), { yaw } = seat.seat; seat.by = this;
    try {
      if (!(yield* this.go(seat.way[0]))) return false; for (const p of seat.way.slice(1, -1)) yield* this.step(p, { pace: 0.6 }); yield* this.face(yaw); const down = yield* this.step(seat.way.at(-1), { pace: 0.45, yaw });
      if (down) yield* this.seated(seat, seconds); for (const p of seat.way.slice(0, -1).reverse()) yield* this.step(p, { pace: 0.7 }); return down;
    } finally { seat.by = null; }
  }
  /** 앉아 있다가 앞이 비면 일어선다. */
  *seated({ seat, way }, seconds) {
    const { body, town } = this, stand = way.at(-1); body.seat = seat; body.action = 'sit'; for (let t = 0; (t < seconds && !this.errand) || town.others(body).some((o) => Math.hypot(o.x - stand[0], o.z - stand[1]) < TOUCH + 0.02); ) { const dt = yield; t += dt; body.rest(dt, seat.yaw); }
    this.talk?.leave(this); body.seat = null; body.action = 'stand'; yield* this.hold(1.1, () => seat.yaw);
  }
  /** 우물가나 물가에 서서 한곳을 본다. kind는 자리의 종류다. */
  *linger(kind, seconds) { const { town } = this, spot = town.freeSpot(kind, this.rng); if (!spot) return false; spot.by = this; try { if (!(yield* this.go(spot.a))) return false; yield* this.face(heading(spot.a, [spot.look[0], spot.look[2]])); this.focus = spot.look; yield* this.hold(seconds, undefined, () => !!this.errand); return true; } finally { spot.by = null; this.focus = null; } }

  // ── 일과 심부름 ──
  *work({ at, yaw }, seconds) { const { body } = this; if (!(yield* this.go(at))) return; yield* this.face(yaw); body.action = 'work'; yield* this.hold(seconds, () => yaw, () => !!this.errand); body.action = 'stand'; yield* this.hold(0.6, () => yaw); }
  /** 비를 든 채 문을 나서서 문 앞을 쓸고, 그대로 들어간다. 비는 보이는 동안 손에서 사라지지 않으므로, 새 볼일이 생겨도 비부터 들여놓는다. */
  *sweep(strokes) {
    const { body, town, rng } = this, door = town.doors[this.inside], calm = { pace: SWEEP / body.pace, friendly: false }, floor = [-2.1, -1.1, 1.2, 2.2].flatMap((side) => [0.95, 1.4].map((front) => local([door.pos[0], door.pos[2]], door.yaw, side, front))).filter((p) => town.net.clearance(...p) > 0.4); yield* this.leave('work', SWEEP);
    for (let i = 0; i < strokes && floor.length && !this.errand; i++) { yield* this.go(rng.pick(floor), calm); const yaw = door.yaw + rng.range(-0.7, 0.7); yield* this.hold(rng.range(5, 12), () => yaw, () => !!this.errand); }
    while (!((yield* this.go(door.way[0], { ...calm, door, sure: true })) && door.by === this && (yield* this.step(door.way.at(-1), { pace: SWEEP, stop: false })))) { if (door.by === this) door.by = null; yield* this.hold(2); } this.vanish(door.id); door.by = null; if (!this.errand) yield* this.stay(rng.range(7, 14));
  }
  /** 물건을 들고 가서 그 집에 두고 온다. */
  *deliver(carry, id, seconds = 14) { if (this.errand) return; this.body.carry = carry; yield* this.bring(id, seconds); }
  /** 우물에서 물을 길어 돌아온다. */
  *water() { if (this.errand) return; const from = this.inside ?? this.def.home; this.body.carry = 'bucket'; yield* this.linger('well', this.rng.range(9, 16)); yield* this.bring(from, 6); }

  // ── 저녁 ──
  /** 쉬고 어울리다가, 집에 들어가고, 다른 볼일로 나온다. */
  *live() {
    const { def, town, rng } = this, far = dist(town.doors[def.home].way[0], SQUARE.center) > 60 ? 2 : 0; yield* OPENING[def.id](this); let last = null; // 집이 먼 사람은 더 놀다 간다
    for (;;) { for (let n = rng.int(3, 5) + far; n > 0; n--) yield* this.pastime(); yield* this.bring(def.home, rng.range(35, 95)); if (this.inside !== def.home) continue; last = rng.pick(ERRANDS[def.id].filter((e) => e !== last)); yield* last(this); }
  }
  /** 무엇을 하며 쉴지 고른다. 조금 전에 한 것은 덜 고르고, 누가 기다리면 이야기하러 간다. 물가에는 두 사람까지만 가서 마당이 비지 않는다. */
  *pastime() {
    if (this.errand) { const { errand } = this; this.errand = null; yield* errand(this); return; }
    const { rng, town, recent } = this, waiting = !!this.invitation(), crowded = town.spots.sunset.filter((s) => s.by).length > 1, fresh = (k) => ((k === 'inn' && (this.inside === 'inn' || town.burden(this) === 'fish')) || (k === 'sunset' && crowded) ? 0 : recent[0] === k ? 0.08 : recent[1] === k ? 0.45 : 1) * (k === 'chat' && waiting ? 3 : 1), [what] = draw(rng, Object.entries(this.def.likes), ([k, w]) => w * fresh(k)); this.recent = [what, recent[0]];
    if (!(yield* PASTIMES[what](this, rng)) && this.body.visible) yield* this.hold(rng.range(1, 3.5));
  }
}
const PASTIMES = { inn: (m, rng) => m.enter('inn', rng.range(28, 80)), sit: (m, rng) => m.sit(rng.range(35, 105)), chat: (m) => m.chat(), well: (m, rng) => m.linger('well', rng.range(10, 24)), sunset: (m, rng) => m.linger('sunset', rng.range(22, 50)) };

// ── 각본 ────────────────────────────────────────────────────────────────
const smithy = building('smithy'), farm = building('farm'), road = Object.fromEntries(ROADS.map((r) => [r.id, r.points])), between = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const ANVIL = { at: fromBuilding(smithy, -1.55, -1.2), yaw: smithy.yaw }, FIELD = { at: fromBuilding(farm, 4, 12), yaw: farm.yaw + 0.8 };
const outdoors = (m, at, yaw, carry = null) => { m.body.place(at, yaw); m.body.carry = carry; m.body.visible = true; m.body.action = 'stand'; }, indoors = (m, id) => { m.inside = id; };
/** 게임이 켜졌을 때 하던 일. 저마다 다른 때에 끝난다. */
const OPENING = {
  *smith(m) { outdoors(m, ANVIL.at, ANVIL.yaw); yield* m.work(ANVIL, 62); yield* m.enter('smithy', 12); },
  *farmer(m) { const seat = m.town.net.seats[0]; if (!seat) return indoors(m, 'farm'); seat.by = m; outdoors(m, seat.way.at(-1), seat.seat.yaw); yield* m.seated(seat, 75); seat.by = null; },
  *farmwife(m) { outdoors(m, between(road.west[1], road.west[2], 0.7), 1.7, 'basket'); yield* m.deliver('basket', 'inn', 18); },
  *woodcutter(m) { outdoors(m, road.east[1], -1.5, 'axe'); yield* m.deliver('axe', 'h1', 16); },
  *fisher(m) { const { a, look } = m.town.spots.sunset.at(-1), yaw = heading(a, [look[0], look[2]]); outdoors(m, a, yaw, m.town.memory.active('fish') ? null : 'fish'); m.focus = look; yield* m.hold(34, () => yaw, () => !!m.errand); m.focus = null; if (m.town.settled('fish')) yield* m.deliver('fish', 'inn', 22); },
  *shopkeeper(m) { indoors(m, 'shop'); yield* m.sweep(6); },
  *innkeeper(m) { indoors(m, 'inn'); yield* m.stay(16); yield* m.water(); },
  *elder(m) { indoors(m, 'h5'); yield* m.stay(5); yield* m.sit(110); },
};
/** 집에 들어갔다가 다시 나오는 까닭. 잇달아 같은 것을 고르지 않는다. */
const ERRANDS = {
  smith: [(m) => m.water(), function* (m) { yield* m.work(ANVIL, m.rng.range(35, 60)); yield* m.enter('smithy', 10); }, (m) => m.deliver('axe', 'shop')],
  farmer: [function* (m) { m.body.carry = 'hoe'; yield* m.work(FIELD, m.rng.range(30, 50)); yield* m.bring('farm', 12); }, (m) => m.deliver('basket', 'inn'), (m) => m.deliver('basket', 'shop')],
  farmwife: [(m) => m.deliver('basket', 'shop'), (m) => m.deliver('basket', 'inn'), (m) => m.sweep(4)],
  woodcutter: [(m) => m.deliver('basket', 'inn'), (m) => m.deliver('axe', 'smithy'), (m) => m.deliver('axe', 'barn')],
  fisher: [function* (m) { yield* m.deliver('bucket', 'boat', 24); if (m.town.settled('fish')) yield* m.deliver('fish', 'inn'); }, (m) => m.deliver('basket', 'shop'), (m) => m.linger('sunset', m.rng.range(30, 60))],
  shopkeeper: [(m) => m.sweep(5), (m) => m.deliver('basket', 'inn'), (m) => m.water()],
  innkeeper: [(m) => m.water(), (m) => m.sweep(5), function* (m) { yield* m.bring('shop', 15); yield* m.deliver('basket', 'inn', 20); }],
  elder: [(m) => m.linger('well', 20), (m) => m.enter('h4', 40), (m) => m.linger('sunset', 45)],
};

/** 부탁이 끝난 뒤 받은 사람이 하러 가는 일. 여관 주인은 물고기를 들여놓고, 노인은 물통을 들고 집에 가고, 농부는 저녁을 먹으러 간다. */
const AFTER = { fish: (m) => m.bring('inn', 30), water: (m) => m.bring('h5', 45), word: (m) => m.bring('farm', 70) };

// ── 마을 ────────────────────────────────────────────────────────────────
/** 서 있을 자리들. talk은 두 사람이 마주 보는 a와 b, 나머지는 a에 서서 look을 본다. 물건과 문 앞과 의자 앞을 피해 고른다. */
function findSpots(net, doors, rng) {
  const spots = { talk: [], well: [], sunset: [] }, gates = [...Object.values(doors), ...net.seats].map((d) => d.way[0]), clear = (p, r) => net.clearance(...p) >= r && net.open[net.cell(...p)], apart = (p, list, d) => list.every((q) => dist(p, q) >= d), taken = (kind) => spots[kind].map((s) => s.a);
  const [wx, wz] = PROPS.find((p) => p.kind === 'well').at; for (let i = 0; i < 12; i++) { const a = local([wx, wz], (i / 12) * Math.PI * 2 + rng.range(-0.1, 0.1), 0, 1.34); if (clear(a, BODY + 0.04) && apart(a, taken('well'), 1.25)) spots.well.push({ a, look: [wx, heightAt(wx, wz) + 0.95, wz], by: null }); }
  for (let i = 0; i < 400 && spots.talk.length < 9; i++) { const c = local(SQUARE.center, rng.range(0, 7), 0, Math.sqrt(rng.next()) * (SQUARE.radius + 1)), yaw = rng.range(0, 7), a = local(c, yaw, 0, -0.58), b = local(c, yaw, 0, 0.58); if (clear(a, 0.8) && clear(b, 0.8) && apart(c, gates, 2.2) && apart(c, taken('talk'), 3.6) && apart(c, taken('well'), 1.9)) spots.talk.push({ a, b, by: null }); }
  for (let i = 0; i < 200 && spots.sunset.length < 5; i++) { const a = [PIER.x + rng.range(-11, 7), LAKE.shoreZ + rng.range(-7, 2)], d = shoreDistance(...a); if (d > 1.1 && d < 3 && Math.abs(a[0] - PIER.x) > 2 && clear(a, 0.6) && apart(a, [...taken('sunset'), ...gates], 1.7)) spots.sunset.push({ a, look: SUNSET, by: null }); }
  spots.sunset.push({ a: [PIER.x + 0.3, PIER.z1 - 1.1], look: SUNSET, by: null }); return spots;
}

export class Village {
  /** doors와 colliders는 buildBuildings와 Space가, seats는 buildProps가 준 것이다. seed와 memory가 같으면 같은 저녁이다. */
  constructor({ doors, seats, colliders, seed, memory = new Memory() }) {
    this.memory = memory; this.time = 0; this.tick = 0; this.planned = -1; this.rng = new Random(seed); this.net = survey(colliders); this.net.furnish(seats); this.player = { pos: [1e4, 1e4], yaw: 0, speed: 0 }; this.heroHead = [1e4, 0, 1e4];
    this.doors = Object.fromEntries(Object.entries(doors).map(([id, { pos, yaw }]) => [id, { id, pos, yaw, by: null, way: (DOORWAYS[id] ?? DOORWAY).map(([side, front]) => local([pos[0], pos[2]], yaw, side, front)) }]));
    this.spots = findSpots(this.net, this.doors, this.rng.fork(1)); this.sights = SIGHTS.map(([x, y, z]) => [x, heightAt(x, z) + y, z]); this.talks = new Set(); this.meetings = []; this.lonely = false; this.quiet = new Map(); // quiet은 둘러앉은 자리마다 다음 이야기를 시작할 때
    /**
     * 화면은 이것만 읽는다. { id, name, role, pos: [x, z], yaw, speed, turn, action: 'walk' | 'stand' | 'talk' | 'sit' | 'work' | 'inside', gesture: 0..1 말하는 정도,
     * lookAt: [x, y, z] | null, attending 주인공과 이야기하는 중, line: 곁에 들리게 한 말 | null, seat: { pos, yaw } | null, carry: null | 'basket' | 'axe' | 'hoe' | 'bucket' | 'fish', reach: 곧 건네받을 물건 { item, left: 1에서 0으로 준다 } | null, visible }
     */
    this.residents = CAST.map((def, i) => new Resident(this, def, i)); this.minds = CAST.map((def, i) => new Mind(this, this.residents[i], def, this.rng.fork(i + 10)));
  }

  /** dt초만큼 나아간다. player는 주인공 { pos: [x, z], yaw, speed }다. */
  update(dt, player) {
    this.player = player; const [x, z] = player.pos; this.heroHead = [x, heightAt(x, z) + 1.5, z];
    for (let left = dt; left > 1e-6; ) { const step = Math.min(left, 0.05); left -= step; this.time += step; this.memory.clock += step; this.tick++; this.greet(); this.gather(); for (const m of this.minds) m.update(step); for (const t of this.talks) { t.update(step); if (t.over) this.talks.delete(t); } }
  }
  // ── 주인공이 하는 일 ──
  mind(id) { return this.minds.find((m) => m.def.id === id); }
  /** 부탁하려고 들고 다니는 물건. 주인공이 아직 맡지 않은 동안만 있다. */
  burden({ def }) { const f = Object.keys(FAVORS).find((k) => FAVORS[k].from === def.id && FAVORS[k].item && (this.memory.stages[k] === 'open' || this.memory.stages[k] === 'refused')); return f ? FAVORS[f].item : null; }
  /** 부탁이 끝났나. 그 뒤로는 어부가 새로 잡은 것을 손수 나른다. */
  settled(favor) { return this.memory.stages[favor] === 'done'; }
  /** mind가 주인공을 볼 수 있나. wide는 보는 방향에서 벌어진 각, far는 거리다. 집에 가리면 못 본다. */
  sees({ body }, wide, far) { const at = this.player.pos, d = dist(body.body, at); return body.visible && d < far && (d < 2 || Math.abs(wrapAngle(heading(body.body, at) - body.yaw)) < wide) && this.net.strait(body.body, at) > WALL; }
  /** 부탁을 한 걸음 옮긴다. 물건이 손에서 손으로 넘어가고, 그 자리에서 본 사람이 기억한다. */
  settle(move, favor) {
    const { memory } = this, { from, to, item } = FAVORS[favor], giver = this.mind(from).body, taker = this.mind(to).body, near = move === 'finish' ? [1.9, EYESHOT] : [Infinity, EARSHOT];
    memory.move(move, favor, move === 'fill' || move === 'accept' ? [] : this.minds.filter((m) => this.sees(m, ...near)).map((m) => m.def.id));
    if (item && move === 'accept' && giver.carry === item) giver.carry = null; if (item && move === 'quit') giver.carry ??= item; if (item && move === 'finish') taker.carry ??= item; // 이미 통이나 바구니를 들었으면 거기에 담는다
    return move === 'finish' ? AFTER[favor] : null;
  }
  /** 그 집 문을 두드린다. 안에 쉬는 사람 하나를 불러내어 돌려준다. wants에 앞에 적힌 사람이 먼저다. */
  knock(id, wants = []) { const home = this.minds.filter((m) => m.inside === id && m.resting && !m.summons), who = wants.map((want) => home.find((m) => m.def.id === want)).find(Boolean) ?? home[0] ?? null; if (who) who.summons = true; return who; }

  /** 길 찾기는 한 번에 한 사람만 한다. */
  mayPlan() { if (this.planned === this.tick) return false; this.planned = this.tick; return true; }
  /** self가 비켜 갈 사람들. room은 닿지 않게 더 두는 틈이다. 이야기하는 사람 곁은 더 멀리 돈다. */
  others(self) {
    const p = this.player, out = [{ who: p, x: p.pos[0], z: p.pos[1], r: BODY, vx: Math.sin(p.yaw) * p.speed, vz: Math.cos(p.yaw) * p.speed, walks: false, room: 0.2 }];
    for (const who of this.residents) if (who !== self && who.visible) { const [x, z] = who.body, v = who.seat ? 0 : who.speed; out.push({ who, x, z, r: BODY, vx: Math.sin(who.yaw) * v, vz: Math.cos(who.yaw) * v, walks: v > 0.2, room: who.action === 'talk' && !who.seat ? 0.28 : 0.12 }); } return out;
  }
  freeSpot(kind, rng) { const free = this.spots[kind].filter((s) => !s.by && dist(s.a, this.player.pos) > 1.5); return free.length ? rng.pick(free) : null; }

  /** 마주 걸어오는 두 사람이 이따금 멈추어 이야기한다. 문 앞이나 좁은 곳, 남이 이야기하는 곁에서는 그냥 지나간다. */
  greet() {
    if (this.tick % 12) return; const free = this.minds.filter((m) => m.open && !m.guest && !m.mate && m.body.action === 'walk');
    free.forEach((a, i) => free.slice(i + 1).forEach((b) => {
      const p = a.body.pos, q = b.body.pos, d = dist(p, q), way = heading(p, q), mid = between(p, q, 0.5); if (a.call || b.call || d < HAIL[0] || d > HAIL[1] || Math.abs(wrapAngle(way - a.body.yaw)) > 0.9 || Math.abs(wrapAngle(way + Math.PI - b.body.yaw)) > 0.9 || this.time - (a.met.get(b) ?? -99) < 80) return;
      a.met.set(b, this.time); b.met.set(a, this.time); if (this.net.clearance(...mid) < 1.3 || Object.values(this.doors).some((o) => dist(o.way[0], mid) < 2.8) || this.residents.some((r) => r.action === 'talk' && dist(r.pos, mid) < 3.5) || this.rng.next() > 0.5) return; a.call = b.call = { minds: [a, b], ready: new Set(), talk: null };
    }));
  }
  /** 가까이 앉은 사람들이 이야기를 시작하고, 나중에 앉은 사람이 끼어든다. 마당에 사람이 줄었는지도 살핀다. */
  gather() {
    if (this.tick % 30) return; this.lonely = this.residents.filter((r) => r.visible && dist(r.pos, SQUARE.center) < SQUARE.radius + 6).length < 3; const groups = new Map(); for (const s of this.net.seats) if (s.by?.body?.seat === s.seat) groups.set(s.group, [...(groups.get(s.group) ?? []), s.by]);
    for (const [g, minds] of groups) { const talk = minds.find((m) => m.talk)?.talk; if (talk) { minds.filter((m) => !m.talk).forEach((m) => talk.join(m)); this.quiet.set(g, this.time + this.rng.range(3, 14)); } else if (minds.length > 1 && this.time > (this.quiet.get(g) ?? 0)) new Talk(this, minds, this.rng.range(14, 50)); }
  }
}
