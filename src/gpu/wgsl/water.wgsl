// 잔잔한 저녁 호수. 뒤쪽 화면을 물속으로 꺾어 보고, 화면·높이 지도·하늘의 차례로 되비침을 찾는다.
//!include lit
//!include noise
//!include land
@group(0) @binding(12) var sceneTex: texture_2d<f32>;
@group(0) @binding(13) var sceneDepth: texture_depth_2d;
@group(0) @binding(14) var fogVol: texture_3d<f32>;
@group(0) @binding(15) var skyTex: texture_2d<f32>;
@group(0) @binding(16) var cloudTex: texture_2d<f32>;
@group(1) @binding(2) var waveTex: texture_2d<f32>;
//!include skylook
//!include air
struct In { @location(0) p: vec3f, @location(1) s: vec4f }; // s: 물가에서 물 쪽으로/64, 물가 쪽 방향 xz
struct V2F { @invariant @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) s: vec3f };
/** 물가에 닿는 잔물결의 높이. x 높이, y 물가 쪽 기울기 */
fn lap(q: vec2f, off: f32, t: f32) -> vec2f {
  let n = vnoise2(q * 0.35) * 5.0; let k = 3.1; let fade = 0.016 * exp(-max(off, 0.0) * 0.34) * (0.35 + 0.65 * vnoise2(q * 0.16 + t * 0.05)); let a = off * k + t * 1.35 + n; let b = off * k * 1.9 + t * 1.9 + n * 2.1; return vec2f(sin(a) + 0.4 * sin(b), -(k * cos(a) + 0.76 * k * cos(b))) * fade;
}
@vertex fn vs(v: In) -> V2F { var o: V2F; let off = v.s.x * 64.0; o.wp = v.p + vec3f(0.0, lap(v.p.xz, off, frame.camPos.w).x, 0.0); o.s = vec3f(off, v.s.yz); o.clip = frame.viewProj * vec4f(o.wp, 1.0); return o; }

/** 물결의 기울기 xy와, 이 화소 안에 숨은 기울기의 흩어짐 z */
fn waves(q: vec2f, t: f32, calm: f32) -> vec3f {
  let a = textureSample(waveTex, sampRepeat, q / 13.0 + vec2f(0.011, 0.007) * t); let b = textureSample(waveTex, sampRepeat, vec2f(q.x * 0.8 - q.y * 0.6, q.x * 0.6 + q.y * 0.8) / 4.3 + vec2f(-0.013, 0.031) * t); let c = textureSample(waveTex, sampRepeat, vec2f(q.x * 0.28 + q.y * 0.96, -q.x * 0.96 + q.y * 0.28) / 47.0 + vec2f(0.004, -0.002) * t);
  let k = vec3f(0.0088, 0.0075, 0.0060) * calm; let s = a.xy * k.x + vec2f(b.x * 0.8 + b.y * 0.6, -b.x * 0.6 + b.y * 0.8) * k.y + vec2f(c.x * 0.28 - c.y * 0.96, c.x * 0.96 + c.y * 0.28) * k.z; return vec3f(s, a.z * k.x * k.x + b.z * k.y * k.y + c.z * k.z * k.z);
}
fn onScreen(p: vec3f) -> vec3f { let c = frame.viewProj * vec4f(p, 1.0); return vec3f(c.xy / c.w * vec2f(0.5, -0.5) + 0.5, c.w); }
fn depthAt(uv: vec2f) -> f32 { return textureLoad(sceneDepth, vec2i(uv * frame.res.xy), 0); }
fn inside(uv: vec2f) -> bool { return all(uv > vec2f(0.001)) && all(uv < vec2f(0.999)); }
struct Mirror { c: vec3f, ok: bool };
/** 화면에 보이는 가까운 것(집, 나무, 말뚝)의 되비침 */
fn mirrorScreen(p: vec3f, r: vec3f, jit: f32) -> Mirror {
  var o: Mirror; var t = 0.06 + 0.10 * jit; var last = 0.0;
  for (var i = 0; i < 34; i++) {
    let s = onScreen(p + r * t); if (s.z <= 0.05 || !inside(s.xy)) { return o; } let d = depthAt(s.xy); let gap = s.z - viewDepth(d);
    if (d > 0.0 && gap > 0.0 && gap < (t - last) * 1.2 + 0.25) {
      var a = last; var b = t; for (var k = 0; k < 5; k++) { let m = 0.5 * (a + b); let q = onScreen(p + r * m); if (q.z > viewDepth(depthAt(q.xy))) { b = m; } else { a = m; } }
      let h = onScreen(p + r * b); let hd = depthAt(h.xy); let w = worldFromDepth(h.xy, hd); if (hd > 0.0 && w.y > land.map.w - 0.02) { let edge = min(min(h.x, 1.0 - h.x), min(h.y, 1.0 - h.y)); if (edge > 0.02 * jit) { o.c = applyAir(textureSampleLevel(sceneTex, skySamp, h.xy, 0.0).rgb, h.xy, distance(w, p), r, false); o.ok = true; } return o; }
    }
    last = t; t = t * 1.215 + 0.07;
  }
  return o;
}
/** 건너편 산의 되비침. 화면에 보이면 그 색을, 아니면 숲과 바위의 어림한 색을 쓴다. */
fn mirrorLand(p: vec3f, r: vec3f, uv: vec2f, jit: f32) -> Mirror {
  var o: Mirror; var t = 25.0 * (1.0 + 0.15 * jit); var last = 5.0;
  for (var i = 0; i < 34; i++) {
    let q = p + r * t; if (q.y > 1150.0) { return o; } let l = landAt(q.xz);
    if (q.y < l.x + l.y * 12.0) {
      var a = last; var b = t; for (var k = 0; k < 5; k++) { let m = 0.5 * (a + b); let z = p + r * m; let e = landAt(z.xz); if (z.y < e.x + e.y * 12.0) { b = m; } else { a = m; } }
      let w = p + r * b; let s = onScreen(w); var c: vec3f; var found = false; if (s.z > 0.0 && inside(s.xy)) { let d = depthAt(s.xy); if (d > 0.0 && abs(viewDepth(d) / s.z - 1.0) < 0.14) { c = textureSampleLevel(sceneTex, skySamp, s.xy, 0.0).rgb; found = true; } }
      if (!found) { let e = landAt(w.xz); let n = normalize(vec3f(landAt(w.xz - vec2f(24.0, 0.0)).x - landAt(w.xz + vec2f(24.0, 0.0)).x, 48.0, landAt(w.xz - vec2f(0.0, 24.0)).x - landAt(w.xz + vec2f(0.0, 24.0)).x)); let alb = mix(vec3f(0.115, 0.098, 0.075), vec3f(0.082, 0.052, 0.017), e.y) * (0.75 + 0.5 * vnoise2(w.xz * 0.05)); c = alb * (shIrradiance(n) * 0.7 + frame.sunColor.rgb * saturate(dot(n, frame.sunDir.xyz)) * 0.6 / PI * farShadow(w + vec3f(0.0, 9.0, 0.0), jit)); }
      o.c = applyAir(c, uv, distance(w, p), r, false); o.ok = true; return o;
    }
    last = t; t *= 1.17;
  }
  return o;
}
@fragment fn fsMain(i: V2F) -> @location(0) vec4f {
  let px = i.clip.xy; let uv = px * frame.res.zw; let toCam = frame.camPos.xyz - i.wp; let dist = length(toCam); let v = toCam / dist; let t = frame.camPos.w; let jit = ign(px); let q = i.wp.xz;
  // 바람이 스치는 자리는 자잘하게 일고, 그 사이는 거울처럼 잔잔하다.
  let gust = smoothstep(0.30, 0.72, fbm2(q * vec2f(0.012, 0.021) + t * 0.006, 3)); let w = waves(q, t, mix(0.45, 1.9, gust) * smoothstep(-0.5, 6.0, i.s.x + 1.5)); let L = lap(q, i.s.x, t); let slope = w.xy - i.s.yz * L.y; let hide = w.z + 0.00002;
  let n = normalize(vec3f(-slope.x, 1.0, -slope.y)); let sd = sqrt(hide); let ph = jit * 6.2831853; let k = sqrt(-2.0 * log(max(fract(jit * 57.31 + 0.13), 0.02))) * sd * 0.6; let nr = normalize(n + vec3f(cos(ph), 0.0, sin(ph)) * k);
  var r = reflect(-v, nr); if (r.y < 0.004) { r = normalize(vec3f(r.x, 0.004 + (0.004 - r.y) * 0.35, r.z)); } let nv = max(dot(n, v), 0.0); let fres = 0.02 + 0.98 * pow(1.0 - max(nv, sd * 0.8), 5.0) / (1.0 + 14.0 * sd);

  var m = mirrorScreen(i.wp, r, jit); if (!m.ok) { m = mirrorLand(i.wp, r, uv, jit); } if (!m.ok) { m.c = applyAir(min(skyFull(r).rgb, vec3f(60.0)), uv, 9000.0, r, true); }

  // 물속: 바닥이 물결에 일렁이고, 깊을수록 검푸르게 묻힌다.
  let bend = slope * clamp(0.9 / dist, 0.0, 0.16) * smoothstep(0.0, 1.0, i.s.x + 0.4) * smoothstep(0.0, 0.04, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y))); var ub = clamp(uv + vec2f(bend.x, bend.y), vec2f(0.001), vec2f(0.999)); var bd = depthAt(ub); if (bd <= 0.0 || worldFromDepth(ub, bd).y > i.wp.y) { ub = uv; bd = depthAt(uv); }
  let here = depthAt(uv); var deep = 20.0; if (here > 0.0) { deep = max(i.wp.y - worldFromDepth(uv, here).y, 0.0); } var path = 40.0; var bed = vec3f(0.0); if (bd > 0.0) { let b = worldFromDepth(ub, bd); path = distance(b, i.wp) + max(i.wp.y - b.y, 0.0) * 0.8; bed = textureSampleLevel(sceneTex, skySamp, ub, 0.0).rgb; }
  let sun = frame.sunDir.xyz; var sh = farShadow(i.wp, jit); if (dist < 190.0) { sh *= sunShadow(i.wp, vec3f(0.0, 1.0, 0.0), px); }
  let T = exp(-path * vec3f(0.58, 0.43, 0.54)); let glow = vec3f(0.017, 0.022, 0.015) * (shIrradiance(vec3f(0.0, 1.0, 0.0)) + frame.sunColor.rgb * (sun.y + 0.08) / PI * sh); let body = bed * T + glow * (1.0 - T);

  // 햇빛이 잔물결마다 부서져 해 쪽으로 길을 낸다.
  let h = normalize(v + sun); let nh = saturate(dot(n, h)); let a = sqrt(2.0 * hide + 0.00012); let spark = distGGX(nh, a) * visSmith(max(nv, 0.02), max(dot(n, sun), 0.02), a) * (0.02 + 0.98 * pow(1.0 - saturate(dot(v, h)), 5.0)) * max(dot(n, sun), 0.0);
  var c = mix(body, m.c, fres) + frame.sunColor.rgb * min(spark, 60.0) * sh; let froth = smoothstep(0.030, 0.006, deep) * smoothstep(0.45, 0.75, vnoise2(q * 9.0 + t * 0.2) * 0.6 + vnoise2(q * 2.3) * 0.5); c = mix(c, vec3f(0.34) * (shIrradiance(n) + frame.sunColor.rgb * sun.y / PI * sh), froth * 0.5);
  return vec4f(applyAir(c, uv, dist, -v, false), smoothstep(0.0, 0.045, deep));
}
