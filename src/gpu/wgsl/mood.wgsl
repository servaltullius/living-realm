// 표정이 살의 점을 얼마나 옮기는가. human/likeness.js의 shift가 같은 셈을 한다.
// mood: 0..2 왼쪽 눈알의 가운데(m) 3 표정의 수 4..6 오른쪽 눈알의 가운데 7 비움, 8부터 표정마다 가장 멀리 옮기는 거리(m), 지금 값, 지난 장의 값
// morph: 점마다 표정마다 u32 셋. 옮길 곳 xyz와 방향의 변화 xyz를 16비트로 눌러 담았다
struct Shift { p: vec3f, n: vec3f };
fn shift(vi: u32, p: vec3f, old: u32) -> Shift {
  let M = u32(mood[3]); var o = Shift(vec3f(0.0), vec3f(0.0));
  for (var e = 0u; e < M; e++) {
    let w = mood[8u + M * (1u + old) + e]; if (w == 0.0) { continue; } let k = (vi * M + e) * 3u; let a = unpack2x16snorm(morph[k]); let b = unpack2x16snorm(morph[k + 1u]); let c = unpack2x16snorm(morph[k + 2u]); let to = vec3f(a, b.x) * mood[8u + e];
    if (e < 2u) { // 깜빡임. 눈꺼풀은 곧게 가지 않고 눈알의 겉을 따라 돈다
      let q = p - vec3f(mood[e * 4u], mood[e * 4u + 1u], mood[e * 4u + 2u]); let m = q + to * w; o.p += m * (mix(length(q), length(q + to), w) / length(m)) - q;
    } else { o.p += to * w; }
    o.n += vec3f(b.y, c) * 2.0 * w;
  }
  return o;
}
