// 저녁을 흘려 보내며 주민이 저마다 무엇을 하는지 찍는다. grab.js의 setup()이 준 것을 받는다.
//   s.job(() => people(s, { ids: ['smith'], times: [2, 20] }))  →  .shots/v_<이름>_<초>.png. 보이지 않는 사람은 건너뛴다
export async function people(S, { ids, times = [2], away = 3.4, side = 0.7, up = 1.5, fov = 0.55, frames = 24, tag = 'v' } = {}) {
  const { d, game } = S, { residents } = game.village, seen = []; let at = 0;
  for (const t of times) {
    await d.run(t - at); at = t;
    for (const r of residents) {
      if ((ids && !ids.includes(r.id)) || !r.visible) continue; const y = game.space.heightAt(...r.pos), sit = r.seat ? 0.35 : 0;
      const a = r.yaw + side, eye = [r.pos[0] + Math.sin(a) * away, y + up, r.pos[1] + Math.cos(a) * away], room = game.space.reach([r.pos[0], y + 1.2, r.pos[1]], [Math.sin(a), 0, Math.cos(a)], away); if (room < away - 0.1) { const b = r.yaw - side; eye[0] = r.pos[0] + Math.sin(b) * away; eye[2] = r.pos[1] + Math.cos(b) * away; }
      const name = `${tag}_${r.id}_${t}.png`; await d.still(name, eye, [r.pos[0], y + 0.95 - sit, r.pos[1]], fov, frames); seen.push(`${name} ${r.action} ${r.carry ?? ''} ${r.speed.toFixed(2)}`);
    }
  }
  return seen;
}
