// 막힌 곳. 사람이 벽을 뚫지 않게 밀어내고, 카메라가 벽 뒤로 넘어가지 않게 줄의 길이를 잰다.
// 막는 것은 { at:[x,z], half:[가로, 세로], yaw, height } 상자이거나 { at:[x,z], r, height? } 기둥이다. seeThrough: 난간처럼 사람은 막지만 너머가 보이는 것
import { clamp } from '../core/math.js';

const CELL = 6;

export class Space {
  /** heightAt(x, z)는 발 디디는 높이, open(x, z)는 걸어도 되는 곳이면 0, 아니면 밀어낼 방향 [x, z]을 준다. */
  constructor({ heightAt, open = () => null }) { this.heightAt = heightAt; this.open = open; this.cells = new Map(); this.solids = []; }

  add(list) {
    for (const s of list) {
      const box = !!s.half, c = Math.cos(s.yaw ?? 0), n = Math.sin(s.yaw ?? 0), reach = box ? Math.hypot(...s.half) : s.r; const solid = { x: s.at[0], z: s.at[1], c, n, box, hx: s.half?.[0] ?? 0, hz: s.half?.[1] ?? 0, r: s.r ?? 0, reach, top: this.heightAt(...s.at) + (s.height ?? (box ? 3 : 6)), thin: s.seeThrough ?? (box ? Math.min(...s.half) < 0.12 && s.height < 1.4 : s.r < 0.45) }; // 울타리, 난간, 기둥은 그 너머가 보이므로 카메라를 막지 않는다
      this.solids.push(solid); const R = reach + 1; for (let i = Math.floor((solid.x - R) / CELL); i <= Math.floor((solid.x + R) / CELL); i++) for (let j = Math.floor((solid.z - R) / CELL); j <= Math.floor((solid.z + R) / CELL); j++) { const k = `${i},${j}`; if (!this.cells.has(k)) this.cells.set(k, []); this.cells.get(k).push(solid); }
    }
    return this;
  }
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

  /** from에서 dir(단위)로 length만큼 뻗을 때, 반지름 r인 카메라가 막히지 않고 갈 수 있는 거리. 울타리와 가는 기둥은 지나친다. */
  reach(from, dir, length, r = 0.22) {
    let best = length; const mx = from[0] + dir[0] * length * 0.5, mz = from[2] + dir[2] * length * 0.5;
    for (const s of this.solids) {
      if (s.thin || Math.hypot(s.x - mx, s.z - mz) > s.reach + length * 0.5 + 1) continue; const above = Math.max(0, from[1] - s.top);
      if (s.box) {
        const ox = from[0] - s.x, oz = from[2] - s.z; const o = [ox * s.c - oz * s.n, from[1], ox * s.n + oz * s.c], d = [dir[0] * s.c - dir[2] * s.n, dir[1], dir[0] * s.n + dir[2] * s.c]; const gap = Math.hypot(Math.max(0, Math.abs(o[0]) - s.hx), Math.max(0, Math.abs(o[2]) - s.hz), above); if (gap === 0) continue; const w = Math.min(r, gap * 0.96); // 벽에 바짝 붙어 출발하면 그 틈만큼만 띄운다
        const lo = [-s.hx - w, -1e3, -s.hz - w], hi = [s.hx + w, s.top + w, s.hz + w]; let a = 0, b = best, hit = true;
        for (let i = 0; i < 3; i++) { if (Math.abs(d[i]) < 1e-6) { if (o[i] < lo[i] || o[i] > hi[i]) { hit = false; break; } continue; } let t0 = (lo[i] - o[i]) / d[i], t1 = (hi[i] - o[i]) / d[i]; if (t0 > t1) [t0, t1] = [t1, t0]; a = Math.max(a, t0); b = Math.min(b, t1); if (a > b) { hit = false; break; } }
        if (hit && a > 1e-4) best = Math.min(best, a);
      } else {
        const ox = from[0] - s.x, oz = from[2] - s.z, gap = Math.hypot(ox, oz) - s.r; if (gap <= 0) continue; const w = Math.min(r, gap * 0.96), R = s.r + w; const A = dir[0] ** 2 + dir[2] ** 2, B = ox * dir[0] + oz * dir[2], C = ox * ox + oz * oz - R * R; if (A < 1e-6) continue; const D = B * B - A * C; if (D < 0) continue; const t = (-B - Math.sqrt(D)) / A; if (t > 0 && t < best && from[1] + dir[1] * t < s.top + w) best = t;
      }
    }
    return best;
  }

  /** 같은 줄이 땅이나 마루에 닿기까지의 거리. */
  skim(from, dir, length, r = 0.22) {
    const clear = (t) => from[1] + dir[1] * t - this.heightAt(from[0] + dir[0] * t, from[2] + dir[2] * t) - r - 0.06;
    for (let t = 0.3; t < length; t += 0.25) { if (clear(t) >= 0) continue; let a = Math.max(0.3, t - 0.25), b = t; for (let i = 0; i < 6; i++) { const m = (a + b) / 2; if (clear(m) < 0) b = m; else a = m; } return a; } // 닿는 점을 반씩 좁혀 찾는다. 칸 단위로 멈추면 카메라가 덜컥거린다
    return length;
  }
}
