// 주인공을 늘 같은 자리에서 찍는다. 등에서는 머리칼과 망토가 만나는 곳을, 허리에서는 치마·칼·주머니와 팔이 만나는 곳을 본다. grab.js의 setup()이 준 것을 받는다.
//   s.job(() => back(s, 'after'))  →  .shots/back_after_walk.jpg …     s.job(() => waist(s, 'after'))  →  .shots/waist_after_walk.jpg …
import { saveShot } from '/src/core/capture.js';
import { norm } from '/src/core/math.js';

/** views는 [이름, 누를 단추, 주인공 둘레의 각도, 눈높이, 볼 높이, 거리, 장 수]의 목록이다. */
async function around(S, prefix, views) {
  const { d, game } = S, { player, camera, gpu, renderer } = game; d.size(960, 960);
  for (const [view, keys, turn, up, at, dist, steps] of views) {
    await S.stand(2.2, -40, 0.05); camera.cut(0.05); d.hold(...keys); renderer.historyReset = true;
    for (let i = 0; i < steps; i++) {
      camera.mine = 5; d.step(); if (i < steps - 21) continue; const a = player.yaw + turn, [x, y, z] = player.pos, position = [x + Math.sin(a) * dist, y + up, z + Math.cos(a) * dist];
      game.view = { ...game.view, position, forward: norm([x - position[0], y + at - position[1], z - position[2]]) }; game.render(); if (i < steps - 1) await gpu.queue.onSubmittedWorkDone();
    }
    await saveShot(gpu, renderer.lastTarget, `${prefix}_${view}.jpg`); d.hold();
  }
  d.size(1280, 720);
}

const WALK = ['KeyW'], RUN = ['KeyW', 'ShiftLeft'];
export const back = (S, name, dist = 1.3) => around(S, `back_${name}`, [['walk', WALK, Math.PI, 1.6], ['run', RUN, Math.PI * 0.72, 1.6], ['side', WALK, Math.PI * 0.5, 1.5], ['front', WALK, 0.45, 1.5]].map((v) => [...v, 1.32, dist, 110]));
export const waist = (S, name) => around(S, `waist_${name}`, [['stand', [], 0.25, 110], ['walk', WALK, Math.PI / 2, 125], ['side', WALK, -Math.PI / 2.4, 150], ['run', RUN, Math.PI * 0.6, 118]].map(([view, keys, turn, steps]) => [view, keys, turn, 1.12, 0.92, 0.95, steps]));
