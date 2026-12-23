// 모양 쌓기 도구가 제대로 도는지 보는 무대.
import { MeshBuilder } from '/src/gpu/mesh.js';
import { MAT } from '/src/gpu/materials.js';
export const families = ['static', 'foliage'];
export function show(world, scene) {
  const m = new MeshBuilder();
  m.use(MAT.dirt).quad([-30, 0, 30], [30, 0, 30], [30, 0, -30], [-30, 0, -30]);
  m.use(MAT.plaster).box([-1.6, 0.5, 0], [0.5, 0.5, 0.5], undefined, 0.03);
  const prof = []; for (let i = 0; i <= 24; i++) { const a = -Math.PI / 2 + (i / 24) * Math.PI; prof.push([Math.cos(a) * 0.5, Math.sin(a) * 0.5]); }
  m.use(MAT.iron).lathe([0, 0.5, 0], prof, 40);
  m.use(MAT.timber).beam([1, 0, 0], [2.2, 1.6, -0.4], 0.16, 0.2);
  m.use(MAT.leather).tube([[-3, 0, 0], [-3, 0.6, 0.1], [-2.8, 1.1, 0]], [0.2, 0.16, 0.08], 14);
  scene.drawables.add(m.build(world));
}
