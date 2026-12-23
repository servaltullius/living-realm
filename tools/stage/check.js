// 그리지 않고 오래 굴리며 부딪힘, 카메라, 산책을 잰다. grab.js의 setup()이 준 것을 받는다.
//   s.job(() => evening(s, 300))  →  s.result
/** 막힌 곳(game/space.js의 solids) 가운데 점이 pad보다 깊이 들어간 것. */
const inside = ([x, y, z], list, pad = 0) => list.find((s) => { if (y > s.top) return false; const dx = x - s.x, dz = z - s.z; if (!s.box) return Math.hypot(dx, dz) < s.r - pad; return Math.abs(dx * s.c - dz * s.n) < s.hx - pad && Math.abs(dx * s.n + dz * s.c) < s.hz - pad; });

/** 지붕과 내민 층(game/space.js의 shields) 속에 든 것. */
const under = (v, list) => list.find((s) => s.axes.every((a, i) => Math.abs(a[0] * (v[0] - s.center[0]) + a[1] * (v[1] - s.center[1]) + a[2] * (v[2] - s.center[2])) < s.half[i]));

/** 망토가 등을 덮는 너비(m). 허리께와 무릎께 줄이 몸의 옆으로 얼마나 벌어져 있는지다. */
export function cloakWidth({ person, yaw }) {
  const cloth = person.wear?.sheets.at(-1)?.cloth; if (!cloth || cloth.wrap) return null; const { x, cols, rows } = cloth, sx = Math.cos(yaw), sz = -Math.sin(yaw);
  return [0.45, 0.8].map((t) => { let lo = 9e9, hi = -9e9; const j = Math.round(t * (rows - 1)); for (let i = 0; i < cols; i++) { const o = (i + j * cols) * 3, s = x[o] * sx + x[o + 2] * sz; lo = Math.min(lo, s); hi = Math.max(hi, s); } return hi - lo; });
}

/** seconds 동안 스스로 걷게 두고 잰다. 카메라가 벽이나 지붕이나 땅속에 든 장, 사람끼리의 가장 가까운 거리, 한 장에 튄 거리, 들른 곳을 돌려준다. */
export async function evening(S, seconds = 300) {
  const { d, game } = S, { player: p, village, space, camera } = game, walls = space.solids.filter((c) => !c.thin);
  const out = { frames: 0, 벽속: 0, 땅속: 0, 사람속: 0, 주인공과주민: 9, 주민끼리: 9, 주민벽: 0, 어느벽: {}, 튐: 0, 카메라튐: 0, 튄곳: [], 들른곳: [], 막힘: 0, 망토: [], 몸짓: {} }; let was = null, eye = null, goal = null; p.letGo();
  for (let i = 0; i < seconds * 60; i++) {
    d.step(); out.frames++; if (i % 300 === 299) out.망토.push(cloakWidth(p)?.map((w) => +w.toFixed(2)).join('/')); const v = game.view.position; if (inside(v, walls) || under(v, space.shields)) out.벽속++; if (v[1] < space.heightAt(v[0], v[2]) + 0.05) out.땅속++;
    const seen = village.residents.filter((r) => r.visible); for (const r of seen) { const q = r.seat ? [r.seat.pos[0], r.seat.pos[2]] : r.pos, far = Math.hypot(q[0] - p.pos[0], q[1] - p.pos[2]); if (far < out.주인공과주민) { out.주인공과주민 = +far.toFixed(3); out.누구 = `${r.id} ${r.action} ${game.time.toFixed(1)}초 ${p.seat ? '앉음' : p.speed.toFixed(1)}`; } if (Math.hypot(q[0] - v[0], q[1] - v[2]) < 0.28 && v[1] < space.heightAt(...q) + 1.8) out.사람속++; const hit = r.action === 'walk' && inside([r.pos[0], -1e3, r.pos[1]], space.solids, 0.02); if (hit) { out.주민벽++; const k = `${r.id} ${hit.x.toFixed(1)},${hit.z.toFixed(1)} ${hit.box ? `상자 ${hit.hx.toFixed(2)}x${hit.hz.toFixed(2)}` : `둥근 ${hit.r.toFixed(2)}`}`; out.어느벽[k] = (out.어느벽[k] ?? 0) + 1; } out.몸짓[r.action] = (out.몸짓[r.action] ?? 0) + 1; }
    seen.forEach((a, n) => seen.slice(n + 1).forEach((b) => { if (!a.seat && !b.seat) out.주민끼리 = Math.min(out.주민끼리, +Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1]).toFixed(3)); }));
    if (was) out.튐 = Math.max(out.튐, +Math.hypot(p.pos[0] - was[0], p.pos[2] - was[2]).toFixed(3)); was = [...p.pos]; if (eye) { const far = Math.hypot(...v.map((x, k) => x - eye[k])); if (far > 0.2) out.튄곳.push(`${(i / 60).toFixed(2)}초 ${far.toFixed(2)}m 주인공 ${p.pos.map((x) => x.toFixed(1))}${p.seat ? ' 앉음' : ''} 카메라 ${eye.map((x) => x.toFixed(2))} → ${v.map((x) => x.toFixed(2))} 팔 ${camera.arm.toFixed(2)}`); out.카메라튐 = Math.max(out.카메라튐, +far.toFixed(3)); } eye = [...v];
    if (p.goal && p.goal !== goal) { if (goal && !goal.arrived) out.막힘++; goal = p.goal; out.들른곳.push(`${goal.purpose} ${goal.path.at(-1).map((x) => x.toFixed(0))}`); } if (i % 240 === 239) await new Promise((r) => setTimeout(r));
  }
  return out;
}
