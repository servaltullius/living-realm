// 털 한 올의 자리와 빛. 머리칼(hair.wgsl)과 구운 얼굴의 눈썹, 속눈썹(brow.wgsl)이 함께 쓴다. 한 올 한 올이 카메라를 보는 가는 띠다.
//!include lit
//!include noise
struct Hair { root: vec4f, tip: vec4f, opt: vec4f, sway: vec4f, prevSway: vec4f, baked: vec4f }; // baked는 구운 머리칼(human/likeness.js)의 것이다. x: 1이면 땋은 머리다. 올마다 따로 흔들리지 않고, info의 w가 흔들리는 정도다. y: 1이면 점의 w의 정수 부분이 그 점이 묻힌 정도(0..GROOVE)다. z: 뿌리에서 이만큼(m) 오면 끝 색이 된다. 0이면 올의 길이에 맞춘다. w: 이 높이(m) 위의 머리칼은 땋은 머리에 묶여 흔들리지 않는다. 0이면 묶이지 않았다
// sway.w는 살을 따라가는 올인가. root/tip 색(a 거칠기, 어깨 아래로 내려온 머리가 따르는 뼈), opt: x 한 올의 점 수 y 가장 가는 폭(화소) z 흰 머리 비율 w 폭 배율
const GROOVE = 15.0;
@group(1) @binding(0) var<storage, read> bones: array<mat3x4f>;
@group(1) @binding(1) var<uniform> hair: Hair;
@group(1) @binding(2) var<storage, read> pts: array<vec4f>;     // xyz 쉬는 자리(m), w 굵기 비율
@group(1) @binding(3) var<storage, read> info: array<vec4f>;    // x 뼈, y 폭(m), z 색 흔들림, w 속에 묻힌 정도
@group(1) @binding(4) var<storage, read> nape: array<f32>;      // 등에 걸친 망토의 겉(human/nape.js). 0 칸 수 1 줄 수 2 칸 크기 3 첫 칸의 x 4 첫 줄의 y, 8부터 지금 장과 지난 장의 표
@group(1) @binding(5) var<storage, read> follow: array<vec4f>;  // 표정에 따라 움직인 살을 따라가는 만큼(human/likeness.js). 올마다 넷: 지금 옮김, 지금 돌림, 지난 장의 옮김과 돌림
struct V2F { @invariant @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) t: vec3f, @location(2) n: vec3f, @location(3) cur: vec4f, @location(4) prev: vec4f, @location(5) k: vec4f, @location(6) @interpolate(flat) cov: f32, @location(7) @interpolate(flat) id: u32 };
/** 뿌리 root를 축으로 돌리고 옮긴다. sway.w가 0이면 따라갈 살이 없다. */
fn ride(p: vec3f, root: vec3f, s: u32, old: u32) -> vec3f { if (hair.sway.w == 0.0) { return p; } let to = follow[s * 4u + old * 2u].xyz; let q = follow[s * 4u + old * 2u + 1u]; let d = p - root; return p + to + 2.0 * cross(q.xyz, cross(q.xyz, d) + q.w * d); }
fn capeAt(q: vec2f, old: u32) -> f32 {
  let n = vec2f(nape[0], nape[1]); let g = clamp((q - vec2f(nape[3], nape[4])) / nape[2], vec2f(0.0), n - 1.001); let i = vec2u(g); let f = fract(g); let w = u32(n.x); let k = 8u + old * w * u32(n.y) + i.y * w + i.x;
  return mix(mix(nape[k], nape[k + 1u], f.x), mix(nape[k + w], nape[k + w + 1u], f.x), f.y);
}
/** 망토 속에 든 머리칼을 등 뒤로 밀어 망토 위에 얹는다. 속에 묻힌 올일수록 망토에 가깝다. C는 가슴 뼈, back은 등 쪽 머리칼인 정도다. */
fn over(p: vec3f, C: mat3x4f, back: f32, deep: f32, old: u32) -> vec3f {
  let d = p - vec3f(C[0].w, C[1].w, C[2].w); let z = vec3f(C[0].z, C[1].z, C[2].z); let q = vec3f(dot(vec3f(C[0].x, C[1].x, C[2].x), d), dot(vec3f(C[0].y, C[1].y, C[2].y), d), dot(z, d)) / dot(z, z);
  return p - z * max(0.0, q.z - capeAt(q.xy, old) + 0.005 + 0.022 * (1.0 - deep)) * back * smoothstep(1.62, 1.54, q.y);
}
/** 흔들림. 가슴 앞으로 내려온 머리는 뒤로 날려도 가슴에 막힌다. front는 앞에 놓인 정도다. */
fn blown(s: vec3f, C: mat3x4f, front: f32) -> vec3f { let z = normalize(vec3f(C[0].z, C[1].z, C[2].z)); return s - z * min(0.0, dot(s, z)) * front; }
@vertex fn vs(@builtin(vertex_index) vi: u32) -> V2F {
  let P = u32(hair.opt.x); let per = (P - 1u) * 6u; let s = vi / per; let q = vi % per; let seg = q / 6u; let c = q % 6u; let a = seg + select(0u, 1u, c == 1u || c == 2u || c == 4u); let side = select(-1.0, 1.0, c == 2u || c == 4u || c == 5u); let I = info[s]; let b = u32(I.x); let nb = arrayLength(&bones) / 2u; let base = s * P;
  let at = pts[base + a]; let root = pts[base].xyz; let p = vec4f(ride(at.xyz, root, s, 0u), at.w); let was = ride(at.xyz, root, s, 1u); let pa = ride(pts[base + select(a - 1u, 0u, a == 0u)].xyz, root, s, 0u); let pb = ride(pts[base + min(a + 1u, P - 1u)].xyz, root, s, 0u); let t = f32(a) / f32(P - 1u); let woven = hair.baked.x > 0.0; let dots = hair.baked.y > 0.0; let flex = select(t * t, 1.0, I.z >= 1.0) * select((0.4 + 0.6 * fract(I.z * 7.7)) * min(1.0, distance(pts[base + P - 1u].xyz, root) / 0.30), I.w, woven) * select(1.0, 1.0 - smoothstep(hair.baked.w - 0.12, hair.baked.w, at.y), hair.baked.w > 0.0); let deep = select(I.w, floor(at.w) / GROOVE, dots); // 짧은 올은 그만큼 덜 흔들린다. 같은 거리를 옮기면 고무줄처럼 늘어난다
  let low = smoothstep(1.575, 1.43, p.y); let cb = u32(hair.tip.a); let M = bones[b] * (1.0 - low) + bones[cb] * low; let Mp = bones[b + nb] * (1.0 - low) + bones[cb + nb] * low; var o: V2F; let front = smoothstep(0.0, 0.04, p.z) * smoothstep(1.60, 1.50, p.y); let S = blown(hair.sway.xyz, bones[cb], front); let wasS = blown(hair.prevSway.xyz, bones[cb + nb], front); var wp = vec4f(p.xyz, 1.0) * M + S * flex; var pp = vec4f(was, 1.0) * Mp + wasS * flex; var T = normalize(vec4f(pb - pa, 0.0) * M);
  let back = smoothstep(0.012, -0.03, p.z); if (p.y < 1.64 && back > 0.0) { let C = bones[cb]; let free = wp; wp = over(free, C, back, deep, 0u); pp = over(pp, bones[cb + nb], back, deep, 1u); T = normalize(over(vec4f(pb, 1.0) * M + S * flex, C, back, deep, 0u) - over(vec4f(pa, 1.0) * M + S * flex, C, back, deep, 0u)); }
  // 띠는 보는 쪽을 향한다. 그림자 지도에서는 카메라가 아니라 빛을 향해야 한다. 그러지 않으면 빛에서 본 띠가 모로 서서 그늘이 점점이 끊긴다
  let texel = frame.cascadeInfo[0].w; let v = frame.camPos.xyz - wp; let dist = length(v); let lamp = vec3f(frame.cascadeInfo[1].w, frame.cascadeInfo[2].w, frame.cascadeInfo[3].w); let ax = normalize(cross(T, select(select(v, lamp - wp, texel < 0.0), frame.sunDir.xyz, texel > 0.0)));
  let pxw = select(2.0 * dist * frame.camFwd.w * frame.res.w, texel, texel > 0.0); // 그림자 지도에서는 한 칸이 화소다
   let w = I.y * select(p.w, fract(p.w), dots) * hair.opt.w; let ww = max(w, pxw * hair.opt.y); let off = ax * side * ww * 0.5; wp += off; o.wp = wp; o.t = T; o.cov = w / ww; o.clip = frame.viewProj * vec4f(wp, 1.0); o.cur = frame.viewProjClean * vec4f(wp, 1.0); o.prev = frame.prevViewProj * vec4f(pp + off, 1.0);
  if (texel > 0.0 && fract(I.z * 13.7) > 0.8 * I.y * hair.opt.w / texel) { o.clip = vec4f(0.0, 0.0, 0.0, 1.0); } // 한 칸보다 가는 올은 그만큼 솎아 남은 올만 한 칸 너비로 그늘을 드리운다. 화소로 솎으면 살에 점무늬가 찍힌다
  let hc = vec4f(0.0, 1.70, -0.005, 1.0) * M; o.n = normalize(wp - hc); let along = select(t, min(1.0, f32(a) * distance(pts[base + 1u].xyz, root) / hair.baked.z), hair.baked.z > 0.0); // 긴 올에서 길이의 비율로 재면 정수리가 온통 뿌리 색이 되고, 가르마의 짧은 올은 거기만 밝아진다
  o.k = vec4f(select(along, 0.35 + 0.65 * t, woven), side, I.z, deep); o.id = s; return o;
}
fn lobe(sinT: f32, shift: f32, w: f32) -> f32 { let x = sinT - shift; return exp(-x * x / (2.0 * w * w)) / (w * 2.5066); }
fn strand(T: vec3f, v: vec3f, l: vec3f, col: vec3f, rough: f32) -> vec3f {
  let st = clamp(dot(T, l), -1.0, 1.0); let sr = clamp(dot(T, v), -1.0, 1.0); let s = st + sr; let cl = sqrt(max(0.0, 1.0 - st * st)); let lp = normalize(l - T * st + 1e-5); let vp = normalize(v - T * sr + 1e-5); let cp = clamp(dot(lp, vp), -1.0, 1.0); let ch = sqrt(saturate(0.5 + 0.5 * cp)); let w = rough;
  let R = lobe(s, -0.07, w) * 0.25 * ch * (0.045 + 0.955 * pow(1.0 - saturate(sqrt(0.5 + 0.5 * dot(l, v))), 5.0)); let TT = lobe(s, 0.035, w * 0.6) * pow(saturate(-cp), 3.0) * 1.0 * sqrt(col) ; let TRT = lobe(s, 0.105, w * 1.9) * exp(9.0 * (cp - 1.0) * 0.45) * 0.42 * pow(col, vec3f(1.15)) ;
  return (vec3f(R) + TT * 0.24 + TRT) * cl + col * (0.35 + 0.65 * saturate(cp * 0.5 + 0.5)) * cl / PI * (0.55 + 0.55 * col.g * col.g); // 밝은 털은 빛을 삼키지 않고 여러 올을 거쳐 되돌려 보낸다
}
/** 땋은 머리에 끼운 은실(human/likeness.js의 trims). 띠를 가는 원기둥으로 보고 비친 하늘과 해를 그린다. */
fn silver(i: V2F) -> vec3f {
  let v = normalize(frame.camPos.xyz - i.wp); let T = normalize(i.t); let L = frame.sunDir.xyz; let px = i.clip.xy; let n = normalize(normalize(cross(T, v)) * i.k.y + normalize(v - T * dot(T, v)) * sqrt(max(0.04, 1.0 - i.k.y * i.k.y)));
  let f0 = vec3f(0.66, 0.64, 0.60); let ao = mix(0.4, 1.0, readAO(px).x) * mix(0.45, 1.0, sqrt(max(0.0, 1.0 - i.k.y * i.k.y))); let nv = max(dot(n, v), 1e-3); let nl = saturate(dot(n, L)); var c = (envSpec(reflect(-v, n), 0.35) + shIrradiance(n) * 0.10) * f0 * ao;
  if (nl > 0.0) { let h = normalize(L + v); c += frame.sunColor.rgb * sunShadowSoft(i.wp + n * 0.003 + L * 0.004, n, px, 3.0) * nl * (f0 * distGGX(saturate(dot(n, h)), 0.12) * visSmith(nv, nl, 0.12) + f0 * 0.05); }
  for (var k = 0u; k < u32(frame.misc.w); k++) { let l = lights[k]; let d = l.pos.xyz - i.wp; let dd = length(d); if (dd > l.pos.w) { continue; } let ld = d / dd; var at = lampAtten(l, dd); if (l.dir.w > -0.99) { at *= smoothstep(l.dir.w, l.param.y, dot(-ld, l.dir.xyz)); } let nd = saturate(dot(n, ld)); if (at * nd * l.color.r < 0.0004) { continue; } at *= lampShadowAt(l, i.wp + n * 0.01, n, px); c += l.color.rgb * at * nd * f0 * distGGX(saturate(dot(n, normalize(ld + v))), 0.12) * visSmith(nv, nd, 0.12); }
  return c;
}
/** 한 올이 받는 빛 */
fn shine(i: V2F) -> vec3f {
  if (i.k.z >= 1.0) { return silver(i); }
  let v = normalize(frame.camPos.xyz - i.wp); let T = normalize(i.t); let px = i.clip.xy; let h = i.k.z; let t = i.k.x; var col = mix(hair.root.rgb, hair.tip.rgb, smoothstep(0.1, 1.0, t)) * (0.62 + 0.76 * h); let grey = step(1.0 - hair.opt.z, fract(h * 91.7)); col = mix(col, vec3f(0.42, 0.40, 0.38), grey * 0.85);
  let ao = readAO(px); let depth = i.k.w; let through = 1.0 - select(0.75, 0.35, hair.baked.x > 0.0) * col.g; /* 밝은 털은 빛을 삼키지 않고 옆 올로 넘긴다. 묻힌 올도 그만큼 덜 어둡다. 땋은 머리는 빽빽하게 조여 있어 골까지 빛이 덜 든다. 풀어 둔 머리와 같게 두면 그늘에서 땋은 마디가 묻힌다 */ let occ = pow(mix(1.0, 0.26, depth) * mix(select(0.45, 0.85, hair.baked.y > 0.0), 1.0, smoothstep(0.0, 0.35, t)) * mix(0.55, 1.0, ao.x), through); let n = normalize(i.n); let fn1 = normalize(cross(T, cross(v, T))); let nn = normalize(n * 0.7 + fn1 * 0.5);
  let L = frame.sunDir.xyz; let sh = sunShadowSoft(i.wp + n * 0.004 + L * 0.006, n, px, 3.0) * mix(0.35, 1.0, ao.y); let sc = mix(vec3f(sh), pow(vec3f(max(sh, 1e-3)), vec3f(0.65, 0.95, 1.2)), 0.6) * pow(mix(1.0, 0.16, depth), through) * smoothstep(-0.55, 0.05, dot(n, L)); let round = 1.0 - 0.45 * i.k.y * i.k.y; var c = strand(T, v, L, col, hair.root.a) * frame.sunColor.rgb * sc * 1.15;
  c += col * shIrradiance(nn) * occ * (1.45 - 0.6 * col.g); /* 밝은 털까지 1.45배 하면 받은 빛을 거의 다 내보내 그늘에서도 하얗게 뜬다 */ let r = reflect(-v, fn1); c += envSpec(normalize(r + n * 0.5), 0.45) * 0.045 * occ * (0.4 + col * 2.0);
  for (var k = 0u; k < u32(frame.misc.w); k++) { let l = lights[k]; let d = l.pos.xyz - i.wp; let dd = length(d); if (dd > l.pos.w) { continue; } let ld = d / dd; var at = lampAtten(l, dd); if (l.dir.w > -0.99) { at *= smoothstep(l.dir.w, l.param.y, dot(-ld, l.dir.xyz)); } if (at * l.color.r < 0.0004) { continue; } at *= lampShadowAt(l, i.wp + n * 0.01, n, px) * smoothstep(-0.6, 0.4, dot(n, ld)); c += strand(T, v, ld, col, hair.root.a) * l.color.rgb * at * occ; }
  return c * round;
}
