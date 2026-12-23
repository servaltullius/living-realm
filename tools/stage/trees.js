// 나무와 숲과 풀을 보는 무대. ?only=trees 나 ?only=grass 로 하나만. ?town=1이면 건물도 짓는다.
import { buildTerrain, heightAt } from '/src/world/terrain.js';
import { buildWater } from '/src/world/water.js';

const q = new URLSearchParams(location.search), only = q.get('only'), town = q.has('town');
export const families = ['static', 'terrain', 'water', ...(only === 'grass' ? [] : ['bark', 'leaf']), ...(only === 'trees' ? [] : ['foliage', 'grass']), ...(town ? ['build', 'window'] : [])];
export async function show(world, scene, lr) {
  await buildTerrain(world, scene); await buildWater(world, scene); if (town) (await import('/src/world/buildings.js')).buildBuildings(world, scene, heightAt);
  await world.gpu.queue.onSubmittedWorkDone(); const before = new Set(scene.drawables); lr.took = {}; lr.heightAt = heightAt; let t = performance.now(); const lap = (k) => { const n = performance.now(); lr.took[k] = Math.round(n - t); t = n; };
  if (only !== 'grass') { lr.trees = await (await import('/src/world/trees.js')).buildTrees(world, scene, heightAt); lap('trees'); } if (only !== 'trees') { lr.grass = await (await import('/src/world/grass.js')).buildGrass(world, scene, heightAt); lap('grass'); }
  lr.mine = [...scene.drawables].filter((d) => !before.has(d));
  /** 땅에서 h미터 위에 서서 본다. */
  lr.stand = (x, z, h, to, fov) => lr.look([x, heightAt(x, z) + h, z], to, fov);
  /** kind 나무 가운데 길에서 n번째로 가까운 것을 d미터 떨어져 a도 쪽에서 본다. h는 눈높이, ty는 볼 높이. */
  lr.visit = (kind, n, d, a = 0, h = 1.7, ty = 5, fov) => { const t = lr.trees.spots.filter((s) => s.kind === kind && s.size > 0.7).sort((p, r) => p.remote - r.remote)[n], r = (a * Math.PI) / 180, x = t.x + Math.sin(r) * d, z = t.z + Math.cos(r) * d; lr.look([x, heightAt(x, z) + h, z], [t.x, t.y + ty, t.z], fov); return t; };
  /** 이름이 label인 것(없으면 전부)을 켜고 끈다. */
  lr.toggle = (label, on) => { for (const d of lr.mine) if (!label || d.label === label) d.visible = on; };
  /** 지금 화면에서 label이 차지하는 GPU 시간(ms). 켜고 끄기를 번갈아 재어 가운데 값끼리 뺀다. */
  lr.cost = async (label, rounds = 3, frames = 14) => {
    const seen = { true: [], false: [] }; for (let r = 0; r < rounds; r++) for (const on of [true, false]) { lr.toggle(label, on); for (let i = 0; i < frames; i++) { scene.time += 1 / 60; lr.renderer.render(scene, lr.camera); await world.gpu.queue.onSubmittedWorkDone(); if (i > 5) seen[on].push(lr.renderer.stats.gpuMs); } }
    lr.toggle(label, true); const mid = (v) => v.sort((a, b) => a - b)[v.length >> 1]; return { on: +mid(seen.true).toFixed(2), off: +mid(seen.false).toFixed(2), cost: +(mid(seen.true) - mid(seen.false)).toFixed(2) };
  };
}
