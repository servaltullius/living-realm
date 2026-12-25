// 재질군. 같은 꼭짓점 모양과 셰이더를 쓰는 것들의 묶음이다.
// bindings는 묶음 1의 구성이고, vertex는 꼭짓점 버퍼의 구성이다.
const V = 1, F = 2;
const ro = (binding, visibility = V | F) => ({ binding, visibility, buffer: { type: 'read-only-storage' } });
const tex = (binding) => ({ binding, visibility: F, texture: {} });
const uni = (binding, visibility = V | F) => ({ binding, visibility, buffer: { type: 'uniform' } });
const STRAND = [ro(0, V), uni(1), ro(2, V), ro(3, V), ro(4, V), ro(5, V)];
const OVER = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
const attrs = (list) => {
  const size = { float32x3: 12, float32x2: 8, float32x4: 16, float32: 4, snorm16x4: 8, unorm8x4: 4, uint8x4: 4, uint32: 4 };
  let offset = 0;
  const attributes = list.map(([shaderLocation, format]) => { const a = { shaderLocation, format, offset }; offset += size[format]; return a; });
  return { arrayStride: offset, attributes };
};

/** 움직이지 않는 것과 잎: 위치 12, 노멀·틈어둠 8, 무늬 좌표 8, 색 4, 재질 번호 4 = 36바이트 */
export const STATIC_VERTEX = attrs([[0, 'float32x3'], [1, 'snorm16x4'], [2, 'float32x2'], [3, 'unorm8x4'], [4, 'uint32']]);
/** 뼈를 따라 움직이는 것: 위치, 노멀·틈어둠, 뼈 번호, 뼈 비중, 표식 둘, 무늬 좌표 = 44바이트 */
export const SKINNED_VERTEX = attrs([[0, 'float32x3'], [1, 'snorm16x4'], [2, 'uint8x4'], [3, 'unorm8x4'], [4, 'unorm8x4'], [5, 'unorm8x4'], [6, 'float32x2']]);

export const FAMILIES = {
  static: { shader: 'static', vertex: [STATIC_VERTEX], bindings: [ro(0), ro(1)] },
  build: { shader: 'build', vertex: [STATIC_VERTEX], bindings: [ro(0), ro(1)] },
  window: { shader: 'window', vertex: [STATIC_VERTEX], bindings: [ro(0), ro(1)] },
  foliage: { shader: 'foliage', vertex: [STATIC_VERTEX], bindings: [ro(0), ro(1)], cull: 'none' },
  bark: { shader: 'bark', vertex: [], bindings: [ro(0, V), ro(1, V), ro(2, V), uni(3, V)] },
  leaf: { shader: 'leaf', vertex: [], bindings: [ro(0, V), ro(1, V), ro(2, V), uni(3, V)], cull: 'none' },
  grass: { shader: 'grass', vertex: [], bindings: [ro(0, V), uni(1, V)], cull: 'none' },
  skin: { shader: 'skin', vertex: [SKINNED_VERTEX], bindings: [ro(0, V), uni(1)], sss: true, shadowCull: 'none' },
  eye: { shader: 'eye', vertex: [SKINNED_VERTEX], bindings: [ro(0, V), uni(1)] },
  face: { shader: 'face', vertex: [SKINNED_VERTEX], bindings: [ro(0, V), uni(1), ro(2, V), ro(3, V), tex(4), tex(5)], sss: true, shadowCull: 'none' },
  gaze: { shader: 'gaze', vertex: [SKINNED_VERTEX], bindings: [ro(0, V), uni(1), ro(2, V), uni(3, F), tex(4)] },
  hair: { shader: 'hair', vertex: [], bindings: STRAND, cull: 'none', alphaTest: true },
  brow: { shader: 'brow', vertex: [], bindings: STRAND, cull: 'none', transparent: true, blend: OVER },
  terrain: { shader: 'terrain', vertex: [attrs([[0, 'float32x3'], [1, 'snorm16x4'], [2, 'snorm16x4'], [3, 'unorm8x4']])], bindings: [tex(0), uni(1)] },
  water: { shader: 'water', vertex: [attrs([[0, 'float32x3'], [1, 'snorm16x4']])], bindings: [tex(0), uni(1), tex(2)], transparent: true, blend: OVER },
  cloth: { shader: 'cloth', vertex: [], bindings: [ro(0, V), uni(1)], cull: 'none' },
  tabard: { shader: 'tabard', vertex: [], bindings: [ro(0, V), uni(1), uni(2), tex(3)], cull: 'none', alphaTest: true },
  plate: { shader: 'plate', vertex: [SKINNED_VERTEX], bindings: [ro(0, V), uni(1, F), tex(2)], cull: 'none' },
  garment: { shader: 'garment', vertex: [SKINNED_VERTEX], bindings: [ro(0, V), uni(1)], cull: 'none' },
  particles: { shader: 'particles', vertex: [], bindings: [ro(0)], cull: 'none', transparent: true, blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } } },
};
