// 지구 대기의 산란(Hillaire 2020 방식). 거리 단위는 km다.
const GROUND_R = 6360.0;
const TOP_R = 6460.0;
const RAYLEIGH = vec3f(5.802e-3, 13.558e-3, 33.1e-3);
const MIE_SCA = 7.5e-3;   // 저녁 골짜기의 옅은 먼지와 물기를 보태 맑은 날의 두 배쯤으로 둔다
const MIE_EXT = 8.3e-3;
const OZONE = vec3f(0.650e-3, 1.881e-3, 0.085e-3);
const ATM_PI = 3.14159265359;

struct Medium { scaR: vec3f, scaM: f32, ext: vec3f };
fn medium(h: f32) -> Medium {
  let r = exp(-h / 8.0); let m = exp(-h / 1.2); let o = max(0.0, 1.0 - abs(h - 25.0) / 15.0);
  var md: Medium; md.scaR = RAYLEIGH * r; md.scaM = MIE_SCA * m;
  md.ext = RAYLEIGH * r + vec3f(MIE_EXT * m) + OZONE * o; return md;
}
fn raySphere(ro: vec3f, rd: vec3f, r: f32) -> vec2f {
  let b = dot(ro, rd); let c = dot(ro, ro) - r * r; let d = b * b - c;
  if (d < 0.0) { return vec2f(-1.0); } let s = sqrt(d); return vec2f(-b - s, -b + s);
}
fn transUV(r: f32, mu: f32) -> vec2f {
  let H = sqrt(TOP_R * TOP_R - GROUND_R * GROUND_R); let rho = sqrt(max(0.0, r * r - GROUND_R * GROUND_R));
  let disc = r * r * (mu * mu - 1.0) + TOP_R * TOP_R; let d = max(0.0, -r * mu + sqrt(max(disc, 0.0)));
  let dMin = TOP_R - r; let dMax = rho + H;
  return vec2f((d - dMin) / (dMax - dMin), rho / H);
}
fn transFromUV(uv: vec2f) -> vec2f {
  let H = sqrt(TOP_R * TOP_R - GROUND_R * GROUND_R); let rho = H * uv.y; let r = sqrt(rho * rho + GROUND_R * GROUND_R);
  let dMin = TOP_R - r; let dMax = rho + H; let d = dMin + uv.x * (dMax - dMin);
  var mu = 1.0; if (d > 0.0) { mu = (H * H - rho * rho - d * d) / (2.0 * r * d); }
  return vec2f(r, clamp(mu, -1.0, 1.0));
}
fn phaseR(c: f32) -> f32 { return 3.0 / (16.0 * ATM_PI) * (1.0 + c * c); }
fn phaseHG(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / (4.0 * ATM_PI * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5)); }
fn phaseM(c: f32) -> f32 { return mix(phaseHG(c, 0.8), phaseHG(c, -0.2), 0.12); }
