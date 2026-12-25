// 모든 그리기 단계가 함께 쓰는 프레임 정보. JS 쪽 짝은 renderer.js의 packFrame이다.
struct Frame {
  viewProj: mat4x4f,       // 흔들림(TAA 지터) 포함. 그림자 단계에서는 그 단계의 행렬로 바뀐다
  viewProjClean: mat4x4f,
  prevViewProj: mat4x4f,
  view: mat4x4f,
  invViewProj: mat4x4f,
  cascade: array<mat4x4f, 4>,
  cascadeInfo: array<vec4f, 4>, // x 반지름(m), y 한 칸 크기(m), z 깊이 범위(m). 그림자를 그릴 때는 [0].w가 그 지도의 한 칸 크기다. 등불의 그림자에서는 [0].w가 음수이고 [1..3].w가 등불의 자리다
  camPos: vec4f,           // w 시간(초)
  camFwd: vec4f,           // w tan(세로 시야각 / 2)
  sunDir: vec4f,           // 해를 향하는 방향. w 이전 시간
  sunColor: vec4f,         // w 하늘 밝기 배율
  res: vec4f,              // 그리는 크기와 그 역수
  jitter: vec4f,           // xy 이번, zw 지난 (화면 -1..1 기준)
  misc: vec4f,             // x 프레임 번호, y 가까운 면, z 노출, w 등불 개수
  wind: vec4f,             // xz 방향, w 세기
  fog: vec4f,              // x 바닥 안개 농도, y 높이 감쇠, z 멀리 농도, w 흐린 빛 비율
};
@group(0) @binding(0) var<uniform> frame: Frame;

const PI = 3.14159265359;

fn saturate1(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn sq(x: f32) -> f32 { return x * x; }
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

fn viewDepth(d: f32) -> f32 { return frame.misc.y / max(d, 1e-9); }
fn worldFromDepth(uv: vec2f, d: f32) -> vec3f {
  let p = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0);
  return p.xyz / p.w;
}
/** 화면 좌표마다 다르고 프레임마다 바뀌는 고른 잡음. */
fn ign(p: vec2f) -> f32 {
  let q = p + 5.588238 * (frame.misc.x % 64.0);
  return fract(52.9829189 * fract(dot(q, vec2f(0.06711056, 0.00583715))));
}
/** 카메라에 바짝 붙은 몸은 성기게 비워 사라지게 한다. 48cm에서 비기 시작해 22cm에서 다 빈다. */
fn tooNear(wp: vec3f, px: vec2f) -> bool { let d = distance(wp, frame.camPos.xyz); return d < 0.48 && ign(px) > smoothstep(0.22, 0.48, d); }
