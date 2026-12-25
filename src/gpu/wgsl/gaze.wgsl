// 그림에서 읽은 눈알. 볼록한 각막 아래로 꺾여 보이는 홍채, 핏줄이 비치는 흰자, 눈꺼풀의 그늘과 젖은 반짝임.
//!include lit
@group(1) @binding(0) var<storage, read> bones: array<mat3x4f>;
struct Skin { tone: vec4f, look: vec4f, beard: vec4f, eye: vec4f }; // eye: 홍채의 밝기 배율, 동공 반지름(cm)
@group(1) @binding(1) var<uniform> sk: Skin;
@group(1) @binding(2) var<storage, read> mood: array<f32>;
struct Lids { up: array<vec4f, 2>, low: array<vec4f, 2> }; // 왼 눈, 오른 눈의 위아래 눈꺼풀이 눈동자의 LID cm 오른쪽, 바로 앞, LID cm 왼쪽에서 놓인 높이(cm)와 홍채의 반지름(cm)
@group(1) @binding(3) var<uniform> lids: Lids;
@group(1) @binding(4) var eyeTex: texture_2d<f32>;
//!include skinning
struct E2F { @invariant @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) e: vec3f, @location(2) h: vec3f, @location(3) uv: vec2f, @location(4) cur: vec4f, @location(5) prev: vec4f, @location(6) @interpolate(flat) x: vec3f, @location(7) @interpolate(flat) y: vec3f, @location(8) @interpolate(flat) z: vec3f, @location(9) @interpolate(flat) side: f32 };
// 뼈 번호: x 눈알 y 머리
@vertex fn vs(v: In) -> E2F {
  let nb = arrayLength(&bones) / 2u; let M = bones[v.j.x]; let H = bones[v.j.y]; let k = select(4u, 0u, v.p.x > 0.0); let c = vec3f(mood[k], mood[k + 1u], mood[k + 2u]); var o: E2F; o.wp = vec4f(v.p, 1.0) * M;
  o.clip = frame.viewProj * vec4f(o.wp, 1.0); o.cur = frame.viewProjClean * vec4f(o.wp, 1.0); o.prev = frame.prevViewProj * vec4f(vec4f(v.p, 1.0) * bones[v.j.x + nb], 1.0);
  let s = length(M[0].xyz); o.x = M[0].xyz / s; o.y = M[1].xyz / s; o.z = M[2].xyz / s; o.e = (v.p - c) * 100.0; let d = o.wp - vec3f(H[0].w, H[1].w, H[2].w); o.h = ((H[0].xyz * d.x + H[1].xyz * d.y + H[2].xyz * d.z) / dot(H[0].xyz, H[0].xyz) - c) * 100.0; o.uv = v.uv; o.side = sign(v.p.x); return o;
}
const IRIS = 0.62; const PUPIL = 0.20; const PER = 0.25; // 그림에 그려진 홍채와 동공의 반지름(cm), 1cm에 그림이 나아가는 만큼. 눈에 보이는 홍채의 크기는 사람마다 다르다(lids의 w)
fn fromSrgb(c: vec3f) -> vec3f { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
const LID = 0.9; // tools/face/build.py의 LID와 같다
/** 눈꺼풀 가장자리의 높이. 세 자리를 지나는 포물선으로 잇는다. */
fn lidAt(l: vec4f, x: f32) -> f32 { let t = x / LID; return l.y + (l.z - l.x) * 0.5 * t + ((l.z + l.x) * 0.5 - l.y) * t * t; }
/** 흰자. 그림은 살빛이 짙어 붉은 기를 덜고 밝힌다. */
fn sclera(uv: vec2f) -> vec3f { let c = fromSrgb(textureSample(eyeTex, sampRepeat, uv).rgb); return mix(vec3f(luma(c)), c, 0.55) * 1.2; }
/** 눈알 좌표(cm)의 겉면 방향. 가운데의 각막은 흰자보다 더 볼록하다. */
fn domeN(e: vec3f, iris: f32) -> vec3f { let r = length(e.xy) * IRIS / iris; let ball = normalize(e); let dome = normalize(vec3f(e.xy, sqrt(max(0.04, 0.70 - r * r)))); return normalize(mix(dome, ball, smoothstep(0.56, 0.74, r))); }
fn world(i: E2F, l: vec3f) -> vec3f { return vec3f(dot(i.x, l), dot(i.y, l), dot(i.z, l)); }
fn local(i: E2F, w: vec3f) -> vec3f { return i.x * w.x + i.y * w.y + i.z * w.z; }
fn irisOf(i: E2F) -> f32 { return lids.up[select(1u, 0u, i.side > 0.0)].w; }
@fragment fn fsPre(i: E2F) -> Pre { if (tooNear(i.wp, i.clip.xy)) { discard; } return preOut(world(i, domeN(i.e, irisOf(i))), i.cur, i.prev); }
@fragment fn fsMain(i: E2F) -> @location(0) vec4f {
  let px = i.clip.xy; let v = normalize(frame.camPos.xyz - i.wp); let L = frame.sunDir.xyz; let lv = local(i, v); let ll = local(i, L); let big = irisOf(i); let nl = domeN(i.e, big); let n = world(i, nl); let r0 = length(i.e.xy); let away = smoothstep(0.06, 0.22, length(fwidth(i.e.xy)));
  // 각막에서 꺾인 눈길이 홍채에 닿는 자리
  let rf = refract(-lv, nl, 1.0 / 1.336); let depth = 0.27 * (1.0 - sq(min(r0 / (big + 0.06), 1.0))); let hit = i.e.xy + rf.xy / max(-rf.z, 0.25) * depth; let r = length(hit); let pup = sk.eye.w; let k = saturate((r - pup) / (big - pup));
  let onIris = 1.0 - smoothstep(big + 0.01, big + 0.10, r0); let to = hit / max(r, 1e-4) * select(r * PUPIL / pup, mix(PUPIL, IRIS, k), r > pup); let grad = vec2f(length(dpdx(i.e.xy)), length(dpdy(i.e.xy))) * PER;
  let iris = fromSrgb(textureSampleGrad(eyeTex, sampRepeat, 0.5 + to * vec2f(PER, -PER), vec2f(grad.x, 0.0), vec2f(0.0, grad.y)).rgb) * sk.eye.rgb; let white = sclera(i.uv);
  let ca = dot(normalize(hit + 1e-4), -normalize(ll.xy + 1e-4)); let caust = 0.70 + 1.1 * saturate(ca) * smoothstep(0.1, 0.8, k); var dcol = mix(white * mix(1.0, 0.70, away), iris * caust, onIris);
  // 눈꺼풀과 속눈썹이 드리우는 그늘. 위쪽이 더 어둡다
  let which = select(1u, 0u, i.side > 0.0); let up = lidAt(lids.up[which], i.h.x) - i.h.y; let down = i.h.y - lidAt(lids.low[which], i.h.x); let lidShade = mix(0.30, 1.0, smoothstep(-0.02, 0.36, up)) * mix(0.62, 1.0, smoothstep(-0.02, 0.20, down)) * mix(select(0.92, 0.55, i.h.x * i.side > 0.0), 1.0, smoothstep(1.55, 0.95, abs(i.h.x))); // 코 쪽 끝은 눈알보다 앞에 놓인 밝은 살과 맞닿는다. 거기까지 어두우면 눈알의 둥근 끝이 선으로 드러난다
  let screen = readAO(px); let ao = min(screen.x + 0.35, 1.0) * lidShade; let sh = sunShadow(i.wp + n * 0.001, n, px) * screen.y; let sn = normalize(mix(world(i, normalize(i.e)), normalize(v + vec3f(0.0, 0.2, 0.0)), 0.15));
  var c = dcol * (frame.sunColor.rgb * mix(1.0, sh, mix(1.0, 0.86, 1.0 - onIris)) * saturate(dot(sn, L) * 0.9 + 0.1) / PI * lidShade + shIrradiance(sn) * ao);
  let nv = max(dot(n, v), 1e-3); let a = mix(0.030, 0.045, onIris); let h = normalize(L + v); let F = 0.025 + 0.975 * pow(1.0 - saturate(dot(v, h)), 5.0); c += frame.sunColor.rgb * sh * saturate(dot(n, L)) * F * min(distGGX(saturate(dot(n, h)), a) * visSmith(nv, max(dot(n, L), 1e-3), a), 60.0) * mix(1.0, 2.6, onIris);
  let rr = reflect(-v, n); c += envSpec(rr, mix(0.12, 0.04, onIris)) * envBrdf(vec3f(0.025), 0.06, nv) * mix(0.25, 1.0, ao) * mix(mix(1.0, 1.7, onIris), 0.45, away); // 각막에 비친 하늘과 해는 눈에 생기를 주므로 실제보다 조금 세게 넣는다
  for (var q = 0u; q < u32(frame.misc.w); q++) { let l = lights[q]; let d = l.pos.xyz - i.wp; let dd = length(d); if (dd > l.pos.w) { continue; } let ld = d / dd; var at = lampAtten(l, dd); if (l.dir.w > -0.99) { at *= smoothstep(l.dir.w, l.param.y, dot(-ld, l.dir.xyz)); } if (at * l.color.r < 0.0004) { continue; } at *= lampShadowAt(l, i.wp, n, px); let hh = normalize(ld + v); c += l.color.rgb * at * (dcol * saturate(dot(sn, ld)) / PI * lidShade + saturate(dot(n, ld)) * 0.03 * min(distGGX(saturate(dot(n, hh)), 0.012) * visSmith(nv, max(dot(n, ld), 1e-3), 0.012), 60.0)); }
  return vec4f(c, 1.0);
}
