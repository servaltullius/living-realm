// 부품 하나를 따로 세워 놓고 보는 무대. 개발 서버(--dev)에서만 열린다.
//   /tools/stage/index.html?show=house  →  tools/stage/house.js 의 show(world, scene)를 부른다.
// window.__lr 로 카메라를 옮기고 화면을 .shots 폴더에 남긴다.
import { Gpu } from '/src/gpu/gpu.js';
import { Renderer } from '/src/gpu/renderer.js';
import { Materials } from '/src/gpu/materials.js';
import { Instances } from '/src/gpu/mesh.js';
import { mat4, norm, sub } from '/src/core/math.js';
import { makeSky } from '/src/world/sky.js';
import { saveShot } from '/src/core/capture.js';

const fail = (e) => { window.__err = String(e?.stack ?? e); document.title = `무대 오류: ${e?.message ?? e}`; };
window.addEventListener('unhandledrejection', (e) => fail(e.reason)); window.addEventListener('error', (e) => fail(e.error ?? e.message));
const q = new URLSearchParams(location.search);
const canvas = document.getElementById('view');
const mod = await import(`./${(q.get('show') ?? 'blank').replace(/[^\w-]/g, '')}.js`);
const t0 = performance.now();
const gpu = await Gpu.create(canvas);
const materials = await Materials.create(gpu);
const renderer = await Renderer.create(gpu, materials, mod.families);
const world = { gpu, renderer, materials, identity: new Instances().add(mat4()).upload(gpu) };
const scene = { drawables: new Set(), lights: [], time: 0, focus: { center: [0, 1, 0], radius: 1.5 }, ...makeSky(Number(q.get('el') ?? 7.5), Number(q.get('az') ?? 24)) };
const camera = { position: [0, 1.7, 8], forward: [0, 0, -1], fov: 0.85, near: 0.05 };
const lr = {
  gpu, renderer, materials, world, scene, camera, makeSky,
  size(w, h) { canvas.width = w; canvas.height = h; },
  look(from, to, fov = 0.85) { camera.position = from; camera.forward = norm(sub(to, from)); camera.fov = fov; renderer.historyReset = true; },
  sky(el, az) { Object.assign(scene, makeSky(el, az)); renderer.skyDirty = true; },
  /** 시안과 색을 견주는 빛. turn(도)만큼 돌아선 카메라의 왼쪽 위에서 오는 해의 노란빛을 걷어 사진관 조명처럼 희게 비춘다 */
  studio(turn = 0) { lr.sky(34, turn - 24); scene.sun.color = [11.6, 10.1, 7.5]; },
  /** 몇 프레임을 겹쳐 그린 뒤 .shots/<name>에 저장한다. dt는 프레임 사이의 시간(초). */
  async shot(name, frames = 24, dt = 1 / 60) {
    for (let i = 0; i < frames; i++) { scene.time += dt; lr.onFrame?.(dt); renderer.render(scene, camera); if (i < frames - 1) await gpu.queue.onSubmittedWorkDone(); }
    // 화면 그림은 다음 장으로 넘어가면 사라지므로 마지막 장은 그리자마자 베낀다.
    const shot = await saveShot(gpu, renderer.lastTarget, name);
    return { shot, draws: renderer.stats.drawCalls, tris: Math.round(renderer.stats.triangles), gpuMs: +renderer.stats.gpuMs.toFixed(2), errors: gpu.errors.slice(0, 5) };
  },
};
lr.size(1280, 720);
try { lr.shown = await mod.show(world, scene, lr); } catch (e) { fail(e); throw e; }
lr.ms = Math.round(performance.now() - t0);
window.__lr = lr;
document.title = '무대 준비됨';
