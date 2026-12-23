// 켜진 게임(index.html?debug)을 손으로 한 프레임씩 굴리며 찍는다. 개발 서버에서만 쓴다.
//   const d = await (await import('/tools/stage/drive.js')).drive(window.game)
import { saveShot } from '/src/core/capture.js';

export async function drive({ game, input, gpu, canvas, stop }) {
  stop(); await gpu.queue.onSubmittedWorkDone(); const keys = new Set(); let turn = [0, 0], zoom = 0, pressed = new Set(); const log = [];
  const d = {
    game, log, size(w, h) { canvas.width = w; canvas.height = h; },
    /** 누르고 있을 단추. 예: hold('KeyW', 'ShiftLeft') */
    hold(...k) { keys.clear(); k.forEach((x) => keys.add(x)); }, look(yaw, pitch = 0) { turn = [yaw, pitch]; }, wheel(n) { zoom = n; }, press(k) { pressed.add(k); },
    step(dt = 1 / 60) {
      input.down = new Set(keys); input.turn = turn; input.wheel = zoom; input.pressed = pressed; turn = [0, 0]; zoom = 0; pressed = new Set(); game.update(dt, input.read(dt)); const p = game.player; log.push([game.time, ...p.pos, p.yaw, p.speed, p.auto ? 1 : 0, ...game.view.position, game.camera.arm]);
    },
    /** 그리지 않고 seconds만큼 나아간다. */
    async run(seconds) { for (let i = 0; i < seconds * 60; i++) { d.step(); if (i % 240 === 239) await new Promise((r) => setTimeout(r)); } },
    async shot(name, frames = 16) { for (let i = 0; i < frames; i++) { d.step(); game.render(); if (i < frames - 1) await gpu.queue.onSubmittedWorkDone(); } await saveShot(gpu, game.renderer.lastTarget, name); const s = game.renderer.stats; return { name, gpuMs: +s.gpuMs.toFixed(2), draws: s.drawCalls, tris: Math.round(s.triangles / 1e4) / 100 }; },
    async film(name, count, every = 2) { let r; for (let i = 0; i < count; i++) r = await d.shot(`${name}_${String(i).padStart(3, '0')}.png`, i ? every : 16); return r; },
    /** 카메라를 직접 놓고 찍는다. */
    async still(name, from, to, fov = 0.8, frames = 24) { const f = to.map((v, i) => v - from[i]), l = Math.hypot(...f); const keep = game.camera.update; game.camera.update = () => ({ position: from, forward: f.map((v) => v / l), fov, near: 0.05 }); game.renderer.historyReset = true; const r = await d.shot(name, frames); game.camera.update = keep; game.renderer.historyReset = true; return r; },
  };
  return d;
}
