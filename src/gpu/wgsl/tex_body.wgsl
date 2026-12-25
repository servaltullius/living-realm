// 사람이 몸에 걸치는 것의 무늬. 층 번호는 materials.js의 LAYER와 같다.
fn wool(uv: vec2f) -> T { // 굵게 짠 모직. 한 변 12cm
  let n = 60.0; let w = uv + (vec2f(pfbm(uv, vec2f(8.0), 3, 1.0), pfbm(uv, vec2f(8.0), 3, 2.0)) - 0.5) * 0.010; let p = w * n; let c = floor(p); let f = fract(p) - 0.5; let over = fract((c.x + c.y) * 0.5) < 0.25;
  let along = select(f.x, f.y, over); let across = select(f.y, f.x, over); let id = hash21(pmod(c, vec2f(n)) + 3.0); let round = sqrt(max(0.0, 1.0 - across * across * 3.6)); let bow = cos(along * 3.14159); let fib = pn(uv, vec2f(n * 9.0), 7.0); let fib2 = pn(uv, select(vec2f(n * 3.0, n * 16.0), vec2f(n * 16.0, n * 3.0), over), 5.0);
  let h = round * (0.45 + 0.4 * bow) + (fib - 0.5) * 0.18 + (fib2 - 0.5) * 0.24; let felt = pfbm(uv, vec2f(20.0), 5, 9.0); var t: T; t.h = mix(h, felt, 0.28); let mel = 0.80 + 0.32 * id + (fib2 - 0.5) * 0.35; t.albedo = vec3f(0.34) * mel * (0.72 + 0.42 * h) * (0.88 + 0.24 * felt); t.rough = 0.94; t.ao = mix(0.55, 1.0, saturate(h * 1.3)); return t;
}
fn linen(uv: vec2f) -> T { // 손으로 짠 아마포. 한 변 8cm
  let n = 72.0; let w = uv + (vec2f(pfbm(uv, vec2f(6.0), 3, 11.0), pfbm(uv, vec2f(6.0), 3, 12.0)) - 0.5) * 0.008; let p = w * n; let c = floor(p); let f = fract(p) - 0.5; let over = fract((c.x + c.y) * 0.5) < 0.25;
  let across = select(f.y, f.x, over); let along = select(f.x, f.y, over); let tid = select(hash11(pmod(vec2f(c.y, 0.0), vec2f(n)).x + 90.0), hash11(pmod(vec2f(c.x, 0.0), vec2f(n)).x + 20.0), over); let slub = select(pn(uv, vec2f(9.0, n), 4.0), pn(uv, vec2f(n, 9.0), 5.0), over);
  let wd = 3.0 - 1.4 * slub; let h = sqrt(max(0.0, 1.0 - across * across * wd)) * (0.5 + 0.4 * cos(along * 3.14159)) + (slub - 0.5) * 0.3; var t: T; t.h = saturate(h); t.albedo = vec3f(0.55) * (0.82 + 0.2 * tid + (slub - 0.5) * 0.22) * (0.7 + 0.36 * h); t.rough = 0.88; t.ao = mix(0.6, 1.0, saturate(h * 1.2)); return t;
}
fn leather(uv: vec2f) -> T { // 오래 입은 가죽. 한 변 20cm
  let d = (vec2f(pfbm(uv, vec2f(7.0), 4, 21.0), pfbm(uv, vec2f(7.0), 4, 22.0)) - 0.5) * 0.05; let c1 = pcell(uv + d, vec2f(64.0), 0.95, 1.0); let c2 = pcell(uv + d * 0.6, vec2f(150.0), 0.95, 2.0); let grain = smoothstep(0.0, 0.32, c1.y) * 0.62 + smoothstep(0.0, 0.4, c2.y) * 0.38;
  let cr = (1.0 - smoothstep(0.0, 0.022, abs(pfbm(uv + d, vec2f(5.0, 9.0), 5, 23.0) - 0.5))) * smoothstep(0.50, 0.66, pfbm(uv, vec2f(3.0), 3, 26.0)); let wear = pfbm(uv, vec2f(4.0), 6, 24.0); let sc = smoothstep(0.62, 0.8, pfbm(uv, vec2f(3.0, 40.0), 4, 25.0));
  var t: T; t.h = saturate(grain * 0.6 + wear * 0.4 - cr * 0.35 - sc * 0.1); t.albedo = vec3f(0.30) * mix(0.62, 1.28, wear) * (0.76 + 0.3 * grain) * (1.0 - cr * 0.34) + sc * 0.03; t.rough = 0.42 + 0.34 * wear + 0.1 * cr; t.ao = 0.72 + 0.28 * grain; return t;
}
fn iron(uv: vec2f) -> T { // 두드려 만든 쇠
  let c = pcell(uv, vec2f(9.0), 0.9, 31.0); let n = pfbm(uv, vec2f(12.0), 6, 32.0); let r = smoothstep(0.55, 0.75, pfbm(uv, vec2f(5.0), 6, 33.0)); var t: T; t.h = c.x * 0.6 + n * 0.3; t.albedo = mix(vec3f(0.36, 0.35, 0.34), vec3f(0.17, 0.085, 0.045), r * 0.7) * (0.7 + 0.5 * n); t.rough = mix(0.36, 0.8, r) + 0.12 * n; t.ao = 0.9; return t;
}
fn knit(uv: vec2f) -> T { // 손뜨개. 한 변 16cm
  let n = vec2f(24.0, 32.0); let p = uv * n; let c = floor(p); let f = fract(p); let x = abs(f.x - 0.5) * 2.0; let y = fract(f.y + x * 0.62); let st = sin(y * 3.14159); let side = 1.0 - pow(abs(x - 0.5) * 2.0, 2.6); let fib = pn(uv, vec2f(400.0, 300.0), 6.0); let h = saturate(st * side + (fib - 0.5) * 0.3);
  var t: T; t.h = h; t.albedo = vec3f(0.36) * (0.62 + 0.42 * h) * (0.88 + 0.24 * hash21(pmod(c, n))); t.rough = 0.96; t.ao = mix(0.4, 1.0, h); return t;
}
fn mail(uv: vec2f) -> T { // 고리 넷이 하나를 무는 사슬. 한 변 9cm. 높이가 0인 곳은 고리 사이로 보이는 어둠이다
  let n = vec2f(12.0, 24.0); let p = uv * n; let row = floor(p.y); var h = 0.0; var id = 0.0; for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) { let r = row + f32(j); let odd = fract(r * 0.5) * 2.0; let c = vec2f(floor(p.x - odd * 0.5) + f32(i) + 0.5 + odd * 0.5, r + 0.5); let q = (p - c) * vec2f(1.0, 0.5); let d = length(q); let k = (d - 0.40) / 0.135; if (abs(k) >= 1.0) { continue; } let z = sqrt(1.0 - k * k) * 0.42 + (q.y * select(-1.0, 1.0, odd > 0.5) + 0.4) * 0.72; if (z > h) { h = z; id = hash21(pmod(c, n) + 3.0); } } }
  var t: T; t.h = saturate(h); let on = step(0.001, h); t.albedo = mix(vec3f(0.012), vec3f(0.36, 0.355, 0.35) * (0.72 + 0.5 * id), on); t.rough = 0.45; t.ao = mix(0.25, 0.55 + 0.45 * saturate(h * 1.2), on); return t;
}
fn evalBody(l: u32, uv: vec2f) -> T { switch (l) { case 0u: { return wool(uv); } case 1u: { return linen(uv); } case 2u: { return leather(uv); } case 3u: { return iron(uv); } case 5u: { return mail(uv); } default: { return knit(uv); } } }
