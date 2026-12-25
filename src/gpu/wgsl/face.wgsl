// 그림에서 살결을 읽고 표정에 따라 움직이는 얼굴과 이. 자료는 tools/face/build.py가 굽고 human/likeness.js가 읽는다.
//!include lit
//!include noise
@group(1) @binding(0) var<storage, read> bones: array<mat3x4f>;
struct Skin { rough: vec4f }; // x 거칠기의 배율 yzw 머리칼 뿌리의 색
@group(1) @binding(1) var<uniform> sk: Skin;
@group(1) @binding(2) var<storage, read> mood: array<f32>;
@group(1) @binding(3) var<storage, read> morph: array<u32>;
@group(1) @binding(4) var colorTex: texture_2d<f32>;  // 살색(sRGB). a가 작을수록 머리칼 뿌리가 빽빽한 두피다
@group(1) @binding(5) var detailTex: texture_2d<f32>; // xy 결의 방향, z 거칠기, w 겉에서 되비치는 정도
//!include skinning
//!include mood
//!include flesh
/** 꼭짓점의 표식 b: x 살의 두께(1이 24mm) y 눈구석의 붉은 살 z 쌍꺼풀 골의 짙기 w 두 눈을 감았을 때 하늘이 보이는 정도. 눈을 감으면 접혀 있던 살이 펴지므로 골의 색과 그늘을 걷는다 */
@vertex fn vs(@builtin(vertex_index) vi: u32, v: In) -> V2F {
  let now = shift(vi, v.p, 0u); let was = shift(vi, v.p, 1u); var m = v; let shut = smoothstep(0.4, 1.0, mood[8u + u32(mood[3]) + select(1u, 0u, v.p.x > 0.0)]);
  m.p += now.p; m.n = vec4f(normalize(v.n.xyz + now.n), mix(v.n.w, v.b.w, shut)); var o = skinMoved(m, v.p + was.p); o.rp = v.p; o.a = vec4f(v.uv, 0.0, 0.0); o.b.z = v.b.z * (1.0 - shut); return o;
}
@fragment fn fsPre(i: V2F) -> Pre { if (tooNear(i.wp, i.clip.xy)) { discard; } return preOut(normalize(i.n), i.cur, i.prev); }
fn fromSrgb(c: vec3f) -> vec3f { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
@fragment fn fsMain(i: V2F) -> Out {
  let n0 = normalize(i.n); let v = normalize(frame.camPos.xyz - i.wp); let rp = i.rp; let rn = normalize(i.rn); let px = i.clip.xy; let uv = i.a.xy; let nook = i.b.y;
  let d = textureSample(detailTex, sampRepeat, uv); let c = textureSample(colorTex, sampRepeat, uv); var alb = mix(mix(sk.rough.yzw * 0.7, fromSrgb(c.rgb), c.a), vec3f(0.46, 0.17, 0.14), nook) * (1.0 - i.b.z * vec3f(0.72, 0.80, 0.83)); // 쌍꺼풀 골의 갈색
  // 그림의 한 점보다 가까이 다가가면 모공의 잔결을 더한다
  let fw = length(fwidth(rp)); let det = saturate(1.3 - fw * 1000.0) * (1.0 - nook); var n = bumpUV(n0, i.wp, uv, (d.xy * 2.0 - 1.0) * (1.0 - nook), 1.4); var pore = 0.5;
  if (det > 0.0) { let e = 0.00022; pore = poreH(rp); let g = vec3f(poreH(rp + vec3f(e, 0.0, 0.0)), poreH(rp + vec3f(0.0, e, 0.0)), poreH(rp + vec3f(0.0, 0.0, e))) - pore; n = normalize(n + toWorld(-(g - rn * dot(g, rn)) * 0.45 * det, rn, n0)); alb *= 1.0 - (1.0 - pore) * det * vec3f(0.05, 0.08, 0.09); }
  let screen = readAO(px); let rough = clamp(mix(d.z, 0.30, nook) * sk.rough.x + 0.06 * (1.0 - det), 0.2, 0.95);
  var o = flesh(Flesh(i.wp, n0, n, v, alb, rough, 0.068 * d.w, min(i.ao, screen.x), screen.y, i.b.x * 24.0, mix(0.85, 1.0, pore), 1.0, 0.45, px)); o.sss.a = mix(0.1, 1.0, smoothstep(0.02, 0.10, luma(alb))) * (1.0 - 0.85 * i.b.z); return o; // 접힌 골과 겉에 칠한 검은 선에는 살 밑의 빛이 덜 배어 나온다. 그대로 받으면 속눈썹 뿌리가 붉은 금이 된다
}
