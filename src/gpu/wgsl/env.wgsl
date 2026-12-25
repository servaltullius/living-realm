// 하늘과 땅에서 오는 둘레 빛. 반사용 그림(거칠기별)과 퍼진 빛 계수를 만든다.
//!include oct
struct Sky { sunDir: vec4f, sunColor: vec4f, ground: vec4f, horizon: vec4f };
@group(0) @binding(0) var skyTex: texture_2d<f32>;
@group(0) @binding(1) var cloudTex: texture_2d<f32>;
@group(0) @binding(2) var skySamp: sampler;
@group(0) @binding(3) var<uniform> sky: Sky;
@group(0) @binding(4) var outTex: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var srcTex: texture_2d<f32>;
@group(0) @binding(6) var<storage, read_write> sh: array<vec4f, 9>;
@group(0) @binding(7) var<uniform> mip: vec4f;
//!include skylook
const THICKET = vec3f(0.0167, 0.0111, 0.0045); // 해를 마주한 숲과 집이 햇빛을 되비추는 비율. 가을 잎의 반사율 (0.15, 0.10, 0.04)을 PI로 나누고, 잎끼리 가리고 남는 0.35를 곱했다

@compute @workgroup_size(8, 8) fn capture(@builtin(global_invocation_id) id: vec3u) {
  let d = octDecode((vec2f(id.xy) + 0.5) / vec2f(textureDimensions(outTex)));
  // 낮은 하늘은 나무와 집에 가려지므로 어두운 띠로 바꾼다. 해가 지는 쪽만 조금 트여 있고, 맞은쪽 띠는 햇빛을 받아 노랗다. 이 빛이 없으면 해를 등진 사람의 뒷모습이 푸르게 떠 보인다.
  let open = pow(saturate(dot(normalize(vec3f(d.x, 0.0, d.z) + 1e-5), normalize(vec3f(sky.sunDir.x, 0.0, sky.sunDir.z))) * 0.5 + 0.5), 6.0);
  let faced = max(0.0, -dot(normalize(vec3f(d.x, 0.0, d.z) + 1e-5), sky.sunDir.xyz)); let band = sky.horizon.rgb + sky.sunColor.rgb * THICKET * faced;
  let up = skyFull(normalize(vec3f(d.x, max(d.y, 0.02), d.z))).rgb;
  let block = smoothstep(mix(0.34, 0.10, open), mix(0.05, -0.02, open), d.y);
  var c = mix(min(up, vec3f(60.0)), band, block * 0.86); c = mix(c, sky.ground.rgb, smoothstep(0.03, -0.12, d.y));
  textureStore(outTex, id.xy, vec4f(c, 1.0));
}
fn radical(i: u32) -> f32 { return f32(reverseBits(i)) * 2.3283064365386963e-10; }
@compute @workgroup_size(8, 8) fn prefilter(@builtin(global_invocation_id) id: vec3u) {
  let n = octDecode((vec2f(id.xy) + 0.5) / vec2f(textureDimensions(outTex))); let a = mip.x * mip.x; let N = 96u;
  let up = select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), abs(n.z) > 0.9); let tx = normalize(cross(up, n)); let ty = cross(n, tx);
  var c = vec3f(0.0); var w = 0.0;
  for (var i = 0u; i < N; i++) {
    let u = vec2f((f32(i) + 0.5) / f32(N), radical(i)); let ph = 6.2831853 * u.y; let ct = sqrt((1.0 - u.x) / (1.0 + (a * a - 1.0) * u.x)); let st = sqrt(1.0 - ct * ct);
    let h = tx * cos(ph) * st + ty * sin(ph) * st + n * ct; let l = 2.0 * ct * h - n; let nl = l.y * n.y + l.x * n.x + l.z * n.z;
    if (nl > 0.0) { let D = a * a / (3.14159 * pow(ct * ct * (a * a - 1.0) + 1.0, 2.0)); let pdf = D * 0.25; let sa = 4.0 * 3.14159 / (256.0 * 256.0);
      let lod = clamp(0.5 * log2(1.0 / (f32(N) * pdf + 1e-4) / sa) + 0.5, 0.0, 6.0); c += textureSampleLevel(srcTex, skySamp, octEncode(l), lod).rgb * nl; w += nl; }
  }
  textureStore(outTex, id.xy, vec4f(c / w, 1.0));
}
@compute @workgroup_size(8, 8) fn down(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / vec2f(textureDimensions(outTex)); textureStore(outTex, id.xy, textureSampleLevel(srcTex, skySamp, uv, 0.0));
}
@compute @workgroup_size(1) fn project() {
  var acc: array<vec3f, 9>; var tw = 0.0; let N = 48;
  for (var y = 0; y < N; y++) { for (var x = 0; x < N; x++) {
    let uv = (vec2f(f32(x), f32(y)) + 0.5) / f32(N); let d = octDecode(uv); let f = uv * 2.0 - 1.0; let v = vec3f(f.x, 1.0 - abs(f.x) - abs(f.y), f.y);
    let r = length(vec3f(d)) ; let l1 = abs(d.x) + abs(d.y) + abs(d.z); let w = l1 * l1 * l1 * r; let c = textureSampleLevel(srcTex, skySamp, uv, 2.0).rgb * w; tw += w; _ = v;
    acc[0] += c * 0.282095; acc[1] += c * 0.488603 * d.y; acc[2] += c * 0.488603 * d.z; acc[3] += c * 0.488603 * d.x;
    acc[4] += c * 1.092548 * d.x * d.y; acc[5] += c * 1.092548 * d.y * d.z; acc[6] += c * 0.315392 * (3.0 * d.z * d.z - 1.0); acc[7] += c * 1.092548 * d.x * d.z; acc[8] += c * 0.546274 * (d.x * d.x - d.y * d.y);
  } }
  let k = 4.0 * 3.14159265 / tw; let a = array<f32, 9>(3.141593, 2.094395, 2.094395, 2.094395, 0.785398, 0.785398, 0.785398, 0.785398, 0.785398);
  for (var i = 0; i < 9; i++) { sh[i] = vec4f(acc[i] * k * a[i] / 3.14159265, 0.0); }
}
