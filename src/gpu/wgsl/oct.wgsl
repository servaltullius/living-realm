// 방향과 정사각형 좌표를 잇는 팔면체 펼침.
fn octEncode(n0: vec3f) -> vec2f {
  var n = n0 / (abs(n0.x) + abs(n0.y) + abs(n0.z));
  if (n.y < 0.0) { let s = select(vec2f(-1.0), vec2f(1.0), n.xz >= vec2f(0.0)); let t = (1.0 - abs(n.zx)) * s; return t * 0.5 + 0.5; }
  return n.xz * 0.5 + 0.5;
}
fn octDecode(uv: vec2f) -> vec3f {
  let f = uv * 2.0 - 1.0; var n = vec3f(f.x, 1.0 - abs(f.x) - abs(f.y), f.y);
  let t = max(-n.y, 0.0);
  n.x += select(t, -t, n.x >= 0.0); n.z += select(t, -t, n.z >= 0.0);
  return normalize(n);
}
/** 위쪽 반구만 정사각형에 고르게 편다. */
fn hemiEncode(d: vec3f) -> vec2f {
  let p = d.xz / (abs(d.x) + abs(d.y) + abs(d.z));
  return vec2f(p.x + p.y, p.x - p.y) * 0.5 + 0.5;
}
fn hemiDecode(uv: vec2f) -> vec3f {
  let e = uv * 2.0 - 1.0; let p = vec2f(e.x + e.y, e.x - e.y) * 0.5;
  return normalize(vec3f(p.x, 1.0 - abs(p.x) - abs(p.y), p.y));
}
