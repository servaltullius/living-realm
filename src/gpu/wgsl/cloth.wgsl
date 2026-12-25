// 망토와 치마. 계산한 알갱이(src/sim/cloth.js) 사이를 매끄러운 곡면으로 잇고 두께와 단을 준다.
//!include lit
//!include noise
//!include sheet
@vertex fn vs(@builtin(vertex_index) vi: u32) -> V2F { return sheetVertex(vi, 0.0); }
@fragment fn fsPre(i: V2F, @builtin(front_facing) ff: bool) -> Pre { if (tooNear(i.wp, i.clip.xy)) { discard; } let n = normalize(i.n); let v = frame.camPos.xyz - i.wp; return preOut(select(-n, n, dot(n, v) > 0.0), i.cur, i.prev); }
@fragment fn fsMain(i: V2F) -> @location(0) vec4f {
  let v = normalize(frame.camPos.xyz - i.wp); var n0 = normalize(i.n); n0 = select(-n0, n0, dot(n0, v) > 0.0); var s = newSurf(); s.pos = i.wp; s.v = v; s.ng = n0; s.px = i.clip.xy; let layer = u32(weave.color.a + 0.5); let uv = i.uv * weave.look.x; let t = texLayer(uv, layer);
  let q = vec3f(i.uv * vec2f(26.0, 3.2), i.sheet * 3.0); let crease = fbm3(q, 3) * 0.0042 + vnoise(vec3f(i.uv * vec2f(9.0, 7.0), 5.0)) * 0.004; let band = smoothstep(weave.trim.w + 0.0015, weave.trim.w - 0.0015, i.edge.x); let stitch = exp(-sq((i.edge.x - weave.trim.w) / 0.0013)); var n1 = relief(n0, i.wp, crease - stitch * 0.0012 + band * 0.0008);
  let big = fbm3(vec3f(i.uv * 5.0, 1.0), 4); let mid = fbm3(vec3f(i.uv * 31.0, 2.0), 3); var alb = t.albedo * weave.color.rgb * 2.9 * (0.70 + 0.6 * big); alb = mix(alb, t.albedo * weave.trim.rgb * 2.9 * (0.8 + 0.4 * mid), band); alb *= 1.0 - 0.45 * stitch; if (weave.apron.w > 0.0) { let span = mix(weave.size.x, weave.size.y, i.uv.y / weave.size.z); let side = weave.apron.w * (0.86 + 0.30 * i.uv.y / weave.size.z) - (0.5 * span - abs(i.uv.x)) + 0.006 * (mid - 0.5); let low = i.edge.y - 0.075; let e = min(side, low); let on = smoothstep(0.0, 0.0022, e); let A = texLayer(i.uv * 11.0, u32(weave.dirt.z + 0.5)); let hem = exp(-sq((e - 0.014) / 0.0016)); n1 = relief(n1, i.wp, on * 0.0022 - hem * 0.0010); alb = mix(alb * (1.0 - 0.45 * exp(-max(-e, 0.0) / 0.005)), A.albedo * weave.apron.rgb * 2.9 * (0.72 + 0.5 * big) * (1.0 - 0.35 * hem), on); }
  let worn = smoothstep(0.012, 0.0, i.edge.x + (mid - 0.5) * 0.008); alb = mix(alb, alb * 1.5 + 0.006, worn * 0.5); var rough = t.rough * weave.look.z;
  let mud = saturate(1.0 - i.edge.y / weave.dirt.y + (mid - 0.5) * 0.9 + (big - 0.5) * 0.8) * weave.dirt.x; alb = mix(alb, vec3f(0.105, 0.078, 0.052) * (0.7 + 0.6 * mid), mud); rough = mix(rough, 0.95, mud);
  s.albedo = alb; s.n = bumpUV(n1, i.wp, uv, t.n, weave.look.y); s.rough = clamp(rough, 0.2, 1.0); s.f0 = 0.035; s.sheen = alb * weave.look.w; s.trans = alb * 0.16; s.ao = t.ao; return vec4f(shade(s), 1.0);
}
