// 마을의 소리를 튼다. 재료는 synth.js와 music.js가 수식으로 만들고, 여기서는 자리와 바람과 저녁에 맞춰 섞는다.
import { recipes } from './synth.js';
import { pluck, compose, NOTES } from './music.js';
import { Random, noise2 } from '../core/random.js';
import { TAU, clamp, dist, lerp, saturate, smoothstep } from '../core/math.js';
import { BUILDINGS, TREES, toBuilding } from '../world/layout.js';

export const SOUNDS = recipes(pluck, NOTES);
const names = Object.keys(SOUNDS), FIRST = new Set(names.slice(0, names.indexOf('skitter') + 1)); // 이것만 되면 걷기 시작해도 된다. 나머지는 되는 대로 끼어든다
const WIND = [0.75, -0.66]; // sky.js의 바람 방향

/** 소리를 다른 스레드 몇이 나누어 만든다. 만드는 동안 화면이 끊기지 않는다. each(이름, 번호, 소리)를 되는 대로 부른다. */
function bakeAll(each) {
  const url = (f) => JSON.stringify(new URL(f, import.meta.url).href), lanes = clamp((navigator.hardwareConcurrency ?? 4) - 2, 1, 3);
  const code = `import { SOUNDS } from ${url('./sound.js')}; import { bake } from ${url('./synth.js')}; let k = 0; for (const name in SOUNDS) for (let i = 0; i < SOUNDS[name].length; i++) if (k++ % ${lanes} === +self.name) { const s = bake(SOUNDS, name, i); postMessage([name, i, s], s.data.map((d) => d.buffer)); } postMessage(null);`;
  const file = URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), workers = Array.from({ length: lanes }, (_, n) => new Worker(file, { type: 'module', name: String(n) })), close = () => { workers.forEach((w) => w.terminate()); URL.revokeObjectURL(file); };
  return Promise.all(workers.map((w) => new Promise((done, fail) => { w.onerror = (e) => fail(new Error(`소리를 만들지 못했습니다: ${e.message}`)); w.onmessage = ({ data }) => (data ? each(...data) : done()); }))).finally(close);
}

/** 튀지 않게 옮겨 가는 손잡이. 거의 그대로면 건드리지 않는다. */
class Knob {
  constructor(param, value) { this.param = param; param.value = this.value = value; }
  to(value, now, time = 0.12) { if (Math.abs(value - this.value) < 0.004 * Math.max(Math.abs(this.value), 0.02)) return; this.value = value; this.param.setTargetAtTime(value, now, time); }
  jump(value, now) { this.value = value; this.param.cancelScheduledValues(now); this.param.setValueAtTime(value, now); }
}

/** 한자리에서 계속 나는 소리. 멀어지면 멈추고 다가가면 다시 난다. */
class Place {
  constructor(sound, name, { ref = 3, roll = 1, range = 60, wet = 0.2, hrtf = true, rate = 1, band = 0, variant = 0 }) {
    Object.assign(this, { sound, name, variant, range, wet, rate, ref, roll, pos: [0, 0, 0] }); const { ctx } = sound;
    this.level = ctx.createGain(); this.dull = ctx.createBiquadFilter(); this.dull.type = band ? 'bandpass' : 'lowpass'; this.dull.Q.value = band || 0.3; this.panner = sound.pan([0, 0, 0], { ref, roll, hrtf }); this.echo = ctx.createGain();
    this.level.connect(this.dull); this.dull.connect(this.panner); this.dull.connect(this.echo); this.k = { level: new Knob(this.level.gain, 0), dull: new Knob(this.dull.frequency, 8000), echo: new Knob(this.echo.gain, 0) };
  }
  /** gain은 가까이에서의 크기, hz는 벽이나 바람에 먹먹해지는 높이다. */
  set(pos, gain, now, hz = 20000) {
    const d = dist(pos, this.sound.ear), near = this.ref / (this.ref + this.roll * Math.max(0, d - this.ref)); if (dist(pos, this.pos) > 0.02) { this.pos = pos; this.panner.positionX.value = pos[0]; this.panner.positionY.value = pos[1]; this.panner.positionZ.value = pos[2]; }
    const buffer = this.sound.buffers.get(this.name)?.[this.variant], on = !!buffer && gain > 0.001 && d < this.range; this.k.level.to(on ? gain * smoothstep(this.range, this.range * 0.7, d) : 0, now, 0.25); const cut = Math.min(hz, airy(d)); if (this.source) this.k.dull.to(cut, now, 0.3); else if (on) this.k.dull.jump(cut, now); // 울리기 전에 옮겨 두어야 첫머리에 휘파람처럼 미끄러지지 않는다
    this.k.echo.to(this.wet * Math.sqrt(near), now);
    if (on && !this.source) this.play(buffer); else if (!on && this.source && (this.idle = (this.idle ?? now)) + 2 < now) this.stop(); if (on) this.idle = undefined;
  }
  play(buffer) {
    const s = (this.source = this.sound.ctx.createBufferSource()); s.buffer = buffer; s.loop = true; s.playbackRate.value = this.rate; s.connect(this.level); s.start(0, this.sound.r.next() * buffer.duration);
    this.panner.connect(this.sound.dry); this.echo.connect(this.sound.valley);
  }
  stop() { this.source.stop(); this.source.disconnect(); this.source = null; this.panner.disconnect(); this.echo.disconnect(); }
}

/** 먼 소리일수록 높은 소리부터 사라진다. */
const airy = (d) => 21000 / (1 + (d / 42) ** 1.25);
/** 그 자리를 지나는 바람의 세기 0..1. 나무와 풀이 눕는 때와 같도록 game.js의 windAt과 같은 물결을 쓴다. */
const gustAt = (x, z, t) => saturate(0.42 + 0.58 * noise2((x * WIND[0] + z * WIND[1]) * 0.09 - t * 0.55, (x * WIND[1] - z * WIND[0]) * 0.05, 11));
const TOOLS = { hammer: { gain: 0.5, ref: 3, wet: 0.16, near: 0.22, hz: 9000 }, hoe: { gain: 0.42, ref: 2, wet: 0.04, near: 0.05 }, broom: { gain: 0.34, ref: 2, wet: 0.03, near: 0.10 } };
const INN = BUILDINGS.find((b) => b.id === 'inn');

export class Sound {
  constructor() {
    this.r = new Random(4111); this.buffers = new Map(); this.recent = new Map(); this.volume = 0.8; this.ear = [0, 1.7, 0]; this.clock = 0; this.ready = false; this.held = false;
    this.talkers = []; this.crickets = new Map(); this.due = {}; this.queue = []; this.pieces = 0; this.doorway = 0; this.walls = 0; this.foot = 0; this.grit = [0, 0]; // 남과 나의 발밑 자갈
  }

  /** 사용자가 누른 뒤에 부른다. 발소리와 바람이 준비되면 끝난다. 여러 번 불러도 된다. */
  async start() {
    if (!this.opening) { const ctx = new AudioContext({ latencyHint: 'interactive' }); this.opening = this.open(ctx); document.addEventListener('visibilitychange', () => { if (ctx.state !== 'closed') document.hidden ? ctx.suspend() : ctx.resume(); }); }
    if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume(); await this.opening;
  }

  /** 게임이 멈춰 버렸을 때 모든 소리를 끝낸다. */
  end() { if (this.ctx && this.ctx.state !== 'closed') this.ctx.close(); }

  /** 주어진 문맥에 소리를 얹는다. 무대는 OfflineAudioContext를 넣어 같은 소리를 파일로 뽑는다. */
  open(ctx) {
    this.ctx = ctx; this.offline = 'startRendering' in ctx; const gain = (to, v = 1) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    // 여러 소리가 겹쳐도 찢어지지 않게 큰 봉우리만 둥글린다
    const guard = ctx.createWaveShaper(), curve = new Float32Array(2049); for (let i = 0; i < curve.length; i++) { const x = i / 1024 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.36 * Math.tanh((a - 0.6) / 0.36)); } guard.curve = curve; guard.connect(ctx.destination);
    this.out = gain(guard, 0); this.dry = gain(this.out); this.master = new Knob(this.out.gain, 0);
    for (const name of ['yard', 'valley']) { const c = ctx.createConvolver(); c.normalize = false; c.connect(this.out); this[name] = gain(c); this[name].room = c; }
    this.song = gain(this.dry); this.songEcho = gain(this.valley, 0.55); this.song.connect(this.songEcho); this.songLevel = new Knob(this.song.gain, 1);
    let first, left = [...FIRST].reduce((n, name) => n + SOUNDS[name].length, 0); const early = new Promise((done) => { first = done; }), all = bakeAll((name, i, s) => { this.keep(name, i, s); if (FIRST.has(name) && --left === 0) { this.ready = true; first(); } }); this.baked = all; return Promise.race([early, all]);
  }
  keep(name, i, { rate, data }) {
    const { ctx } = this;
    if (this[name]?.room) { const k = rate / ctx.sampleRate, n = Math.floor(data[0].length / k) - 2, b = ctx.createBuffer(2, n, ctx.sampleRate); data.forEach((d, c) => { const o = b.getChannelData(c); for (let j = 0; j < n; j++) { const x = j * k, q = Math.floor(x); o[j] = (d[q] + (d[q + 1] - d[q]) * (x - q)) * Math.sqrt(k); } }); this[name].room.buffer = b; return; } // 울림의 본은 문맥과 표본율이 같아야 한다
    const b = ctx.createBuffer(data.length, data[0].length, rate); data.forEach((d, c) => b.copyToChannel(d, c)); if (!this.buffers.has(name)) this.buffers.set(name, []); this.buffers.get(name)[i] = b;
  }

  /** 소리를 내도 되는가. 브라우저가 막은 동안에는 소리의 시계가 멈춰 있어서, 그때 튼 소리는 쌓였다가 풀리는 순간 한꺼번에 터진다. */
  get awake() { return this.ready && (this.offline || this.ctx.state === 'running'); }
  /** 전체 크기 0..1. 멈춤 화면에서 조절해도 바로 들린다. */
  setVolume(v) { this.volume = saturate(v); if (this.ctx) this.master.to(this.loud(), this.ctx.currentTime); }
  /** 멈춤 화면에서는 소리를 낮춘다. */
  pause(on) { this.held = on; if (this.ctx) this.master.to(this.loud(), this.ctx.currentTime, 0.25); }
  /** 여관 앞이 -25 LUFS쯤 되는 크기다. 드문 큰 봉우리는 guard가 둥글린다. */
  loud() { return this.ready ? this.volume ** 1.6 * (this.held ? 0.25 : 1) * 7 : 0; }

  pan([x, y, z], { ref = 3, roll = 1, hrtf = true }) { const p = this.ctx.createPanner(); p.panningModel = hrtf ? 'HRTF' : 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = 1000; p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; return p; }
  /** 최근에 나온 것을 피해 변형 하나를 고른다. */
  choose(name) { const all = this.buffers.get(name); if (!all) return null; const last = this.recent.get(name) ?? [], n = all.length; let i = this.r.int(0, n - 1); for (let k = 0; k < 12 && (last.includes(i) || !all[i]); k++) i = this.r.int(0, n - 1); last.unshift(i); last.length = Math.min(last.length, n >> 1); this.recent.set(name, last); return all[i] ?? null; }

  /** 소리 하나를 튼다. pos가 없으면 귀 바로 곁이다. wet은 골짜기의 울림, near는 둘레 벽의 울림이다. 끝나는 시각과 노드를 돌려준다. */
  play(name, { pos, gain = 1, rate = 1, at = 0, ref = 2, roll = 1, wet = 0.2, near = 0, hz = 20000, hrtf = true, pan = 0, buffer = this.choose(name), to = this.dry } = {}) {
    if (!buffer) return null; const { ctx } = this, when = ctx.currentTime + at, s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buffer; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g); let tail = g, share = 1;
    const d = pos ? dist(pos, this.ear) : 0, cut = Math.min(hz, airy(d)); if (cut < 15000) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.3; f.frequency.value = cut; tail.connect(f); tail = f; }
    let place = null; if (pos) { place = this.pan(pos, { ref, roll, hrtf }); share = Math.sqrt(ref / (ref + roll * Math.max(0, d - ref))); } else { place = ctx.createStereoPanner(); place.pan.value = pan; } tail.connect(place); place.connect(to);
    for (const [bus, a] of [[this.valley, wet], [this.yard, near]]) if (a > 0.003) { const e = ctx.createGain(); e.gain.value = a * share; tail.connect(e); e.connect(bus); }
    s.start(when); return { ends: when + buffer.duration / rate, place, tail, gain: g, source: s };
  }

  // ── 게임이 부르는 것 ──
  /** 발이 땅에 닿는 순간에 부른다. 뒤꿈치가 바로 나고 앞꿈치가 뒤따른다. */
  footstep({ pos, surface = 'dirt', strength = 0.6, run = false, self = false }) {
    if (!this.awake) return; const d = dist(pos, this.ear); if (!self && d > 30) return; const { r } = this, loose = surface === 'gravel' || surface === 'dirt', force = lerp(0.62, 1.1, strength) * (run ? 1.12 : 1), gap = run ? r.range(0.028, 0.050) : lerp(0.125, 0.080, strength) * (loose ? r.range(0.74, 1.42) : r.range(0.86, 1.14)), side = (this.foot ^= 1) ? 1 : -1;
    // 내 발은 카메라를 멀리 두어도 또렷하고, 남의 발은 거리대로 작아진다
    const o = self ? { ref: 5, roll: 0.45, hrtf: false, wet: 0.02, near: 0.01 + 0.24 * this.walls } : { ref: 2, roll: 1.1, wet: 0.05, near: 0.01 + 0.22 * this.walls }, base = (surface === 'wood' ? 0.25 : run ? 0.18 : 0.19) * force * r.range(0.82, 1.08), at = pos.slice(), late = r.range(0, 0.016), tone = r.range(0.94, 1.06) * (1 + side * 0.012) * (run ? 1.05 : 1);
    const step = (kind, part, gain, delay, more = {}) => this.play(`${kind}.${part}`, { pos: at, gain: base * gain * r.range(0.82, 1.14), rate: tone * r.range(0.985, 1.015), at: delay + late, hz: lerp(3600, 8000, strength) * r.range(0.8, 1.2), ...o, ...more });
    // 흙길의 자갈은 여기저기 흩어져 있어 걸음마다 섞이는 양이 다르다. 땅이 바뀔 때도 몇 걸음에 걸쳐 넘어간다
    const kinds = [[surface, 1]]; if (loose) { const mix = (this.grit[+self] = lerp(this.grit[+self], surface === 'gravel' ? 0.8 : 0.10, 0.4)), g = saturate(mix * r.range(0.45, 1.35)); kinds[0] = ['dirt', Math.sqrt(1 - 0.94 * g)]; if (g > 0.06) kinds.push(['gravel', 0.94 * Math.sqrt(g)]); }
    // 걸음마다 뒤꿈치와 앞꿈치가 나눠 받는 무게가 다르고, 자갈은 무게가 실린 뒤에야 갈린다
    const lean = loose && !run ? r.range(-0.17, 0.41) : 0; for (const [kind, a] of kinds) { const lag = kind !== 'gravel' ? 0 : run ? 0.008 : r.range(0.009, 0.032); step(kind, 'heel', a * (run ? 1.05 : 1 - lean), lag); step(kind, 'toe', a * (run ? 1.15 : r.range(0.75, 1.15) + lean * 0.85), gap + lag * 0.6); if (r.next() < 0.07) step(kind, 'toe', a * 0.4, gap + r.range(0.09, 0.16), { rate: r.range(1.05, 1.2) }); } // 가끔 발끝이 끌린다
    const shade = TREES.reduce((m, t) => Math.max(m, 1 - Math.hypot(pos[0] - t.at[0], pos[2] - t.at[1]) / (6.5 * t.size)), 0); if ((surface === 'grass' || surface === 'dirt') && r.next() < (surface === 'grass' ? 0.35 : 0.02) + 0.9 * Math.max(0, shade)) this.play('leaf', { pos: at, gain: base * r.range(0.35, 0.8) * (0.6 + 0.6 * Math.max(0, shade)), rate: r.range(0.9, 1.12), at: r.range(0, gap), ...o }); // 나무 밑에는 낙엽이 쌓였다
    if (d < 9) { const a = (self ? 0.34 : 0.22) * force * (surface === 'wood' ? 0.6 : 1); this.play('cloth', { pos: at, gain: a * r.range(0.05, run ? 0.6 : 0.32), rate: r.range(0.88, 1.12), at: gap * 0.5 + r.range(0, run ? 0.10 : 0.17), ...o }); if (r.next() < 0.24) this.play('leather', { pos: at, gain: a * r.range(0.5, 1.1), rate: r.range(0.9, 1.1), at: gap * r.range(0.3, 1), ...o }); }
  }
  /** 몸을 돌리거나 앉고 일어설 때의 옷 스침. 걸을 때의 것은 footstep에 들어 있다. */
  cloth(strength = 0.5) { if (!this.awake) return; const { r } = this; this.play('cloth', { gain: 0.42 * strength, rate: r.range(0.85, 1.1), pan: r.range(-0.12, 0.12), wet: 0.01, near: 0.05 }); if (r.next() < 0.45) this.play('leather', { gain: 0.34 * strength, rate: r.range(0.85, 1.1), at: r.range(0.03, 0.16), wet: 0.01, near: 0.05 }); }
  /** 문이 열렸다 닫힌다. 여관 문이면 그사이 안의 소리가 새어 나온다. */
  door(pos) { if (!this.awake) return; this.play('door', { pos, gain: 0.42, rate: this.r.range(0.94, 1.05), ref: 3, wet: 0.10, near: 0.25 }); if (Math.hypot(pos[0] - INN.at[0], pos[2] - INN.at[1]) < 14) this.doorway = 1.75; }
  /** 문을 세 번 두드린다. */
  knock(pos) { if (this.awake) this.play('knock', { pos, gain: 0.5, rate: this.r.range(0.96, 1.04), ref: 2.5, wet: 0.08, near: 0.25 }); }
  /** 우물에서 물을 길어 올린다. 그만두는 함수를 돌려준다. */
  winch(pos) { const p = this.awake && this.play('winch', { pos, gain: 0.5, ref: 2.5, wet: 0.05, near: 0.12 }); return () => { if (!p) return; const now = this.ctx.currentTime; p.gain.gain.setTargetAtTime(0, now, 0.08); p.source.stop(now + 0.5); }; }
  /** 길어 올린 물을 통에 붓는다. */
  pour(pos) { if (this.awake) this.play('pour', { pos, gain: 0.46, rate: this.r.range(0.97, 1.03), ref: 2.2, wet: 0.03, near: 0.10 }); }
  /** 연장이 닿는 순간에 부른다. kind는 'hammer'(모루), 'hoe'(밭), 'broom'(비질). */
  tool(kind, pos) {
    if (!this.awake || dist(pos, this.ear) > (kind === 'hammer' ? 90 : 25)) return; const { r } = this; this.play(kind, { pos, ...TOOLS[kind], gain: TOOLS[kind].gain * r.range(0.75, 1.1), rate: r.range(0.995, 1.005) * (kind === 'hammer' ? 1 : r.range(0.94, 1.07)) });
  }
  /**
   * 그 자리에서 누가 나직이 말한다. talking이 참인 동안 이어지고, 매 프레임 불러도 되고 바뀔 때만 불러도 된다.
   * who.id가 있으면 같은 사람으로 알아보고 who.woman이면 여자 목소리다.
   */
  murmur(pos, talking, { id, woman = false } = {}) {
    let t = this.talkers.find((q) => (id !== undefined ? q.id === id : dist(q.pos, pos) < 1.6)); if (!talking) { if (t) t.until = this.clock; return; }
    if (!t) { if (this.talkers.length >= 6) return; t = { id, woman, tone: this.r.range(0.95, 1.06), next: this.clock + this.r.range(0, 0.4) }; this.talkers.push(t); } t.pos = pos.slice(); t.until = this.clock + 25;
    if (t.voice) { const p = t.voice.place; p.positionX.value = pos[0]; p.positionY.value = pos[1]; p.positionZ.value = pos[2]; }
  }

  /** 매 프레임 부른다. */
  update({ dt, time, listener, places, night = 0, wind = 0.5 }) {
    if (!this.awake) return; const { ctx } = this, now = ctx.currentTime, L = ctx.listener, [x, y, z] = listener.pos, f = listener.forward; this.ear = [x, y, z]; this.clock += dt;
    L.positionX.value = x; L.positionY.value = y; L.positionZ.value = z; L.forwardX.value = f[0]; L.forwardY.value = f[1]; L.forwardZ.value = f[2]; const h = Math.hypot(f[0], f[2]) || 1; L.upX.value = (-f[0] * f[1]) / h; L.upY.value = h; L.upZ.value = (-f[2] * f[1]) / h;
    this.master.to(this.loud(), now, this.master.value ? 0.12 : 0.9); this.beds ??= this.settle(); if (this.due.walls === undefined || this.clock > this.due.walls) { this.due.walls = this.clock + 0.3; this.walls = saturate(BUILDINGS.reduce((s, b) => { const [u, v] = toBuilding(b, x, z); return s + saturate(1 - (Math.hypot(Math.max(0, Math.abs(u) - b.w / 2), Math.max(0, Math.abs(v) - b.d / 2)) - 1.5) / 11); }, 0) / 1.8); }
    this.blow(now, time, wind); this.stir(now, dt, places, night); this.wild(now, places.lake, night); this.speak(); this.sing(now);
  }

  /** 늘 있는 소리의 자리를 잡는다. */
  settle() {
    const around = { ref: 10, roll: 0, range: 1e4, wet: 0, hrtf: false }, sides = [0, 1, 2, 3].map((k) => ({ dir: [Math.cos(k * TAU / 4 + 0.5), Math.sin(k * TAU / 4 + 0.5)], leaves: new Place(this, 'leaves', { ...around, rate: 1 - k * 0.03 }), dry: k % 2 ? null : new Place(this, 'dry', { ...around, rate: 0.96 + k * 0.03 }), body: k % 2 ? new Place(this, 'gusts', { ...around, band: 0.76, rate: 0.95 + k * 0.03 }) : null, eaves: k % 2 ? null : new Place(this, 'gusts', { ...around, band: 10, rate: 0.9 + k * 0.05 }) }));
    return {
      sides, trees: TREES.map((t, k) => ({ at: t.at, size: t.size, pine: t.kind === 'pine', place: new Place(this, k % 3 === 2 ? 'dry' : 'leaves', { ref: 4.5, roll: 1.4, range: 26, wet: 0.03, hrtf: false, rate: 0.92 + ((k * 7) % 11) * 0.016 }) })),
      shore: [-1, 1].map((s) => new Place(this, 'shore', { ref: 4, roll: 1.1, range: 70, wet: 0.06, rate: 1 + s * 0.03 })), fire: new Place(this, 'fire', { ref: 2.4, roll: 1.25, range: 38, wet: 0.05 }), crowd: new Place(this, 'crowd', { ref: 5, roll: 1.6, range: 60, wet: 0.06 }), chorus: this.wide('chorus'),
    };
  }
  /** 자리가 없는 넓은 소리(풀벌레 떼). */
  wide(name) { const g = this.ctx.createGain(), k = new Knob(g.gain, 0); g.connect(this.dry); return { to: (v, now) => { const b = this.buffers.get(name)?.[0]; if (!b) return; if (!k.source) { k.source = this.ctx.createBufferSource(); k.source.buffer = b; k.source.loop = true; k.source.connect(g); k.source.start(); } k.to(v, now, 0.6); } }; }

  /** 바람. 센 바람이 마을을 가로질러 지나가는 것이 귀에 따라온다. */
  blow(now, time, wind) {
    const [x, y, z] = this.ear, B = this.beds; const power = (px, pz) => wind * gustAt(px, pz, time);
    for (const s of B.sides) { const w = power(x + s.dir[0] * 16, z + s.dir[1] * 16), pos = [x + s.dir[0] * 10, y + 2, z + s.dir[1] * 10]; s.leaves.set(pos, 0.012 + 0.17 * w ** 1.4, now, 1700 + 8500 * w); s.dry?.set(pos, 0.004 + 0.32 * w ** 1.6, now, 3000 + 9000 * w); s.body?.set(pos, 0.010 + 0.24 * w ** 1.4, now, 145 + 285 * w); s.eaves?.set(pos, (0.05 + 0.5 * this.walls + 0.67 * smoothstep(0.53, 1, wind)) * w ** 2, now, (255 + 210 * w) * (1 + 0.15 * noise2(time * 0.7, s.dir[0] * 9, 5))); }
    for (const t of B.trees) { const d = Math.hypot(t.at[0] - x, t.at[1] - z); t.place.set([t.at[0], y + 3.5 * t.size, t.at[1]], d > 30 ? 0 : (0.03 + (t.place.name === 'dry' ? 0.55 : 0.48) * power(t.at[0], t.at[1]) ** 1.45) * t.size, now, 4000 + 9000 * wind); }
    this.gust = power(x, z); if (this.r.next() < this.gust ** 1.5 * 0.007) { const a = this.r.range(0, TAU), d = this.r.range(2, 8); this.play('skitter', { pos: [x + Math.cos(a) * d, y - 1.6, z + Math.sin(a) * d], gain: this.r.range(0.14, 0.42), rate: this.r.range(0.85, 1.15), wet: 0.02, near: 0.08 }); }
  }

  /** 여관, 대장간, 호수. */
  stir(now, dt, { inn, smithy, lake }, night) {
    const B = this.beds, { r, clock } = this, [x, , z] = this.ear, d = dist(inn, this.ear); this.doorway = Math.max(0, this.doorway - dt); const ajar = smoothstep(0, 0.35, this.doorway) * smoothstep(1.75, 1.3, this.doorway), wall = lerp(850 + 2300 * smoothstep(26, 3, d), 6000, ajar), busy = 0.75 + 0.25 * night;
    B.crowd.set(inn, 0.19 * busy * (1 + 1.3 * ajar), now, wall); B.fire.set(smithy, 0.55, now);
    const lx = clamp(x, lake[0] - 90, lake[0] + 90), lz = clamp(z, lake[2], lake[2] + 14); B.shore.forEach((s, k) => s.set([lx + (k ? 7 : -7), lake[1], lz + (k ? 1 : 2.5)], 0.42, now));
    const inside = (name, gain, more) => this.play(name, { pos: inn, gain: gain * (1 + 1.1 * ajar), rate: r.range(0.94, 1.06), ref: 5, roll: 1.6, wet: 0.06, hz: wall * 1.5, ...more });
    if (d < 45) { if (this.soon('clink', 2.5, 9)) inside('clink', r.range(0.10, 0.26)); if (this.soon('laugh', 14, 40)) inside('laugh', r.range(0.18, 0.4)); }
    if (d < 32 && !this.tune && !this.piece && this.soon('tune', 12, 45)) { const p = inside('tune', 0.30, { rate: 1, roll: 2, hz: wall * 2.4 }); if (p) this.tune = { ends: p.ends, tail: p.tail }; } if (this.tune) { if (this.tune.tail.frequency) this.tune.tail.frequency.setTargetAtTime(Math.min(wall * 2.4, 14000), now, 0.12); if (now > this.tune.ends) this.tune = null; }
    this.nearInn = d;
  }
  /** 정한 틈마다 한 번씩 참이다. 처음은 틈의 일부만 기다린다. */
  soon(name, a, b, first = 0.5) { const due = this.due[name]; if (due === undefined) { this.due[name] = this.clock + this.r.range(a, b) * first; return false; } if (this.clock < due) return false; this.due[name] = this.clock + this.r.range(a, b); return true; }

  /** 새와 풀벌레와 먼 마을. 저녁이 깊을수록 새가 잠들고 풀벌레와 올빼미가 깬다. */
  wild(now, lake, night) {
    const { r } = this, [x, y, z] = this.ear, far = (a, b, up) => { const t = r.range(0, TAU), d = r.range(a, b); return [x + Math.cos(t) * d, y + up, z + Math.sin(t) * d]; }, quiet = 1 - 0.5 * this.gust;
    this.beds.chorus.to(0.084 * smoothstep(0.05, 0.9, night) * quiet * (0.86 + 0.14 * noise2(this.clock * 0.32, 4, 25)), now);
    // 풀밭의 귀뚜라미. 자리가 정해져 있고 사람이 바싹 다가가면 울음을 멈춘다
    if (this.due.field === undefined || this.clock > this.due.field) { this.due.field = this.clock + 0.5; const C = 10, seen = new Set(); for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const u = Math.floor(x / C) + i, v = Math.floor(z / C) + j, key = `${u},${v}`, q = new Random((u + 500) * 1009 + v + 500); if (q.next() > 0.36 || v * C > lake[2] - 8) continue; seen.add(key); if (!this.crickets.has(key)) { const place = new Place(this, 'cricket', { ref: 1.6, roll: 1, range: 24, wet: 0.05, rate: q.range(0.95, 1.05), variant: q.int(0, SOUNDS.cricket.length - 1) }); this.crickets.set(key, { at: [(u + q.next()) * C, (v + q.next()) * C], wakes: q.range(0.12, 0.75), place }); } } for (const [key, c] of this.crickets) if (!seen.has(key)) { if (c.place.source) c.place.stop(); this.crickets.delete(key); } }
    for (const c of this.crickets.values()) { const d = Math.hypot(c.at[0] - x, c.at[1] - z), shy = smoothstep(2.6, 4.2, d); c.place.set([c.at[0], y - 1.5, c.at[1]], 0.11 * smoothstep(c.wakes, c.wakes + 0.12, night) * shy * quiet, now); }
    const S = this.singer; if (S) { if (this.clock > S.next) { this.play('robin', { pos: S.pos, gain: 0.55 * S.loud, rate: S.tone * r.range(0.98, 1.02), ref: 5, wet: 0.16 }); S.next = this.clock + r.range(3.6, 7.5); if (--S.left <= 0) this.singer = null; } } else if (night < 0.6 && this.soon('robin', 9, 30, 0.3)) this.singer = { pos: far(16, 48, 6), left: r.int(3, 7), next: this.clock, tone: r.range(0.94, 1.06), loud: r.range(0.6, 1) * (1 - night) };
    if (night > 0.05 && night < 0.55 && this.soon('blackbird', 35, 100)) this.play('blackbird', { pos: far(20, 50, 2), gain: 0.4, ref: 5, wet: 0.2, rate: r.range(0.95, 1.05) });
    if (night < 0.65 && this.soon('crow', 22, 70, 0.4)) { const pos = far(45, 110, 20), n = r.int(1, 2); for (let k = 0; k < n; k++) this.play('crow', { pos: k ? far(55, 120, 20) : pos, gain: r.range(0.24, 0.40), rate: r.range(0.92, 1.06), at: k * r.range(2, 4), ref: 12, wet: 0.15 }); }
    if (night > 0.45 && this.soon('owl', 28, 85)) this.play('owl', { pos: far(50, 130, 9), gain: 0.8, rate: r.range(0.97, 1.03), ref: 12, wet: 0.35 });
    if (this.soon('dog', 80, 220)) { const pos = [x < 0 ? 150 : -140, y, z + r.range(-60, 60)]; let at = 0; for (let k = r.int(1, 3); k > 0; k--) { this.play('dog', { pos, gain: r.range(0.7, 1), at, ref: 14, wet: 0.34, rate: 0.97 }); at += r.range(1.8, 3.6); } }
    if (this.soon('bell', 260, 520, 0.35)) { const n = r.int(3, 6); for (let k = 0; k < n; k++) this.play('bell', { pos: [280, 40, -190], gain: r.range(0.85, 1), at: k * 3.3 + r.range(-0.05, 0.05), ref: 22, wet: 0.34 }); }
  }

  /** 말하는 사람마다 한 마디씩 잇는다. */
  speak() {
    for (const t of this.talkers) { if (this.clock < t.next || this.clock >= t.until || dist(t.pos, this.ear) > 22) continue; t.voice = this.play(t.woman ? 'woman' : 'man', { pos: t.pos, gain: 0.295 * this.r.range(0.8, 1.1), rate: t.tone * this.r.range(0.985, 1.015), ref: 1.6, roll: 1.2, wet: 0.03, near: 0.08 + 0.12 * this.walls, hz: 3000 }); t.next = this.clock + (t.voice?.source.buffer.duration ?? 0) + this.r.range(0.25, 1.6); }
    this.talkers = this.talkers.filter((t) => this.clock < Math.max(t.until, t.next));
  }

  /** 아주 가끔 흐르는 음악. 여관의 가락과 겹치지 않게 비켜 준다. */
  sing(now) {
    if (!this.piece && !this.tune && this.nearInn > 26 && this.buffers.get('string')?.length === NOTES.length && this.soon('music', 120, 260, 0.2)) { const p = compose(++this.pieces); this.piece = { from: now + 0.3, notes: p.notes, ends: now + p.seconds + 1, i: 0 }; }
    const P = this.piece; if (!P) return; const late = P.i < P.notes.length ? now - P.from - P.notes[P.i].at : 0; if (late > 0) { P.from += late; P.ends += late; } // 멈췄다 오면 끊긴 데부터 잇는다
    this.songLevel.to(smoothstep(12, 26, this.nearInn), now, 1.2); if (now > P.ends) { this.piece = null; return; }
    for (; P.i < P.notes.length && P.from + P.notes[P.i].at < now + 0.4; P.i++) { const n = P.notes[P.i]; this.play('string', { buffer: this.buffers.get('string')[NOTES.indexOf(n.note)], gain: 0.42 * n.loud, at: P.from + n.at - now, pan: n.pan, rate: this.r.range(0.9992, 1.0008), hz: 2200 + 7000 * n.loud ** 1.5, wet: 0, to: this.song }); }
  }
}
