// 걷기, 달리기, 서기를 계산해 관절 자리를 JSON으로 뽑는다. tests/motion_npz.py가 npz로 바꾼다.
//   node tests/motion_export.mjs 결과폴더 [사람 이름]   사람 이름은 looks.js의 HERO 따위
import { writeFileSync, mkdirSync } from 'node:fs';
import { Pose, BONE, HAND_AXES } from '../src/human/skeleton.js';
import { Motion } from '../src/human/motion.js';
import * as LOOKS from '../src/human/looks.js';
const STYLE = LOOKS[process.argv[3]]?.motion ?? {};
import { quatRotate, add } from '../src/core/math.js';

const out = process.argv[2]; mkdirSync(out, { recursive: true });
const FPS = 60;
const JOINTS = { neck: 'neck', head: 'head', thighL: 'thighL', kneeL: 'shinL', ankleL: 'footL', toeL: 'toeL', shoulderL: 'armL', elbowL: 'foreL', wristL: 'handL', thighR: 'thighR', kneeR: 'shinR', ankleR: 'footR', toeR: 'toeR', shoulderR: 'armR', elbowR: 'foreR', wristR: 'handR' };

/** plan(t) → { v: [x, z], yaw } */
export function record(name, seconds, plan, skip = 2, ground = () => 0) {
  const person = { pose: new Pose(), scale: 1, position: [0, 0, 0] }; const motion = new Motion(person, { seed: 3, ...STYLE });
  const pos = [0, ground(0, 0), 0]; const frames = {}; for (const k in JOINTS) frames[k] = []; frames.face = []; frames.plantL = []; frames.plantR = []; frames.knuckleL = []; frames.knuckleR = []; const info = [];
  for (let i = 0; i < (seconds + skip) * FPS; i++) {
    const t = i / FPS; const { v, yaw } = plan(t); pos[0] += v[0] / FPS; pos[2] += v[1] / FPS; pos[1] = ground(pos[0], pos[2]); motion.update(1 / FPS, { pos: [...pos], vel: v, yaw, ground }); person.pose.solve(); if (t < skip) continue;
    for (const k in JOINTS) frames[k].push(add(person.pose.worldP[BONE[JOINTS[k]]], pos)); frames.face.push(quatRotate(person.pose.worldQ[BONE.head], [0, 0, 1]));
    for (const S of ['L', 'R']) { const y = S === 'L' ? HAND_AXES[1] : [-HAND_AXES[1][0], HAND_AXES[1][1], HAND_AXES[1][2]]; frames[`knuckle${S}`].push(add(add(person.pose.worldP[BONE[`hand${S}`]], pos), quatRotate(person.pose.worldQ[BONE[`hand${S}`]], y.map((x) => x * 0.09)))); }
    frames.plantL.push(!motion.feet[0].swing); frames.plantR.push(!motion.feet[1].swing); info.push([motion.phase, motion.drop, motion.gait, motion.run]);
  }
  writeFileSync(`${out}/${name}.json`, JSON.stringify({ fps: FPS, frames, info }));
}
const straight = (v) => () => ({ v: [0, v], yaw: 0 });
record('walk', 6, straight(1.35)); record('stroll', 6, straight(0.85)); record('run', 5, straight(4.2)); record('jog', 5, straight(3.2)); record('stand', 12, () => ({ v: [0, 0], yaw: 0 }));
record('turnwalk', 8, (t) => { const yaw = 0.6 * t; return { v: [Math.sin(yaw) * 1.35, Math.cos(yaw) * 1.35], yaw }; });
const ramp = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
record('startstop', 7, (t) => { const v = 1.35 * ramp(t, 1, 1.5) + 2.5 * ramp(t, 3, 3.8) - 3.85 * ramp(t, 5, 5.9); return { v: [0, v], yaw: 0 }; }, 0);
record('slope', 6, straight(1.35), 2, (x, z) => 0.18 * z);
