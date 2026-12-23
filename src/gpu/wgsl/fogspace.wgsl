// 안개 칸의 깊이 나눔. 가까울수록 촘촘하다.
const FOG_NEAR = 0.3; const FOG_FAR = 180.0;
fn fogSlice(z: f32) -> f32 { return log(max(z, FOG_NEAR) / FOG_NEAR) / log(FOG_FAR / FOG_NEAR); }
