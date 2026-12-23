// 카메라에서 dist(m)까지의 공기. fogVol은 가까운 곳의 빛줄기, 그 너머는 식으로 잇는다.
//!include fogspace
fn applyAir(c: vec3f, uv: vec2f, dist: f32, rd: vec3f, isSky: bool) -> vec3f {
  let z = dist * dot(rd, frame.camFwd.xyz); let v = textureSampleLevel(fogVol, skySamp, vec3f(uv, saturate(fogSlice(z))), 0.0); var o = c;
  if (dist > FOG_FAR && !isSky) {
    let far = dist - FOG_FAR; let h0 = frame.camPos.y + rd.y * FOG_FAR; let k = frame.fog.y * 0.35; let dy = rd.y * far; let layer = exp(-max(h0, 0.0) * k) * select((1.0 - exp(-dy * k)) / (dy * k), 1.0, abs(dy * k) < 1e-3);
    let od = far * (frame.fog.z * layer + 0.000045); let hz = skyBase(normalize(vec3f(rd.x, max(rd.y, 0.0) * 0.5 + 0.035, rd.z))) * 0.92; let T = exp(-od * vec3f(0.92, 1.0, 1.16)); o = o * T + hz * (1.0 - T);
  }
  return o * v.a + v.rgb;
}
