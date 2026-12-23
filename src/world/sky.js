// 저녁 하늘과 빛의 설정. 해의 높이 하나로 빛의 색과 세기가 정해진다.
import { norm, lerp, smoothstep } from '../core/math.js';

/** elevation, azimuth는 도. azimuth 0은 +z(호수 쪽), 90은 +x다. */
export function makeSky(elevation = 7.5, azimuth = 24) {
  const el = (elevation * Math.PI) / 180, az = (azimuth * Math.PI) / 180; const day = smoothstep(-3, 14, elevation); const up = smoothstep(-2.5, 1.5, elevation);
  const k = 13 * up; const g = lerp(0.24, 0.62, smoothstep(0, 16, elevation)), b = lerp(0.055, 0.34, smoothstep(0, 18, elevation));
  return {
    sun: { dir: norm([Math.sin(az) * Math.cos(el), Math.sin(Math.max(el, 0.012)), Math.cos(az) * Math.cos(el)]), color: [k, k * (g + 0.10), k * (b + 0.08)], sky: 20 },
    groundBounce: [lerp(0.03, 0.22, day), lerp(0.03, 0.15, day), lerp(0.035, 0.10, day)], horizon: [lerp(0.05, 0.22, day), lerp(0.05, 0.16, day), lerp(0.06, 0.12, day)],
    cloud: { seed: 3, coverage: 0.52 }, wind: { dir: [0.75, -0.66], strength: 0.8 }, fog: [0.0019, 0.20, 0.0004, 0],
  };
}
