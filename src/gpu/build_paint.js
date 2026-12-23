// 건물 무늬(층 8..19)를 칠한다. 한 셰이더로 묶으면 컴파일만 9초쯤 걸려서, 층마다 파이프라인을 나누어 나란히 만든다(0.5초).
const FIRST = 8, LAST = 19;

/** texA, texB의 건물 층을 tex_build.wgsl의 같은 이름 함수로 칠하고 작은 판까지 만든다. */
export async function paintBuildLayers(gpu, { texA, texB }, layers) {
  const size = texA.width, mips = texA.mipLevelCount, down = await gpu.compute('textures', 'down');
  const view = (t, layer, mip) => t.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: mip, mipLevelCount: 1 });
  await Promise.all(Object.entries(layers).filter(([, { id }]) => id >= FIRST && id <= LAST).map(async ([name, { id, slope }]) => {
    const pipe = await gpu.compute('build_paint', 'main', { PAINT: name });
    gpu.dispatchNow(pipe, [gpu.bind(pipe, { 0: view(texA, id, 0), 1: view(texB, id, 0), 2: gpu.uniform(new Float32Array([slope * (size / 1024), 0, 0, 0])) })], size / 8, size / 8);
    for (const t of [texA, texB]) for (let i = 1; i < mips; i++) { const n = Math.max(1, (size >> i) / 8); gpu.dispatchNow(down, [gpu.bind(down, { 0: view(t, id, i), 3: view(t, id, i - 1), 4: gpu.linear })], n, n); }
  }));
}
