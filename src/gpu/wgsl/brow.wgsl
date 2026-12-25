// 구운 얼굴의 눈썹과 속눈썹. 몇백 올뿐이고 화소보다 가늘어, 솎아 그리면 점이 찍힌다. 올마다 덮은 넓이만큼 살 위에 섞는다.
//!include strand
@group(0) @binding(14) var fogVol: texture_3d<f32>;
@group(0) @binding(15) var skyTex: texture_2d<f32>;
@group(0) @binding(16) var cloudTex: texture_2d<f32>;
//!include skylook
//!include air
@fragment fn fsMain(i: V2F) -> @location(0) vec4f {
  if (tooNear(i.wp, i.clip.xy)) { discard; }
  // 띠의 두 가장자리를 한 화소에 걸쳐 흐린다. 흐려서 잃은 넓이는 gain으로 되돌린다
  let edge = 1.0 - abs(i.k.y); let soft = max(fwidth(i.k.y), 1e-3); let gain = select(2.0 * soft, 1.0 / (1.0 - soft * 0.5), soft < 1.0); let cover = min(1.0, i.cov * saturate(edge / soft) * gain);
  let d = i.wp - frame.camPos.xyz; let dist = length(d); return vec4f(applyAir(shine(i), i.clip.xy * frame.res.zw, dist, d / dist, false), cover);
}
