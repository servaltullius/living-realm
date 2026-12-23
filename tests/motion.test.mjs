// 디딘 발이 땅에서 미끄러지지 않는지 본다. 뼈대를 다 푼 뒤에 땅에 닿은 점의 자리를 잰다.
//   node --test tests/motion.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pose, BONE, REST } from '../src/human/skeleton.js';
import { Motion } from '../src/human/motion.js';
import { HERO, FOLK } from '../src/human/looks.js';
import { add, sub, quatConj, quatRotate } from '../src/core/math.js';

const SOLE = 0.012 - REST[BONE.footL][1], BALL = sub(REST[BONE.toeL], REST[BONE.footL]), POINTS = [['foot', [0, SOLE, -0.052]], ['foot', [BALL[0], SOLE, BALL[2]]], ['toe', [0.004, SOLE - BALL[1], 0.078]]]; // 뒤꿈치, 앞꿈치, 발끝
const ramp = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a))), straight = (v) => () => ({ v: [0, v], yaw: 0 }), flat = () => 0;
const WALKS = {
  걷기: [straight(1.35)], '느린 걸음': [straight(0.85)], 달리기: [straight(4.2)], 비탈: [straight(1.35), (x, z) => 0.18 * z], '돌며 걷기': [(t) => ({ v: [Math.sin(0.6 * t) * 1.35, Math.cos(0.6 * t) * 1.35], yaw: 0.6 * t })],
  '뛰다 멈추기': [(t) => ({ v: [0, 1.35 * ramp(t, 1, 1.5) + 2.5 * ramp(t, 3, 3.8) - 3.85 * ramp(t, 5, 5.9)], yaw: 0 })], '제자리에서 돌기': [(t) => ({ v: [0, 0], yaw: 1.6 * ramp(t, 3, 4) - 2.4 * ramp(t, 5.5, 6.5) })],
};

/** 디딘 발에서 땅에 닿은 점이 한 장에 가장 많이 움직인 거리(mm)와 디딘 장의 수. 발은 뒤꿈치에서 발끝으로 구르므로 닿은 점 가운데 가장 덜 움직인 것을 본다. drift는 몸을 일부러 미는 양(m)이다. */
function slip(look, [plan, ground = flat], drift = 0) {
  const person = { pose: new Pose(), scale: 1, position: [0, 0, 0] }, motion = new Motion(person, { seed: 3, ...look.motion }), pos = [0, 0, 0], was = []; let most = 0, planted = 0;
  for (let i = 0; i < 480; i++) {
    const { v, yaw } = plan(i / 60); pos[0] += v[0] / 60; pos[2] += v[1] / 60; pos[1] = ground(pos[0], pos[2]); motion.update(1 / 60, { pos: [...pos], vel: v, yaw, ground }); person.pose.solve(); const shown = [pos[0] + drift * i, pos[1], pos[2]];
    ['L', 'R'].forEach((S, k) => {
      const at = POINTS.map(([bone, p]) => add(add(person.pose.worldP[BONE[bone + S]], shown), quatRotate(person.pose.worldQ[BONE[bone + S]], S === 'L' ? p : [-p[0], p[1], p[2]]))), before = was[k]; if (motion.feet[k].swing) { was[k] = null; return; } was[k] = at; if (!before || i < 60) return;
      const moved = at.map((p, n) => (p[1] - ground(p[0], p[2]) < 0.022 ? Math.hypot(p[0] - before[n][0], p[2] - before[n][2]) * 1000 : Infinity)); planted++; most = Math.max(most, Math.min(...moved));
    });
  }
  return { most, planted };
}

test('걷고 뛰고 돌고 멈춰도 디딘 발이 미끄러지지 않는다', () => {
  for (const [who, look] of [['주인공', HERO], ...Object.entries(FOLK)]) for (const [name, walk] of Object.entries(WALKS)) { const { most, planted } = slip(look, walk); assert.ok(planted > 60, `${who} ${name}: 디딘 장이 ${planted}개뿐이다`); assert.ok(most < 0.5, `${who} ${name}: 닿은 점이 한 장에 ${most.toFixed(2)}mm 미끄러진다`); }
});

/** 흔드는 아래팔의 겉이 골반 둘레에서 떨어진 가장 가까운 거리(cm). 음수면 파고든 것이다. 골반은 옆으로 17.6cm, 앞뒤로 13.5cm인 타원으로 보고 살집만큼 키운다. */
function besideHips(look, [plan, ground = flat]) {
  const person = { pose: new Pose(), scale: 1, position: [0, 0, 0] }, motion = new Motion(person, { seed: 3, ...look.motion }), pos = [0, 0, 0], stout = (look.shape.weight ?? 0) * 2; let near = Infinity;
  for (let i = 0; i < 480; i++) {
    const { v, yaw } = plan(i / 60); pos[0] += v[0] / 60; pos[2] += v[1] / 60; pos[1] = ground(pos[0], pos[2]); motion.update(1 / 60, { pos: [...pos], vel: v, yaw, ground }); person.pose.solve(); const { worldP, worldQ } = person.pose, back = quatConj(worldQ[BONE.hips]), inHips = (b) => add(quatRotate(back, sub(worldP[BONE[b]], worldP[BONE.hips])), REST[BONE.hips]).map((q) => q * 100);
    for (const S of ['L', 'R']) { const E = inHips(`fore${S}`), W = inHips(`hand${S}`); for (let u = 0; u <= 1.3; u += 0.1) { const p = E.map((a, k) => a + (W[k] - a) * u); if (p[1] < 100 && p[1] > 82) near = Math.min(near, (Math.hypot(p[0] / (17.6 + stout), (p[2] + 0.8) / (13.5 + stout)) - 1) * (17.6 + stout) - 5 + 1.4 * Math.min(u, 1)); } }
  }
  return near;
}

test('흔드는 팔이 골반을 파고들지 않는다', () => {
  for (const [who, look] of [['주인공', HERO], ...Object.entries(FOLK)]) for (const name of ['걷기', '느린 걸음', '달리기', '돌며 걷기', '뛰다 멈추기']) { const near = besideHips(look, WALKS[name]); assert.ok(near > -1, `${who} ${name}: 팔이 골반을 ${(-near).toFixed(1)}cm 파고든다`); }
});

test('일부러 밀면 미끄러진 만큼 잡아낸다', () => { const { most } = slip(HERO, WALKS.걷기, 0.001); assert.ok(Math.abs(most - 1) < 0.05, `1mm를 밀었는데 ${most.toFixed(2)}mm로 쟀다`); });
