//!include atmosphere
@group(0) @binding(0) var outTex: texture_storage_2d<rgba16float, write>;
@group(0) @binding(1) var transTex: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / vec2f(textureDimensions(outTex));
  let mu = uv.x * 2.0 - 1.0; let r = GROUND_R + 0.01 + uv.y * (TOP_R - GROUND_R - 0.02);
  let sun = vec3f(sqrt(max(0.0, 1.0 - mu * mu)), mu, 0.0); let ro = vec3f(0.0, r, 0.0);
  var L = vec3f(0.0); var F = vec3f(0.0); let N = 8;
  for (var a = 0; a < N; a++) { for (var b = 0; b < N; b++) {
    let th = 2.0 * ATM_PI * (f32(a) + 0.5) / f32(N); let cz = 1.0 - 2.0 * (f32(b) + 0.5) / f32(N); let sz = sqrt(1.0 - cz * cz);
    let rd = vec3f(cos(th) * sz, cz, sin(th) * sz);
    let g = raySphere(ro, rd, GROUND_R); var t = raySphere(ro, rd, TOP_R).y; let hit = g.x > 0.0; if (hit) { t = g.x; }
    var T = vec3f(1.0); let M = 20;
    for (var i = 0; i < M; i++) {
      let dt = t / f32(M); let p = ro + rd * dt * (f32(i) + 0.5); let h = length(p); let md = medium(h - GROUND_R);
      let sm = dot(p / h, sun); let sh = select(1.0, 0.0, raySphere(p, sun, GROUND_R).x > 0.0);
      let st = textureSampleLevel(transTex, samp, transUV(h, sm), 0.0).rgb * sh;
      let sca = md.scaR + vec3f(md.scaM); let ts = exp(-md.ext * dt);
      let int = (sca * st / (4.0 * ATM_PI) - sca * st / (4.0 * ATM_PI) * ts) / md.ext;
      L += T * int; F += T * (sca - sca * ts) / md.ext / (4.0 * ATM_PI) ; T *= ts;
    }
    if (hit) { let p = ro + rd * t; let nn = normalize(p); let sm = dot(nn, sun);
      L += T * textureSampleLevel(transTex, samp, transUV(GROUND_R + 0.001, sm), 0.0).rgb * max(sm, 0.0) * 0.25 / ATM_PI; }
  } }
  let w = 4.0 * ATM_PI / f32(N * N); let l2 = L * w / (4.0 * ATM_PI) ; let fms = F * w;
  textureStore(outTex, id.xy, vec4f(l2 / (1.0 - min(fms, vec3f(0.95))), 1.0));
}
