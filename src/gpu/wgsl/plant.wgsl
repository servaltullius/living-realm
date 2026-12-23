// 나무와 풀이 함께 쓰는 바람과 잎의 모양과 빛.
//!include lit
//!include noise

/** 해 그림자를 그리는 중인지. 해 그림자는 직교 투영이라 w가 늘 1이다. */
fn sunPass() -> bool { return frame.viewProj[0].w == 0.0 && frame.viewProj[1].w == 0.0 && frame.viewProj[2].w == 0.0; }
/** 그리지 않을 꼭짓점의 자리. 세 점이 한곳에 모여 버려진다. */
const NOWHERE = vec4f(2.0, 2.0, 2.0, 1.0);

/** 그 자리의 바람 세기. 센 바람이 물결처럼 숲을 지나간다. */
fn gustAt(p: vec2f, t: f32) -> f32 {
  let d = frame.wind.xz; let along = dot(p, d); let across = d.x * p.y - d.y * p.x; let g = 0.5 + 0.32 * sin(along * 0.11 - t * 1.05 + 1.9 * sin(across * 0.053 + t * 0.17)) + 0.18 * sin(along * 0.29 - t * 1.7 + across * 0.13); return (0.22 + 1.5 * g * g) * frame.wind.w;
}
/** 가지와 잎이 바람에 밀린 만큼(m). flex는 줄기 0에서 잔가지 끝 1까지, high는 뿌리에서의 높이(m)다. 이웃한 자리끼리 이어지므로 잎이 가지에서 떨어지지 않는다. */
fn boughSway(p: vec3f, high: f32, flex: f32, phase: f32, gust: f32, t: f32) -> vec3f {
  let lean = 0.0011 * high * high * gust * (0.75 + 0.25 * sin(t * 1.1 + phase * 6.28)); let limb = flex * gust * 0.17 * (0.55 + 0.45 * sin(t * 1.9 + phase * 23.0 + high * 0.25));
  let shiver = vec3f(sin(t * 4.1 + dot(p, vec3f(1.7, 0.9, 0.4))), 0.8 * sin(t * 3.3 + dot(p, vec3f(0.5, 1.4, 1.3))), cos(t * 3.7 + dot(p, vec3f(0.6, 1.1, 1.6)))) * flex * flex * gust * 0.035;
  return frame.wind.xyz * (lean + limb) + shiver - vec3f(0.0, limb * 0.25, 0.0);
}

// 잎 하나는 가운데 줄(밑동, 가운데, 끝)과 양옆 두 점으로 된 여섯 삼각형이다.
// 점 번호: 0 밑동, 1 가운데, 2 끝, 3·4 왼쪽 아래·위, 5·6 오른쪽 아래·위. 값은 x 옆으로, y 길이 방향, z 접혀 올라간 정도.
const LEAF_SHAPES = array<array<vec3f, 7>, 4>(
  array<vec3f, 7>(vec3f(0.0, 0.0, 0.0), vec3f(0.0, 0.52, 0.02), vec3f(0.0, 1.0, -0.10), vec3f(-0.21, 0.36, 0.07), vec3f(-0.30, 0.74, 0.06), vec3f(0.23, 0.30, 0.07), vec3f(0.29, 0.68, 0.06)), // 참나무
  array<vec3f, 7>(vec3f(0.0, 0.0, 0.0), vec3f(0.0, 0.40, 0.03), vec3f(0.0, 1.0, -0.12), vec3f(-0.54, 0.40, 0.10), vec3f(-0.27, 0.64, 0.06), vec3f(0.53, 0.36, 0.10), vec3f(0.28, 0.62, 0.06)), // 단풍
  array<vec3f, 7>(vec3f(0.0, 0.0, 0.0), vec3f(0.0, 0.42, 0.02), vec3f(0.0, 1.0, -0.08), vec3f(-0.37, 0.30, 0.06), vec3f(-0.25, 0.62, 0.05), vec3f(0.38, 0.28, 0.06), vec3f(0.24, 0.64, 0.05)), // 자작
  array<vec3f, 7>(vec3f(0.0, 0.0, 0.0), vec3f(0.0, 0.48, 0.02), vec3f(0.0, 1.0, -0.10), vec3f(-0.40, 0.42, 0.06), vec3f(-0.30, 0.72, 0.05), vec3f(0.40, 0.40, 0.06), vec3f(0.31, 0.70, 0.05))); // 개암
/** 코앞에서 보는 잎의 가장자리. 밑동에서 끝으로 한쪽에 여섯 점씩이다. 점 번호는 0 밑동, 1..18 가로줄 여섯(왼쪽, 가운데, 오른쪽), 19 끝. */
const LEAF_EDGES = array<array<vec2f, 6>, 4>(
  array<vec2f, 6>(vec2f(0.09, 0.14), vec2f(0.21, 0.30), vec2f(0.13, 0.40), vec2f(0.29, 0.58), vec2f(0.19, 0.68), vec2f(0.22, 0.86)), array<vec2f, 6>(vec2f(0.36, 0.00), vec2f(0.29, 0.18), vec2f(0.57, 0.44), vec2f(0.29, 0.50), vec2f(0.30, 0.69), vec2f(0.12, 0.81)),
  array<vec2f, 6>(vec2f(0.22, 0.05), vec2f(0.39, 0.22), vec2f(0.34, 0.36), vec2f(0.30, 0.50), vec2f(0.18, 0.69), vec2f(0.08, 0.86)), array<vec2f, 6>(vec2f(0.22, 0.03), vec2f(0.38, 0.19), vec2f(0.44, 0.42), vec2f(0.42, 0.63), vec2f(0.27, 0.82), vec2f(0.08, 0.92)));
fn fineLeaf(kind: u32, i: u32) -> vec3f {
  if (i == 0u) { return vec3f(0.0); } if (i == 19u) { return vec3f(0.0, 1.0, -0.12); } let e = LEAF_EDGES[kind][(i - 1u) / 3u]; let x = (f32((i - 1u) % 3u) - 1.0) * e.x; return vec3f(x, mix(0.05 + e.y * 0.90, e.y, abs(x) / e.x), 0.05 - 0.16 * sq(e.y) + 0.16 * abs(x));
}
/** 멀리서 쓰는 네모꼴의 점이 잎의 어느 점인지. */
const QUAD_POINTS = array<u32, 4>(0u, 5u, 2u, 3u);
/** 네모꼴의 넓이를 본디 잎과 같게 맞추는 옆 너비 배율. */
const QUAD_WIDEN = array<f32, 4>(1.65, 0.80, 1.10, 1.17);

// 물드는 차례 네 단계(선형 색). 종류마다 푸를 때, 막 물들 때, 한창일 때, 질 때. 넷째까지가 넓은 잎이다.
const AUTUMN = array<array<vec3f, 4>, 6>(
  array<vec3f, 4>(vec3f(0.088, 0.105, 0.026), vec3f(0.250, 0.180, 0.040), vec3f(0.270, 0.118, 0.034), vec3f(0.135, 0.068, 0.032)), // 참나무
  array<vec3f, 4>(vec3f(0.105, 0.128, 0.026), vec3f(0.430, 0.270, 0.036), vec3f(0.430, 0.140, 0.024), vec3f(0.270, 0.042, 0.020)), // 단풍
  array<vec3f, 4>(vec3f(0.150, 0.170, 0.030), vec3f(0.360, 0.280, 0.040), vec3f(0.470, 0.310, 0.040), vec3f(0.300, 0.170, 0.045)), // 자작
  array<vec3f, 4>(vec3f(0.092, 0.118, 0.028), vec3f(0.230, 0.215, 0.042), vec3f(0.330, 0.190, 0.036), vec3f(0.180, 0.088, 0.034)), // 개암
  array<vec3f, 4>(vec3f(0.040, 0.066, 0.030), vec3f(0.058, 0.082, 0.032), vec3f(0.088, 0.096, 0.034), vec3f(0.160, 0.096, 0.036)), // 소나무
  array<vec3f, 4>(vec3f(0.028, 0.054, 0.028), vec3f(0.040, 0.068, 0.030), vec3f(0.060, 0.082, 0.032), vec3f(0.090, 0.066, 0.030))); // 가문비
fn autumn(kind: u32, t: f32) -> vec3f {
  let x = clamp(t, 0.0, 1.0) * 3.0; let i = min(u32(x), 2u); return mix(AUTUMN[kind][i], AUTUMN[kind][i + 1u], x - f32(i));
}

/** 얇은 잎의 해 그림자. 잎은 잘고 겹쳐 있어 다섯 번만 짚어도 티가 나지 않는다. push는 제 그림자를 벗어나려고 해 쪽으로 옮기는 거리(m). */
fn plantSun(p: vec3f, px: vec2f, push: f32) -> f32 {
  let jit = ign(px); let q = p + frame.sunDir.xyz * push;
  for (var c = 1u; c < 4u; c++) {
    let info = frame.cascadeInfo[c]; let s = frame.cascade[c] * vec4f(q, 1.0); let m = max(abs(s.x), abs(s.y)); if (m > 0.97 - 0.05 * jit || s.z <= 0.0 || s.z >= 1.0) { continue; }
    let uv = s.xy * vec2f(0.5, -0.5) + 0.5; let r = max(0.045 / info.x, 1.1 / 2048.0); var lit = 0.0;
    for (var i = 0; i < 5; i++) { lit += textureSampleCompareLevel(shadowMap, sampShadow, uv + vogel(f32(i), 5.0, jit * 6.2831853) * r, c, s.z + info.y * 1.2 / info.z); }
    return lit * 0.2;
  }
  return 1.0;
}
/** 얇은 것의 빛. n은 보는 쪽 면의 노멀이고 through는 뒤에서 비쳐 나오는 색이다. near가 거짓이면 등불과 번들거림을 뺀다. */
struct Thin { pos: vec3f, n: vec3f, v: vec3f, albedo: vec3f, through: vec3f, rough: f32, ao: f32, sun: f32, px: vec2f, near: bool };
fn thinShade(s: Thin) -> vec3f {
  let screen = readAO(s.px); let ao = s.ao * mix(1.0, screen.x, 0.7); let l = frame.sunDir.xyz; let nl = dot(s.n, l); let glow = pow(saturate(dot(-s.v, l)), 4.0);
  var c = (s.albedo * saturate(nl) + s.through * (saturate(-nl) * 0.85 + 0.15) * (0.75 + 1.1 * glow)) / PI * frame.sunColor.rgb * s.sun * screen.y;
  c += s.albedo * shIrradiance(s.n) * ao + s.through * shIrradiance(-s.n) * ao * 0.55; if (!s.near) { return c; }
  let nv = max(dot(s.n, s.v), 0.02); let a = s.rough * s.rough; let h = normalize(l + s.v);
  if (nl > 0.0) { c += fresnel(vec3f(0.028), saturate(dot(s.v, h))) * distGGX(saturate(dot(s.n, h)), a) * visSmith(nv, nl, a) * nl * frame.sunColor.rgb * s.sun * screen.y; }
  c += envSpec(reflect(-s.v, s.n), s.rough) * envBrdf(vec3f(0.028), s.rough, nv) * ao * ao;
  let count = u32(frame.misc.w);
  for (var i = 0u; i < count; i++) {
    let L = lights[i]; let d = L.pos.xyz - s.pos; let dd = length(d); if (dd > L.pos.w) { continue; } let k = d / dd; var att = lampAtten(L, dd); if (L.dir.w > -0.99) { att *= smoothstep(L.dir.w, L.param.y, dot(-k, L.dir.xyz)); }
    c += (s.albedo * saturate(dot(s.n, k)) + s.through * saturate(-dot(s.n, k))) / PI * L.color.rgb * att * mix(1.0, ao, 0.6);
  }
  return c;
}
