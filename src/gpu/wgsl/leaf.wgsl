// 나무의 잎. 잎마다 16바이트만 두고 꼭짓점은 여기서 펼친다. 멀어지면 잎을 솎고 남은 잎을 키워 무성한 정도를 지킨다.
//!include plant
//!include tree
@group(1) @binding(2) var<storage, read> leaves: array<vec4u>;
struct V2F { @invariant @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) c: vec3f, @location(4) k: vec4f, @location(5) cur: vec4f, @location(6) prev: vec4f, @location(7) @interpolate(flat) leaf: vec2f }; // k: 틈 어둠, 비치는 정도, 카메라 거리, 거칠기. leaf: 잎마다 다른 수, 종류
fn dead() -> V2F { var o: V2F; o.clip = NOWHERE; return o; }

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V2F {
  let points = u32(band.b.x); let li = vi / points; let corner = vi % points; let tree = trees[ii]; let form = forms[tree.id.x]; if (li >= form.id.y) { return dead(); }
  let shadow = sunPass(); if ((band.a.z > 0.5) != shadow) { return dead(); }
  let size = tree.at.w; let dist = reachOf(tree, form); if (dist < band.a.x || dist >= band.a.y) { return dead(); }
  // 솎기: 차례가 뒤인 잎부터 줄어들어 사라지고, 남은 잎은 사라진 넓이만큼 커진다.
  let s0 = form.lo.w * size; let grown = max(s0 * band.b.z, dist * band.a.w); let keep = sq(s0 / grown) * tree.look.w * mix(1.0, 0.72, smoothstep(18.0, 60.0, dist)); let rank = (f32(li) + 0.5) / f32(form.id.y); let left = saturate((keep * 1.14 - rank) / (keep * 0.14)); if (left <= 0.0) { return dead(); }
  let L = leaves[form.id.x + li]; let kind = form.id.z; let a8 = unpack4x8unorm(L.y >> 16u); let b8 = unpack4x8unorm(L.z); let c8 = unpack4x8unorm(L.w);
  let local = form.lo.xyz + form.ext.xyz * vec3f(f32(L.x & 0xffffu), f32(L.x >> 16u), f32(L.y & 0xffffu)) / 65535.0; let root = turnBy(tree.q, local * sizeOf(tree)); let flex = b8.w; let phase = fract(c8.x + tree.look.z);
  let o2 = b8.xy * 2.0 - 1.0; var ax = vec3f(o2.x, 1.0 - abs(o2.x) - abs(o2.y), o2.y); if (ax.y < 0.0) { let q = (1.0 - abs(ax.zx)) * select(vec2f(-1.0), vec2f(1.0), ax.xz >= vec2f(0.0)); ax = vec3f(q.x, ax.y, q.y); } ax = normalize(ax);
  let e0 = normalize(select(cross(ax, vec3f(0.0, 1.0, 0.0)), vec3f(1.0, 0.0, 0.0), abs(ax.y) > 0.98)); let e1 = cross(e0, ax); let roll = b8.z * 6.2831853; var up = e1 * cos(roll) + e0 * sin(roll);
  let gust = gustAt(tree.at.xz + root.xz * 0.6, frame.camPos.w); let sway = boughSway(tree.at.xyz + root, root.y, flex, phase, gust, frame.camPos.w);
  // 잎자루를 축으로 파르르 떤다.
  let flutter = select(0.0, 0.10 + 0.35 * gust, dist < 40.0 && kind < 4u); let beat = 6.0 + 5.0 * c8.w; let shake = flutter * sin(frame.camPos.w * beat + c8.w * 80.0); let shake0 = flutter * sin(frame.sunDir.w * beat + c8.w * 80.0); ax = normalize(ax + up * shake); up = normalize(up - ax * dot(up, ax)); var side = cross(ax, up);
  ax = turnBy(tree.q, ax); up = turnBy(tree.q, up); side = turnBy(tree.q, side); let out = turnBy(tree.q, normalize((local - form.crown.xyz) / vec3f(form.crown.w, form.shape.x, form.crown.w)));
  let s = grown * (0.72 + 0.56 * a8.x) * left; var o: V2F; var p: vec3f; var n: vec3f; var uv: vec2f;
  if (points == 18u) { // 바늘잎 한 다발: 가지 둘레로 비스듬히 뻗은 여섯 가닥
    let k = f32(corner / 3u); let end = corner % 3u; let turn = k * 2.3998 + c8.w * 40.0; let open = select(0.62, 0.95, kind == 4u) * (0.8 + 0.4 * fract(c8.w * 13.0 + k * 0.37)); let ring = side * cos(turn) + up * sin(turn); let dir = normalize(ax * cos(open) + ring * sin(open));
    let foot = root + ax * s * (k / 6.0 - 0.25) * select(1.0, 0.5, kind == 4u); let see = normalize(frame.camPos.xyz - tree.at.xyz - foot); let w = max(s * 0.026, dist * 0.00055); let across = normalize(cross(dir, see)) * w; p = foot + select(select(-across, across, end == 1u), dir * s * 0.72, end == 2u); n = normalize(ring * 0.7 + out * 0.8 + see * 0.25); uv = vec2f(0.5, f32(end) * 0.4);
  } else if (points == 4u && kind > 3u) { // 멀리서 본 바늘잎 가지: 끝으로 벌어진 두 가닥. 가지를 따라 겹치면 깃털 같은 결이 된다. 늘 카메라 쪽으로 돌아선다
    let see = normalize(frame.camPos.xyz - tree.at.xyz - root); let across = normalize(cross(ax, see)); let q = array<vec2f, 4>(vec2f(0.0, -0.62), vec2f(0.21, 0.66), vec2f(0.0, 0.20), vec2f(-0.21, 0.48))[corner]; p = root + (ax * q.y + across * q.x) * s * mix(1.35, 1.65, c8.w); n = normalize(up * 0.5 + out * 0.8 + across * q.x * 2.2 + see * 0.15); uv = q;
  } else {
    var q: vec3f; if (points == 20u) { q = fineLeaf(kind, corner); } else if (points == 4u) { q = LEAF_SHAPES[kind][QUAD_POINTS[corner]] * vec3f(QUAD_WIDEN[kind], 1.0, 1.0); } else { q = LEAF_SHAPES[kind][corner]; } let curl = 0.6 + 1.7 * c8.w; p = root + (ax * q.y + side * q.x + up * q.z * curl) * s; n = normalize(up + side * q.x * -0.9 * curl + ax * (q.y - 0.4) * 0.35 * curl); uv = q.xy;
    if (dot(n, out) < -0.15) { n = -n; } n = normalize(n * 0.75 + out * mix(0.28, 1.1, smoothstep(10.0, 70.0, dist))); // 나무 덩어리의 둥근 겉면을 따라 빛을 부드럽게 받는다
  }
  o.wp = tree.at.xyz + p + sway; o.clip = frame.viewProj * vec4f(o.wp, 1.0); if (shadow) { return o; }
  o.cur = frame.viewProjClean * vec4f(o.wp, 1.0); var before = sway; if (dist < 60.0) { before = boughSway(tree.at.xyz + root, root.y, flex, phase, gustAt(tree.at.xz + root.xz * 0.6, frame.sunDir.w), frame.sunDir.w); } if (points != 18u) { before += up * uv.y * s * (shake0 - shake); } o.prev = frame.prevViewProj * vec4f(tree.at.xyz + p + before, 1.0);
  let hue = c8.y * 1.3 - 0.15 + tree.look.x; let evergreen = kind > 3u; o.c = autumn(kind, hue) * (0.76 + 0.48 * c8.w) * tree.look.y; o.uv = uv; o.n = n; o.leaf = vec2f(c8.w, f32(kind)); o.k = vec4f(a8.y, select(0.95, 0.20, evergreen), dist, select(0.52, 0.62, evergreen)); return o;
}
fn facing(i: V2F) -> vec3f { let n = normalize(i.n); return select(-n, n, dot(n, frame.camPos.xyz - i.wp) > 0.0); }
@fragment fn fsPre(i: V2F) -> Pre { return preOut(facing(i), i.cur, i.prev); }
@fragment fn fsMain(i: V2F) -> @location(0) vec4f {
  var s: Thin; s.pos = i.wp; s.n = facing(i); s.v = normalize(frame.camPos.xyz - i.wp); s.px = i.clip.xy; s.near = i.k.z < 45.0; s.ao = i.k.x; s.rough = i.k.w; var c = i.c;
  if (i.k.z < 14.0 && i.leaf.y < 3.5) { // 가까이서는 잎맥과 갈색으로 마른 가장자리가 보인다
    let x = abs(i.uv.x); let near = 1.0 - smoothstep(6.0, 14.0, i.k.z); let rib = 1.0 - smoothstep(0.006, 0.022, x); let slant = abs(fract((i.uv.y - x * 0.75) * 7.0) - 0.5); let vein = 1.0 - smoothstep(0.02, 0.11, slant);
    let spot = vnoise(vec3f(i.uv * 9.0, i.leaf.x * 90.0)); c *= 1.0 + near * (0.35 * rib + 0.12 * vein - 0.10); c = mix(c, vec3f(0.105, 0.052, 0.024), near * smoothstep(0.50, 0.85, spot * 0.75 + x * 0.55 + 0.20 * i.leaf.x) * 0.75);
  }
  s.albedo = c; s.through = pow(c, vec3f(0.85)) * vec3f(1.12, 0.92, 0.42) * i.k.y; s.sun = plantSun(i.wp, i.clip.xy, 0.28); return vec4f(thinShade(s), 1.0);
}
