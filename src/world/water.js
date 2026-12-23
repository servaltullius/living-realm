// 잔잔한 저녁 호수와 작은 나무 잔교.
import { Random } from '../core/random.js';
import { clamp, lerp } from '../core/math.js';
import { MeshBuilder } from '../gpu/mesh.js';
import { MAT } from '../gpu/materials.js';
import { LAKE } from './layout.js';
import { PIER, bedAt, buildPatches, landMap, shoreDistance, toHalf } from './terrain.js';

const WAVES = 256;
/** 바람이 밀어 만든 잔물결의 기울기 한 장. 어느 쪽으로 이어도 이음매가 없다. 작은 장마다 기울기의 흩어짐(b)을 남겨 먼 물의 반짝임에 쓴다. */
function waveTexture(gpu) {
  const N = WAVES, rnd = new Random(505), sx = new Float32Array(N * N), sz = new Float32Array(N * N);
  for (let w = 0; w < 72; w++) {
    const k = 2 + 26 * rnd.next() ** 1.6, a = rnd.bell() * 1.25 + 0.6; const kx = Math.round(k * Math.cos(a)), kz = Math.round(k * Math.sin(a)); const m = Math.hypot(kx, kz); if (m < 1) continue; const amp = m ** -0.55 * rnd.range(0.5, 1), ph = rnd.range(0, 6.283);
    const cx = new Float32Array(N), dx = new Float32Array(N); for (let i = 0; i < N; i++) { const q = (6.2831853 * kx * i) / N + ph; cx[i] = Math.cos(q); dx[i] = Math.sin(q); }
    for (let j = 0; j < N; j++) { const q = (6.2831853 * kz * j) / N, c = Math.cos(q) * amp, s = Math.sin(q) * amp; for (let i = 0, o = j * N; i < N; i++, o++) { const v = cx[i] * c - dx[i] * s; sx[o] += (v * kx) / m; sz[o] += (v * kz) / m; } }
  }
  let rms = 0; for (let i = 0; i < N * N; i++) rms += sx[i] ** 2 + sz[i] ** 2; rms = Math.sqrt(rms / (2 * N * N));
  let level = new Float32Array(N * N * 4); for (let i = 0; i < N * N; i++) { const a = sx[i] / rms, b = sz[i] / rms; level.set([a, b, a * a + b * b, 0], i * 4); }
  const mips = Math.log2(N) + 1; const tex = gpu.texture(N, N, 'rgba16float', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, { mips, label: 'waves' });
  for (let m = 0, n = N; m < mips; m++, n >>= 1) {
    const half = new Uint16Array(n * n * 4); for (let i = 0; i < n * n; i++) { const o = i * 4; half[o] = toHalf(level[o]); half[o + 1] = toHalf(level[o + 1]); half[o + 2] = toHalf(Math.max(0, level[o + 2] - level[o] ** 2 - level[o + 1] ** 2)); }
    gpu.queue.writeTexture({ texture: tex, mipLevel: m }, half, { bytesPerRow: n * 8 }, [n, n]); if (n === 1) break;
    const h = n / 2, next = new Float32Array(h * h * 4); for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) for (let c = 0; c < 3; c++) { const o = (j * 2 * n + i * 2) * 4 + c; next[(j * h + i) * 4 + c] = (level[o] + level[o + 4] + level[o + n * 4] + level[o + n * 4 + 4]) / 4; } level = next;
  }
  return tex;
}

/** 물가 가까이는 1m, 먼 물은 성기게. */
function waterStep(n) {
  const cx = n.x + n.size / 2, cz = n.z + n.size / 2, r = n.size * 0.71; const shore = Math.abs(shoreDistance(cx, cz)) < r + 6; const far = Math.max(0, Math.hypot(cx - 17, cz - 100) - r); if (n.size > 512) return 1; return shore ? 1 + far * 0.03 : 6 + far * 0.05;
}
/** 위치 12, 물가까지/64·물가 쪽 방향 xz 8 = 20바이트 */
function fillWater(n, f, s, base) {
  const step = n.size / 32;
  for (let j = 0; j <= 32; j++) for (let i = 0; i <= 32; i++) {
    const x = n.x + i * step, z = n.z + j * step, v = base + j * 33 + i, d = shoreDistance(x, z); let gx = 0, gz = 0; if (d > -14 && d < 6) { gx = shoreDistance(x + 0.5, z) - d; gz = shoreDistance(x, z + 0.5) - d; const l = Math.hypot(gx, gz) || 1; gx /= l; gz /= l; }
    f.set([x, LAKE.level, z], v * 5); const o = v * 10 + 6; s[o] = Math.round(clamp(-d / 64, -1, 1) * 32767); s[o + 1] = Math.round(gx * 32767); s[o + 2] = Math.round(gz * 32767);
  }
  return [LAKE.level - 0.1, LAKE.level + 0.1];
}

/** 널판, 멍에, 말뚝으로 된 잔교. 오래 써서 널마다 높이와 길이가 조금씩 다르다. */
function buildPier(world) {
  const r = new Random(61), m = new MeshBuilder(); const { x, z0, z1, half, top } = PIER; const grey = () => { const g = r.range(0.34, 0.5); return [g * 1.02, g, g * r.range(0.9, 0.98)]; };
  for (let z = z0; z < z1 - 0.05;) {
    const w = r.range(0.13, 0.2), t = 0.045, a = r.bell() * 0.018, tilt = r.bell() * 0.008, l = half + r.range(0.02, 0.1), c = [x + r.bell() * 0.03, top - t / 2 + r.bell() * 0.004, z + w / 2];
    m.use(MAT.planks, grey()).box(c, [l, t / 2, w / 2], [[Math.cos(a), tilt, -Math.sin(a)], [-tilt, 1, 0], [Math.sin(a), 0, Math.cos(a)]], 0.007, 0, [r.range(0, 9), r.range(0, 9)]); z += w + r.range(0.006, 0.016);
  }
  for (const side of [-1, 1]) m.use(MAT.timber, [0.36, 0.34, 0.31]).beam([x + side * 0.7, top - 0.125, z0 - 0.35], [x + side * 0.7, top - 0.125, z1 - 0.06], 0.13, 0.15, undefined, 0.015, [side * 3, 0]);
  const pairs = 5; for (let i = 0; i < pairs; i++) {
    const z = lerp(z0 + 0.5, z1 - 0.22, i / (pairs - 1)); m.use(MAT.timber, [0.33, 0.31, 0.28]).beam([x - half - 0.18, top - 0.27, z], [x + half + 0.18, top - 0.27, z], 0.13, 0.14, undefined, 0.015, [i * 2.3, 1]);
    for (const side of [-1, 1]) {
      const px = x + side * (half + 0.1), rad = r.range(0.085, 0.11), up = i === pairs - 1 ? r.range(0.72, 0.86) : i % 2 ? r.range(0.1, 0.2) : r.range(0.4, 0.55), lean = [r.bell() * 0.05, r.bell() * 0.05]; const foot = bedAt(px, z) - 0.5, wet = LAKE.level + 0.12; const P = (y) => [px + (lean[0] * (y - top)) / 1.5, y, z + (lean[1] * (y - top)) / 1.5]; const knob = (a, v) => 1 + 0.05 * Math.sin(a * 3 + i) + 0.03 * Math.sin(v * 9 + a * 2);
      // 물에 잠겼던 아래쪽은 검푸르게 젖어 있다.
      if (foot < wet) m.use(MAT.timber, [0.13, 0.145, 0.10]).tube([P(foot), P((foot + wet) / 2), P(wet)], [rad * 1.08, rad * 1.05, rad * 1.02], 12, false, false, knob);
      m.use(MAT.timber, [0.37, 0.35, 0.32]).tube([P(Math.max(foot, wet)), P(lerp(wet, top + up, 0.5)), P(top + up - 0.02), P(top + up)], [rad * 1.02, rad, rad * 0.97, rad * 0.86], 12, true, false, knob);
      if (i === pairs - 1 && side < 0) { const ring = []; for (let k = 0; k <= 60; k++) { const a = (k / 60) * Math.PI * 2 * 3.6, y = top + 0.3 + k * 0.0018, p = P(y); ring.push([p[0] + Math.cos(a) * (rad + 0.018), y, p[2] + Math.sin(a) * (rad + 0.018)]); } const e = ring[ring.length - 1]; for (let k = 1; k <= 8; k++) ring.push([e[0] + 0.02 + k * 0.05, Math.max(top + 0.016, e[1] - k * k * 0.011), e[2] - 0.03 * k + 0.05 * Math.sin(k)]); m.use(MAT.rope, [0.5, 0.45, 0.36]).tube(ring, ring.map(() => 0.015), 7); }
    }
  }
  return m.build(world, 'static', { label: '잔교' });
}

/** 호수와 잔교를 만들어 장면에 올린다. */
export async function buildWater(world, scene) {
  const land = landMap(world); const waves = waveTexture(world.gpu); const group = world.renderer.group('water', { 0: land.tex, 1: land.info, 2: waves });
  const patches = buildPatches(world, { family: 'water', wanted: waterStep, keep: (n) => shoreDistance(n.x + n.size / 2, n.z + n.size / 2) < n.size * 0.75 + 3, stride: 20, fill: fillWater, group, label: '호수' });
  for (const d of patches) scene.drawables.add(d); scene.drawables.add(buildPier(world)); return { patches };
}
