// 켜진 게임(index.html?debug)을 여러 장면으로 이어 찍을 때 쓰는 도우미. 개발 서버에서만 쓴다.
//   const s = await (await import('/tools/stage/grab.js')).setup(); s.job(async () => { … }); 다 찍으면 화면에 '촬영 끝'이 뜬다.
import { drive } from './drive.js';

export async function setup(w = 1280, h = 720) {
  for (let i = 0; i < 280 && !window.game && !document.querySelector('.fail'); i++) await new Promise((r) => setTimeout(r, 100));
  if (!window.game) throw new Error(document.querySelector('.fail')?.innerText ?? '게임이 켜지지 않았다');
  const d = await drive(window.game), { game } = d; game.renderer.look.fade = 1; d.size(w, h);
  const sign = document.body.appendChild(document.createElement('p')); sign.style.cssText = 'position:fixed;left:8px;top:8px;color:#fff;z-index:99';
  const s = {
    d, game,
    /** 주인공을 그 자리에 세우고 3초 가라앉힌다. 돌려주는 at(dx, y, dz)는 발밑에서 잰 세계 자리다. */
    async stand(x, z, yaw) { const p = game.player; p.pos = [x, game.space.heightAt(x, z), z]; p.yaw = yaw; p.speed = 0; p.auto = false; p.idle = -60; p.goal = null; p.motion.place(p.pos, yaw, game.space.heightAt); await d.run(3); return (dx, y, dz) => [p.pos[0] + dx, p.pos[1] + y, p.pos[2] + dz]; },
    /** 게임 카메라로 count장. each(i)로 장마다 누를 단추를 바꾼다. */
    async film(name, count, each) { game.renderer.historyReset = true; for (let i = 0; i < count; i++) { each?.(i); await d.shot(`${name}_${String(i).padStart(3, '0')}.jpg`, i ? 2 : 16); sign.textContent = `${name} ${i + 1}/${count}`; } },
    /** 주인공 앞쪽에서 함께 물러나며 찍는다. ahead 앞 거리, side 옆 거리, up 높이 */
    async follow(name, count, { ahead = 3.1, side = 1.7, up = 1.35, look = 0.88, fov = 0.75 } = {}, each) { const { player: p, camera } = game, keep = camera.update; camera.update = () => { const f = [Math.sin(p.yaw), Math.cos(p.yaw)], from = [p.pos[0] + f[0] * ahead + f[1] * side, p.pos[1] + up, p.pos[2] + f[1] * ahead - f[0] * side], to = [p.pos[0], p.pos[1] + look, p.pos[2]], v = to.map((x, i) => x - from[i]), l = Math.hypot(...v); return { position: from, forward: v.map((x) => x / l), fov, near: 0.05 }; }; try { await s.film(name, count, each); } finally { camera.update = keep; } },
    job(run) { sign.textContent = '촬영 중'; s.error = null; run().then((r) => { s.result = r; sign.textContent = '촬영 끝'; }, (e) => { s.error = String(e?.stack ?? e); sign.textContent = '촬영 끝 (오류)'; }); return '시작'; },
  };
  return (window.s = s);
}
