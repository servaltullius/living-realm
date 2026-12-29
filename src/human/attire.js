// 구워 둔 몸과 옷(tools/body/bake.py)을 읽어 화면에 올린다. 실제 인체 위에서 천을 늘어뜨려 만든 그물이라 주름을 코드로 빚지 않는다.

const KIND = { '<f4': Float32Array, '<u2': Uint16Array, '<u4': Uint32Array, i1: Int8Array, u1: Uint8Array };

/** 한 사람의 구운 몸과 옷. 그래픽 카드가 없는 곳에서도 읽을 수 있다. */
export class Attire {
  constructor(meta, blob) { this.meta = meta; this.blob = blob; this.names = Object.keys(meta.meshes); }
  static async load(url) {
    const get = async (name) => { const res = await fetch(new URL(name, url)); if (!res.ok) throw new Error(`옷 자료를 읽지 못했습니다: ${name}`); return res; };
    const [meta, bytes] = await Promise.all([get('wear.json').then((r) => r.json()), get('wear.gz').then((r) => r.arrayBuffer())]); if (bytes.byteLength !== meta.packed) throw new Error('옷 자료의 크기가 목록과 다릅니다: wear.gz');
    return new Attire(meta, await Attire.unpack(bytes));
  }
  /** 줄여 묶은 wear.gz를 푼다. */
  static unpack(bytes) { return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }
  array(name) { const { at, type, count } = this.meta.arrays[name]; return new KIND[type](this.blob, at, count); }

  /** 그물 여럿을 skinning.wgsl이 읽는 꼭짓점 꼴로 잇는다. extract.js의 skinned와 같은 꼴이다. */
  join(names) {
    const list = names.map((name) => ({ name, ...this.meta.meshes[name] })), total = list.reduce((t, m) => t + m.points, 0), buf = new ArrayBuffer(total * 44), f = new Float32Array(buf), i16 = new Int16Array(buf), u8 = new Uint8Array(buf), index = new Uint32Array(list.reduce((t, m) => t + this.meta.arrays[`${m.name}.index`].count, 0)); let v0 = 0, i0 = 0;
    for (const { name, low, size, points } of list) {
      const [p, n, bone, weight, a, tri] = ['p', 'n', 'bone', 'weight', 'a', 'index'].map((k) => this.array(`${name}.${k}`)), b = this.meta.arrays[`${name}.b`] ? this.array(`${name}.b`) : null;
      for (let v = 0; v < points; v++) {
        const o = (v0 + v) * 44; for (let k = 0; k < 3; k++) f[o / 4 + k] = low[k] + (p[v * 3 + k] / 65535) * size[k];
        for (let k = 0; k < 4; k++) { i16[o / 2 + 6 + k] = (n[v * 4 + k] / 127) * 32767; u8[o + 20 + k] = bone[v * 4 + k]; u8[o + 24 + k] = weight[v * 4 + k]; u8[o + 28 + k] = a[v * 4 + k]; u8[o + 32 + k] = b ? b[v * 4 + k] : 0; }
      }
      for (let k = 0; k < tri.length; k++) index[i0 + k] = tri[k] + v0; v0 += points; i0 += tri.length;
    }
    return { vertices: u8, index, count: total };
  }
  /** 이어 붙인 그물을 그래픽 카드에 올린다. */
  mesh(gpu, names) { const { vertices, index, count } = this.join(names); return { vertex: gpu.vertex(vertices, 'human'), index: gpu.index(index, 'human'), indexCount: index.length, vertexCount: count }; }
  /** 옷깃 아래로 이어지는 목과 가슴의 살이 이 몸에서 놓이는 자리. 얼굴 그물의 점 번호와 자리(m)다. */
  get neck() { return { ids: this.array('neck.id'), places: this.array('neck.p') }; }
}
