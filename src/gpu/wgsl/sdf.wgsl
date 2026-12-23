// 거리 함수 도구. 부드럽게 붙이고 깎아 몸의 모양을 만든다.
fn smin(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
fn smax(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25; }
fn sdEll(p: vec3f, r: vec3f) -> f32 { let k0 = length(p / r); let k1 = length(p / (r * r)); return select(k0 * (k0 - 1.0) / k1, -min(r.x, min(r.y, r.z)), k0 < 1e-4); }
fn sdSeg(p: vec3f, a: vec3f, b: vec3f) -> vec2f { let pa = p - a; let ba = b - a; let h = saturate(dot(pa, ba) / dot(ba, ba)); return vec2f(length(pa - ba * h), h); }
/** 굵기가 a에서 b로 변하는 둥근 기둥. */
fn sdCone(p: vec3f, a: vec3f, b: vec3f, ra: f32, rb: f32) -> f32 { let s = sdSeg(p, a, b); return s.x - mix(ra, rb, s.y); }
fn sdBox(p: vec3f, b: vec3f, r: f32) -> f32 { let q = abs(p) - b + r; return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
fn rotX(p: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
fn rotY(p: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
fn rotZ(p: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }
