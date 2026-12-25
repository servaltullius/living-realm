// 머리칼과 수염. 화소보다 가는 올은 그만큼 솎아 그린다. 수만 올이 겹쳐도 앞뒤가 맞는다.
//!include strand
fn keep(i: V2F) -> bool { return i.cov >= 0.995 || i.cov > fract(ign(i.clip.xy + f32(i.id % 97u) * 3.1)); }
@fragment fn fsPre(i: V2F) -> Pre { if (!keep(i) || tooNear(i.wp, i.clip.xy)) { discard; } var o = preOut(normalize(i.n), i.cur, i.prev); o.normal.w = 0.0; return o; }
@fragment fn fsShadow(i: V2F) {}
@fragment fn fsMain(i: V2F) -> @location(0) vec4f { return vec4f(shine(i), 1.0); }
