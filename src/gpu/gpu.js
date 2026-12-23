// WebGPU 장치와 작은 도우미. 외부 라이브러리를 쓰지 않는다.

export class GpuUnavailable extends Error {}

export class Gpu {
  static async create(canvas) {
    if (!navigator.gpu) throw new GpuUnavailable('이 브라우저는 WebGPU를 지원하지 않습니다. 최신 Edge나 Chrome이 필요합니다.');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new GpuUnavailable('그래픽 카드를 찾지 못했습니다. 그래픽 드라이버를 확인해 주세요.');
    const want = ['timestamp-query', 'float32-filterable', 'rg11b10ufloat-renderable', 'texture-formats-tier1', 'texture-formats-tier2'];
    const requiredFeatures = want.filter((f) => adapter.features.has(f));
    const L = adapter.limits;
    const device = await adapter.requestDevice({
      requiredFeatures,
      requiredLimits: {
        maxBufferSize: L.maxBufferSize,
        maxStorageBufferBindingSize: L.maxStorageBufferBindingSize,
        maxSampledTexturesPerShaderStage: Math.min(L.maxSampledTexturesPerShaderStage, 32),
        maxStorageBuffersPerShaderStage: Math.min(L.maxStorageBuffersPerShaderStage, 12),
        maxColorAttachmentBytesPerSample: Math.min(L.maxColorAttachmentBytesPerSample, 64),
        maxTextureDimension2D: Math.min(L.maxTextureDimension2D, 16384),
      },
    });
    return new Gpu(adapter, device, canvas);
  }

  constructor(adapter, device, canvas) {
    this.adapter = adapter;
    this.device = device;
    this.queue = device.queue;
    this.canvas = canvas;
    this.context = canvas.getContext('webgpu');
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({ device, format: this.format, alphaMode: 'opaque', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    this.sources = new Map();
    this.modules = new Map();
    this.errors = [];
    device.addEventListener('uncapturederror', (e) => {
      this.errors.push(e.error.message);
      if (this.errors.length < 12) console.error(e.error.message);
    });
    device.lost.then((info) => { this.lost = info; this.onLost?.(info); });
    this.linear = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    this.linearRepeat = device.createSampler({
      magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 8,
    });
    this.nearest = device.createSampler({});
    this.shadowCompare = device.createSampler({ magFilter: 'linear', minFilter: 'linear', compare: 'greater-equal' });
  }

  buffer(dataOrSize, usage, label = '') {
    const isSize = typeof dataOrSize === 'number';
    const size = isSize ? dataOrSize : dataOrSize.byteLength;
    const buf = this.device.createBuffer({ label, size: Math.max(16, (size + 3) & ~3), usage: usage | GPUBufferUsage.COPY_DST });
    if (!isSize && size) this.queue.writeBuffer(buf, 0, dataOrSize);
    return buf;
  }
  storage(dataOrSize, label) { return this.buffer(dataOrSize, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC, label); }
  uniform(dataOrSize, label) { return this.buffer(dataOrSize, GPUBufferUsage.UNIFORM, label); }
  vertex(data, label) { return this.buffer(data, GPUBufferUsage.VERTEX | GPUBufferUsage.STORAGE, label); }
  index(data, label) { return this.buffer(data, GPUBufferUsage.INDEX, label); }

  texture(width, height, format, usage, extra = {}) {
    return this.device.createTexture({
      size: [Math.max(1, width), Math.max(1, height), extra.layers ?? extra.depth ?? 1],
      format, usage, dimension: extra.depth ? '3d' : '2d', mipLevelCount: extra.mips ?? 1, label: extra.label ?? '',
    });
  }
  target(width, height, format, extra = {}) {
    const U = GPUTextureUsage;
    return this.texture(width, height, format, U.RENDER_ATTACHMENT | U.TEXTURE_BINDING | U.COPY_SRC | (extra.storage ? U.STORAGE_BINDING : 0), extra);
  }
  storageTexture(width, height, format, extra = {}) {
    const U = GPUTextureUsage;
    return this.texture(width, height, format, U.STORAGE_BINDING | U.TEXTURE_BINDING | U.COPY_SRC | U.COPY_DST, extra);
  }

  async source(name) {
    if (!this.sources.has(name)) {
      this.sources.set(name, (async () => {
        const res = await fetch(new URL(`./wgsl/${name}.wgsl`, import.meta.url));
        if (!res.ok) throw new Error(`셰이더를 읽지 못했습니다: ${name}`);
        return res.text();
      })());
    }
    return this.sources.get(name);
  }
  /** `//!include 이름` 줄을 한 번씩만 펼친다. */
  async expand(name, seen = new Set()) {
    if (seen.has(name)) return '';
    seen.add(name);
    const lines = (await this.source(name)).split('\n');
    const out = [];
    for (const line of lines) {
      const m = /^\s*\/\/!include\s+(\S+)/.exec(line);
      out.push(m ? await this.expand(m[1], seen) : line);
    }
    return out.join('\n');
  }
  async module(name, defines = {}) {
    const key = name + JSON.stringify(defines);
    if (!this.modules.has(key)) {
      this.modules.set(key, (async () => {
        let code = await this.expand(name);
        for (const [k, v] of Object.entries(defines)) code = code.replaceAll(`$${k}`, String(v));
        code = `diagnostic(off, derivative_uniformity);\n${code}`;
        const mod = this.device.createShaderModule({ code, label: name });
        const info = await mod.getCompilationInfo();
        const errs = info.messages.filter((m) => m.type === 'error');
        if (errs.length) {
          const lines = code.split('\n');
          const text = errs.slice(0, 6).map((m) => `${name}:${m.lineNum}:${m.linePos} ${m.message}\n    ${lines[m.lineNum - 1]?.trim()}`).join('\n');
          this.errors.push(text);
          throw new Error(text);
        }
        return mod;
      })());
    }
    return this.modules.get(key);
  }

  async compute(name, entry = 'main', defines, layout = 'auto') {
    const module = await this.module(name, defines);
    return this.device.createComputePipelineAsync({ label: `${name}.${entry}`, layout, compute: { module, entryPoint: entry } });
  }

  /** 바인드 그룹. 자원은 { 번호: 자원 } 으로 준다. */
  bind(layoutOrPipeline, entries, group = 0) {
    const layout = layoutOrPipeline.getBindGroupLayout ? layoutOrPipeline.getBindGroupLayout(group) : layoutOrPipeline;
    return this.device.createBindGroup({
      layout,
      entries: Object.entries(entries).map(([binding, r]) => ({ binding: Number(binding), resource: asResource(r) })),
    });
  }

  /** 계산 한 번을 바로 실행한다. 불러오는 동안에만 쓴다. */
  dispatchNow(pipeline, bindGroups, x, y = 1, z = 1) {
    const enc = this.device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(pipeline);
    bindGroups.forEach((g, i) => pass.setBindGroup(i, g));
    pass.dispatchWorkgroups(x, y, z);
    pass.end();
    this.queue.submit([enc.finish()]);
  }

  async readBuffer(src, size = src.size, offset = 0) {
    const dst = this.device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(src, offset, dst, 0, size);
    this.queue.submit([enc.finish()]);
    await dst.mapAsync(GPUMapMode.READ);
    const data = dst.getMappedRange().slice(0);
    dst.destroy();
    return data;
  }

  async readTexture(texture, bytesPerPixel) {
    const { width, height } = texture;
    const stride = Math.ceil((width * bytesPerPixel) / 256) * 256;
    const dst = this.device.createBuffer({ size: stride * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture }, { buffer: dst, bytesPerRow: stride }, [width, height]);
    this.queue.submit([enc.finish()]);
    await dst.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(dst.getMappedRange());
    const out = new Uint8Array(width * height * bytesPerPixel);
    for (let y = 0; y < height; y++) out.set(src.subarray(y * stride, y * stride + width * bytesPerPixel), y * width * bytesPerPixel);
    dst.destroy();
    return out;
  }
}

function asResource(r) {
  if (r instanceof GPUBuffer) return { buffer: r };
  if (r instanceof GPUTexture) return r.createView();
  return r;
}
