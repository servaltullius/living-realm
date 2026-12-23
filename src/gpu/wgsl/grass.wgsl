// 풀과 낙엽. 포기마다 자리를 적어 두지 않고, 땅의 성질을 적은 표(ground)와 난수로 꼭짓점 셰이더에서 바로 심는다.
// 네모칸(tile) 여럿이 카메라 앞을 따라다니고, 심는 자리는 세계의 칸 번호로 정하므로 카메라가 움직여도 그대로다.
//!include plant
struct Patch { map: vec4f, tile: vec4f, band: vec4f, kind: vec4u }; // map: 표의 왼쪽 위 xz, 한 칸(m), 가로 칸 수. tile: 한 변(m), 한 줄에 놓인 수, 한 변의 포기 수, 한 자리에 겹치는 수. band: 가까운 끝, 먼 끝, 다 그리는 거리, 줄어드는 세기. kind: 무엇(0 풀, 1 낙엽, 2 지는 잎), 하나의 꼭짓점 수
@group(1) @binding(0) var<storage, read> ground: array<vec2u>; // x: 높이 16비트, 잎의 종류 8비트. y: 빽빽함, 길이, 마른 정도, 낙엽
@group(1) @binding(1) var<uniform> lot: Patch;
struct V2F { @invariant @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) k: vec4f, @location(4) uv: vec3f, @location(5) cur: vec4f, @location(6) prev: vec4f }; // k: 틈 어둠, 비치는 정도, 카메라 거리, 거칠기. uv.z: 잎마다 다른 수(풀은 -1)
fn cellAt(i: vec2i) -> vec2u { let w = i32(lot.map.w); return ground[u32(clamp(i.y, 0, i32(arrayLength(&ground)) / w - 1) * w + clamp(i.x, 0, w - 1))]; }
fn high(i: vec2i) -> f32 { return f32(cellAt(i).x & 0xffffu) * (96.0 / 65535.0) - 8.0; }
fn floorAt(p: vec2f) -> f32 { let q = (p - lot.map.xy) / lot.map.z - 0.5; let i = vec2i(floor(q)); let f = fract(q); return mix(mix(high(i), high(i + vec2i(1, 0)), f.x), mix(high(i + vec2i(0, 1)), high(i + vec2i(1, 1)), f.x), f.y); }
fn slopeAt(p: vec2f) -> vec3f { let i = vec2i(floor((p - lot.map.xy) / lot.map.z)); return normalize(vec3f(high(i - vec2i(1, 0)) - high(i + vec2i(1, 0)), 2.0 * lot.map.z, high(i - vec2i(0, 1)) - high(i + vec2i(0, 1)))); }
fn send(o0: V2F, p: vec3f, before: vec3f) -> V2F { var o = o0; o.wp = p; o.clip = frame.viewProj * vec4f(p, 1.0); o.cur = frame.viewProjClean * vec4f(p, 1.0); o.prev = frame.prevViewProj * vec4f(before, 1.0); return o; }

fn blade(b: u32, corner: u32, tile: vec2f) -> V2F {
  var o: V2F; o.clip = NOWHERE; let side = u32(lot.tile.z); let tuft = b % (side * side); let layer = f32(b / (side * side)); let g = tile * lot.tile.z + vec2f(f32(tuft % side), f32(tuft / side)); let gap = lot.tile.x / lot.tile.z;
  let r = hash22(g + 3.0); let mid = lot.map.xy + (g + 0.5 + (r - 0.5) * 1.3) * gap; let dist = distance(frame.camPos.xyz, vec3f(mid.x, frame.camPos.y - 1.6, mid.y)); if (dist < lot.band.x || dist >= lot.band.y) { return o; }
  let h = hash33(vec3f(g + 0.5, layer)); let keep = min(1.0, pow(lot.band.z / dist, lot.band.w)); let q = unpack4x8unorm(cellAt(vec2i((mid + (h.xy - 0.5) * 0.5 - lot.map.xy) / lot.map.z)).y); let clump = vnoise2(mid * 1.45) * 0.62 + vnoise2(mid * 5.1 + 7.0) * 0.38;
  // 성긴 곳은 포기마다 고루 줄지 않고 군데군데 맨땅이 드러난다.
  if ((layer + h.z) / lot.tile.w > keep * saturate(q.x * (0.52 + 1.15 * clump)) * smoothstep(0.0, 0.22, clump - 0.60 + 0.85 * q.x)) { return o; }
  let k = hash33(vec3f(g.y, layer + 31.0, g.x)); let len = (1.0 - smoothstep(48.0, 62.0, dist)) * q.y * 1.6 * (0.34 + 0.84 * k.x * k.x) * (0.55 + 0.9 * clump); let angle = h.x * 6.2831853 + r.x * 9.0; let out = vec2f(cos(angle), sin(angle)); let root = vec3f(mid.x + out.x * 0.125 * h.y, 0.0, mid.y + out.y * 0.125 * h.y); let y0 = floorAt(root.xz) - 0.012;
  let tip = corner == lot.kind.y - 1u; let rows = f32(lot.kind.y / 2u); let t = select(f32(corner / 2u) / rows, 1.0, tip); let bend = (0.20 + 1.00 * k.y * k.y + 0.30 * q.z) * (1.0 + 0.6 * smoothstep(0.35, 0.9, q.y));
  let gust = gustAt(root.xz, frame.camPos.w); let ph = k.z * 6.28; let push = (0.20 + 0.16 * sin(frame.camPos.w * (2.6 + k.x) + ph)) * gust; let gust0 = gustAt(root.xz, frame.sunDir.w); let push0 = (0.20 + 0.16 * sin(frame.sunDir.w * (2.6 + k.x) + ph)) * gust0; let wind = frame.wind.xz;
  let spine = vec3f(out.x * bend * 0.72 * t * t, t - 0.30 * bend * t * t, out.y * bend * 0.72 * t * t) * len; let p = root + vec3f(0.0, y0, 0.0) + spine; let sway = vec3f(wind.x, -0.35 * push, wind.y) * push * t * t * len; let sway0 = vec3f(wind.x, -0.35 * push0, wind.y) * push0 * t * t * len;
  let see = normalize(frame.camPos.xz - root.xz); let across = normalize(mix(vec2f(-out.y, out.x), vec2f(-see.y, see.x) * select(-1.0, 1.0, dot(vec2f(-out.y, out.x), vec2f(-see.y, see.x)) > 0.0), 0.45)); let sgn = select(select(-1.0, 1.0, (corner & 1u) == 1u), 0.0, tip);
  let w = (0.0022 + 0.0018 * k.z + 0.0030 * q.y) * pow(keep, -0.82) * (1.0 - mix(0.60, 0.92, k.y) * t * t) * sgn; let tangent = normalize(vec3f(out.x * bend * 1.44 * t, 1.0 - 0.6 * bend * t, out.y * bend * 1.44 * t)); let a3 = vec3f(across.x, 0.0, across.y); var n = cross(a3, tangent); if (dot(n, frame.camPos.xyz - p) < 0.0) { n = -n; }
  o.n = normalize(n + a3 * sgn * 0.6 + vec3f(0.0, 0.85, 0.0)); let straw = saturate(q.z * 1.15 - 0.30 + (r.y - 0.5) * 0.75 + (k.z - 0.5) * 0.35 + t * t * 0.42); let green = mix(vec3f(0.062, 0.088, 0.020), vec3f(0.120, 0.132, 0.032), k.x);
  o.c = mix(green, mix(vec3f(0.270, 0.195, 0.082), vec3f(0.340, 0.275, 0.150), k.y), straw) * (0.72 + 0.5 * k.y) * mix(0.70, 1.12, t); o.k = vec4f(mix(0.26, 1.0, smoothstep(0.0, 0.75, t)), 0.72, dist, 0.55); o.uv = vec3f(sgn, t, -1.0); return send(o, p + sway + a3 * w, p + sway0 + a3 * w);
}
fn litterLook(kind: u32, h: vec3f) -> vec3f { let fresh = autumn(kind, 0.30 + 0.75 * h.x); return mix(fresh, vec3f(0.105, 0.060, 0.034), 0.38 + 0.55 * h.y) * (0.50 + 0.6 * h.z); }
fn leafKind(code: u32, h: f32) -> u32 { return select(code, u32(h * 40.0) % 4u, h > 0.8); }
fn leafPoint(kind: u32, corner: u32) -> vec3f { if (lot.kind.y == 20u) { return fineLeaf(kind, corner); } if (lot.kind.y == 4u) { return LEAF_SHAPES[kind][QUAD_POINTS[corner]] * vec3f(QUAD_WIDEN[kind], 1.0, 1.0); } return LEAF_SHAPES[kind][corner]; }
fn fallen(b: u32, corner: u32, tile: vec2f) -> V2F {
  var o: V2F; o.clip = NOWHERE; let side = u32(lot.tile.z); let spot = b % (side * side); let layer = f32(b / (side * side)); let g = tile * lot.tile.z + vec2f(f32(spot % side), f32(spot / side)); let r = hash33(vec3f(g, layer + 7.0)); let mid = lot.map.xy + (g + r.xy * 1.6 - 0.3) * lot.tile.x / lot.tile.z;
  let dist = distance(frame.camPos.xyz, vec3f(mid.x, frame.camPos.y - 1.6, mid.y)); if (dist < lot.band.x || dist >= lot.band.y) { return o; } let keep = min(1.0, pow(lot.band.z / dist, lot.band.w)); let cell = cellAt(vec2i((mid + (r.zx - 0.5) * 0.5 - lot.map.xy) / lot.map.z)); let q = unpack4x8unorm(cell.y); let drift = vnoise2(mid * 0.9 + 3.0) * 0.6 + vnoise2(mid * 3.3) * 0.4;
  if ((layer + r.z) / lot.tile.w > keep * saturate(q.w * (0.15 + 1.7 * drift))) { return o; }
  let h = hash33(vec3f(g.y + 0.3, g.x, layer)); let kind = leafKind(cell.x >> 16u, h.y); let up0 = slopeAt(mid); let loose = mix(0.40, 1.0, smoothstep(0.10, 0.50, q.w)); let tilt = 0.08 + 0.85 * h.x * h.x * h.x * loose; let turn = h.z * 6.2831853; let lean = fract(h.z * 17.0) * 6.2831853; let up = normalize(up0 + vec3f(cos(lean), 0.0, sin(lean)) * tilt); let ax = normalize(cross(up, vec3f(sin(turn), 0.02, -cos(turn)))); let across = cross(ax, up);
  let s = select(0.090, 0.062, kind == 2u) * (0.52 + 0.80 * h.y) * pow(keep, -0.42); let curl = 0.35 + 2.5 * h.x * h.x * loose;
  // 삭은 잎은 가장자리가 고르지 않게 뜯기고 가운데 줄이 휘며 한쪽이 말려 오른다. 홀로 떨어진 잎은 밟히고 젖어 땅에 붙는다.
  let e0 = leafPoint(kind, corner); let worn = smoothstep(0.30, 1.0, fract(h.y * 13.0)); let torn = 1.0 - 0.62 * worn * hash21(vec2f(f32(corner) + 0.5, h.x * 57.0)); let e = vec3f(e0.x * torn + (h.z - 0.5) * 0.42 * e0.y * e0.y, e0.y, e0.z + 1.1 * worn * sq(max(e0.x * sign(h.z - 0.5), 0.0)));
  let p = vec3f(mid.x, floorAt(mid) + 0.006 + 0.022 * r.z * q.w + 0.32 * s * tilt, mid.y) + (ax * (e.y - 0.5) + across * e.x + up * (e.z + 0.10 * sq(e.y - 0.5)) * curl) * s;
  o.n = normalize(up - across * e.x * 0.8 * curl); if (dot(o.n, up0) < 0.0) { o.n = -o.n; } o.c = litterLook(kind, h); o.k = vec4f(0.80, 0.35, dist, 0.50); o.uv = vec3f(e0.xy, h.y); return send(o, p, p);
}
/** 나무 아래에서 하나씩 떨어지는 잎. 카메라를 따라다니는 상자 안에서 되풀이된다. */
fn dropAt(h: vec3f, k: vec3f, t: f32, box: vec3f) -> vec4f { let fall = fract(h.y + t * (0.045 + 0.02 * k.x)); let a = t * (1.1 + k.y) + k.z * 6.28; let drift = frame.wind.xz * fall * 5.0 * frame.wind.w; let base = vec2f(h.x, h.z) * box.xz + drift + vec2f(cos(a), sin(a * 0.83)) * 0.35; let home = floor((frame.camPos.xz - base) / box.xz + 0.5) * box.xz; return vec4f(base.x + home.x, (1.0 - fall) * box.y, base.y + home.y, fall); }
fn dropping(b: u32, corner: u32) -> V2F {
  var o: V2F; o.clip = NOWHERE; let h = hash33(vec3f(f32(b), 3.0, 5.0)); let k = hash33(vec3f(7.0, f32(b), 1.0)); let box = vec3f(lot.tile.x, 13.0, lot.tile.x); let now = dropAt(h, k, frame.camPos.w, box); let was = dropAt(h, k, frame.sunDir.w, box); let cell = cellAt(vec2i((now.xz - lot.map.xy) / lot.map.z)); if (unpack4x8unorm(cell.y).w < 0.30 + 0.4 * k.x) { return o; }
  let dist = distance(frame.camPos.xyz, now.xyz); let kind = leafKind(cell.x >> 16u, k.y); let spin = frame.camPos.w * (2.0 + 3.0 * k.x) + k.z * 9.0; let ax = normalize(vec3f(cos(spin * 0.7), 0.5 * sin(spin * 1.3), sin(spin * 0.7))); let up = normalize(cross(ax, vec3f(sin(spin), 0.35, cos(spin * 0.9)))); let across = cross(ax, up); let e = leafPoint(kind, corner); let y0 = floorAt(now.xz);
  let shape = (ax * (e.y - 0.5) + across * e.x + up * e.z * 1.6) * select(0.10, 0.065, kind == 2u); let p = vec3f(now.x, now.y + y0, now.z) + shape; let jump = was.w > now.w || distance(was.xz, now.xz) > 1.0; o.n = up; o.c = autumn(kind, 0.35 + 0.6 * k.z); o.k = vec4f(0.9, 0.9, dist, 0.5); o.uv = vec3f(e.xy, k.y); return send(o, p, select(vec3f(was.x, was.y + y0, was.z) + shape, p, jump));
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V2F {
  let b = vi / lot.kind.y; let corner = vi % lot.kind.y; let row = u32(lot.tile.y); let ahead = frame.camPos.xz + frame.camFwd.xz * lot.band.y * 0.55 - lot.map.xy; let tile = floor(ahead / lot.tile.x - lot.tile.y * 0.5 + 0.5) + vec2f(f32(ii % row), f32(ii / row)); if (lot.kind.x == 0u) { return blade(b, corner, tile); } if (lot.kind.x == 1u) { return fallen(b, corner, tile); } return dropping(b, corner);
}
fn facing(i: V2F) -> vec3f { let n = normalize(i.n); return select(-n, n, i.uv.z < 0.0 || dot(n, frame.camPos.xyz - i.wp) > 0.0); }
@fragment fn fsPre(i: V2F) -> Pre { return preOut(facing(i), i.cur, i.prev); }
@fragment fn fsMain(i: V2F) -> @location(0) vec4f {
  var s: Thin; s.pos = i.wp; s.n = facing(i); s.v = normalize(frame.camPos.xyz - i.wp); s.px = i.clip.xy; s.near = i.k.z < 30.0; s.ao = i.k.x; s.rough = i.k.w; var c = i.c;
  if (i.uv.z >= 0.0 && i.k.z < 9.0) { let near = 1.0 - smoothstep(4.0, 9.0, i.k.z); let x = abs(i.uv.x); let rib = 1.0 - smoothstep(0.008, 0.028, x); let spot = vnoise(vec3f(i.uv.xy * 8.0, i.uv.z * 80.0)); c *= 1.0 + near * (0.24 * rib - 0.05); c = mix(c, vec3f(0.070, 0.038, 0.022), near * smoothstep(0.45, 0.8, spot * 0.8 + x * 0.5) * 0.7); }
  s.albedo = c; s.through = pow(c, vec3f(0.88)) * vec3f(1.05, 1.0, 0.46) * i.k.y; s.sun = plantSun(i.wp, i.clip.xy, 0.03); return vec4f(thinShade(s), 1.0);
}
