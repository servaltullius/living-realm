// 길가 물건과 떠다니는 것을 진짜 땅과 건물 사이에 놓고 보는 무대. ?bare=1이면 건물을 빼고, ?air=0이면 떠다니는 것을 뺀다.
import { buildTerrain, heightAt } from '/src/world/terrain.js';
import { buildWater } from '/src/world/water.js';
import { buildBuildings } from '/src/world/buildings.js';
import { buildProps } from '/src/world/props.js';
import { Particles } from '/src/world/particles.js';
import { PROPS, LANTERNS } from '/src/world/layout.js';

export const families = ['static', 'build', 'window', 'terrain', 'water', 'particles'];
export async function show(world, scene, lr) {
  const q = new URLSearchParams(location.search); await buildTerrain(world, scene); await buildWater(world, scene); const town = q.has('bare') ? { chimneys: [] } : buildBuildings(world, scene, heightAt);
  await world.gpu.queue.onSubmittedWorkDone(); const others = [...scene.drawables], t0 = performance.now(), props = buildProps(world, scene, heightAt), t1 = performance.now(); const mine = [...scene.drawables].filter((d) => !others.includes(d));
  const air = q.get('air') === '0' ? null : await Particles.create(world, scene, { chimneys: town.chimneys, heightAt }), t2 = performance.now(); if (air) mine.push(...air.drawables);
  Object.assign(lr, { took: { props: Math.round(t1 - t0), air: Math.round(t2 - t1) }, heightAt, town, props, air, mine, tris: Math.round(mine.reduce((s, d) => s + (d.indexCount / 3) * d.instances, 0)) });
  lr.onFrame = (dt) => { props.update(scene.time); air?.update(dt, lr.camera, scene.time); };
  /** 물건을 제 앞쪽에서 a도 돌아서서 d미터 떨어져 본다. h는 눈높이, ty는 볼 높이다. */
  const orbit = ([x, z], yaw, d, a, h, ty, fov) => { const w = yaw + (a * Math.PI) / 180, ex = x + Math.sin(w) * d, ez = z + Math.cos(w) * d; lr.look([ex, heightAt(ex, ez) + h, ez], [x, heightAt(x, z) + ty, z], fov); };
  lr.see = (kind, n, d, a = 0, h = 1.65, ty = 0.6, fov = 0.8) => { const p = PROPS.filter((v) => v.kind === kind)[n]; orbit(p.at, p.yaw, d, a, h, ty, fov); };
  lr.lamp = (n, d, a = 0, h = 1.65, ty = 1.6, fov = 0.8) => orbit(LANTERNS[n].at, 0, d, a, h, ty, fov);
  lr.stand = (x, z, h, to, fov) => lr.look([x, heightAt(x, z) + h, z], to, fov);
  /** 내 몫을 번갈아 켜고 끄며 GPU 시간(ms)의 가운뎃값을 견준다. */
  lr.cost = async (rounds = 12) => {
    const times = { true: [], false: [] }, update = lr.onFrame;
    for (let r = 0; r < rounds * 2; r++) {
      const on = r % 2 === 0; lr.onFrame = on ? update : null; for (const d of mine) d.visible = on;
      for (let i = 0; i < 10; i++) { scene.time += 1 / 60; lr.onFrame?.(1 / 60); world.renderer.render(scene, lr.camera); await world.gpu.queue.onSubmittedWorkDone(); await new Promise((f) => setTimeout(f, 3)); if (i > 4) times[on].push(world.renderer.stats.gpuMs); }
    }
    lr.onFrame = update; for (const d of mine) d.visible = true; const [on, off] = [true, false].map((k) => times[k].sort((x, y) => x - y)[times[k].length >> 1]); return { on: +on.toFixed(2), off: +off.toFixed(2), mine: +(on - off).toFixed(2) };
  };
}
