// 헛간과 배 창고. 세로 널벽에 큰 쌍여닫이 문을 달았다.
import { MAT } from '../../gpu/materials.js';
import { Gable } from './roof.js';
import { around, foundation, steps } from './stone.js';
import { boards, doorIn, doorLeaf } from './walls.js';
import { makeStyle, cover } from './house.js';

const UP = [0, 1, 0], OUT = [0, 0, 1];

export function shed(k, b, ground, out) {
  const { R } = k, hw = b.w / 2, hd = b.d / 2, isThatch = b.roof === 'thatch', grey = R.range(0.92, 1.08), st = makeStyle(R, { thatch: isThatch, set: { boards: [0.41 * grey, 0.39 * grey, 0.33 * grey], wood: [0.33, 0.30, 0.24], door: [0.32, 0.29, 0.23], gable: 'boards' } });
  let high = -Infinity; for (const x of [-hw, 0, hw]) for (const z of [-hd, 0, hd]) high = Math.max(high, ground(x, z)); const F = high + 0.24, H = b.w > 8 ? 2.95 : 2.35, box = { x0: -hw, x1: hw, z0: -hd, z1: hd }, dw = b.w > 8 ? 2.7 : 1.9, dh = H - 0.55, top = F + H; foundation(k, box, F, ground, st, { mossy: 0.42, out: 0.05 });
  const door = { c: hw + (b.w > 8 ? 0.4 : -0.3), y: F, w: dw, h: dh, double: true };
  around(k, box, (face, L) => {
    const front = face === 'front', hole = [door.c - dw / 2 - 0.10, door.c + dw / 2 + 0.10, F - 0.1, F + dh + 0.12]; boards(k, L, F + 0.12, () => top - 0.04, front ? [hole] : [], st, { foot: F });
    for (const [u0, u1] of front ? [[-0.03, hole[0]], [hole[1], L + 0.03]] : [[-0.03, L + 0.03]]) { k.use(MAT.timber, st.wood, 0.28); k.hewn([u0, F + 0.08, 0.015], [u1, F + 0.08, 0.015], 0.2, 0.17, OUT, { wane: 0.024 }); } k.use(MAT.timber, st.wood); k.hewn([-0.03, top - 0.06, 0.02], [L + 0.03, top - 0.06, 0.02], 0.2, 0.17, OUT, { wane: 0.024 });
    if (front) doorIn(k, door, st, out);
    if (face === 'left' || face === 'back') for (let i = R.int(2, 3); i > 0; i--) { const u = R.range(0.5, L - 0.9), y = F + R.range(0.5, H - 0.7); k.use(MAT.board, [0.50, 0.46, 0.41].map((c) => c * grey), 0.05); k.plank([u, y, 0.078], [u + R.range(0.4, 0.75), y + R.range(-0.03, 0.03), 0.078], R.range(0.15, 0.2), 0.024, OUT, { back: false }); }
  });
  for (const x of [-1, 1]) for (const z of [-1, 1]) { k.use(MAT.timber, st.wood, 0.1); k.hewn([x * (hw - 0.055), F + 0.05, z * (hd - 0.055)], [x * (hw - 0.055), top, z * (hd - 0.055)], 0.25, 0.25, OUT, { caps: 0, wane: 0.028, bend: R.bell() * 0.015 }); }
  const roof = new Gable({ x0: -hw, x1: hw, half: hd, wallY: top + 0.16, pitch: isThatch ? 0.87 : 0.78, over: 0.46, verge: 0.38, sag: b.w * 0.017, flare: isThatch ? 0.05 : 0.09, seed: b.seed });
  around(k, box, (face, L) => {
    if (face !== 'left' && face !== 'right') return; gable(k, L, top, roof, st); if (b.w <= 8 || face !== 'right') return;
    // 다락문과 짚단을 끌어 올리는 들보
    const w = 1.0, h = 1.25, y = top + 0.42; k.use(MAT.timber, st.wood); for (const [a, c] of [[[L / 2 - w / 2 - 0.06, y - 0.08], [L / 2 - w / 2 - 0.06, y + h + 0.05]], [[L / 2 + w / 2 + 0.06, y - 0.08], [L / 2 + w / 2 + 0.06, y + h + 0.05]], [[L / 2 - w / 2 - 0.16, y - 0.06], [L / 2 + w / 2 + 0.16, y - 0.06]], [[L / 2 - w / 2 - 0.16, y + h + 0.06], [L / 2 + w / 2 + 0.16, y + h + 0.06]]]) k.hewn([...a, 0.075], [...c, 0.075], 0.12, 0.10, OUT, { back: false }); k.within([L / 2 - w / 2, y, 0.085], [1, 0, 0], OUT, () => doorLeaf(k, w, h, st));
    k.use(MAT.timber, st.wood); k.hewn([L / 2, y + h + 0.40, -0.1], [L / 2, y + h + 0.42, 1.05], 0.15, 0.17, UP, { caps: 2 }); k.use(MAT.iron, [0.22, 0.2, 0.19]); k.rod([[L / 2, y + h + 0.34, 0.92], [L / 2, y + h + 0.22, 0.92]], 0.008, 6); k.within([L / 2, y + h + 0.13, 0.92], OUT, [-1, 0, 0], () => { const ring = []; for (let i = 0; i <= 16; i++) ring.push([Math.sin(i / 16 * Math.PI * 2) * 0.085, Math.cos(i / 16 * Math.PI * 2) * 0.085, 0]); k.rod(ring, 0.016, 6); });
    k.use(MAT.rope, [0.55, 0.47, 0.34]); k.rod([[L / 2 - 0.085, y + h + 0.13, 0.92], [L / 2 - 0.09, y + 0.2, 0.90], [L / 2 - 0.12, F + 0.9, 0.42], [L / 2 - 0.10, F + 0.75, 0.10]], 0.012, 6);
  });
  cover(k, roof, st, b.roof, { mossy: isThatch ? 0.25 : 0.40 }); out.floors.push(...steps(k, door.c - hw, hd + 0.05, F - 0.02, ground, dw + 0.2, st)); out.solids.push({ at: [0, 0], half: [hw + 0.1, hd + 0.1], height: roof.ridgeY });
}
/** 박공을 채우는 널. 지붕의 처짐을 그대로 따라간다. */
function gable(k, L, y0, roof, st) { boards(k, L, y0 - 0.02, (u) => { const p = k.point([u, 0, 0]); return roof.heightAt(p[0] * 0.999, p[2]) - 0.10; }, [], st, { z: 0.052 }); }
