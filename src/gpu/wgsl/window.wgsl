// 창. 납선으로 이은 작은 유리 뒤로 방 안이 비친다. 방은 모양 없이 눈길이 닿는 자리를 계산해 그린다.
// 한 창이 자리 하나다. 크기는 행렬에 있고, tint 불빛 색, extra: x 씨앗, y 불빛 세기(0이면 꺼짐), z 유리 짜임(0 마름모, 1 네모).
//!include lit
//!include noise
struct Instance { m: mat3x4f, tint: vec4f, extra: vec4f };
@group(1) @binding(0) var<storage, read> inst: array<Instance>;
@group(1) @binding(1) var<storage, read> mats: array<vec4f>;
struct In { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) uv: vec2f, @location(3) c: vec4f, @location(4) mat: u32, @builtin(instance_index) i: u32 };
struct V2F { @invariant @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) q: vec2f, @location(3) @interpolate(flat) id: u32, @location(4) cur: vec4f, @location(5) prev: vec4f, @location(6) @interpolate(flat) size: vec2f };
@vertex fn vs(v: In) -> V2F {
  let I = inst[v.i]; var o: V2F; o.wp = vec4f(v.p, 1.0) * I.m; o.n = normalize(vec4f(v.n.xyz, 0.0) * I.m); o.clip = frame.viewProj * vec4f(o.wp, 1.0); o.cur = frame.viewProjClean * vec4f(o.wp, 1.0); o.prev = frame.prevViewProj * vec4f(o.wp, 1.0);
  o.size = vec2f(length(vec3f(I.m[0].x, I.m[1].x, I.m[2].x)), length(vec3f(I.m[0].y, I.m[1].y, I.m[2].y))); o.q = v.p.xy * o.size; o.id = v.i; return o;
}
@fragment fn fsPre(i: V2F) -> Pre { return preOut(normalize(i.n), i.cur, i.prev); }

struct Pane { lead: f32, id: vec2f, edge: f32 };
fn lattice(q: vec2f, style: f32) -> Pane {
  var o: Pane; var a: vec2f; if (style < 0.5) { let r = q / vec2f(0.105, 0.150); a = vec2f(r.x + r.y, r.x - r.y) * 0.5 + 40.25; } else { a = q / vec2f(0.128, 0.165) + 40.5; }
  let f = abs(fract(a) - 0.5); let w = 0.5 - max(f.x, f.y); let k = select(0.128, 0.089, style < 0.5); o.edge = w * k; o.lead = smoothstep(0.0052, 0.0034, o.edge); o.id = floor(a); return o;
}
fn sdBox2(p: vec2f, b: vec2f) -> f32 { let d = abs(p) - b; return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0); }

/** 방 안에서 이 눈길이 만나는 빛. o는 창 위의 자리, d는 방 안을 향한 방향(z가 깊이). */
fn room(o: vec2f, d: vec3f, seed: f32) -> vec3f {
  let h = hash22(vec2f(seed * 91.7, 5.0)); let g = hash22(vec2f(seed * 37.1, 9.0)); let lo = vec3f(-1.5 - h.x * 1.2, -1.35, 0.0); let hi = vec3f(1.4 + h.y * 1.4, 1.02, 2.3 + g.x * 1.3); let p0 = vec3f(o, 0.0);
  let t3 = max((lo - p0) / d, (hi - p0) / d); let t = min(t3.x, min(t3.y, t3.z)); let p = p0 + d * t; let lamp = vec3f((g.x - 0.5) * 1.7, -0.42 + 0.5 * g.y, 0.9 + 1.0 * h.x); let far = vec3f(-lamp.x * 0.9, -0.95, hi.z - 0.25);
  var n = vec3f(0.0, 0.0, -1.0); var alb = vec3f(0.62, 0.50, 0.36);
  if (t3.y < t3.x && t3.y < t3.z) { n = vec3f(0.0, -sign(d.y), 0.0); let beam = step(0.72, fract(p.x * 1.9 + h.x)); alb = select(vec3f(0.24, 0.16, 0.10), mix(vec3f(0.42, 0.32, 0.22), vec3f(0.13, 0.085, 0.055), beam), d.y > 0.0); }
  else if (t3.x < t3.z) { n = vec3f(-sign(d.x), 0.0, 0.0); alb *= 0.85 - 0.5 * step(0.80, fract(p.z * 1.1 + g.y)); }
  else { // 안쪽 벽의 기둥, 시렁, 그 위의 그릇. 옛 유리는 흐리므로 가장자리를 풀어 둔다
    let post = smoothstep(0.085, 0.025, abs(fract(p.x * 0.62 + h.y) - 0.5)); alb = mix(alb, vec3f(0.36, 0.27, 0.18), post); let sy = p.y - 0.18; let reachX = smoothstep(0.80, 0.66, abs(p.x + lamp.x * 0.5)); let shelf = smoothstep(0.050, 0.004, abs(sy)) * reachX; let c = p.x * 5.2; let ph = hash22(vec2f(floor(c), seed * 13.0));
    let pot = smoothstep(0.028, -0.018, sdBox2(vec2f((fract(c) - 0.5) / 5.2, sy - 0.02 - 0.09 * ph.x), vec2f(0.022 + 0.030 * ph.y, 0.09 * ph.x + 0.015)) - 0.012) * step(0.35, ph.y) * reachX; alb *= 1.0 - 0.42 * max(shelf, pot);
  }
  let e = lamp - p; let r2 = dot(e, e); let f = far - p; let q2 = dot(f, f); var c = alb * vec3f(1.0, 0.47, 0.15) * (1.10 * saturate(dot(n, e) / sqrt(r2) * 0.75 + 0.25) / (r2 * (0.6 + 0.7 * r2) + 0.14) + 0.045) + alb * vec3f(1.0, 0.36, 0.09) * step(0.45, h.y) * saturate(dot(n, f) / sqrt(q2) * 0.7 + 0.3) * 0.8 / (q2 + 0.3);
  // 창과 벽 사이의 사람이나 살림의 검은 그림자
  let z = 0.75 + 0.8 * h.y; let sp = p0.xy + d.xy / d.z * z; let sx = sp.x - (h.x - 0.5) * 1.1; let head = length(vec2f(sx, (sp.y - 0.02) * 0.86)) - 0.105; let body = sdBox2(vec2f(sx, sp.y + 0.72), vec2f(0.17, 0.42)) - 0.12; let who = smoothstep(0.02, -0.02, min(head, body)) * step(0.52, g.x) * step(z, t); c *= 1.0 - 0.90 * who;
  let flame = lamp - (p0 + d * clamp(dot(lamp - p0, d), 0.0, t)); let fr = dot(flame, flame); c += vec3f(1.0, 0.56, 0.22) * (0.055 / (fr * 26.0 + 0.05) * 0.60 + 6.0 * smoothstep(0.0011, 0.0003, fr)) * (1.0 - who); return c;
}

@fragment fn fsMain(i: V2F) -> @location(0) vec4f {
  let I = inst[i.id]; let half = i.size * 0.5; let seed = I.extra.x; let P = lattice(i.q, I.extra.z); let X = normalize(vec3f(I.m[0].x, I.m[1].x, I.m[2].x)); let Y = normalize(vec3f(I.m[0].y, I.m[1].y, I.m[2].y)); let N = normalize(i.n);
  let h = hash22(P.id + seed * 31.0) - 0.5; let g = hash22(P.id * 1.7 + seed * 11.0); let wob = vec2f(vnoise2(i.q * 19.0 + seed * 7.0), vnoise2(i.q * 19.0 + 31.0 + seed * 7.0)) - 0.5; let tilt = h * 0.050 + wob * 0.012;
  var s = newSurf(); s.pos = i.wp; s.v = normalize(frame.camPos.xyz - i.wp); s.ng = N; s.px = i.clip.xy; s.n = normalize(N + X * tilt.x + Y * tilt.y);
  let rim = min(half.x - abs(i.q.x), half.y - abs(i.q.y)); let grime = fbm2(i.q * 9.0 + seed * 5.0, 4); let dust = saturate(0.16 + 0.55 * smoothstep(0.10, 0.0, rim) + 0.7 * (grime - 0.45) + 0.25 * smoothstep(0.012, 0.004, P.edge));
  s.albedo = mix(vec3f(0.012, 0.014, 0.014), vec3f(0.12, 0.105, 0.080), dust); s.rough = 0.10 + 0.35 * dust; s.f0 = 0.055; s.ao = 0.45 + 0.55 * smoothstep(0.0, 0.07, rim); if (P.lead > 0.0) { s.albedo = mix(s.albedo, vec3f(0.055, 0.057, 0.060), P.lead); s.rough = mix(s.rough, 0.62, P.lead); s.n = normalize(mix(s.n, N, P.lead)); }
  var c = shade(s);
  let d0 = vec3f(-dot(s.v, X), -dot(s.v, Y), max(dot(s.v, N), 0.02)); let d = normalize(vec3f(d0.xy / 1.12 - tilt * vec2f(0.9), d0.z + 0.12)); let lit = room(i.q, d, seed); let haze = vec3f(1.0, 0.45, 0.13) * (0.05 + 0.20 * exp(-dot(i.q, i.q) * 9.0));
  // 창 가장자리의 천과 유리 색의 얼룩
  let fold = 0.62 + 0.38 * sin(i.q.x * 62.0 + sin(i.q.y * 5.0 + seed) * 1.6); let drawn = 0.16 + 0.26 * hash11(seed * 77.0); let cloth = smoothstep(0.012, 0.0, (half.x - abs(i.q.x)) - half.x * drawn * (1.25 - 0.5 * smoothstep(-half.y, half.y, i.q.y)) ) * step(0.42, hash11(seed * 53.0));
  var glow = mix(lit, haze, 0.10 + 0.40 * dust); glow = mix(glow, vec3f(0.95, 0.38, 0.11) * (0.05 + 0.20 * fold), cloth * 0.85); let hue = mix(vec3f(0.86, 0.94, 0.80), vec3f(1.08, 0.98, 0.86), g.x) * (0.66 + 0.55 * g.y);
  let day = vec3f(0.010, 0.010, 0.009) * (0.4 + dust); c += (glow * hue * I.tint.rgb * I.extra.y * 1.9 + day) * (1.0 - P.lead); return vec4f(c, 1.0);
}
