// 그 사람이 곧게 걷고 좌우로 돌며 걷는 장마다, 쉬는 자세의 점을 놓는 함수와 치마가 비켜 가는 몸통을 돌려준다.
import { Person } from '../../src/human/person.js';
import { Motion } from '../../src/human/motion.js';
import { capsules } from '../../src/human/wear.js';

const NOWHERE = { gpu: { storage: () => ({}), uniform: () => ({}), queue: { writeBuffer() {} } } }, SPEED = 1.3, CYCLE = 1.2, TURNS = [0, 1.2, -1.2]; // m/s, 초, 라디안/초

/** [{ place(비중, 점): 놓이는 자리, caps }]. 비중은 [뼈 번호, 무게]의 목록이고, 길이는 키를 곱하기 전의 m다. */
export function strides(look) {
  const { caps } = capsules(look.shape, 0, false), ground = () => 0, frames = [];
  for (const turn of TURNS) for (let i = 0, yaw = 0, pos = [0, 0, 0], person = new Person(NOWHERE, look), motion = new Motion(person, { seed: 3, ...look.motion }); i < (2 + CYCLE) * 60; i++) {
    if (!i) motion.place(pos, 0, ground); yaw += turn / 60; const vel = [Math.sin(yaw) * SPEED, Math.cos(yaw) * SPEED]; pos[0] += vel[0] / 60; pos[2] += vel[1] / 60; motion.update(1 / 60, { pos: [...pos], vel, yaw, ground }); if (i < 120 || i % 4) continue; person.pose.solve();
    const M = person.pose.pack(1).slice(), at = (b, p) => [0, 1, 2].map((r) => M[b * 12 + r * 4] * p[0] + M[b * 12 + r * 4 + 1] * p[1] + M[b * 12 + r * 4 + 2] * p[2] + M[b * 12 + r * 4 + 3]);
    frames.push({ place: (list, p) => list.reduce((o, [b, w]) => { const q = at(b, p); return o.map((v, k) => v + q[k] * w); }, [0, 0, 0]), caps: caps.map(([b, p, q, ra, rb]) => { const g = person.pose.girth(b); return [b, at(b, p), at(b, q), ra * g, rb * g]; }) });
  }
  return frames;
}
