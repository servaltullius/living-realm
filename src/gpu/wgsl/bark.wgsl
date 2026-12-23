// 나무의 줄기와 가지와 뿌리.
//!include plant
//!include tree
struct Skin { p: vec3f, n: u32, uv: vec2f, k: u32, c: u32 }; // n: 노멀과 틈 어둠. k: 휘는 정도, 바람 위상, 굵기, 빈칸. c: 색
@group(1) @binding(2) var<storage, read> skins: array<Skin>;
struct V2F { @invariant @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) c: vec3f, @location(4) k: vec4f, @location(5) cur: vec4f, @location(6) prev: vec4f, @location(7) @interpolate(flat) layer: u32 }; // k: 틈 어둠, 뿌리에서의 높이, 이끼, 카메라 거리
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V2F {
  let tree = trees[ii]; let form = forms[tree.id.x]; let coarse = band.b.y > 0.5; let v = skins[select(vi, form.wood.x + vi, coarse)]; var o: V2F;
  let dist = reachOf(tree, form); if ((band.a.z > 0.5) != sunPass() || dist < band.a.x || dist >= band.a.y) { o.clip = NOWHERE; return o; }
  let n = unpack4x8snorm(v.n); let k = unpack4x8unorm(v.k); let root = turnBy(tree.q, v.p * sizeOf(tree)); let phase = fract(k.y + tree.look.z);
  let sway = boughSway(tree.at.xyz + root, max(root.y, 0.0), k.x, phase, gustAt(tree.at.xz + root.xz * 0.6, frame.camPos.w), frame.camPos.w); o.wp = tree.at.xyz + root + sway; o.clip = frame.viewProj * vec4f(o.wp, 1.0); if (sunPass()) { return o; }
  var before = sway; if (dist < 60.0) { before = boughSway(tree.at.xyz + root, max(root.y, 0.0), k.x, phase, gustAt(tree.at.xz + root.xz * 0.6, frame.sunDir.w), frame.sunDir.w); }
  o.cur = frame.viewProjClean * vec4f(o.wp, 1.0); o.prev = frame.prevViewProj * vec4f(tree.at.xyz + root + before, 1.0); o.n = turnBy(tree.q, n.xyz); o.uv = v.uv + tree.look.zz * 7.0; o.c = unpack4x8unorm(v.c).rgb * 2.0; o.k = vec4f(n.w, root.y, form.shape.z, dist); o.layer = u32(form.shape.y); return o;
}
@fragment fn fsPre(i: V2F) -> Pre { return preOut(normalize(i.n), i.cur, i.prev); }
@fragment fn fsMain(i: V2F) -> @location(0) vec4f {
  // 자작나무는 무늬를 줄기에 비스듬히 감아, 한쪽에서 볼 때 같은 흉터가 줄지어 되풀이되지 않는다.
  let birch = i.layer == 25u; let uv = vec2f(i.uv.x + select(0.0, 0.618 * i.uv.y, birch), i.uv.y); let ng = normalize(i.n); var t = texLayer(uv, i.layer); let v = normalize(frame.camPos.xyz - i.wp); var n = ng;
  // 같은 껍질을 절반 크기로 겹쳐 굵은 골 사이를 잔금으로 채운다. 자작나무는 배율이 다른 무늬와 군데군데 바꿔 쓴다.
  if (i.k.w < 40.0) { let u = texLayer(uv * select(vec2f(2.0, 2.0), vec2f(1.0, 0.618), birch) + 0.37, i.layer); let k = select(0.5, smoothstep(0.42, 0.56, vnoise(i.wp * vec3f(1.9, 1.5, 1.9))), birch); t.albedo = mix(t.albedo, u.albedo, k); t.height = mix(t.height, u.height, k); t.ao = mix(t.ao, u.ao, k); n = bumpUV(ng, i.wp, uv, t.n + u.n * k, 1.0); }
  // 밑동과 그늘진 쪽에 이끼가 끼고, 빗물이 흐른 자리는 짙다.
  let damp = fbm3(i.wp * vec3f(2.6, 0.7, 2.6), 3); let low = 1.0 - smoothstep(0.1, 2.6, i.k.y + (damp - 0.5) * 2.2); let north = saturate(0.45 - 0.75 * dot(ng, normalize(vec3f(0.4, -0.35, 0.92)))); let patchy = fbm3(i.wp * vec3f(5.1, 3.3, 5.1) + 7.0, 3); let moss = saturate(smoothstep(0.52, 0.80, damp * 0.55 + north * 0.30 + low * 0.30 + (patchy - 0.5) * 0.7) * i.k.z);
  var c = t.albedo * i.c * (0.72 + 0.56 * damp); c = mix(c, vec3f(0.042, 0.050, 0.019) * (0.5 + 1.0 * t.height), moss * (0.30 + 0.70 * smoothstep(0.15, 0.6, t.height)) * 0.8);
  if (i.k.w < 40.0) { var s = newSurf(); s.pos = i.wp; s.n = n; s.ng = ng; s.v = v; s.px = i.clip.xy; s.albedo = c; s.rough = mix(t.rough, 0.95, moss); s.ao = t.ao * i.k.x; return vec4f(shade(s), 1.0); }
  var s: Thin; s.pos = i.wp; s.n = n; s.v = v; s.px = i.clip.xy; s.albedo = c; s.ao = t.ao * i.k.x; s.rough = 0.9; s.sun = plantSun(i.wp, i.clip.xy, 0.25); return vec4f(thinShade(s), 1.0);
}
