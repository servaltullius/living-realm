// 공중에 뜨는 것. 굴뚝 연기, 햇살 속 먼지, 날벌레, 떨어지는 잎, 등불의 불꽃.
// 알갱이마다 네모 판 하나이고, 자리와 크기는 시간의 식으로만 정한다. CPU는 처음에 한 번 자리를 적을 뿐이다.
//!include lit
//!include noise
@group(0) @binding(13) var sceneDepth: texture_depth_2d;
@group(0) @binding(14) var fogVol: texture_3d<f32>;
@group(0) @binding(15) var skyTex: texture_2d<f32>;
@group(0) @binding(16) var cloudTex: texture_2d<f32>;
//!include skylook
//!include air
struct Mote { a: vec4f, b: vec4f }; // a.w 종류. 나머지는 종류마다 다르며 particles.js의 표와 같다
@group(1) @binding(0) var<storage, read> motes: array<Mote>;
const SMOKE = 0u; const DUST = 1u; const GNAT = 2u; const LEAF = 3u;
struct V2F {
  @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) q: vec2f, @location(2) @interpolate(flat) kind: u32,
  @location(3) @interpolate(flat) s: vec4f, @location(4) @interpolate(flat) n: vec3f, @location(5) @interpolate(flat) e: vec3f,
};
fn right() -> vec3f { return vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x); }
fn upward() -> vec3f { return vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y); }
/** 화면에서 한 점(px)이 차지하는 길이(m). */
fn pixelAt(d: f32) -> f32 { return 2.0 * frame.camFwd.w * d * frame.res.w; }

fn girth(age: f32) -> f32 { return 0.14 + 0.165 * pow(age, 0.78); }
/** 태어나서 age초가 지난 연기의 자리와 굵기. 바람의 흔들림은 태어난 때부터 지금까지 더한 값이라 줄기가 이어진다. */
fn plume(mouth: vec3f, born: f32, age: f32, seed: f32) -> vec4f {
  let W = frame.wind.xz * frame.wind.w * 1.55; let catchUp = age - 2.6 * (1.0 - exp(-age / 2.6)); var p = mouth + vec3f(0.0, 2.3 * (1.0 - exp(-age / 2.1)) + 0.30 * age, 0.0); let now = born + age; let side = vec2f(-frame.wind.z, frame.wind.x); let loose = age / (age + 1.6);
  let g1 = (cos(0.41 * born + seed) - cos(0.41 * now + seed)) / 0.41; let g2 = (cos(0.97 * born + seed * 2.3) - cos(0.97 * now + seed * 2.3)) / 0.97; let g3 = (cos(2.3 * born + seed * 4.1) - cos(2.3 * now + seed * 4.1)) / 2.3;
  let drift = W * catchUp + (W * 0.42 * g1 + side * (0.30 * g1 + 0.34 * g2 + 0.26 * g3)) * loose; p += vec3f(drift.x, (0.13 * g2 + 0.12 * g3) * loose, drift.y); return vec4f(p, girth(age));
}

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V2F {
  let m = motes[ii]; let t = frame.camPos.w; let corner = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1))[vi];
  var o: V2F; o.kind = u32(m.a.w); o.q = corner; o.clip = vec4f(0.0, 0.0, -1.0, 1.0); let cam = frame.camPos.xyz; let R = right(); let U = upward();
  switch o.kind {
    case SMOKE: { // b: 위상, 굴뚝 씨앗, 한살이(초), 짙기
      let life = m.b.z; let turn = t / life + m.b.x; let age = fract(turn) * life; let born = t - age; let p = plume(m.a.xyz, born, age, m.b.y); let near = step(life, 10.0); // 갓 나온 연기는 촘촘한 짧은 것이, 퍼진 연기는 드문 긴 것이 맡는다
      let k = age / life; let fade = mix(smoothstep(0.10, 0.30, k) * (1.0 - smoothstep(0.45, 1.0, k)), smoothstep(0.0, 0.016, k) * (1.0 - smoothstep(0.40, 1.0, k)), near); let size = p.w * 1.9; let dt = min(0.3, age * 0.5 + 0.001); let along = (plume(m.a.xyz, born + dt, max(age - dt, 0.0), m.b.y).xyz - p.xyz) / dt; o.wp = p.xyz + (R * corner.x + U * corner.y) * size; o.s = vec4f(size, fade * m.b.w * pow(0.14 / p.w, 0.72), born, m.b.y); o.e = vec3f(dot(along, R), dot(along, U), 0.0); if (fade <= 0.001) { return o; }
    }
    case DUST: { // a: 칸 안의 자리(0..1), b: 굵기, 씨앗
      let box = vec3f(10.0, 5.0, 10.0); let drift = vec3f(frame.wind.x, 0.0, frame.wind.z) * frame.wind.w * 0.11 * t; let curl = vec3f(sin(t * 0.31 + m.b.y * 6.0), sin(t * 0.23 + m.b.y * 17.0) * 0.8 - t * 0.012, cos(t * 0.27 + m.b.y * 11.0)) * vec3f(0.22, 0.16, 0.22);
      let d = fract(m.a.xyz + (drift + curl - cam) / box) - 0.5; let p = cam + d * box; let dist = length(p - cam); let fade = (1.0 - smoothstep(3.6, 4.9, dist)) * (1.0 - smoothstep(0.40, 0.5, abs(d.y))) * smoothstep(0.22, 0.55, dist) * (1.0 - smoothstep(0.16, 0.42, (p.y - cam.y) / dist)); if (fade <= 0.0) { return o; } // 하늘을 등지면 별처럼 보여 위쪽은 비운다
      let blur = 0.0026 * saturate(1.0 - dist / 1.7); let size = m.b.x + blur; let r = max(size, pixelAt(dist) * 1.7); o.wp = p + (R * corner.x + U * corner.y) * r; o.s = vec4f(r, fade * sq(m.b.x / r), m.b.y, 0.0); o.n = p;
    }
    case GNAT: { // a: 떼의 가운데, b: 날갯짓마다 다른 씨앗 셋
      let s = m.b.xyz * 6.2831853; let w = 1.0 + m.b.zxy * 1.6; let hop = vec3f(sin(t * w.x * 1.7 + s.x) + 0.6 * sin(t * w.y * 3.9 + s.y), 0.8 * sin(t * w.z * 1.9 + s.z) + 0.55 * sin(t * w.x * 4.7 + s.x * 2.0), sin(t * w.y * 1.6 + s.y * 3.0) + 0.6 * cos(t * w.z * 4.1 + s.x)) * (0.14 + 0.24 * m.b.y); let dart = vec3f(sin(t * 0.43 + m.a.x), 0.4 * sin(t * 0.31 + m.a.z), cos(t * 0.37 + m.a.z)) * 0.35;
      let p = m.a.xyz + hop + dart + (m.b.xyz - 0.5) * vec3f(0.9, 0.7, 0.9); let dist = distance(p, cam); let fade = (1.0 - smoothstep(8.0, 12.0, dist)) * smoothstep(0.3, 0.8, dist); if (fade <= 0.0) { return o; } let r = max(0.0032, pixelAt(dist) * 1.1); o.wp = p + (R * corner.x + U * corner.y) * r; o.s = vec4f(r, fade * min(1.0, sq(0.0030 / r) * 1.6), 0.6 + 0.4 * sin(t * 61.0 * w.x + s.y), 0.0); o.n = p;
    }
    case LEAF: { // a: 우듬지 가운데, b: 위상과 씨앗, 우듬지 반지름, 땅 높이, 색
      let life = 17.0 + 9.0 * fract(m.b.x * 7.13); let turn = t / life + m.b.x; let age = fract(turn) * life; let id = floor(turn); let h = hash33(vec3f(m.b.x * 91.7, id * 0.731, 3.0)); let g = hash33(vec3f(m.b.x * 37.3, id * 0.417, 8.0)); let a = h.x * 6.2831853; let y0 = m.a.y + (h.z - 0.5) * m.b.y * 0.9; let sink = 0.62 + 0.45 * g.x; let lands = (y0 - m.b.z) / sink; let tau = min(age, lands);
      let swing = sin(tau * (1.7 + g.y) + g.z * 6.28); let air = frame.wind.xz * frame.wind.w * 0.62 * tau; let p = vec3f(m.a.x + cos(a) * sqrt(h.y) * m.b.y + air.x + swing * 0.30, y0 - sink * tau + 0.10 * swing * swing * (1.0 - smoothstep(lands - 0.6, lands, age)) + 0.012, m.a.z + sin(a) * sqrt(h.y) * m.b.y + air.y + cos(tau * (1.4 + g.x) + g.y * 6.28) * 0.30);
      let up = 1.0 - smoothstep(lands - 0.5, lands, age); let roll = (swing * 0.9 + (g.x - 0.5) * 0.5) * up; let pitch = (tau * (1.3 + 2.6 * g.z * step(0.55, g.y)) + 0.8 * cos(tau * 2.1 + g.x * 6.0)) * up; let yaw = g.z * 6.28 + tau * (g.y - 0.5) * 2.4; let X = vec3f(cos(yaw) * cos(roll), sin(roll), sin(yaw) * cos(roll)); let Z0 = vec3f(-sin(yaw), 0.0, cos(yaw)); let Y0 = cross(Z0, X); let Z = Z0 * cos(pitch) + Y0 * sin(pitch);
      let r = (0.028 + 0.022 * h.z) * smoothstep(0.0, 0.4, age) * (1.0 - smoothstep(life - 1.2, life - 0.1, age)); o.wp = p + (X * corner.x + Z * corner.y) * r; o.n = normalize(cross(Z, X)); o.s = vec4f(r, m.b.w, g.x, h.x); if (distance(p, cam) > 70.0) { return o; }
    }
    default: { // 불꽃. b: 씨앗, 크기
      let p = m.a.xyz; let flat = normalize(vec3f(cam.x - p.x, 0.0, cam.z - p.z) + vec3f(1e-4, 0.0, 0.0)); let side = vec3f(flat.z, 0.0, -flat.x); let r = 0.24 * m.b.y; o.wp = p + (side * corner.x + vec3f(0.0, corner.y, 0.0)) * r; o.s = vec4f(r, m.b.x, 0.0, 0.0); o.n = p;
    }
  }
  o.clip = frame.viewProj * vec4f(o.wp, 1.0); return o;
}

/** 해가 닿는지. 알갱이는 얇아 그림자 지도를 한 번만 본다. */
fn sunSeen(p: vec3f, px: vec2f) -> f32 {
  let jit = vogel(0.0, 1.0, ign(px) * 6.2831853) * 0.0007;
  for (var c = 1u; c < 4u; c++) { let s = frame.cascade[c] * vec4f(p, 1.0); if (max(abs(s.x), abs(s.y)) < 0.96 && s.z > 0.0 && s.z < 1.0) { return textureSampleCompareLevel(shadowMap, sampShadow, s.xy * vec2f(0.5, -0.5) + 0.5 + jit, c, s.z + 0.0003); } }
  return 1.0;
}
fn hgp(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5)); }
/** 가까운 등불이 연기와 먼지에 주는 빛. */
fn lampGlow(p: vec3f) -> vec3f { var c = vec3f(0.0); for (var i = 0u; i < u32(frame.misc.w); i++) { let l = lights[i]; let d = l.pos.xyz - p; let dd = length(d); if (dd > l.pos.w) { continue; } var a = lampAtten(l, dd + 0.15); if (l.dir.w > -0.99) { a *= smoothstep(l.dir.w, l.param.y, dot(-d / max(dd, 1e-3), l.dir.xyz)); } c += l.color.rgb * a; } return c / (4.0 * PI); }

/** 잎의 테두리. 양수면 안쪽이다. kind 0 단풍, 1 참나무, 2 자작나무 */
fn leafEdge(q: vec2f, kind: f32) -> f32 {
  let r = length(q); let a = atan2(q.x, q.y + 0.18); if (abs(q.x) < 0.035 && q.y < -0.35) { return 0.04; }
  if (kind < 0.5) { let lobe = pow(1.0 - 2.0 * abs(fract(a / 0.96 + 0.5) - 0.5), 1.3); return (0.36 + 0.58 * lobe) * mix(1.0, 0.55, saturate(abs(a) / 2.6)) - length(q + vec2f(0.0, 0.18)); }
  let w = select(0.42 * (1.0 - q.y * q.y) * (1.0 - 0.25 * q.y), 0.34 * sqrt(max(1.0 - q.y * q.y, 0.0)) * (0.80 + 0.24 * cos(q.y * 15.0)), kind < 1.5); return select(-1.0, w - abs(q.x), abs(q.y) < 0.92 && r < 1.0);
}
const LEAVES = array<vec3f, 6>(vec3f(0.42, 0.085, 0.022), vec3f(0.50, 0.21, 0.030), vec3f(0.21, 0.105, 0.040), vec3f(0.30, 0.17, 0.045), vec3f(0.52, 0.36, 0.055), vec3f(0.44, 0.33, 0.075));

@fragment fn fsMain(i: V2F) -> @location(0) vec4f {
  let px = i.clip.xy; let toCam = frame.camPos.xyz - i.wp; let dist = length(toCam); let v = toCam / dist; let uv = px * frame.res.zw; let r = length(i.q); let sun = frame.sunDir.xyz; let ct = dot(-v, sun); let sky = envSH[0].rgb * 0.282095; let depth = textureLoad(sceneDepth, vec2i(px), 0); let gap = select(viewDepth(depth) - viewDepth(i.clip.z), 1e4, depth <= 0.0); 
  if (i.kind == SMOKE) {
    if (r >= 1.0) { discard; }
    // 판 위의 점을 줄기를 따라간 자리(태어난 때)와 옆으로 벗어난 정도로 바꾼다. 결을 이 자리에서 뽑으므로 겹친 판의 무늬가 맞물려 한 줄기로 보인다
    let now = frame.camPos.w; let d = i.q * i.s.x; let A = i.e.xy; let len = max(length(A), 1e-3); let dir = A / len; let born = min(i.s.z + dot(d, dir) / max(len, 1.0), now); let age = now - born; let lat = (d.x * dir.y - d.y * dir.x) / girth(age); let old = saturate(age / 9.0);
    // 오래된 연기는 결을 크게 비틀고 대비를 낮춘다. 그러지 않으면 줄기를 비스듬히 볼 때 가로 결이 눌려 천의 주름처럼 보인다
    // puff: 불길이 고르지 않아 뭉치의 간격과 짙기가 들쭉날쭉하다
    let puff = vnoise(vec3f(born * 0.37, i.s.w * 5.0, 2.0)); let P = vec3f(lat * mix(0.62, 1.5, old), born * 0.95 + 2.6 * puff, i.s.w * 9.0); let warp = (vec2f(vnoise(P * 1.25 + vec3f(0.0, 0.0, now * 0.09)), vnoise(P * 1.25 + 31.0)) - 0.5) * mix(0.4, 2.3, old); let Q = P + vec3f(warp, now * 0.07); let n = fbm3(Q * 1.45, 4);
    let rim = 1.0 - abs(lat + warp.x * mix(0.55, 0.30, old)) * 0.86; let body = smoothstep(0.0, 0.50, rim + (n - 0.5) * mix(1.1, 2.3, old)); let thick = body * mix(0.75, 0.10, old) + body * smoothstep(mix(0.30, 0.16, old), mix(0.76, 0.94, old), n) * 1.25; let od = i.s.y * thick * (0.50 + 1.0 * smoothstep(0.22, 0.72, puff)) * sq(1.0 - r * r) * 1.35 * saturate(gap / (i.s.x * 0.5)) * smoothstep(0.4, 2.5, dist); let a = 1.0 - exp(-od); if (a < 0.002) { discard; }
    // 해 쪽으로 조금 옮겨 본 짙기로 뭉치마다 밝은 쪽과 그늘을 가른다
    let sunward = vec2f(dot(sun, right()), dot(sun, upward())); let s2 = vec2f(sunward.x * dir.y - sunward.y * dir.x, dot(sunward, dir)); let block = fbm3((Q + vec3f(s2 * 0.36, 0.0)) * 1.45, 3); let through = exp(-2.6 * saturate(0.42 + (block - n) * mix(2.2, 1.2, old) - lat * s2.x * 0.45) * (0.45 + i.s.y)); let ph = mix(hgp(ct, 0.66), hgp(ct, -0.12), 0.42);
    let lit = frame.sunColor.rgb * sunSeen(i.wp, px) * (ph * through * 1.35 + 0.030 * sqrt(through)); let c = vec3f(0.80, 0.83, 0.88) * (lit + sky * mix(0.62, 1.05, saturate(0.5 + (n - block) * 1.5 + 0.25 * i.q.y))) + lampGlow(i.wp) * 0.8; return vec4f(applyAir(c, uv, dist, -v, false) * a, a);
  }
  if (i.kind == DUST) {
    let soft = saturate(1.0 - r * r); if (soft <= 0.0) { discard; } let glint = 0.35 + 0.65 * sq(0.5 + 0.5 * sin(frame.camPos.w * (0.7 + i.s.z * 2.3) + i.s.z * 40.0)); let e = frame.sunColor.rgb * sunSeen(i.n, px) * (hgp(ct, 0.80) * 0.75 + 0.004) + lampGlow(i.n) * 0.5 + sky * 0.05; let c = e * i.s.y * glint * 22.0; return vec4f(c / (1.0 + max(c.r, c.g) * 0.28) * sq(soft) * saturate(gap * 12.0), 0.0);
  }
  if (i.kind == GNAT) {
    let soft = saturate(1.35 - 1.35 * r * r); if (soft <= 0.0) { discard; } let a = soft * i.s.y; let c = vec3f(0.018) * sky * 3.0 + frame.sunColor.rgb * sunSeen(i.n, px) * (hgp(ct, 0.74) * 0.60 * i.s.z + 0.010) + lampGlow(i.n) * 0.3; return vec4f(applyAir(c, uv, dist, -v, false) * a, a * 0.85);
  }
  if (i.kind == LEAF) {
    let kind = floor(i.s.y); let q = i.q * 1.04; let e = leafEdge(q, kind); let aa = fwidth(e); let a = smoothstep(-aa, aa, e) * saturate(gap * 60.0 + 0.6); if (a < 0.02) { discard; } var s = newSurf(); s.pos = i.wp; s.v = v; s.n = normalize(i.n); if (dot(s.n, v) < 0.0) { s.n = -s.n; }
    let pick = u32(kind) * 2u; let base = mix(LEAVES[pick], LEAVES[pick + 1u], i.s.z) * (0.75 + 0.5 * i.s.w); let vein = 1.0 - 0.35 * smoothstep(0.05, 0.0, abs(q.x)) - 0.25 * smoothstep(0.10, 0.0, e); let alb = base * vein * (0.85 + 0.3 * vnoise2(q * 5.0 + i.s.w * 50.0)); let nl = dot(s.n, sun); let vis = sunSeen(i.wp + s.n * 0.02, px);
    let c = alb * (shIrradiance(s.n) + frame.sunColor.rgb * vis * saturate(nl) / PI) + alb * vec3f(1.5, 1.1, 0.5) * (frame.sunColor.rgb * vis * saturate(-nl) / PI * 0.9 + shIrradiance(-s.n) * 0.35) + alb * lampGlow(i.wp) * 3.0; return vec4f(applyAir(c, uv, dist, -v, false) * a, a);
  }
  // 불꽃: 심지에서 솟아 끝이 흔들리는 물방울 꼴과 그 둘레의 어슴푸레한 빛
  let t = frame.camPos.w + i.s.y * 37.0; let q = i.q * i.s.x; let y = (q.y + 0.031) / 0.082; let sway = (vnoise2(vec2f(t * 2.3, 1.0)) - 0.5) * 0.020 * saturate(y) * saturate(y) + (vnoise2(vec2f(t * 7.0 - y * 1.5, 5.0)) - 0.5) * 0.008 * saturate(y); let tall = 0.92 + 0.22 * (vnoise2(vec2f(t * 4.1, 9.0)) - 0.5); let h = y / tall;
  let wide = 0.0125 * pow(max(h, 0.0), 0.42) * pow(max(1.0 - h, 0.0), 0.78) * 1.9; let x = abs(q.x - sway); let core = smoothstep(wide, wide * 0.25, x) * step(0.0, h) * step(h, 1.0); let heat = mix(vec3f(10.0, 3.2, 0.55), vec3f(34.0, 19.0, 7.0), smoothstep(0.95, 0.15, h + x / max(wide, 1e-4) * 0.35)); let blue = vec3f(0.5, 0.9, 3.4) * smoothstep(0.20, 0.02, h) * core;
  let d2 = dot(q, q) / (i.s.x * i.s.x); let halo = vec3f(1.0, 0.46, 0.15) * 0.16 * sq(saturate(1.0 - d2)) / (d2 * 22.0 + 0.25) * (0.92 + 0.16 * vnoise2(vec2f(t * 4.1, 9.0))); return vec4f(heat * core * 0.75 + blue + halo * saturate(gap * 6.0 + 0.35), 0.0);
}
