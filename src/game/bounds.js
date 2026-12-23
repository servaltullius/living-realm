// 걸어도 되는 곳의 끝. 물가와 잔교, 마을 둘레에서 몸을 되돌린다.
// 되돌리는 양은 금을 넘은 만큼이고 자리에 따라 이어져 변한다. 그래야 끝을 따라 걸어도 몸이 튀지 않는다.
import { clamp } from '../core/math.js';
import { nearestRoad } from '../world/layout.js';
import { PIER, shoreDistance } from '../world/terrain.js';

const WANDER = 32; // 길섶에서 이만큼까지 벗어날 수 있다(m)
const SOUTH = -112; // 마을 남쪽 끝
const SHORE = 0.6; // 물에서 이만큼 떨어진다(m)
const DECK = { half: PIER.half - 0.32, z0: PIER.z0 - 0.5, z1: PIER.z1 - 0.4 }; // 잔교에서 몸의 가운데가 있을 수 있는 자리

/** 물 쪽으로 넘었으면 뭍이나 널판 가운데 가까운 쪽으로 되돌린다. */
function dry(x, z) {
  const s = shoreDistance(x, z); if (s >= SHORE) return [x, z];
  const dx = clamp(x, PIER.x - DECK.half, PIER.x + DECK.half) - x, dz = clamp(z, DECK.z0, DECK.z1) - z; if (Math.hypot(dx, dz) <= SHORE - s) return [x + dx, z + dz];
  const e = 0.4, gx = shoreDistance(x + e, z) - shoreDistance(x - e, z), gz = shoreDistance(x, z + e) - shoreDistance(x, z - e), l = Math.hypot(gx, gz) || 1; return [x + (gx / l) * (SHORE - s), z + (gz / l) * (SHORE - s)];
}

/** (x, z)를 걸어도 되는 곳으로 되돌릴 만큼 [dx, dz]. 이미 괜찮으면 null */
export function bounds(x, z) {
  let [u, v] = dry(x, z); const r = nearestRoad(u, v), far = r.d - r.width / 2 - WANDER; if (far > 0) { u += ((r.at[0] - u) / r.d) * far; v += ((r.at[1] - v) / r.d) * far; }
  v = Math.max(v, SOUTH); return Math.abs(u - x) + Math.abs(v - z) > 1e-9 ? [u - x, v - z] : null;
}
