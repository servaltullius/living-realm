// 머리카락, 수염, 눈썹, 속눈썹. 한 올 한 올이 카메라를 보는 가는 띠다.
//!include lit
//!include noise
struct Hair { root: vec4f, tip: vec4f, opt: vec4f, sway: vec4f, prevSway: vec4f }; // root/tip 색(a 거칠기, 어깨 아래로 내려온 머리가 따르는 뼈), opt: x 한 올의 점 수 y 가장 가는 폭(화소) z 흰 머리 비율 w 폭 배율
@group(1) @binding(0) var<storage, read> bones: array<mat3x4f>;
@group(1) @binding(1) var<uniform> hair: Hair;
@group(1) @binding(2) var<storage, read> pts: array<vec4f>;     // xyz 쉬는 자리(m), w 굵기 비율
@group(1) @binding(3) var<storage, read> info: array<vec4f>;    // x 뼈, y 폭(m), z 색 흔들림, w 속에 묻힌 정도
@group(1) @binding(4) var<storage, read> nape: array<f32>;      // 등에 걸친 망토의 겉(human/nape.js). 0 칸 수 1 줄 수 2 칸 크기 3 첫 칸의 x 4 첫 줄의 y, 8부터 지금 장과 지난 장의 표
struct V2F { @invariant @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) t: vec3f, @location(2) n: vec3f, @location(3) cur: vec4f, @location(4) prev: vec4f, @location(5) k: vec4f, @location(6) @interpolate(flat) cov: f32, @location(7) @interpolate(flat) id: u32 };
fn capeAt(q: vec2f, old: u32) -> f32 {
  let n = vec2f(nape[0], nape[1]); let g = clamp((q - vec2f(nape[3], nape[4])) / nape[2], vec2f(0.0), n - 1.001); let i = vec2u(g); let f = fract(g); let w = u32(n.x); let k = 8u + old * w * u32(n.y) + i.y * w + i.x;
  return mix(mix(nape[k], nape[k + 1u], f.x), mix(nape[k + w], nape[k + w + 1u], f.x), f.y);
}
/** 망토 속에 든 머리칼을 등 뒤로 밀어 망토 위에 얹는다. 속에 묻힌 올일수록 망토에 가깝다. C는 가슴 뼈, back은 등 쪽 머리칼인 정도다. */
fn over(p: vec3f, C: mat3x4f, back: f32, deep: f32, old: u32) -> vec3f {
  let d = p - vec3f(C[0].w, C[1].w, C[2].w); let z = vec3f(C[0].z, C[1].z, C[2].z); let q = vec3f(dot(vec3f(C[0].x, C[1].x, C[2].x), d), dot(vec3f(C[0].y, C[1].y, C[2].y), d), dot(z, d)) / dot(z, z);
  return p - z * max(0.0, q.z - capeAt(q.xy, old) + 0.005 + 0.022 * (1.0 - deep)) * back * smoothstep(1.62, 1.54, q.y);
}
@vertex fn vs(@builtin(vertex_index) vi: u32) -> V2F {
  let P = u32(hair.opt.x); let per = (P - 1u) * 6u; let s = vi / per; let q = vi % per; let seg = q / 6u; let c = q % 6u; let a = seg + select(0u, 1u, c == 1u || c == 2u || c == 4u); let side = select(-1.0, 1.0, c == 2u || c == 4u || c == 5u); let I = info[s]; let b = u32(I.x); let nb = arrayLength(&bones) / 2u; let base = s * P;
  let p = pts[base + a]; let pa = pts[base + select(a - 1u, 0u, a == 0u)].xyz; let pb = pts[base + min(a + 1u, P - 1u)].xyz; let t = f32(a) / f32(P - 1u); let flex = t * t * (0.4 + 0.6 * fract(I.z * 7.7));
  let low = smoothstep(1.575, 1.43, p.y); let cb = u32(hair.tip.a); let M = bones[b] * (1.0 - low) + bones[cb] * low; let Mp = bones[b + nb] * (1.0 - low) + bones[cb + nb] * low; var o: V2F; var wp = vec4f(p.xyz, 1.0) * M + hair.sway.xyz * flex; var pp = vec4f(p.xyz, 1.0) * Mp + hair.prevSway.xyz * flex; var T = normalize(vec4f(pb - pa, 0.0) * M);
  let back = smoothstep(0.012, -0.03, p.z); if (p.y < 1.64 && back > 0.0) { let C = bones[cb]; let free = wp; wp = over(free, C, back, I.w, 0u); pp = over(pp, bones[cb + nb], back, I.w, 1u); let S = hair.sway.xyz * flex; T = normalize(over(vec4f(pb, 1.0) * M + S, C, back, I.w, 0u) - over(vec4f(pa, 1.0) * M + S, C, back, I.w, 0u)); }
  let v = frame.camPos.xyz - wp; let dist = length(v); let ax = normalize(cross(T, v));
  let texel = frame.cascadeInfo[0].w; let pxw = select(2.0 * dist * frame.camFwd.w * frame.res.w, texel, texel > 0.0); // 그림자 지도에서는 한 칸이 화소다
   let w = I.y * p.w * hair.opt.w; let ww = max(w, pxw * hair.opt.y); let off = ax * side * ww * 0.5; wp += off; o.wp = wp; o.t = T; o.cov = w / ww; o.clip = frame.viewProj * vec4f(wp, 1.0); o.cur = frame.viewProjClean * vec4f(wp, 1.0); o.prev = frame.prevViewProj * vec4f(pp + off, 1.0);
  if (texel > 0.0 && fract(I.z * 13.7) > 0.8 * I.y * hair.opt.w / texel) { o.clip = vec4f(0.0, 0.0, 0.0, 1.0); } // 한 칸보다 가는 올은 그만큼 솎아 남은 올만 한 칸 너비로 그늘을 드리운다. 화소로 솎으면 살에 점무늬가 찍힌다
  let hc = vec4f(0.0, 1.70, -0.005, 1.0) * M; o.n = normalize(wp - hc); o.k = vec4f(t, side, I.z, I.w); o.id = s; return o;
}
fn keep(i: V2F) -> bool { return i.cov >= 0.995 || i.cov > fract(ign(i.clip.xy + f32(i.id % 97u) * 3.1)); }
@fragment fn fsPre(i: V2F) -> Pre { if (!keep(i) || tooNear(i.wp, i.clip.xy)) { discard; } return preOut(normalize(i.n), i.cur, i.prev); }
@fragment fn fsShadow(i: V2F) {}
fn lobe(sinT: f32, shift: f32, w: f32) -> f32 { let x = sinT - shift; return exp(-x * x / (2.0 * w * w)) / (w * 2.5066); }
fn strand(T: vec3f, v: vec3f, l: vec3f, col: vec3f, rough: f32) -> vec3f {
  let st = clamp(dot(T, l), -1.0, 1.0); let sr = clamp(dot(T, v), -1.0, 1.0); let s = st + sr; let cl = sqrt(max(0.0, 1.0 - st * st)); let lp = normalize(l - T * st + 1e-5); let vp = normalize(v - T * sr + 1e-5); let cp = clamp(dot(lp, vp), -1.0, 1.0); let ch = sqrt(saturate(0.5 + 0.5 * cp)); let w = rough;
  let R = lobe(s, -0.07, w) * 0.25 * ch * (0.045 + 0.955 * pow(1.0 - saturate(sqrt(0.5 + 0.5 * dot(l, v))), 5.0)); let TT = lobe(s, 0.035, w * 0.6) * pow(saturate(-cp), 3.0) * 1.0 * sqrt(col) ; let TRT = lobe(s, 0.105, w * 1.9) * exp(9.0 * (cp - 1.0) * 0.45) * 0.42 * pow(col, vec3f(1.15)) ;
  return (vec3f(R) + TT * 0.24 + TRT) * cl + col * (0.35 + 0.65 * saturate(cp * 0.5 + 0.5)) * cl / PI * 0.55;
}
@fragment fn fsMain(i: V2F) -> @location(0) vec4f {
  let v = normalize(frame.camPos.xyz - i.wp); let T = normalize(i.t); let px = i.clip.xy; let h = i.k.z; let t = i.k.x; var col = mix(hair.root.rgb, hair.tip.rgb, smoothstep(0.1, 1.0, t)) * (0.62 + 0.76 * h); let grey = step(1.0 - hair.opt.z, fract(h * 91.7)); col = mix(col, vec3f(0.42, 0.40, 0.38), grey * 0.85);
  let ao = readAO(px); let depth = i.k.w; let occ = mix(1.0, 0.26, depth) * mix(0.45, 1.0, smoothstep(0.0, 0.35, t)) * mix(0.55, 1.0, ao.x); let n = normalize(i.n); let fn1 = normalize(cross(T, cross(v, T))); let nn = normalize(n * 0.7 + fn1 * 0.5);
  let L = frame.sunDir.xyz; let sh = sunShadow(i.wp + n * 0.004 + L * 0.006, n, px) * mix(0.35, 1.0, ao.y); let sc = mix(vec3f(sh), pow(vec3f(max(sh, 1e-3)), vec3f(0.65, 0.95, 1.2)), 0.6) * mix(1.0, 0.16, depth) * smoothstep(-0.55, 0.05, dot(n, L)); let round = 1.0 - 0.45 * i.k.y * i.k.y; var c = strand(T, v, L, col, hair.root.a) * frame.sunColor.rgb * sc * 1.15;
  c += col * shIrradiance(nn) * occ * 1.45; let r = reflect(-v, fn1); c += envSpec(normalize(r + n * 0.5), 0.45) * 0.045 * occ * (0.4 + col * 2.0);
  for (var k = 0u; k < u32(frame.misc.w); k++) { let l = lights[k]; let d = l.pos.xyz - i.wp; let dd = length(d); if (dd > l.pos.w) { continue; } let ld = d / dd; var at = lampAtten(l, dd); if (l.dir.w > -0.99) { at *= smoothstep(l.dir.w, l.param.y, dot(-ld, l.dir.xyz)); } if (at * l.color.r < 0.0004) { continue; } at *= lampShadowAt(l, i.wp + n * 0.01, n, px) * smoothstep(-0.6, 0.4, dot(n, ld)); c += strand(T, v, ld, col, hair.root.a) * l.color.rgb * at * occ; }
  return vec4f(c * round, 1.0);
}
