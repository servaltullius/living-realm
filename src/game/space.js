// 막힌 곳. 사람이 벽을 뚫지 않게 밀어내고, 카메라가 벽 뒤로 넘어가지 않게 줄의 길이를 잰다.
// 막는 것은 { at:[x,z], half:[가로, 세로], yaw, height } 상자이거나 { at:[x,z], r, height? } 기둥이다. seeThrough: 난간처럼 사람은 막지만 너머가 보이는 것
// 지붕과 내민 2층은 { center:[x,y,z], half:[3], axes:[3] } 덮개로 따로 받는다. 사람은 그 아래를 지나가고 카메라만 막힌다.
import { clamp } from '../core/math.js';

const CELL = 6, DEEP = 1e3; // 막힌 상자는 땅속 깊이까지 이어진다
/** 카메라가 벽에서 떨어질 거리. 벽에 바짝 붙어 출발하면 그 틈의 절반만 띄워야 벽을 따라 뻗은 줄이 곧바로 막히지 않는다. */
const room = (r, gap) => (gap < 0.09 ? gap * 0.9 : Math.min(r, Math.max(0.08, gap * 0.5)));
/** 상자(half) 한가운데서 잰 o에서 d로 뻗은 줄이 상자에 r까지 다가서는 거리. far 안에 다가서지 않거나 상자 안에서 출발하면 far다. */
function strike(o, d, half, r, far) {
  const away = (t) => Math.hypot(Math.max(0, Math.abs(o[0] + d[0] * t) - half[0]), Math.max(0, Math.abs(o[1] + d[1] * t) - half[1]), Math.max(0, Math.abs(o[2] + d[2] * t) - half[2])), gap = away(0); if (gap === 0) return far; const w = room(r, gap); let a = 0, b = far;
  for (let i = 0; i < 3; i++) { const h = half[i] + w; if (Math.abs(d[i]) < 1e-6) { if (Math.abs(o[i]) > h) return far; continue; } const t = -o[i] / d[i], s = h / Math.abs(d[i]); a = Math.max(a, t - s); b = Math.min(b, t + s); if (a > b) return far; }
  // 네모나게 부풀린 상자는 모서리에서 헛되이 막는다. 거리는 줄을 따라 한 번만 줄었다 늘므로 가장 가까운 곳을 찾고, 거기까지 반씩 좁힌다
  let lo = a, hi = b; for (let i = 0; i < 18; i++) { const p = lo + (hi - lo) / 3, q = hi - (hi - lo) / 3; if (away(p) < away(q)) hi = q; else lo = p; } hi = (lo + hi) / 2; if (away(hi) >= w) return far;
  for (let i = 0; i < 14; i++) { const m = (a + hi) / 2; if (away(m) < w) hi = m; else a = m; } return a;
}

export class Space {
  /** heightAt(x, z)는 발 디디는 높이, open(x, z)는 걸어도 되는 곳이면 0, 아니면 밀어낼 방향 [x, z]을 준다. */
  constructor({ heightAt, open = () => null }) { this.heightAt = heightAt; this.open = open; this.cells = new Map(); this.solids = []; this.shields = []; }

  add(list) {
    for (const s of list) {
      const box = !!s.half, c = Math.cos(s.yaw ?? 0), n = Math.sin(s.yaw ?? 0), reach = box ? Math.hypot(...s.half) : s.r; const solid = { x: s.at[0], z: s.at[1], c, n, box, hx: s.half?.[0] ?? 0, hz: s.half?.[1] ?? 0, r: s.r ?? 0, reach, top: this.heightAt(...s.at) + (s.height ?? (box ? 3 : 6)), thin: s.seeThrough ?? (box ? Math.min(...s.half) < 0.12 && s.height < 1.4 : s.r < 0.45) }; // 울타리, 난간, 기둥은 그 너머가 보이므로 카메라를 막지 않는다
      this.solids.push(solid); const R = reach + 1; for (let i = Math.floor((solid.x - R) / CELL); i <= Math.floor((solid.x + R) / CELL); i++) for (let j = Math.floor((solid.z - R) / CELL); j <= Math.floor((solid.z + R) / CELL); j++) { const k = `${i},${j}`; if (!this.cells.has(k)) this.cells.set(k, []); this.cells.get(k).push(solid); }
    }
    return this;
  }
  shield(list) { for (const s of list) this.shields.push({ ...s, reach: Math.hypot(...s.half) }); return this; }
  near(x, z) { return this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []; }

  /** 반지름 r인 몸을 막힌 곳 밖으로 밀어낸 자리. others는 [{ x, z, r }] 다른 사람들이다. */
  push(x, z, r, others = []) {
    for (let k = 0; k < 3; k++) {
      let moved = false;
      for (const s of this.near(x, z)) {
        const dx = x - s.x, dz = z - s.z;
        if (s.box) {
          const lx = dx * s.c - dz * s.n, lz = dx * s.n + dz * s.c; const qx = clamp(lx, -s.hx, s.hx), qz = clamp(lz, -s.hz, s.hz); let ox = lx - qx, oz = lz - qz; const d = Math.hypot(ox, oz); if (d >= r) continue;
          let nx, nz; if (d > 1e-6) { nx = qx + (ox / d) * r; nz = qz + (oz / d) * r; } else { const ex = s.hx - Math.abs(lx), ez = s.hz - Math.abs(lz); nx = lx; nz = lz; if (ex < ez) nx = (Math.sign(lx) || 1) * (s.hx + r); else nz = (Math.sign(lz) || 1) * (s.hz + r); }
          x = s.x + nx * s.c + nz * s.n; z = s.z - nx * s.n + nz * s.c; moved = true;
        } else { const d = Math.hypot(dx, dz), m = s.r + r; if (d >= m) continue; const e = d > 1e-6 ? m / d : 0; x = e ? s.x + dx * e : s.x + m; z = e ? s.z + dz * e : s.z; moved = true; }
      }
      for (const o of others) { const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), m = o.r + r; if (d >= m || d < 1e-6) continue; x = o.x + (dx / d) * m; z = o.z + (dz / d) * m; moved = true; }
      const out = this.open(x, z); if (out) { x += out[0]; z += out[1]; moved = true; }
      if (!moved) break;
    }
    return [x, z];
  }

  /** from에서 dir(단위)로 length만큼 뻗을 때, 반지름 r인 카메라가 막히지 않고 갈 수 있는 거리. 울타리와 가는 기둥은 지나친다. fine이면 그것까지 센다. */
  reach(from, dir, length, r = 0.22, fine = false) {
    let best = length; const mx = from[0] + dir[0] * length * 0.5, mz = from[2] + dir[2] * length * 0.5;
    for (const s of this.solids) {
      if ((s.thin && !fine) || Math.hypot(s.x - mx, s.z - mz) > s.reach + length * 0.5 + 1) continue; const ox = from[0] - s.x, oz = from[2] - s.z;
      if (s.box) best = strike([ox * s.c - oz * s.n, from[1] - s.top + DEEP, ox * s.n + oz * s.c], [dir[0] * s.c - dir[2] * s.n, dir[1], dir[0] * s.n + dir[2] * s.c], [s.hx, DEEP, s.hz], r, best);
      else { const gap = Math.hypot(ox, oz) - s.r; if (gap <= 0) continue; const w = room(r, gap), R = s.r + w; const A = dir[0] ** 2 + dir[2] ** 2, B = ox * dir[0] + oz * dir[2], C = ox * ox + oz * oz - R * R; if (A < 1e-6) continue; const D = B * B - A * C; if (D < 0) continue; const t = (-B - Math.sqrt(D)) / A; if (t > 0 && t < best && from[1] + dir[1] * t < s.top + w) best = t; }
    }
    const mid = from.map((v, i) => v + dir[i] * length * 0.5), along = (axes, v) => axes.map((a) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]);
    for (const { center, half, axes, reach } of this.shields) if (Math.hypot(center[0] - mid[0], center[1] - mid[1], center[2] - mid[2]) < reach + length * 0.5 + 1) best = strike(along(axes, from.map((v, i) => v - center[i])), along(axes, dir), half, r, best);
    return best;
  }

  /** 같은 줄이 땅이나 마루에 닿기까지의 거리. */
  skim(from, dir, length, r = 0.22) {
    const clear = (t) => from[1] + dir[1] * t - this.heightAt(from[0] + dir[0] * t, from[2] + dir[2] * t) - r - 0.06;
    for (let t = 0.3; t < length; t += 0.25) { if (clear(t) >= 0) continue; let a = Math.max(0.3, t - 0.25), b = t; for (let i = 0; i < 6; i++) { const m = (a + b) / 2; if (clear(m) < 0) b = m; else a = m; } return a; } // 닿는 점을 반씩 좁혀 찾는다. 칸 단위로 멈추면 카메라가 덜컥거린다
    return length;
  }
}
