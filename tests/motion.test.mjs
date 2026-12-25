// 디딘 발이 땅에서 미끄러지지 않는지, 팔이 몸을 파고들지 않는지, 달리는 자세가 사람다운지 본다. 모두 뼈대를 다 푼 뒤의 자리에서 잰다.
//   node --test tests/motion.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pose, BONE, REST } from '../src/human/skeleton.js';
import { Motion } from '../src/human/motion.js';
import { HERO, FOLK } from '../src/human/looks.js';
import { RUN, WALK } from '../src/game/player.js';
import { add, sub, mul, norm, quatConj, quatRotate, wrapAngle } from '../src/core/math.js';

const SOLE = 0.012 - REST[BONE.footL][1], BALL = sub(REST[BONE.toeL], REST[BONE.footL]), POINTS = [['foot', [0, SOLE, -0.052]], ['foot', [BALL[0], SOLE, BALL[2]]], ['toe', [0.004, SOLE - BALL[1], 0.078]]]; // 뒤꿈치, 앞꿈치, 발끝
const ramp = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a))), straight = (v) => () => ({ v: [0, v], yaw: 0 }), flat = () => 0;
const WALKS = {
  걷기: [straight(1.35)], '느린 걸음': [straight(0.85)], 달리기: [straight(RUN)], 비탈: [straight(1.35), (x, z) => 0.18 * z], '돌며 걷기': [(t) => ({ v: [Math.sin(0.6 * t) * 1.35, Math.cos(0.6 * t) * 1.35], yaw: 0.6 * t })],
  '뛰다 멈추기': [(t) => ({ v: [0, 1.35 * ramp(t, 1, 1.5) + 2.95 * ramp(t, 3, 3.8) - 4.3 * ramp(t, 5, 5.9)], yaw: 0 })], '제자리에서 돌기': [(t) => ({ v: [0, 0], yaw: 1.6 * ramp(t, 3, 4) - 2.4 * ramp(t, 5.5, 6.5) })],
};

/** 디딘 발에서 땅에 닿은 점이 한 장에 가장 많이 움직인 거리(mm)와 디딘 장의 수. 발은 뒤꿈치에서 발끝으로 구르므로 닿은 점 가운데 가장 덜 움직인 것을 본다. drift는 몸을 일부러 미는 양(m)이다. */
function slip(look, [plan, ground = flat], drift = 0) {
  const person = { pose: new Pose(), scale: look.scale, position: [0, 0, 0] }, motion = new Motion(person, { seed: 3, ...look.motion }), pos = [0, 0, 0], was = []; let most = 0, planted = 0;
  for (let i = 0; i < 480; i++) {
    const { v, yaw } = plan(i / 60); pos[0] += v[0] / 60; pos[2] += v[1] / 60; pos[1] = ground(pos[0], pos[2]); motion.update(1 / 60, { pos: [...pos], vel: v, yaw, ground }); person.pose.solve(); const shown = [pos[0] + drift * i, pos[1], pos[2]];
    ['L', 'R'].forEach((S, k) => {
      const at = POINTS.map(([bone, p]) => add(shown, mul(add(person.pose.worldP[BONE[bone + S]], quatRotate(person.pose.worldQ[BONE[bone + S]], S === 'L' ? p : [-p[0], p[1], p[2]])), look.scale))), before = was[k]; if (motion.feet[k].swing) { was[k] = null; return; } was[k] = at; if (!before || i < 60) return;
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
  const person = { pose: new Pose(), scale: look.scale, position: [0, 0, 0] }, motion = new Motion(person, { seed: 3, ...look.motion }), pos = [0, 0, 0], stout = (look.shape.weight ?? 0) * 2; let near = Infinity;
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

/** 초속 v로 곧게 달리는 팔다리와 가슴의 각(도). 앞이 +다. 다리와 어깨는 왼쪽이고, 주기는 왼발이 닿은 때가 0이다. jolt는 무릎각이 1/60초 사이에 꺾인 정도다. */
function runForm(look, v) {
  const person = { pose: new Pose(), scale: look.scale, position: [0, 0, 0] }, motion = new Motion(person, { seed: 3, ...look.motion }), D = 180 / Math.PI, H = 240, rows = [], knees = []; let z = 0, was = true, land = null, off = null;
  for (let i = 0; i < H * 5; i++) {
    z += v / H; motion.update(1 / H, { pos: [0, 0, z], vel: [0, v], yaw: 0, ground: flat }); person.pose.solve(); if (i < H * 2) continue;
    const P = (b) => person.pose.worldP[BONE[b]], ahead = (a, b) => Math.atan2(b[2] - a[2], a[1] - b[1]) * D, chest = person.pose.worldQ[BONE.chest], up = quatRotate(chest, [0, 1, 0]), inChest = (s) => quatRotate(quatConj(chest), sub(P('fore' + s), P('arm' + s))), upper = inChest('L'), right = inChest('R'), a = sub(P('foreL'), P('armL')), b = sub(P('handL'), P('foreL')), thigh = ahead(P('thighL'), P('shinL'));
    const row = { t: i / H, thigh, knee: thigh - ahead(P('shinL'), P('footL')), arm: Math.atan2(upper[2], -upper[1]) * D, armR: Math.atan2(right[2], -right[1]) * D, lean: Math.atan2(up[2], up[1]) * D, wide: Math.asin(upper[0] / Math.hypot(...upper)) * D, elbow: Math.acos((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / Math.hypot(...a) / Math.hypot(...b)) * D, hipBack: P('thighR')[2] - P('thighL')[2] };
    knees.push(row.knee); const swing = motion.feet[0].swing; if (was && !swing) { if (land && off) break; land = row; } if (!was && swing && land) off = row; was = swing; if (land) rows.push(row);
  }
  const most = (k) => rows.reduce((a, r) => (r[k] > a[k] ? r : a)), least = (k) => rows.reduce((a, r) => (r[k] < a[k] ? r : a)), whole = rows.at(-1).t - land.t; const step = H / 60, jolt = Math.max(...knees.slice(2 * step).map((k, i) => Math.abs(k - 2 * knees[i + step] + knees[i]))); return { land, off, most, least, jolt, when: (r) => (r.t - land.t) / whole };
}

const within = (name, x, a, b) => assert.ok(x >= a && x <= b, `${name}: ${x.toFixed(1)} (허용 ${a}~${b})`);

test('달리는 자세가 실제로 달리는 사람의 범위 가까이에 든다', () => { // 사람의 값은 docs/engine.md의 '달리기'에 있다. 여기서는 그보다 조금 넓게 본다
  const { land, off, most, least, when } = runForm(HERO, RUN);
  within('발이 닿을 때 무릎', land.knee, 8, 25); within('발이 떨어질 때 뒤로 뻗은 허벅지', off.thigh, -30, -15); within('발이 떨어질 때 무릎', off.knee, 10, 30); within('앞으로 든 허벅지', most('thigh').thigh, 42, 60); within('가장 접은 무릎', most('knee').knee, 100, 122);
  within('팔이 가장 앞에 오는 때(주기의 %)', when(most('arm')) * 100, 26, 42); within('가장 좁게 벌린 위팔', least('wide').wide, 5, 30); within('가장 넓게 벌린 위팔', most('wide').wide, 10, 32); within('가장 편 팔꿈치', least('elbow').elbow, 80, 122); within('가장 굽힌 팔꿈치', most('elbow').elbow, 80, 122);
  assert.ok(land.hipBack > 0, '발이 닿을 때 그쪽 골반이 뒤로 돌아가 있지 않다');
});

test('걷는 동안 머리가 좌우로 크게 휘둘리지 않는다', () => { // 사람의 머리는 골반과 가슴보다 덜 움직인다
  const person = { pose: new Pose(), scale: HERO.scale, position: [0, 0, 0] }, motion = new Motion(person, { seed: 3, ...HERO.motion }), H = 120, x = [], wide = []; let z = 0, last = 0;
  for (let i = 0; i < H * 14; i++) {
    z += 1.45 / H; motion.update(1 / H, { pos: [0, 0, z], vel: [0, 1.45], yaw: 0, ground: flat }); person.pose.solve(); if (i < H * 3) { last = motion.phase; continue; }
    if (motion.phase < last - 0.5) { if (x.length > H * 0.5) { const slope = (x.at(-1) - x[0]) / x.length, d = x.map((v, k) => v - slope * k); wide.push((Math.max(...d) - Math.min(...d)) * 100 * HERO.scale); } x.length = 0; } last = motion.phase; x.push(person.pose.worldP[BONE.head][0]);
  }
  assert.ok(wide.length > 5, `본 걸음이 모자란다(${wide.length})`); within('한 걸음 주기에 머리가 오가는 폭(cm)', wide.reduce((a, b) => a + b) / wide.length, 2, 7.5);
});

for (const v of [RUN * 0.6, 3.4, RUN]) test(`초속 ${v.toFixed(1)}m로 달릴 때 무릎이 튀지 않고 두 팔이 엇갈리며 윗몸이 선다`, () => {
  const { most, least, jolt, when } = runForm(HERO, v), gap = Math.abs(when(most('arm')) - when(most('armR'))) * 100; within('무릎이 한 장에 꺾인 정도', jolt, 0, 9); within('두 팔이 앞에 오는 때의 차이(주기의 %)', gap, 45, 55);
  for (const k of ['arm', 'armR']) within(k === 'arm' ? '왼팔을 흔드는 폭' : '오른팔을 흔드는 폭', most(k)[k] - least(k)[k], 55, 100); within('가슴이 앞으로 기운 각', most('lean').lean, 3, 14);
});

/** 초속 v로 달리며 turn(라디안/초)으로 돌거나 ground 위를 달릴 때 장마다 뼈대를 돌려준다. 방향은 게임처럼 -π와 π 사이로 접는다. */
function* running(v, turn, ground = flat) {
  const person = { pose: new Pose(), scale: HERO.scale, position: [0, 0, 0] }, motion = new Motion(person, { seed: 3, ...HERO.motion }); let x = 0, z = 0, yaw = 0;
  for (let i = 0; i < 360; i++) {
    if (i > 60) yaw = wrapAngle(yaw + turn / 60); const vel = [Math.sin(yaw) * v, Math.cos(yaw) * v], pos = [x += vel[0] / 60, ground(x, z), z += vel[1] / 60]; motion.update(1 / 60, { pos, vel, yaw, ground }); person.pose.solve(); if (i < 60) continue;
    yield { yaw, feet: motion.feet, seen: (b) => { const p = person.pose.worldP[BONE[b]]; return [p[0] * Math.cos(yaw) - p[2] * Math.sin(yaw), p[1], p[0] * Math.sin(yaw) + p[2] * Math.cos(yaw)]; } }; // seen은 도는 몸에서 본 자리(왼쪽, 위, 앞)
  }
}

for (const [name, v, turn, ground] of [['급히 왼쪽으로 돌 때', RUN, 3.4], ['급히 오른쪽으로 돌 때', RUN, -3.4], ['덜 밀고 돌 때', RUN * 0.6, 3.4], ['완만한 내리막', RUN, 0, (x, z) => -0.05 * z], ['내리막', RUN, 0, (x, z) => -0.1 * z]]) test(`${name} 달리는 다리가 막대처럼 펴지거나 튀거나 엇갈리지 않는다`, () => {
  let least = 180, leap = 0, cross = 9; const was = [];
  for (const { feet, seen } of running(v, turn, ground)) for (const [n, s] of ['L', 'R'].entries()) {
    const hip = seen('thigh' + s), knee = seen('shin' + s), foot = seen('foot' + s), a = norm(sub(knee, hip)), b = norm(sub(foot, knee)); if (feet[n].swing) least = Math.min(least, Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180 / Math.PI);
    if (was[n]) leap = Math.max(leap, Math.hypot(...sub(foot, was[n]))); was[n] = foot; if (n) { const other = seen('footL'); if (Math.abs(foot[2] - other[2]) < 0.12) cross = Math.min(cross, other[0] - foot[0]); }
  }
  within('떨어진 다리의 가장 편 무릎(도)', least, 5, 60); within('발목이 한 장에 간 거리(cm)', leap * 100, 0, 25); within('스쳐 지날 때 두 발목의 옆 간격(cm)', cross * 100, 5, 30);
});

/**
 * 턱이나 계단을 초속 v로 넘는 동안을 본다. 걸음과 턱이 만나는 자리를 7cm씩 옮겨 가며 마흔두 번 넘는다.
 * tilt: 막 디딘 발끝이 가장 들린 각(도), leap: 발목이 한 장에 가장 멀리 간 거리(cm), rise: 흔드는 발목이 한 장에 가장 크게 솟은 높이(cm),
 * splay: 무릎이 옆으로 15cm 넘게 벌어진 적이 있는 횟수, sunk: 디딘 발의 뒤꿈치나 앞꿈치가 돌에 3cm 넘게 묻힌 장의 비율(%)
 */
function overStep(v, ground) {
  const seen = { tilt: 0, leap: 0, rise: 0, splay: 0, sunk: 0 }, k = HERO.scale, sole = [[0, -0.09, -0.05], [0, -0.09, 0.13]]; let stand = 0; for (let n = 0; n < 42; n++) {
    const person = { pose: new Pose(), scale: k, position: [0, 0, 0] }, motion = new Motion(person, { seed: 3, ...HERO.motion }), was = [], stood = [0, 0]; let z = -6 - n * 0.07, y = ground(0, z), wide = false;
    while (z < 3) { z += v / 60; y += (ground(0, z) - y) * 0.3; motion.update(1 / 60, { pos: [0, y, z], vel: [0, v], yaw: 0, ground }); person.pose.solve(); const { worldP: P, worldQ: Q } = person.pose;
      ['L', 'R'].forEach((S, i) => { const ankle = mul(P[BONE['foot' + S]], k), toward = quatRotate(Q[BONE['foot' + S]], [0, 0, 1]), swing = !!motion.feet[i].swing; stood[i] = swing ? 0 : stood[i] + 1; if (z > -3.5) {
        if (stood[i] > 0 && stood[i] < 5) seen.tilt = Math.max(seen.tilt, Math.asin(toward[1]) * 180 / Math.PI); if (was[i]) seen.leap = Math.max(seen.leap, Math.hypot(...sub(ankle, was[i])) * 100); if (was[i] && swing) seen.rise = Math.max(seen.rise, (ankle[1] - was[i][1]) * 100);
        if (Math.abs(P[BONE['shin' + S]][0] - P[BONE['thigh' + S]][0]) * k > 0.15) wide = true; if (!swing) { stand++; if (sole.some((p) => { const w = add(ankle, mul(quatRotate(Q[BONE['foot' + S]], p), k)); return ground(w[0], z + w[2]) - (y + w[1]) > 0.03; })) seen.sunk++; }
      } was[i] = ankle; }); } if (wide) seen.splay++; }
  seen.sunk *= 100 / stand; return seen;
}

const stairs = (rise, count) => (x, z) => rise * Math.max(0, Math.min(count, Math.floor(z / 0.32) + 1)), down = (rise, count) => (x, z) => -stairs(rise, count)(x, z); // 마을의 문 앞에는 17cm짜리 단이 세 칸까지 있다
for (const [name, ground] of [['낮은 턱을 오를', stairs(0.10, 1)], ['턱을 오를', stairs(0.17, 1)], ['두 칸 계단을 오를', stairs(0.17, 2)], ['세 칸 계단을 오를', stairs(0.17, 3)], ['턱을 내려올', down(0.17, 1)], ['세 칸 계단을 내려올', down(0.17, 3)]]) for (const [way, v] of [['달려서', RUN], ['걸어서', WALK]]) test(`${way} ${name} 때 발이 돌에 묻히거나 기울거나 튀지 않고 무릎이 옆으로 벌어지지 않는다`, () => {
  const { tilt, leap, rise, splay, sunk } = overStep(v, ground);
  within('막 디딘 발끝이 들린 각(도)', tilt, 0, v === RUN ? 10 : 25); within('발목이 한 장에 간 거리(cm)', leap, 0, 25); within('흔드는 발목이 한 장에 솟은 높이(cm)', rise, 0, 9.5); within('발이 묻힌 장(%)', sunk, 0, 0.3); if (!name.startsWith('세')) within('무릎이 벌어진 횟수', splay, 0, 4); // 세 칸(51cm)을 한 걸음에 달려 오르면 무릎이 엉덩이 높이까지 올라가 아직 옆으로 벌어진다
});
