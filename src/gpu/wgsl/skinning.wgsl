// 뼈를 따라 살과 옷을 옮긴다. bones에는 이번 프레임 다음에 지난 프레임의 행렬이 이어진다.
struct In { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) j: vec4u, @location(3) w: vec4f, @location(4) a: vec4f, @location(5) b: vec4f, @location(6) uv: vec2f };
struct V2F { @invariant @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) rp: vec3f, @location(3) rn: vec3f, @location(4) a: vec4f, @location(5) b: vec4f, @location(6) cur: vec4f, @location(7) prev: vec4f, @location(8) ao: f32, @location(9) @interpolate(flat) mid: u32 };
fn boneMat(j: vec4u, w: vec4f, off: u32) -> mat3x4f { return bones[off + j.x] * w.x + bones[off + j.y] * w.y + bones[off + j.z] * w.z + bones[off + j.w] * w.w; }
/** 뼈가 살을 한쪽으로만 가늘게 해도 법선이 겉면에 곧게 서도록, 행렬의 여인수로 돌린다. */
fn turned(n: vec3f, M: mat3x4f) -> vec3f { return normalize(vec3f(dot(n, cross(M[1].xyz, M[2].xyz)), dot(n, cross(M[2].xyz, M[0].xyz)), dot(n, cross(M[0].xyz, M[1].xyz)))); }
fn skinVertex(v: In) -> V2F { return skinMoved(v, v.p); }
/** old은 지난 장의 쉬는 자리다. 표정처럼 뼈 말고도 살을 옮기는 것이 있을 때 쓴다. */
fn skinMoved(v: In, old: vec3f) -> V2F {
  let nb = arrayLength(&bones) / 2u; let M = boneMat(v.j, v.w, 0u); let P = boneMat(v.j, v.w, nb); var o: V2F; o.wp = vec4f(v.p, 1.0) * M; o.n = turned(v.n.xyz, M); let pp = vec4f(old, 1.0) * P;
  o.clip = frame.viewProj * vec4f(o.wp, 1.0); o.cur = frame.viewProjClean * vec4f(o.wp, 1.0); o.prev = frame.prevViewProj * vec4f(pp, 1.0); o.rp = v.p; o.rn = v.n.xyz; o.a = v.a; o.b = v.b; o.ao = v.n.w; o.mid = u32(v.a.x * 255.0 + 0.5); return o;
}
/** 쉬는 자세 좌표의 방향을 지금 자세로 돌린다. 노멀 두 개가 맞물리는 회전으로 어림한다. */
fn toWorld(d: vec3f, rn: vec3f, n: vec3f) -> vec3f { let c = cross(rn, n); let k = 1.0 + dot(rn, n); if (k < 1e-3) { return -d; } return d + cross(c, d) + cross(c, cross(c, d)) / k; }
