// 화면에서 구하는 틈 어둠(GTAO)과 해 쪽의 가까운 그림자. 틈 어둠은 큰 화면에서 가로세로 절반으로 구해 깊이와 방향을 보고 펴 올린다.
//!include frame
@group(0) @binding(1) var depthTex: texture_depth_2d;
@group(0) @binding(2) var normalTex: texture_2d<f32>;
@group(0) @binding(3) var outTex: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(4) var visTex: texture_2d<f32>;
@group(0) @binding(5) var sunTex: texture_2d<f32>;

fn posAt(px: vec2i) -> vec3f {
  let q = clamp(px, vec2i(0), vec2i(frame.res.xy) - 1); let d = textureLoad(depthTex, q, 0); let z = viewDepth(d);
  let uv = (vec2f(q) + 0.5) * frame.res.zw; let t = frame.camFwd.w; let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0) - frame.jitter.xy;
  return vec3f(ndc.x * t * frame.res.x * frame.res.w, ndc.y * t, -1.0) * z;
}
/** 화면 몇 점마다 한 번 구했는가. */
fn stepOf(dim: vec2u) -> i32 { return i32(round(frame.res.x / f32(dim.x))); }
fn alike(q: vec2i, z: f32, wn: vec3f) -> f32 { let zz = viewDepth(textureLoad(depthTex, q, 0)); let nn = textureLoad(normalTex, q, 0).xyz * 2.0 - 1.0; return exp(-abs(zz - z) / (z * 0.004)) * pow(saturate(dot(nn, wn)), 8.0); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let cell = vec2i(id.xy); let step = stepOf(textureDimensions(outTex)); let px = cell * step; if (any(vec2f(px) >= frame.res.xy)) { return; }
  let d = textureLoad(depthTex, px, 0); if (d <= 0.0) { textureStore(outTex, cell, vec4f(1.0)); return; }
  let p = posAt(px); let wn = normalize(textureLoad(normalTex, px, 0).xyz * 2.0 - 1.0); let n = normalize((frame.view * vec4f(wn, 0.0)).xyz); let v = normalize(-p);
  let noise = ign(vec2f(cell)); let noise2 = fract(noise * 7.13 + 0.37); let radius = clamp(0.32 + 0.035 * -p.z, 0.32, 1.6);
  let pxr = min(radius * frame.res.y / (2.0 * frame.camFwd.w * -p.z), frame.res.y * 0.22); var vis = 0.0; let SL = 3; let ST = 5;
  if (pxr > 1.5) {
    for (var s = 0; s < SL; s++) {
      let phi = PI * (f32(s) + noise) / f32(SL); let dir = vec2f(cos(phi), sin(phi)); let dv = vec3f(dir.x, dir.y, 0.0);
      let ortho = dv - dot(dv, v) * v; let axis = normalize(cross(ortho, v)); let pn = n - axis * dot(n, axis); let pl = length(pn) + 1e-5;
      let sgn = sign(dot(ortho, pn)); let cn = saturate(dot(pn, v) / pl); let nAng = sgn * acos(cn); var h = vec2f(-1.0);
      for (var side = 0; side < 2; side++) { let sd = f32(side) * 2.0 - 1.0;
        for (var k = 0; k < ST; k++) {
          let r = pow((f32(k) + noise2) / f32(ST), 1.7) * pxr + 1.3; let q = posAt(px + vec2i(round(vec2f(dir.x, -dir.y) * sd * r))); let dl = q - p; let l = length(dl);
          let c = dot(dl / l, v); let fall = saturate(l / radius * 1.6 - 0.6); let cc = mix(c, -1.0, fall); if (side == 0) { h.x = max(h.x, cc); } else { h.y = max(h.y, cc); }
        } }
      let h0 = nAng + clamp(-acos(h.x) - nAng, -PI * 0.5, PI * 0.5); let h1 = nAng + clamp(acos(h.y) - nAng, -PI * 0.5, PI * 0.5);
      vis += pl * 0.25 * ((cn + 2.0 * h0 * sin(nAng) - cos(2.0 * h0 - nAng)) + (cn + 2.0 * h1 * sin(nAng) - cos(2.0 * h1 - nAng)));
    }
    vis /= f32(SL);
  } else { vis = 1.0; }
  textureStore(outTex, cell, vec4f(saturate(vis), 0.0, 0.0, 1.0));
}
/** 가까운 그림자: 해 쪽으로 짧게 더듬는다. 눈꺼풀, 콧날, 옷 주름처럼 작은 것의 그림자를 채운다. */
@compute @workgroup_size(8, 8) fn sun(@builtin(global_invocation_id) id: vec3u) {
  let px = vec2i(id.xy); if (any(vec2f(px) >= frame.res.xy)) { return; } var cs = 1.0; let mine = textureLoad(normalTex, px, 0); let wn = normalize(mine.xyz * 2.0 - 1.0);
  if (textureLoad(depthTex, px, 0) > 0.0 && dot(wn, frame.sunDir.xyz) > -0.1) {
    let p = posAt(px); let n = normalize((frame.view * vec4f(wn, 0.0)).xyz); let ls = normalize((frame.view * vec4f(frame.sunDir.xyz, 0.0)).xyz); let noise = ign(vec2f(px));
    let L = clamp(0.03 * -p.z, 0.035, 0.6); let o = p + n * (0.0012 * -p.z); let K = 14; let t = frame.camFwd.w; let asp = frame.res.x * frame.res.w;
    for (var i = 0; i < K; i++) {
      let q = o + ls * L * pow((f32(i) + noise) / f32(K), 1.4); if (q.z > -0.02) { break; }
      let ndc = vec2f(q.x / (-q.z * t * asp), q.y / (-q.z * t)) + frame.jitter.xy; if (any(abs(ndc) > vec2f(1.0))) { break; }
      let at = vec2i((ndc * vec2f(0.5, -0.5) + 0.5) * frame.res.xy); let zz = -viewDepth(textureLoad(depthTex, at, 0)); let dz = zz - q.z;
      if (dz > 0.0006 * -q.z && dz < min(L * 0.7, 0.012 * max(1.0, -q.z))) {
        if (mine.w > 0.5 && textureLoad(normalTex, at, 0).w < 0.5) { continue; } // 화소보다 가는 머리카락까지 이 두께로 치면 볼과 목에 격자와 점이 찍힌다. 머리칼이 살과 옷에 드리우는 그늘은 그림자 지도가 맡는다
        cs = 0.0; break;
      } // 앞의 물건은 두께를 모르므로 얇게 친다. 두껍게 치면 짚 한 올이 넓은 그늘을 만든다
    }
  }
  textureStore(outTex, px, vec4f(cs, 0.0, 0.0, 1.0));
}
/** 깊이와 방향이 비슷한 이웃끼리만 섞는다. */
@compute @workgroup_size(8, 8) fn blur(@builtin(global_invocation_id) id: vec3u) {
  let px = vec2i(id.xy); if (any(vec2f(px) >= frame.res.xy)) { return; } let d = textureLoad(depthTex, px, 0); if (d <= 0.0) { textureStore(outTex, px, vec4f(1.0)); return; }
  let z = viewDepth(d); let wn = textureLoad(normalTex, px, 0).xyz * 2.0 - 1.0; let step = stepOf(textureDimensions(visTex)); let last = vec2i(textureDimensions(visTex)) - 1; let mid = (px + step / 2) / step; let R = 3 - step; var s = vec2f(0.0); var w = vec2f(0.0);
  for (var y = -R; y <= R; y++) { for (var x = -R; x <= R; x++) {
    let c = clamp(mid + vec2i(x, y), vec2i(0), last); let q = min(c * step, vec2i(frame.res.xy) - 1); let k = alike(q, z, wn) + 1e-5; s.x += textureLoad(visTex, c, 0).x * k; w.x += k;
  } }
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let q = clamp(px + vec2i(x, y), vec2i(0), vec2i(frame.res.xy) - 1); let k = alike(q, z, wn) + 1e-5; s.y += textureLoad(sunTex, q, 0).x * k; w.y += k; } }
  textureStore(outTex, px, vec4f(s / w, 0.0, 1.0));
}
