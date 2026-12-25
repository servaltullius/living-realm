// 앞뒤가 트이고 폭마다 색이 다른 겉옷 자락. 천은 치마 한 장을 그대로 쓰고, 트인 자리와 밑단은 화소마다 잘라 낸다. 트인 틈으로는 안에 받쳐 입은 사슬 자락이 보인다.
//!include lit
//!include noise
//!include sheet
// 길이는 m, t는 허리에서 밑단까지 0..1이다. side: 옆 폭의 색과 무늬 층, front와 back: 가운데 폭의 반너비(허리, 밑단), 트임의 반너비(밑단), 트임이 시작하는 t
// hem: 옆에서 밑단이 올라간 길이, 사슬 자락의 길이, 사슬 자락이 물러난 깊이, 사슬 한 폭의 되풀이(1/m), thread: 금실의 색, frame: 자수가 그림에 놓인 자리(ornament.js의 frameOf, 1cm마다)
struct Cut { side: vec4f, front: vec4f, back: vec4f, hem: vec4f, thread: vec4f, frame: vec4f };
@group(1) @binding(2) var<uniform> cut: Cut;
@group(1) @binding(3) var ornament: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) vi: u32) -> V2F { return sheetVertex(vi, cut.hem.z); }
/** 자락 위의 자리. edge는 잘린 가장자리까지, seam은 폭이 만나는 솔기까지, slit은 트임까지, low는 밑단까지의 거리. mid는 가운데 폭이면 1이다. */
struct Place { edge: f32, seam: f32, slit: f32, low: f32, mid: f32 };
fn place(uv: vec2f) -> Place {
  let len = weave.size.z; let t = uv.y / len; let half = 0.5 * mix(weave.size.x, weave.size.y, t); let back = abs(uv.x); let front = half - back; let s = front / half; var o: Place;
  o.low = len - cut.hem.x * (1.0 - pow(abs(2.0 * s - 1.0), 1.35)) - uv.y; let open = cut.front.z * (t - cut.front.w) / (1.0 - cut.front.w); let vent = cut.back.z * (t - cut.back.w) / (1.0 - cut.back.w); let ahead = front < back; o.slit = select(back - vent, front - open, ahead);
  let side = select(mix(cut.back.x, cut.back.y, t) - back, mix(cut.front.x, cut.front.y, t) - front, ahead); o.seam = abs(side); o.mid = step(0.0, side); o.edge = min(o.low, o.slit); return o;
}
fn gone(i: V2F) -> bool { if (i.sheet > 1.5) { return i.uv.y > cut.hem.y; } return place(i.uv).edge < 0.0; }
@fragment fn fsPre(i: V2F) -> Pre { if (gone(i) || tooNear(i.wp, i.clip.xy)) { discard; } let n = normalize(i.n); let v = frame.camPos.xyz - i.wp; return preOut(select(-n, n, dot(n, v) > 0.0), i.cur, i.prev); }
@fragment fn fsShadow(i: V2F) { if (gone(i)) { discard; } }
@fragment fn fsMain(i: V2F) -> @location(0) vec4f {
  let v = normalize(frame.camPos.xyz - i.wp); var n0 = normalize(i.n); n0 = select(-n0, n0, dot(n0, v) > 0.0); var s = newSurf(); s.pos = i.wp; s.v = v; s.ng = n0; s.px = i.clip.xy; let P = place(i.uv);
  let big = fbm3(vec3f(i.uv * 5.0, 1.0), 4); let mid = fbm3(vec3f(i.uv * 31.0, 2.0), 3); let layer = u32(mix(cut.side.a, weave.color.a, P.mid) + 0.5); let uv = i.uv * weave.look.x; let t = texLayer(uv, layer); let ringUV = i.uv * cut.hem.w; let ring = texLayer(ringUV, 5u);
  let at = vec2f(P.slit, P.low) * 100.0; let sewn = textureSampleLevel(ornament, skySamp, cut.frame.xy + at * cut.frame.zw, clamp(log2(max(length(dpdx(at)), length(dpdy(at))) * f32(textureDimensions(ornament).x) * cut.frame.z), 0.0, 6.0));
  let braid = smoothstep(weave.trim.w + 0.0008, weave.trim.w - 0.0008, P.edge); let line = max(exp(-sq((P.edge - weave.trim.w - 0.0065) / 0.0011)), exp(-sq((P.seam - 0.0055) / 0.0011)) * smoothstep(0.012, 0.018, P.edge)); let cord = smoothstep(0.0032, 0.0018, P.seam); let corner = step(at.x, 13.0) * step(at.y, 17.0) * P.mid; let thread = saturate(max(max(braid, cord), max(line, sewn.r * corner)));
  let crease = fbm3(vec3f(i.uv * vec2f(26.0, 3.2), i.sheet * 3.0), 3) * 0.0042 + vnoise(vec3f(i.uv * vec2f(9.0, 7.0), 5.0)) * 0.004; let twist = 0.5 + 0.5 * sin((P.low + P.slit) * 2400.0); let raised = braid * (0.0008 + 0.0002 * twist) + cord * 0.0010 + line * 0.0006 + sewn.g * corner * 0.0008; let n1 = relief(n0, i.wp, crease + raised);
  let base = mix(cut.side.rgb, weave.color.rgb, P.mid); var alb = t.albedo * base * 2.9 * (0.62 + 0.76 * big); alb *= 1.0 - 0.35 * exp(-P.seam / 0.004); alb = mix(alb, cut.thread.rgb * (0.62 + 0.38 * twist) * (0.75 + 0.5 * mid), thread); let worn = smoothstep(0.010, 0.0, P.edge + (mid - 0.5) * 0.008); alb = mix(alb, alb * 1.4 + 0.004, worn * 0.4);
  var rough = mix(t.rough * weave.look.z, 0.52, thread); let mud = saturate(1.0 - P.low / weave.dirt.y + (mid - 0.5) * 0.9 + (big - 0.5) * 0.8) * weave.dirt.x; alb = mix(alb, vec3f(0.105, 0.078, 0.052) * (0.7 + 0.6 * mid), mud); rough = mix(rough, 0.95, mud);
  let woven = bumpUV(n1, i.wp, uv, t.n, weave.look.y * (1.0 - 0.8 * thread)); let linked = bumpUV(n0, i.wp, ringUV, ring.n, 1.0);
  if (i.sheet > 1.5) { s.albedo = ring.albedo * 1.9; s.metal = smoothstep(0.10, 0.45, ring.height); s.rough = 0.42; s.n = linked; s.ao = ring.ao * 0.75; s.f0 = 0.03; return vec4f(shade(s), 1.0); }
  s.albedo = alb; s.n = woven; s.rough = clamp(rough, 0.2, 1.0); s.f0 = mix(0.035, 0.12, thread); s.sheen = alb * weave.look.w; s.trans = alb * 0.12; s.ao = t.ao; return vec4f(shade(s), 1.0);
}
