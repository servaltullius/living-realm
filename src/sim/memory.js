// 마을의 기억. 주인공이 한 일과, 그 일을 누가 어떻게 알게 되었는지를 적는다. 말과 화면은 모른다.
// 한 일(deed)은 마을에 하나뿐이고, 주민은 그것을 겪었거나(self), 보았거나(saw), 누구에게 들어서(heard) 안다. 모르는 일은 어디에도 적히지 않는다.

/** 부탁. from이 맡기고 to가 받는다. item은 주인공이 들고 갈 물건, fill은 먼저 들러야 하는 곳이다. */
export const FAVORS = {
  fish: { from: 'fisher', to: 'innkeeper', item: 'fish' },
  water: { from: 'elder', to: 'elder', item: 'bucket', fill: 'well' },
  word: { from: 'farmwife', to: 'farmer', item: null },
};
const NAMED = Object.keys(FAVORS);
export const VILLAGERS = ['smith', 'farmer', 'farmwife', 'woodcutter', 'fisher', 'shopkeeper', 'innkeeper', 'elder'];

/**
 * 부탁이 나아가는 길. open은 아직 듣지 않은 것, refused는 마다했거나 맡았다가 돌려준 것, taken은 맡은 것, ready는 물을 채운 것, done은 끝난 것이다.
 * deed가 있으면 마을에 남는 일이 된다.
 */
const MOVES = {
  accept: { from: ['open', 'refused'], to: 'taken' },
  refuse: { from: ['open'], to: 'refused', deed: 'refused' },
  fill: { from: ['taken'], to: 'ready' },
  finish: { from: ['taken', 'ready'], to: 'done', deed: 'did' },
  quit: { from: ['taken', 'ready'], to: 'refused', deed: 'quit' },
};
const KINDS = ['did', 'refused', 'quit'], HOWS = ['self', 'saw', 'heard'], ACTIVE = ['taken', 'ready'];
/** 단계마다 마을에 마지막으로 남아 있을 수 있는 일. undefined는 아직 아무 일도 없었다는 뜻이다. */
const AFTER = { open: [undefined], refused: ['refused', 'quit'], taken: [undefined, 'refused', 'quit'], ready: [undefined, 'refused', 'quit'], done: ['did'] }, STAGES = Object.keys(AFTER);
const WORTH = { did: 1, refused: -1, quit: -0.5 };
const VERSION = 1;

const count = (v) => Number.isInteger(v) && v >= 0, time = (v) => Number.isFinite(v) && v >= 0, own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);

export class Memory {
  constructor() {
    this.clock = 0; this.visit = 1; this.deeds = []; this.stages = Object.fromEntries(Object.keys(FAVORS).map((f) => [f, 'open'])); // clock은 이 마을에서 보낸 시간(초), visit은 몇 번째로 켠 것인지
    this.people = Object.fromEntries(VILLAGERS.map((id) => [id, { met: 0, visit: 0, topic: 0, known: new Map() }])); this.changes = 0; // met은 이야기한 횟수, visit은 마지막으로 이야기한 때, known은 한 일의 번호 → { how, from, at, said }
  }

  // ── 부탁 ──
  /** 지금 손에 든 것. 맡은 부탁에서 저절로 정해지므로 물건이 둘이 되거나 사라지지 않는다. */
  get carry() { const f = Object.keys(FAVORS).find((k) => FAVORS[k].item && this.active(k)); return f ? FAVORS[f].item : null; }
  active(favor) { return ACTIVE.includes(this.stages[favor]); }
  can(move, favor) {
    const { item, fill } = FAVORS[favor], stage = this.stages[favor]; if (!MOVES[move].from.includes(stage)) return false;
    if (move === 'accept') return !item || !this.carry; if (move === 'fill') return !!fill; if (move === 'finish') return stage === (fill ? 'ready' : 'taken'); return true;
  }
  /** 부탁을 한 걸음 옮긴다. 일이 남으면 겪은 사람(부탁한 이와 받은 이)과 본 사람(saw)에게 적고, 그 일을 돌려준다. */
  move(move, favor, saw = []) {
    if (!this.can(move, favor)) throw new Error(`${favor} 부탁은 ${this.stages[favor]}에서 ${move}할 수 없다`);
    const { to, deed: kind } = MOVES[move], { from, to: receiver } = FAVORS[favor]; this.stages[favor] = to; this.changes++; if (!kind) return null;
    const deed = { id: this.deeds.length, favor, kind, at: this.clock }; this.deeds.push(deed); for (const id of new Set([from, ...(kind === 'did' ? [receiver] : [])])) this.#note(id, deed, 'self', null); for (const id of saw) if (!this.knows(id, deed)) this.#note(id, deed, 'saw', null); return deed;
  }

  // ── 아는 것 ──
  #note(id, deed, how, from) { this.people[id].known.set(deed.id, { how, from, at: this.clock, said: false }); this.changes++; }
  knows(id, deed) { return this.people[id].known.has(deed.id); }
  /** speaker가 listener에게 말해 준다. 말하는 사람이 아는 일이고 듣는 사람이 모르는 일일 때만 전해진다. */
  tell(speaker, listener, deed) { if (speaker === listener || !this.knows(speaker, deed) || this.knows(listener, deed)) return false; this.#note(listener, deed, 'heard', speaker); return true; }
  /** 그 사람이 아는 한에서 부탁마다 가장 나중 일. 새 일이 앞에 온다. [{ deed, how, from, at, said }] */
  view(id) {
    const last = new Map(); for (const [n, k] of this.people[id].known) { const deed = this.deeds[n], was = last.get(deed.favor); if (!was || was.deed.id < n) last.set(deed.favor, { deed, ...k }); }
    return [...last.values()].sort((a, b) => b.deed.id - a.deed.id);
  }
  /** 주인공에게 아직 꺼내지 않은 이야기 */
  news(id) { return this.view(id).filter((k) => !k.said); }
  say(id, deed) { this.people[id].known.get(deed.id).said = true; this.changes++; }
  /** speaker가 listeners에게 꺼낼 만한 가장 새 소식. 없으면 null이다. */
  gossip(speaker, listeners) { return this.view(speaker).find((k) => listeners.some((id) => id !== speaker && !this.knows(id, k.deed))) ?? null; }
  /** 주인공을 얼마나 좋게 보는지. 아는 일만으로 정하고, 직접 겪은 일은 두 배로 친다. */
  regard(id) { return this.view(id).reduce((sum, { deed, how }) => sum + WORTH[deed.kind] * (how === 'self' ? 2 : 1), 0); }

  // ── 만남 ──
  met(id) { return this.people[id].met > 0; }
  /** 이번에 켠 뒤로 처음 만나는데, 전에 만난 적은 있나 */
  returned(id) { const p = this.people[id]; return p.met > 0 && p.visit < this.visit; }
  greet(id) { const p = this.people[id]; p.met++; p.visit = this.visit; this.changes++; }
  /** 다음에 꺼낼 이야깃거리의 차례 */
  topic(id) { this.changes++; return this.people[id].topic++; }

  // ── 남기기 ──
  toJSON() {
    return { version: VERSION, clock: Math.round(this.clock), visit: this.visit, stages: this.stages, deeds: this.deeds.map(({ favor, kind, at }) => ({ favor, kind, at: Math.round(at) })), people: Object.fromEntries(Object.entries(this.people).map(([id, { met, visit, topic, known }]) => [id, { met, visit, topic, known: [...known].map(([n, k]) => [n, k.how, k.from, Math.round(k.at), k.said ? 1 : 0]) }])) };
  }
  /**
   * 적어 둔 글을 읽어 다음 방문을 시작한다. 글이 없으면 새 기억이다. 한 곳이라도 깨졌으면 null을 돌려준다. 아는 데까지만 읽으면 끝난 부탁이 다시 열리는 것처럼 앞뒤가 어긋난다.
   * 게임이 바뀌어 없어진 부탁과 사람에 관한 것만 버린다.
   */
  static read(text) {
    if (text === null) return new Memory(); let raw; try { raw = JSON.parse(text); } catch { return null; }
    const table = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), index = (v) => count(v) && v < raw.deeds.length;
    if (!table(raw) || raw.version !== VERSION || !time(raw.clock) || !count(raw.visit) || !Array.isArray(raw.deeds) || !table(raw.stages) || !table(raw.people) || !NAMED.some((f) => own(raw.stages, f)) || !VILLAGERS.some((id) => own(raw.people, id))) return null;
    const m = new Memory(), renamed = new Map(), last = {}; m.clock = raw.clock; m.visit = raw.visit + 1;
    for (const [n, d] of raw.deeds.entries()) { if (!table(d) || typeof d.favor !== 'string' || !KINDS.includes(d.kind) || !time(d.at)) return null; if (!own(FAVORS, d.favor)) continue; if (last[d.favor] === 'did') return null; renamed.set(n, m.deeds.length); m.deeds.push({ id: m.deeds.length, favor: d.favor, kind: d.kind, at: d.at }); last[d.favor] = d.kind; }
    for (const f of NAMED) { const stage = own(raw.stages, f) ? raw.stages[f] : 'open'; if (!STAGES.includes(stage) || !AFTER[stage].includes(last[f]) || (stage === 'ready' && !FAVORS[f].fill) || (FAVORS[f].item && ACTIVE.includes(stage) && m.carry)) return null; m.stages[f] = stage; }
    for (const id of VILLAGERS) {
      if (!own(raw.people, id)) continue; const p = raw.people[id], q = m.people[id]; if (!table(p) || !['met', 'visit', 'topic'].every((k) => count(p[k])) || !Array.isArray(p.known)) return null; for (const k of ['met', 'visit', 'topic']) q[k] = p[k];
      const heard = new Set(); for (const k of p.known) { if (!Array.isArray(k) || !index(k[0]) || heard.has(k[0]) || !HOWS.includes(k[1]) || (k[1] === 'heard' ? typeof k[2] !== 'string' : k[2] !== null) || !time(k[3]) || (k[4] !== 0 && k[4] !== 1)) return null; heard.add(k[0]); if (renamed.has(k[0]) && (k[2] === null || VILLAGERS.includes(k[2]))) q.known.set(renamed.get(k[0]), { how: k[1], from: k[2], at: k[3], said: k[4] === 1 }); }
    }
    if (!m.deeds.every((d) => m.people[FAVORS[d.favor].from].known.get(d.id)?.how === 'self')) return null; m.changes = 1; return m;
  }
}
