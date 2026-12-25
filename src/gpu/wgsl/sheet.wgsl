// 계산한 알갱이(src/sim/cloth.js) 사이를 매끄러운 곡면으로 이은 천의 꼭짓점. 겉감은 cloth.wgsl과 tabard.wgsl이 그린다.
struct Weave { color: vec4f, look: vec4f, trim: vec4f, dim: vec4u, size: vec4f, dirt: vec4f, apron: vec4f }; // color.a 무늬 층, look: 무늬 크기 결 거칠기 보풀, trim: 단의 색과 폭(m), dim: 가로 세로 알갱이, 잘게 나눈 수, 이어짐, size: 위 폭 아래 폭 길이 두께, dirt: 흙 세기, 옷 끝에서 흙이 오르는 길이, 앞치마의 무늬 층, apron: 치마 앞에 두른 앞치마의 색과 반폭(m)
@group(1) @binding(0) var<storage, read> dots: array<vec4f>; // 이번 프레임 다음에 지난 프레임이 이어진다
@group(1) @binding(1) var<uniform> weave: Weave;
struct V2F { @invariant @builtin(position) clip: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) cur: vec4f, @location(4) prev: vec4f, @location(5) edge: vec2f, @location(6) sheet: f32 };
fn dotAt(i0: i32, j: i32, off: u32) -> vec3f { let c = i32(weave.dim.x); let r = i32(weave.dim.y); var i = i0; if (weave.dim.w == 1u) { i = (i + c) % c; } let jj = clamp(j, 0, r - 1); if (i < 0) { return 2.0 * dots[off + u32(jj * c)].xyz - dots[off + u32(jj * c + 1)].xyz; } if (i >= c) { return 2.0 * dots[off + u32(jj * c + c - 1)].xyz - dots[off + u32(jj * c + c - 2)].xyz; } let p = dots[off + u32(jj * c + i)].xyz; if (j < 0) { return 2.0 * p - dots[off + u32(c + i)].xyz; } if (j >= r) { return 2.0 * p - dots[off + u32((r - 2) * c + i)].xyz; } return p; }
fn basis(t: f32) -> vec4f { let u = 1.0 - t; return vec4f(u * u * u, 3.0 * t * t * t - 6.0 * t * t + 4.0, -3.0 * t * t * t + 3.0 * t * t + 3.0 * t + 1.0, t * t * t) / 6.0; }
fn slopeB(t: f32) -> vec4f { let u = 1.0 - t; return vec4f(-u * u, 3.0 * t * t - 4.0 * t, -3.0 * t * t + 2.0 * t + 1.0, t * t) * 0.5; }
struct Patch { p: vec3f, n: vec3f, q: vec3f };
fn evaluate(g: vec2f) -> Patch {
  let c = i32(weave.dim.x); let r = i32(weave.dim.y); let last = select(c - 2, c - 1, weave.dim.w == 1u); let i = clamp(i32(floor(g.x)), 0, last); let j = clamp(i32(floor(g.y)), 0, r - 2); let f = g - vec2f(f32(i), f32(j)); let bx = basis(f.x); let by = basis(f.y); let dx = slopeB(f.x); let dy = slopeB(f.y); let half = weave.dim.x * weave.dim.y; var o: Patch; var tx = vec3f(0.0); var ty = vec3f(0.0);
  for (var b = 0; b < 4; b++) { for (var a = 0; a < 4; a++) { let P = dotAt(i + a - 1, j + b - 1, 0u); o.p += P * bx[a] * by[b]; tx += P * dx[a] * by[b]; ty += P * bx[a] * dy[b]; o.q += dotAt(i + a - 1, j + b - 1, half) * bx[a] * by[b]; } }
  o.n = normalize(cross(tx, ty) + vec3f(1e-7)); return o;
}
/** vi번째 꼭짓점. 겉(0)과 안(1) 두 겹이고, 그 뒤(2)는 천의 안쪽으로 deep(m)만큼 물러난 받침 천이다. */
fn sheetVertex(vi: u32, deep: f32) -> V2F {
  let S = weave.dim.z; let wrap = weave.dim.w == 1u; let W = select((weave.dim.x - 1u) * S + 1u, weave.dim.x * S + 1u, wrap); let H = (weave.dim.y - 1u) * S + 1u; let one = W * H; let sheet = vi / one; let q = vi % one; let gx = q % W; let gy = q / W; let g = vec2f(f32(gx), f32(gy)) / f32(S); let P = evaluate(g);
  let u = f32(gx) / f32(W - 1u); let t = f32(gy) / f32(H - 1u); let wide = mix(weave.size.x, weave.size.y, t); var o: V2F; o.uv = vec2f((u - 0.5) * wide, t * weave.size.z); let sideE = select(min(u, 1.0 - u) * wide, 1.0, wrap); let hem = (1.0 - t) * weave.size.z; o.edge = vec2f(min(sideE, hem), hem);
  let s = select(1.0, -1.0, sheet >= 1u); var thick = weave.size.w * (1.0 + 0.9 * smoothstep(0.022, 0.012, o.edge.x)) * smoothstep(-0.001, 0.006, o.edge.x); if (sheet == 2u) { thick = deep; } let off = P.n * s * thick; o.wp = P.p + off; o.n = P.n * s; o.sheet = select(s, 2.0, sheet == 2u); o.clip = frame.viewProj * vec4f(o.wp, 1.0); o.cur = frame.viewProjClean * vec4f(o.wp, 1.0); o.prev = frame.prevViewProj * vec4f(P.q + off, 1.0); return o;
}
/** 높이 h의 요철만큼 노멀을 기울인다. */
fn relief(n: vec3f, p: vec3f, h: f32) -> vec3f { let dx = dpdx(p); let dy = dpdy(p); let r1 = cross(dy, n); let r2 = cross(n, dx); let det = dot(dx, r1); let g = (r1 * dpdx(h) + r2 * dpdy(h)) * sign(det); return normalize(n * max(abs(det), 1e-12) - g); }
