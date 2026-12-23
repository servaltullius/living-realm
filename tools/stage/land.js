// 땅과 호수와 먼 산을 보는 무대. 크기를 가늠하려고 건물 자리에 빈 상자를 세운다(?bare=1이면 뺀다).
import { MeshBuilder } from '/src/gpu/mesh.js';
import { MAT } from '/src/gpu/materials.js';
import { buildTerrain, heightAt } from '/src/world/terrain.js';
import { buildWater } from '/src/world/water.js';
import { BUILDINGS } from '/src/world/layout.js';

export const families = ['static', 'terrain', 'water'];
export async function show(world, scene, lr) {
  await world.gpu.queue.onSubmittedWorkDone(); // 무늬를 굽는 시간이 섞이지 않게 GPU가 빈 뒤에 잰다
  const t0 = performance.now(); await buildTerrain(world, scene); const t1 = performance.now(); await buildWater(world, scene);
  lr.took = { terrain: Math.round(t1 - t0), water: Math.round(performance.now() - t1) }; lr.heightAt = heightAt;
  /** 땅에서 h미터 위에 서서 본다. */
  lr.stand = (x, z, h, to, fov) => lr.look([x, heightAt(x, z) + h, z], to, fov);
  if (new URLSearchParams(location.search).has('bare')) return;
  const m = new MeshBuilder();
  for (const b of BUILDINGS) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), h = b.floors * 2.6 + 1.4; m.use(MAT.plaster).box([b.at[0], heightAt(...b.at) + h / 2 - 0.1, b.at[1]], [b.w / 2, h / 2, b.d / 2], [[c, 0, -s], [0, 1, 0], [s, 0, c]], 0.03); }
  scene.drawables.add(m.build(world, 'static', { label: '빈 상자' }));
}
