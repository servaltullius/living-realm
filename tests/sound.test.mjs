// 소리가 제때 나는지 본다. 소리를 만들지 않고, 언제 무엇을 틀었는지만 적는 가짜 오디오를 쓴다.
//   node --test tests/sound.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sound } from '../src/audio/sound.js';
import { NOTES } from '../src/audio/music.js';

const PLACES = { inn: [-9, 1.6, 30], smithy: [6, 1.6, 9], lake: [0, -1.6, 100] };
/** 소리가 모두 준비된 Sound. played에 [종류, 시작하는 때]가 쌓이고, tick(초)이 게임과 오디오의 시계를 함께 돌린다. */
function ready(state) {
  const param = () => ({ value: 0, setTargetAtTime(v) { this.value = v; }, cancelScheduledValues() {}, setValueAtTime(v) { this.value = v; } }), played = [];
  const node = (o = {}) => new Proxy({ gain: param(), frequency: param(), Q: param(), pan: param(), playbackRate: param(), positionX: param(), positionY: param(), positionZ: param(), connect() {}, disconnect() {}, stop() {}, ...o }, {});
  const ctx = { state, currentTime: 0, destination: node(), listener: Object.fromEntries(['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'].map((k) => [k, param()])), createGain: node, createBiquadFilter: node, createPanner: node, createStereoPanner: node, createBufferSource: () => { const n = node({ loop: false, start(t) { if (!n.loop) played.push([n.buffer.name, Math.max(t, ctx.currentTime)]); } }); return n; } };
  const s = new Sound(), gain = () => ctx.createGain(), knob = () => ({ value: 0, to(v) { this.value = v; } }); Object.assign(s, { ctx, offline: false, ready: true, out: gain(), dry: gain(), valley: gain(), yard: gain(), song: gain(), master: knob(), songLevel: knob() });
  for (const [name, n] of [['string', NOTES.length], ['dirt.heel', 3], ['dirt.toe', 3], ['cloth', 3], ['leather', 3], ['man', 3], ['woman', 3], ['door', 2]]) s.buffers.set(name, Array.from({ length: n }, () => ({ name, duration: 1 })));
  const tick = (seconds, each = () => {}, dt = 1 / 60) => { for (let t = 0; t < seconds; t += dt) { if (ctx.state === 'running') ctx.currentTime += dt; each(t); s.update({ dt, time: t, listener: { pos: [2, 1.7, -50], forward: [0, 0, 1] }, places: PLACES }); } }; return { s, ctx, played, tick };
}
/** 0.1초 안에 함께 시작한 소리가 가장 많을 때의 수. */
const crowd = (played) => Math.max(0, ...played.map(([, t]) => played.filter(([, u]) => u >= t && u < t + 0.1).length));

test('브라우저가 소리를 막은 동안의 소리는 쌓이지 않는다', () => {
  const { s, ctx, played, tick } = ready('suspended'), walk = (t) => { if (Math.floor(t / 0.55) !== Math.floor((t - 1 / 60) / 0.55)) s.footstep({ pos: [2, 0, -48], self: true }); s.murmur([3, 1.5, -49], true, { id: 'smith' }); };
  tick(60, walk); assert.equal(played.length, 0); ctx.state = 'running'; tick(10, walk); assert.ok(played.length > 30, `풀린 뒤 ${played.length}개만 났다`); assert.ok(crowd(played) < 14, `한꺼번에 ${crowd(played)}개가 났다`);
});

test('음악이 흐를 때 멈췄다 이어도 음이 몰리지 않고 끝까지 나온다', () => {
  const songs = [0, 5, 20, 60].map((rest) => { const { s, ctx, played, tick } = ready('running'); s.nearInn = 80; s.due.music = 0; tick(10); ctx.currentTime += rest; tick(45); const notes = played.filter(([n]) => n === 'string'); return { rest, notes: notes.length, crowd: crowd(notes) }; });
  for (const { rest, notes, crowd } of songs) { assert.equal(notes, songs[0].notes, `${rest}초 멈춘 뒤 음의 수`); assert.ok(notes > 30); assert.ok(crowd <= songs[0].crowd, `${rest}초 멈춘 뒤 음 ${crowd}개가 한꺼번에 났다`); }
});

test('멈춘 동안 소리 막대를 움직이면 바로 바뀐다', () => {
  const { s, tick } = ready('running'); tick(1); s.pause(true); const before = s.master.value; s.setVolume(0); assert.equal(s.master.value, 0); s.setVolume(0.8); assert.equal(s.master.value, before);
});
