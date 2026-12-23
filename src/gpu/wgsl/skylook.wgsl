// 하늘을 바라본 색. skyTex, cloudTex, skySamp가 묶여 있어야 한다.
fn skyBase(d: vec3f) -> vec3f {
  let el = asin(clamp(d.y, -1.0, 1.0)); let v = sign(el) * sqrt(abs(el) / (1.5707963));
  return textureSampleLevel(skyTex, skySamp, vec2f(fract(atan2(d.z, d.x) / 6.2831853), v * 0.5 + 0.5), 0.0).rgb;
}
fn skyFull(d: vec3f) -> vec4f {
  let s = skyBase(d); if (d.y < 0.012) { return vec4f(s, 1.0); }
  let c = textureSampleLevel(cloudTex, skySamp, hemiEncode(d), 0.0); return vec4f(s * c.a + c.rgb, c.a);
}
