// 주인공이 마을과 주고받는 일. 가까운 사람, 문, 의자, 우물을 골라 말을 걸고 두드리고 앉고 물을 긷는다.
// 무슨 말을 하는지는 sim/words.js가, 누가 무엇을 기억하는지는 sim/memory.js가 정한다. 여기서는 때와 자리를 맞추고 화면(screen)에 넘긴다.
import { FAVORS } from '../sim/memory.js';
import { NAMES, converse, goals } from '../sim/words.js';
import { PROPS } from '../world/layout.js';
import { heightAt } from '../world/terrain.js';
import { wrapAngle } from '../core/math.js';

const REACH = { talk: 2.7, door: 2.6, seat: 1.5, well: 2.3 }, WEIGHT = { talk: 0.75, door: 1, seat: 1, well: 0.7 }; // 손이 닿는 거리(m)와 여럿일 때 고르는 무게. 작을수록 먼저다
const WIDE = 1.15; // 화면 가운데에서 이만큼 벗어난 것은 고르지 않는다(rad)
const PORCH = 2.2; // 문을 두드리고 물러서는 자리(m)
const WINCH = 2.6, POUR = 1.8; // 두레박을 끌어 올리는 시간과 물통에 붓는 시간(초). 소리(synth.js)의 길이와 같다
const CAPTION = 8; // 곁의 말이 글로 보이는 거리(m)
const SETTLE = 0.3; // 새 말이 뜨자마자 눌러 지나치지 않게 기다리는 시간(초)
const REACH_OUT = 0.65; // 물건이 넘어가기 전에 받는 사람이 팔을 내미는 시간(초). 손이 허리나 무릎에 있을 때 넘기면 물건이 옷을 지난다
const STEADY = 0.5; // 상대가 이보다 느리게(rad/s) 돌 때 팔을 내민다. 돌아서는 중에 넘기면 휘도는 옷자락이 물건에 닿는다
const KEYS = { ArrowUp: -1, KeyW: -1, ArrowDown: 1, KeyS: 1 }, NUMBERS = ['Digit1', 'Digit2', 'Digit3'], PAD = ['Numpad1', 'Numpad2', 'Numpad3'], YES = ['KeyE', 'Enter', 'Space', 'Click'];

const well = PROPS.find((p) => p.kind === 'well').at, flat = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** 머리 위의 글 자리 */
const above = ([x, y, z]) => [x, y + 0.24, z];
/** 말하는 데 걸리는 시간(초) */
const spoken = (text) => 0.7 + text.length * 0.075;

export class Encounter {
  constructor(game) { this.game = game; this.talk = null; this.focus = null; this.filling = 0; this.chosen = null; }
  /** 이야기하는 동안 주인공이 말하고 있나 */
  get speaking() { return this.game.player.voice > 0; }

  /** 이 장에 주인공과 카메라가 받을 조작을 돌려준다. */
  update(dt, input) {
    const { player, village } = this.game; if (this.talk) return this.converse(dt, input);
    if (this.filling > 0) {
      const was = this.filling; if (Math.hypot(...input.move) > 0.05 || player.auto || player.goal || flat([player.pos[0], player.pos[2]], well) > REACH.well) { this.filling = 0; this.hush?.(); return input; }
      this.filling -= dt; if (was > POUR && this.filling <= POUR) this.game.noises?.pour(this.mouth); if (this.filling <= 0 && village.memory.can('fill', 'water')) { village.settle('fill', 'water'); this.game.tell?.('물통이 가득 찼습니다', 2.6); } return input;
    }
    this.focus = this.look(); if (this.focus && input.pressed.has('KeyE')) { const { act } = this.focus; this.focus = null; act(); } player.carry = village.memory.carry; return input;
  }

  // ── 무엇을 할 수 있나 ──
  /** 손이 닿는 것 가운데 화면 가운데에 가장 가까운 것. { kind, id, at: 글을 띄울 자리, name, word, act } */
  look() {
    const { player, village, camera } = this.game, { memory, net } = village, here = [player.pos[0], player.pos[2]], list = [];
    for (const mind of village.minds) if (mind.free) { const { id, role } = mind.body, known = memory.met(id); list.push({ kind: 'talk', id, from: mind.body.body, at: () => above(mind.body.head), name: known ? NAMES[id] : role, word: '이야기하기', act: () => this.start(mind) }); }
    if (!player.seat) {
      for (const door of Object.values(village.doors)) { const out = [Math.sin(door.yaw), Math.cos(door.yaw)], [x, y, z] = door.pos; if ((here[0] - x) * out[0] + (here[1] - z) * out[1] > 0.2) list.push({ kind: 'door', id: door.id, from: [x, z], at: () => [x, y + 1.75, z], name: null, word: '문 두드리기', act: () => this.knock(door) }); }
      for (const place of net.seats) if (place.front && !place.by) { const { pos } = place.seat; list.push({ kind: 'seat', id: place.id, from: [pos[0], pos[2]], at: () => [pos[0], pos[1] + 0.35, pos[2]], name: null, word: '앉기', act: () => player.sit(place) }); }
      if (memory.can('fill', 'water')) list.push({ kind: 'well', id: 'well', from: well, at: () => [well[0], heightAt(...well) + 1.25, well[1]], name: null, word: '물 긷기', act: () => this.draw() });
    }
    let best = null, least = Infinity;
    for (const o of list) { const far = flat(here, o.from), off = Math.abs(wrapAngle(Math.atan2(o.from[0] - here[0], o.from[1] - here[1]) - camera.yaw)); if (far > REACH[o.kind] || (off > WIDE && far > 0.8)) continue; const cost = (far + off * 1.1) * WEIGHT[o.kind] * (this.focus?.kind === o.kind && this.focus.id === o.id ? 0.8 : 1); if (cost < least) { least = cost; best = o; } }
    return best;
  }

  /** 우물 앞에 서서 물을 긷는다. 직접 움직이거나 맡겨서 자리를 뜨면 그만둔다. */
  draw() { const { player } = this.game, look = [well[0], heightAt(...well) + 0.9, well[1]], d = flat([player.pos[0], player.pos[2]], well), k = Math.max(1.42, Math.min(d, 1.8)) / d; player.goTo([well[0] + (player.pos[0] - well[0]) * k, well[1] + (player.pos[2] - well[1]) * k], { lookAt: look, done: () => { this.filling = WINCH + POUR; player.idle = -8; this.mouth = look; this.hush = this.game.noises?.winch(look); } }); }
  /** 문 앞에 서서 두드리고, 나올 자리를 비켜 준다. 찾는 사람이 안에 있으면 그 사람이 나온다. */
  knock(door) {
    const { player, village } = this.game, { memory } = village, s = Math.sin(door.yaw), c = Math.cos(door.yaw), spot = (far) => village.net.push(door.pos[0] + s * far, door.pos[2] + c * far, 0.34), look = [door.pos[0], door.pos[1] + 1.4, door.pos[2]];
    const wanted = Object.keys(FAVORS).filter((f) => memory.active(f)).map((f) => FAVORS[f].to);
    player.goTo(spot(1.05), { lookAt: look, done: () => { this.game.noises?.knock(look); const who = village.knock(door.id, wanted); player.idle = -8; if (!who) { this.game.tell?.('안에 아무도 없습니다', 2.6); return; } player.goTo(spot(PORCH), { lookAt: look, done: () => { player.idle = -8; } }); } });
  }

  // ── 이야기 ──
  start(mind) {
    const { player, village } = this.game, { id } = mind.body; mind.receive(); player.face(() => mind.body.head); this.errand = null;
    const lines = converse(village.memory, id, (move, favor) => { this.errand = village.settle(move, favor) ?? this.errand; player.carry = village.memory.carry; }); this.talk = { mind, lines, text: '', choices: [], moves: [], pass: null, at: 0, roll: 0, saying: 0, chosen: null }; this.next(lines.next());
  }
  /** 상대의 다음 말. 끝났으면 그 말은 머리 위에 남기고 헤어진다. */
  next({ value, done }) {
    const { talk } = this; if (talk.pass) talk.pass.taker.reach = null; if (!done) { Object.assign(talk, { text: value.text, choices: value.choices, moves: value.moves, pass: null, at: 0, roll: 0, wait: SETTLE, saying: spoken(value.text), chosen: null }); return; }
    const { player } = this.game, { mind } = talk; this.talk = null; mind.release(this.errand); mind.body.say(value); mind.hailed = this.game.village.time; player.part();
  }
  /** 주인공이 고른 말을 소리 내어 하고, 끝나면 상대가 대답한다. */
  choose(n) {
    const { talk } = this; if (!talk || talk.chosen !== null || talk.wait > 0 || !(n in talk.choices)) return; talk.chosen = n; talk.saying = Math.min(2.4, spoken(talk.choices[n]));
    const [move, favor] = talk.moves[n] || [], item = favor && FAVORS[favor].item, taker = move === 'accept' ? this.game.player : talk.mind.body; talk.pass = item && !taker.carry ? { item, taker } : null; // 말이 끝나면 손에서 손으로 넘어갈 물건
  }

  converse(dt, input) {
    const { talk } = this, { pressed, wheel } = input, { player } = this.game; talk.wait -= dt; talk.saying -= dt;
    if (talk.chosen === null) {
      talk.roll += wheel; let step = Math.abs(talk.roll) > 0.95 ? Math.sign(talk.roll) : 0; if (step) talk.roll = 0; for (const k in KEYS) if (pressed.has(k)) step += KEYS[k]; if (step) talk.at = (talk.at + Math.sign(step) + talk.choices.length) % talk.choices.length;
      const n = [NUMBERS, PAD].map((keys) => keys.findIndex((k) => pressed.has(k))).find((k) => k >= 0); if (n !== undefined) this.choose(n); else if (YES.some((k) => pressed.has(k))) this.choose(talk.at);
    } else {
      const { pass } = talk, turning = pass && Math.abs(talk.mind.body.turn) > STEADY; if (talk.saying < 1.6 && YES.some((k) => pressed.has(k))) talk.saying = pass ? Math.min(talk.saying, REACH_OUT) : 0;
      if (turning) talk.saying = Math.max(talk.saying, REACH_OUT); if (talk.saying <= 0) this.next(talk.lines.next(talk.chosen)); else if (pass && !turning && talk.saying <= REACH_OUT) pass.taker.reach = { item: pass.item, left: talk.saying / REACH_OUT };
    }
    if (this.talk) { const mine = this.talk.chosen !== null; this.talk.mind.voice = !mine && this.talk.saying > 0 ? 0.85 : 0; player.voice = mine && this.talk.saying > 0 ? 0.7 : 0; }
    return { ...input, move: [0, 0], run: false, zoom: 0, wheel: 0, pressed: new Set() };
  }

  // ── 화면에 넘기는 것 ──
  /** 아래쪽의 이야기 판. 이야기하지 않을 때는 null이다. */
  get panel() { const { talk } = this; if (!talk) return null; const { id, role } = talk.mind.body; return { name: NAMES[id], role, text: talk.text, choices: talk.choices, at: talk.at, chosen: talk.chosen }; }
  /** 주인공의 머리 자리. 글이 여기를 덮지 않게 한다. */
  get head() { const { pos: [x, y, z], seat } = this.game.player; return [x, y + (seat ? 1.15 : 1.55), z]; }
  /** 세계의 한 자리에 붙는 글. { key, kind: 'act' | 'say' | 'goal', at, text, name } */
  tags() {
    const { village, player } = this.game, { memory } = village, out = [], here = [player.pos[0], player.pos[2]];
    const said = this.focus?.kind === 'talk' && village.mind(this.focus.id).body.line; if (this.focus && this.watching && !said) out.push({ key: 'act', kind: 'act', at: this.focus.at(), name: this.focus.name, text: this.focus.word });
    for (const { body } of village.minds) if (body.visible && body.line && !body.attending && flat(body.body, here) < CAPTION && this.clear(body.head)) out.push({ key: `say.${body.id}`, kind: 'say', at: above(body.head), name: memory.met(body.id) ? NAMES[body.id] : body.role, text: body.line });
    if (!this.talk && this.watching) for (const { favor } of goals(memory)) { const spot = this.target(favor); if (spot && !(this.focus?.kind === spot.kind && this.focus.id === spot.id)) out.push({ key: `goal.${favor}`, kind: 'goal', at: spot.at, name: spot.name, text: '' }); }
    return out;
  }
  /** 카메라에서 그 자리까지 집이나 큰 나무가 가리지 않나 */
  clear(at) { const { space, view } = this.game, d = at.map((v, i) => v - view.position[i]), far = Math.hypot(...d); return space.reach(view.position, d.map((v) => v / far), far, 0.05) > far - 0.4; }
  /** 사용자가 직접 움직이거나 둘러보는 중인가. 맡기고 구경할 때는 조작 글을 띄우지 않는다. */
  get watching() { return !this.game.player.auto || this.game.camera.mine > 0; }
  /** 맡은 부탁을 하러 갈 곳. 사람이 집 안에 있으면 그 문이다. */
  target(favor) {
    const { village } = this.game, { to, fill } = FAVORS[favor]; if (fill && village.memory.stages[favor] === 'taken') return { kind: 'well', id: 'well', at: [well[0], heightAt(...well) + 1.5, well[1]], name: '우물' };
    const mind = village.mind(to), door = mind.inside && village.doors[mind.inside]; return door ? { kind: 'door', id: door.id, at: [door.pos[0], door.pos[1] + 2.1, door.pos[2]], name: NAMES[to] } : { kind: 'talk', id: to, at: above(mind.body.head), name: NAMES[to] };
  }
  get goals() { return this.talk || !this.watching ? [] : goals(this.game.village.memory).map((g) => g.text); }
}
