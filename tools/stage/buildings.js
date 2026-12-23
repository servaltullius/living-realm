// 건물을 마을 자리 그대로 세워 보는 무대. ?only=inn,h1 이면 그 건물만 짓는다.
import { buildBuildings } from '/src/world/buildings.js';
import { BUILDINGS, nearestRoad } from '/src/world/layout.js';
import { MeshBuilder } from '/src/gpu/mesh.js';
import { MAT } from '/src/gpu/materials.js';
import { fbm2 } from '/src/core/random.js';

export const families = ['static', 'build', 'window'];
const heightAt = (x, z) => fbm2(x * 0.018, z * 0.018, 3, 5) * 0.9 + fbm2(x * 0.12, z * 0.12, 2, 9) * 0.10;

export async function show(world, scene, lr) {
  const only = new URLSearchParams(location.search).get('only')?.split(','), list = only ? BUILDINGS.filter((b) => only.includes(b.id)) : BUILDINGS;
  const m = new MeshBuilder(), n = 150, s = 2, at = (i, j) => { const x = (i - n / 2) * s, z = (j - n / 2) * s; return [x, heightAt(x, z), z]; };
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const p = at(i, j), a = at(i + 1, j), b = at(i, j + 1), r = nearestRoad(p[0], p[2]), dx = (a[1] - p[1]) / s, dz = (b[1] - p[1]) / s, l = Math.hypot(dx, 1, dz); m.use(r.d < r.width / 2 + 0.5 ? MAT.dirt : MAT.turf); m.vertex(p, [-dx / l, 1 / l, -dz / l], [p[0], p[2]]);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, d = a + n + 1; m.tri(a, d, a + 1); m.tri(a + 1, d, d + 1); }
  scene.drawables.add(m.build(world, 'static', { label: 'ground' }));
  const t = performance.now(), made = buildBuildings(world, scene, heightAt, list); lr.buildMs = Math.round(performance.now() - t); lr.heightAt = heightAt; lr.buildings = BUILDINGS;
  /** 건물 앞에서 본다. d는 거리, a는 정면에서 돌아선 각(도), h는 눈높이, ty는 볼 높이. */
  lr.face = (id, d, a = 0, h = 1.7, ty = 2.4, fov = 0.85) => { const b = BUILDINGS.find((q) => q.id === id), y = b.yaw + (a * Math.PI) / 180, r = b.d / 2 + d, x = b.at[0] + Math.sin(y) * r, z = b.at[1] + Math.cos(y) * r; lr.look([x, heightAt(x, z) + h, z], [b.at[0], heightAt(...b.at) + ty, b.at[1]], fov); };
  /** 건물 좌표로 본다. */
  lr.local = (id, from, to, fov = 0.85) => { const b = BUILDINGS.find((q) => q.id === id), c = Math.cos(b.yaw), q = Math.sin(b.yaw), g = heightAt(...b.at), w = ([x, y, z]) => [b.at[0] + x * c + z * q, g + y, b.at[1] - x * q + z * c]; lr.look(w(from), w(to), fov); };
  return made;
}
