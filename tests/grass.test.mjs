// 풀과 낙엽은 화면에 걸리는 네모칸만 그린다. 빠뜨린 칸이 있으면 걸을 때 땅이 네모나게 비었다가 채워진다.
//   node --test tests/grass.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Random } from '../src/core/random.js';
import { clamp, frustumPlanes, mat4LookAt, mat4Mul, mat4PerspectiveRevInf } from '../src/core/math.js';
import { LAND, aimRow, surveyLots } from '../src/world/grass.js';

const { x0, z0, cell, w, h } = LAND, rng = new Random(7), ground = (x, z) => 6 + 5 * Math.sin(x / 19) * Math.cos(z / 23);
const data = new Uint32Array(w * h * 2), bytes = new Uint8Array(data.buffer);
for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
  const o = j * w + i, wet = Math.sin(i / 40) > 0.8; data[o * 2] = Math.round(((ground(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell) + 8) * 65535) / 96);
  bytes.set(wet ? [0, 0, 0, 0] : [200, 60, 0, 90], o * 8 + 4);
}
/** 카메라 하나로 띠를 그릴 때 그리는 칸의 모임 */
const drawn = (band, lots, camera, planes) => { const set = new Set(); for (let k = 0; k < Math.ceil((2 * band.to) / band.tile) + 2; k++) { const d = { instances: 0, firstInstance: 0 }; aimRow(d, k, band, lots, camera, planes); for (let i = 0; i < d.instances; i++) set.add(d.firstInstance + i); } return set; };

test('화면에 보이는 풀과 낙엽의 칸은 하나도 빠지지 않는다', () => {
  let seen = 0, sent = 0, all = 0, beyond = 0;
  for (const what of [0, 1]) for (const band of [{ from: 0, to: 8, tile: 2 }, { from: 8, to: 20, tile: 4 }, { from: 22, to: 42, tile: 6 }, { from: 36, to: 62, tile: 8 }]) {
    const lots = surveyLots(data, band, what);
    for (let n = 0; n < 40; n++) {
      const rim = n % 4 === 0, x = rim ? rng.pick([x0 + 5, x0 + w * cell - 5]) : rng.range(-90, 90), z = rim ? rng.pick([z0 + 4, z0 + h * cell - 4]) : rng.range(-90, 40), at = [x, ground(x, z) + rng.range(0.4, 6), z], yaw = rng.range(0, 6.28), pitch = rng.range(-0.9, 0.5), forward = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
      const vp = mat4Mul(mat4PerspectiveRevInf(0.8, 16 / 9, 0.05), mat4LookAt(at, at.map((v, i) => v + forward[i]), [0, 1, 0])), planes = frustumPlanes(vp), set = drawn(band, lots, { position: at }, planes); sent += set.size; all += (Math.PI * (band.to ** 2 - band.from ** 2)) / band.tile ** 2;
      for (let p = 0; p < 400; p++) {
        const r = Math.sqrt(rng.range(band.from ** 2, band.to ** 2)), a = rng.range(0, 6.28), px = x + r * Math.cos(a), pz = z + r * Math.sin(a), i = clamp(Math.floor((px - x0) / cell), 0, w - 1), j = clamp(Math.floor((pz - z0) / cell), 0, h - 1); if (!data[(j * w + i) * 2 + 1]) continue;
        const dist = Math.hypot(r, 1.6); if (dist < band.from || dist >= band.to) continue; const q = [px, ((data[(j * w + i) * 2] & 0xffff) * 96) / 65535 - 8 + (what ? 0 : 0.2), pz]; if (i !== Math.floor((px - x0) / cell) || j !== Math.floor((pz - z0) / cell)) beyond++; if (planes.some((s) => s[0] * q[0] + s[1] * q[1] + s[2] * q[2] + s[3] < 0)) continue;
        seen++; assert.ok(set.has((Math.floor((pz - z0) / band.tile) + lots.pad) * lots.across + Math.floor((px - x0) / band.tile) + lots.pad), `카메라 ${at.map((v) => v.toFixed(1))}에서 ${q.map((v) => v.toFixed(1))}의 칸이 빠졌다`);
      }
    }
  }
  assert.ok(seen > 5000, `본 자리 ${seen}`); assert.ok(beyond > 500, `표 밖에서 본 자리 ${beyond}`); assert.ok(sent < all * 0.75, `보이지 않는 칸을 많이 그린다: ${sent} / ${all.toFixed(0)}`);
});
