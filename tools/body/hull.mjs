// 치마가 비켜 가는 몸통(wear.js의 capsules)에서 점이 얼마나 나와 있는지 재고, 나온 점을 안으로 들인다.
import { BONES } from '../../src/human/skeleton.js';

const MIDDLE = 0.10; // 몸의 한가운데에서 이만큼(m) 안쪽의 점은 가운데에 가까울수록 옆으로 덜 옮긴다. 그대로 두면 이웃한 점이 왼다리와 오른다리로 갈라져 천이 찢긴 듯 늘어난다
const BLEND = 0.01; // 거의 같은 거리에 있는 기둥끼리는 이만큼(m)의 차이로 섞어 방향을 정한다. 가장 가까운 하나만 따르면 기둥이 바뀌는 데서 천이 꺾인다

/** 기둥마다 [겉에서의 거리, 축으로 가는 방향(높이는 뺀다)] */
const toward = (caps, p) => caps.map(([, a, b, ra, rb]) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], t = Math.min(1, Math.max(0, (dx * (p[0] - a[0]) + dy * (p[1] - a[1]) + dz * (p[2] - a[2])) / (dx * dx + dy * dy + dz * dz))), x = a[0] + dx * t - p[0], y = a[1] + dy * t - p[1], z = a[2] + dz * t - p[2], l = Math.hypot(x, z) || 1;
  return [Math.hypot(x, y, z) - ra - (rb - ra) * t, x / l, z / l];
});
/** 몸통 겉에서의 거리(m). 안이면 음수다. 치마는 두 다리 사이로 내려앉으므로 다리마다 따로 잰다. */
export const sunk = (caps, p) => Math.min(...toward(caps, p).map(([far]) => far));
/** over(점)이 0보다 크면 그만큼씩 안으로 옮긴 자리. 높이는 그대로 둔다. 위아래로 옮기면 엉덩이 밑의 천이 늘어난다. 끝내 다 들어가지 않으면 가장 덜 나온 자리를 준다.
 * list는 그 점의 비중 [뼈 번호, 무게]다. 한쪽 다리만 따라가는 점은 그 다리 속으로 들이고, 두 다리를 함께 따라가는 가랑이의 점은 앞뒤로만 옮긴다. 다른 다리 속으로 옮기면 걸을 때 도로 나온다. */
export function within(caps, p, over, list) {
  const on = (b, s) => BONES[b].name.endsWith(s), [left, right] = ['L', 'R'].map((s) => list.reduce((sum, [b, w]) => sum + (on(b, s) ? w : 0), 0)), side = 1 - 2 * Math.min(left, right), pull = caps.map(([b]) => (on(b, 'L') && right > left ? left / right : on(b, 'R') && left > right ? right / left : 1));
  let best = p, least = over(p); for (let i = 0, q = p, far = least; i < 60 && least > 0; i++) {
    const near = toward(caps, q), first = Math.min(...near.map(([d], k) => (pull[k] > 0.01 ? d : Infinity))); let x = 0, z = 0; for (const [k, [d, dx, dz]] of near.entries()) { const w = pull[k] * Math.exp((first - d) / BLEND); x += dx * w; z += dz * w; } x *= side * Math.min(1, Math.abs(q[0]) / MIDDLE); const l = Math.hypot(x, z) || 1, step = Math.max(far, 0.0005);
    q = [q[0] + (x / l) * step, q[1], q[2] + (z / l) * step]; far = over(q); if (far < least) [best, least] = [q, far];
  }
  return best;
}
