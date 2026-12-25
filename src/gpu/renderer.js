// 한 프레임을 그리는 순서를 정한다.
//   그림자 → 깊이 → 틈 어둠 → 안개 → 재질별 빛 → 피부 번짐 → 하늘·공기 → 투명 → 겹침 → 번쩍임 → 화면
import {
  mat4, mat4Mul, mat4Invert, mat4LookAt, mat4PerspectiveRevInf, mat4OrthoRev, frustumPlanes, sphereVisible,
  add, mul, dot, cross, norm, clamp,
} from '../core/math.js';
import { FAMILIES } from './families.js';

const FRAME_BYTES = 784;
const SHADOW_SIZE = 2048;
const LAMP_SHADOW_SIZE = 1024;
export const MAX_LAMP_SHADOWS = 4;
export const MAX_LIGHTS = 48;
const LIGHT_BYTES = 128;
const STAMPS = 24; // 한 장에서 시간을 잴 수 있는 단계의 수. 모자라면 마지막 단계가 빠져 실제보다 짧게 잰다
const BLOOM_LEVELS = 6;
const AO_FULL_ROWS = 1300; // 이보다 줄이 많은 화면에서는 틈 어둠을 절반 크기로 구한다. 화질 단계를 내려도 창이 그대로면 바뀌지 않는다
const HALTON = Array.from({ length: 16 }, (_, i) => {
  const h = (b) => { let f = 1, r = 0, n = i + 1; while (n > 0) { f /= b; r += f * (n % b); n = Math.floor(n / b); } return r; };
  return [h(2) - 0.5, h(3) - 0.5];
});

/** 그릴 것 하나. 같은 재질군(family)끼리 이어 그린다. */
export class Drawable {
  constructor(o) {
    this.family = o.family;
    this.vertex = o.vertex;           // GPUBuffer 배열
    this.index = o.index;
    this.indexCount = o.indexCount;
    this.firstIndex = o.firstIndex ?? 0;
    this.group = o.group;             // 묶음 1
    this.instances = o.instances ?? 1;
    this.firstInstance = o.firstInstance ?? 0;
    this.center = o.center ?? [0, 0, 0];
    this.radius = o.radius ?? 1e9;
    this.castShadow = o.castShadow ?? true;
    this.maxCascade = o.maxCascade ?? 3;  // 이보다 넓은 그림자에는 그리지 않는다
    this.minCascade = o.minCascade ?? 0;
    this.sunOnly = o.sunOnly ?? false; // 해의 그림자에만 그린다. 화면과 등불에서는 뺀다
    this.visible = true;
    this.maxDistance = o.maxDistance ?? Infinity;
    this.minDistance = o.minDistance ?? 0;
    this.aim = o.aim;                // aim(camera, planes)이 있으면 장마다 불러 그릴 범위(firstInstance, instances)를 고친다
    this.label = o.label ?? '';
  }
}

export class Renderer {
  /** families를 주면 그 재질군만 준비한다. */
  static async create(gpu, materials, families = Object.keys(FAMILIES)) {
    const r = new Renderer(gpu, materials);
    await r.init(families);
    return r;
  }
  constructor(gpu, materials) {
    this.gpu = gpu;
    this.materials = materials;
    this.scale = 1;
    this.frameIndex = 0;
    this.historyReset = true;
    this.frameData = new Float32Array(FRAME_BYTES / 4);
    this.prevViewProj = mat4();
    this.prevJitter = [0, 0];
    this.stats = { drawCalls: 0, triangles: 0, gpuMs: 0, passes: {} };
    this.look = { fade: 1, sharpen: 0.35, exposure: 0, exposureMin: 0.35, exposureMax: 14 };
  }

  async init(families) {
    const { gpu } = this;
    const { device } = gpu;
    const V = GPUShaderStage.VERTEX, F = GPUShaderStage.FRAGMENT;
    const tex = (binding, viewDimension = '2d', sampleType = 'float') => ({ binding, visibility: F, texture: { viewDimension, sampleType } });
    this.layoutGeo = device.createBindGroupLayout({ label: 'geo0', entries: [
      { binding: 0, visibility: V | F, buffer: { type: 'uniform' } },
      { binding: 1, visibility: F, sampler: {} },
      tex(5, '2d-array'), tex(6, '2d-array'),
    ] });
    this.layoutLit = device.createBindGroupLayout({ label: 'lit0', entries: [
      { binding: 0, visibility: V | F, buffer: { type: 'uniform' } },
      { binding: 1, visibility: F, sampler: {} },
      { binding: 2, visibility: F, sampler: {} },
      { binding: 3, visibility: F, sampler: { type: 'comparison' } },
      tex(4, '2d-array', 'depth'), tex(5, '2d-array'), tex(6, '2d-array'), tex(7), tex(8),
      { binding: 9, visibility: F, buffer: { type: 'read-only-storage' } },
      { binding: 10, visibility: F, buffer: { type: 'read-only-storage' } },
      tex(11, '2d-array', 'depth'),
      // 투명한 것(물, 연기)이 쓰는 뒤쪽 화면과 공기
      tex(12), tex(13, '2d', 'depth'), tex(14, '3d'), tex(15), tex(16),
    ] });

    this.frameBuf = gpu.uniform(FRAME_BYTES, 'frame');
    this.shadowFrame = Array.from({ length: 4 + MAX_LAMP_SHADOWS }, (_, i) => gpu.uniform(FRAME_BYTES, `shadowFrame${i}`));
    this.lightBuf = gpu.storage(MAX_LIGHTS * LIGHT_BYTES, 'lights');
    this.shBuf = gpu.storage(9 * 16, 'sh');
    this.expoBuf = gpu.storage(16, 'expo');
    const D = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    this.shadowMap = gpu.texture(SHADOW_SIZE, SHADOW_SIZE, 'depth32float', D, { layers: 4, label: 'shadow' });
    this.lampMap = gpu.texture(LAMP_SHADOW_SIZE, LAMP_SHADOW_SIZE, 'depth32float', D, { layers: MAX_LAMP_SHADOWS, label: 'lampShadow' });
    this.shadowViews = [0, 1, 2, 3].map((i) => this.shadowMap.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }));
    this.lampViews = Array.from({ length: MAX_LAMP_SHADOWS }, (_, i) => this.lampMap.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }));
    this.arrayView = (t) => t.createView({ dimension: '2d-array' });

    // 하늘
    this.skyUniform = gpu.uniform(64, 'sky');
    this.sliceUniform = gpu.uniform(16, 'slice');
    this.transTex = gpu.storageTexture(256, 64, 'rgba16float');
    this.multiTex = gpu.storageTexture(32, 32, 'rgba16float');
    this.skyTex = gpu.storageTexture(256, 192, 'rgba16float');
    this.cloudSize = 1536;
    this.cloudTex = gpu.storageTexture(this.cloudSize, this.cloudSize, 'rgba16float'); // 지금 보이는 구름
    this.cloudPages = [0, 1, 2].map(() => gpu.storageTexture(this.cloudSize, this.cloudSize, 'rgba16float')); // 지난 것, 다음 것, 그리는 중인 것
    this.fadeUniform = gpu.uniform(16, 'fade');
    this.envCapture = gpu.storageTexture(256, 256, 'rgba16float', { mips: 7 });
    this.envTex = gpu.storageTexture(256, 256, 'rgba16float', { mips: 6 });

    const cp = {};
    const list = [
      ['trans', 'sky_trans'], ['multi', 'sky_multi'], ['skyView', 'sky_view'], ['clouds', 'sky_clouds'], ['cloudFade', 'sky_fade'],
      ['envCapture', 'env', 'capture'], ['envDown', 'env', 'down'], ['envFilter', 'env', 'prefilter'], ['envSH', 'env', 'project'],
      ['ao', 'post_ao'], ['aoSun', 'post_ao', 'sun'], ['aoBlur', 'post_ao', 'blur'], ['sss', 'post_sss'], ['composite', 'post_composite'],
      ['fogInject', 'fogvol', 'inject'], ['fogIntegrate', 'fogvol', 'integrate'], ['taa', 'post_taa'],
      ['bloomDown', 'post_bloom', 'down'], ['bloomUp', 'post_bloom', 'up'], ['meter', 'post_bloom', 'meter'],
    ];
    await Promise.all(list.map(async ([key, name, entry]) => { cp[key] = await gpu.compute(name, entry); }));
    this.cp = cp;

    const finalModule = await gpu.module('post_final');
    this.finalPipeline = await device.createRenderPipelineAsync({
      label: 'final', layout: 'auto', vertex: { module: finalModule, entryPoint: 'vs' },
      fragment: { module: finalModule, entryPoint: 'fs', targets: [{ format: gpu.format }] },
    });
    this.lookBuf = gpu.uniform(16, 'look');
    this.taaOpt = gpu.uniform(16, 'taaOpt');
    this.meterOpt = gpu.uniform(16, 'meterOpt');
    this.sssDir = [gpu.uniform(new Float32Array([1, 0, 0, 0])), gpu.uniform(new Float32Array([0, 1, 0, 0]))];

    this.families = {};
    await Promise.all(families.map(async (name) => { this.families[name] = await this.buildFamily(name, FAMILIES[name]); }));

    const vol = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING;
    this.fogDim = [160, 90, 72];
    this.fogVols = [0, 1].map(() => gpu.texture(160, 90, 'rgba16float', vol, { depth: 72 }));
    this.fogOut = gpu.texture(160, 90, 'rgba16float', vol, { depth: 72 });
    this.fogDummy = gpu.texture(1, 1, 'rgba16float', vol, { depth: 1 });

    gpu.dispatchNow(cp.trans, [gpu.bind(cp.trans, { 0: this.transTex })], 32, 8);
    gpu.dispatchNow(cp.multi, [gpu.bind(cp.multi, { 0: this.multiTex, 1: this.transTex, 2: gpu.linear })], 4, 4);

    if (device.features.has('timestamp-query')) {
      this.query = device.createQuerySet({ type: 'timestamp', count: STAMPS * 2 });
      this.queryBuf = device.createBuffer({ size: STAMPS * 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
      this.queryPool = [];
    }
    this.skyDirty = true;
    this.cloudRow = 0; this.cloudPage = 2;
  }

  async buildFamily(name, def) {
    const { gpu } = this;
    const { device } = gpu;
    const module = await gpu.module(def.shader, def.defines);
    const group1 = device.createBindGroupLayout({ label: `${name}1`, entries: def.bindings });
    const geo = device.createPipelineLayout({ bindGroupLayouts: [this.layoutGeo, group1] });
    const lit = device.createPipelineLayout({ bindGroupLayouts: [this.layoutLit, group1] });
    const vertex = { module, entryPoint: def.vs ?? 'vs', buffers: def.vertex };
    const primitive = { topology: def.topology ?? 'triangle-list', cullMode: def.cull ?? 'back' };
    const out = { layout: group1, def };
    if (def.transparent) {
      out.main = await device.createRenderPipelineAsync({
        label: `${name}.main`, layout: lit, vertex, primitive,
        fragment: { module, entryPoint: 'fsMain', targets: [{ format: 'rgba16float', blend: def.blend }] },
        depthStencil: { format: 'depth32float', depthCompare: 'greater-equal', depthWriteEnabled: false },
      });
      return out;
    }
    const jobs = [
      device.createRenderPipelineAsync({
        label: `${name}.pre`, layout: geo, vertex, primitive,
        fragment: { module, entryPoint: 'fsPre', targets: [{ format: 'rgb10a2unorm' }, { format: 'rg16float' }] },
        depthStencil: { format: 'depth32float', depthCompare: 'greater', depthWriteEnabled: true },
      }).then((p) => { out.pre = p; }),
      device.createRenderPipelineAsync({
        label: `${name}.main`, layout: lit, vertex, primitive,
        fragment: { module, entryPoint: 'fsMain', targets: [{ format: 'rgba16float' }, { format: 'rgba16float', writeMask: def.sss ? GPUColorWrite.ALL : 0 }] },
        depthStencil: { format: 'depth32float', depthCompare: 'equal', depthWriteEnabled: false },
      }).then((p) => { out.main = p; }),
      device.createRenderPipelineAsync({
        label: `${name}.shadow`, layout: geo, vertex,
        primitive: { ...primitive, cullMode: def.shadowCull ?? def.cull ?? 'back' },
        fragment: def.alphaTest ? { module, entryPoint: 'fsShadow', targets: [] } : undefined,
        depthStencil: { format: 'depth32float', depthCompare: 'greater', depthWriteEnabled: true, depthBias: -2, depthBiasSlopeScale: -2.2, depthBiasClamp: -0.01 },
      }).then((p) => { out.shadow = p; }),
    ];
    await Promise.all(jobs);
    return out;
  }

  /** 묶음 1을 만든다. entries는 { 번호: 자원 }. */
  group(family, entries) { return this.gpu.bind(this.families[family].layout, entries); }

  resize(width, height) {
    const w = Math.max(64, Math.round(width * this.scale)), h = Math.max(64, Math.round(height * this.scale));
    const half = height > AO_FULL_ROWS ? 2 : 1; if (this.w === w && this.h === h && this.half === half) return;
    const { gpu, cp } = this;
    for (const t of this.targets ?? []) t.destroy();
    this.w = w; this.h = h; this.half = half;
    this.depth = gpu.target(w, h, 'depth32float');
    this.normal = gpu.target(w, h, 'rgb10a2unorm');
    this.velocity = gpu.target(w, h, 'rg16float');
    this.hdr = gpu.target(w, h, 'rgba16float');
    this.sss = gpu.target(w, h, 'rgba16float');
    this.sssTmp = gpu.storageTexture(w, h, 'rgba16float');
    this.sssOut = gpu.storageTexture(w, h, 'rgba16float');
    this.aoSize = [Math.ceil(w / half), Math.ceil(h / half)]; this.aoVis = gpu.storageTexture(...this.aoSize, 'rgba8unorm'); this.aoSun = gpu.storageTexture(w, h, 'rgba8unorm');
    this.ao = gpu.storageTexture(w, h, 'rgba8unorm');
    this.lit = gpu.target(w, h, 'rgba16float', { storage: true });
    this.history = [0, 1].map(() => gpu.storageTexture(w, h, 'rgba16float'));
    this.bloom = Array.from({ length: BLOOM_LEVELS }, (_, i) => gpu.storageTexture(w >> (i + 1), h >> (i + 1), 'rgba16float'));
    this.bloomUp = Array.from({ length: BLOOM_LEVELS - 1 }, (_, i) => gpu.storageTexture(w >> (i + 1), h >> (i + 1), 'rgba16float'));
    this.targets = [this.depth, this.normal, this.velocity, this.hdr, this.sss, this.sssTmp, this.sssOut, this.aoVis, this.aoSun, this.ao, this.lit, ...this.history, ...this.bloom, ...this.bloomUp];
    this.historyReset = true;

    const F = this.frameBuf;
    const b = (p, e) => gpu.bind(p, e);
    this.bg = {
      ao: b(cp.ao, { 0: F, 1: this.depth, 2: this.normal, 3: this.aoVis }),
      aoSun: b(cp.aoSun, { 0: F, 1: this.depth, 2: this.normal, 3: this.aoSun }),
      aoBlur: b(cp.aoBlur, { 0: F, 1: this.depth, 2: this.normal, 3: this.ao, 4: this.aoVis, 5: this.aoSun }),
      sssX: b(cp.sss, { 0: F, 1: this.depth, 2: this.sss, 3: this.sssTmp, 4: this.sssDir[0] }),
      sssY: b(cp.sss, { 0: F, 1: this.depth, 2: this.sssTmp, 3: this.sssOut, 4: this.sssDir[1] }),
      composite: b(cp.composite, { 0: F, 1: this.depth, 2: this.hdr, 3: this.sssOut, 4: this.lit, 5: this.skyTex, 6: this.cloudTex, 7: gpu.linear, 8: this.fogOut }),
      taa: [0, 1].map((i) => b(cp.taa, { 0: F, 1: this.lit, 2: this.history[1 - i], 3: this.velocity, 4: this.depth, 5: gpu.linear, 6: this.history[i], 7: this.taaOpt })),
      bloomDown: this.bloom.map((t, i) => (i === 0
        ? [0, 1].map((k) => b(cp.bloomDown, { 0: this.history[k], 1: gpu.linear, 2: t }))
        : b(cp.bloomDown, { 0: this.bloom[i - 1], 1: gpu.linear, 2: t }))),
      bloomUp: this.bloomUp.map((t, i) => b(cp.bloomUp, { 0: i === BLOOM_LEVELS - 2 ? this.bloom[i + 1] : this.bloomUp[i + 1], 1: gpu.linear, 2: t, 3: this.bloom[i] })),
      meter: b(cp.meter, { 0: this.bloom[4], 1: gpu.linear, 4: this.expoBuf, 5: this.meterOpt }),
      final: [0, 1].map((i) => gpu.device.createBindGroup({ layout: this.finalPipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: F } }, { binding: 1, resource: this.history[i].createView() }, { binding: 2, resource: this.bloomUp[0].createView() },
        { binding: 3, resource: gpu.linear }, { binding: 4, resource: { buffer: this.expoBuf } }, { binding: 5, resource: { buffer: this.lookBuf } },
      ] })),
    };
    const M = this.materials;
    const litEntries = (ao, scene, depth, fog) => ({
      0: F, 1: gpu.linearRepeat, 2: gpu.linear, 3: gpu.shadowCompare, 4: this.arrayView(this.shadowMap), 5: this.arrayView(M.texA), 6: this.arrayView(M.texB),
      7: ao, 8: this.envTex, 9: this.lightBuf, 10: this.shBuf, 11: this.arrayView(this.lampMap), 12: scene, 13: depth, 14: fog, 15: this.skyTex, 16: this.cloudTex,
    });
    this.dummyDepth ??= gpu.texture(1, 1, 'depth32float', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT);
    this.group0Geo = gpu.bind(this.layoutGeo, { 0: F, 1: gpu.linearRepeat, 5: this.arrayView(M.texA), 6: this.arrayView(M.texB) });
    this.group0Lit = gpu.bind(this.layoutLit, litEntries(this.ao, this.skyTex, this.dummyDepth, this.fogOut));
    this.group0Trans = gpu.bind(this.layoutLit, litEntries(this.ao, this.hdr, this.depth, this.fogOut));
    this.group0Shadow = this.shadowFrame.map((buf) => gpu.bind(this.layoutGeo, { 0: buf, 1: gpu.linearRepeat, 5: this.arrayView(M.texA), 6: this.arrayView(M.texB) }));
    this.bg.fog = [0, 1].map((i) => ({
      inject: b(cp.fogInject, { 0: F, 1: gpu.linear, 2: gpu.shadowCompare, 3: this.arrayView(this.shadowMap), 4: this.lightBuf, 5: this.shBuf, 6: this.fogVols[1 - i], 7: this.fogVols[i] }),
      integrate: b(cp.fogIntegrate, { 0: F, 6: this.fogVols[i], 7: this.fogOut }),
    }));
  }

  // ── 하늘 ───────────────────────────────────────────────────────────
  updateSky(enc, scene, all) {
    const { gpu, cp } = this;
    const s = scene.sun, g = scene.groundBounce, h = scene.horizon;
    gpu.queue.writeBuffer(this.skyUniform, 0, new Float32Array([...s.dir, 0, ...s.color, s.sky, ...g, 0, ...h, 0]));
    const rows = all ? this.cloudSize : 48;
    gpu.queue.writeBuffer(this.sliceUniform, 0, new Uint32Array([this.cloudRow]));
    if (this.cloudRow === 0) this.cloudTime = scene.time; // 한 장은 같은 시각의 구름으로 그린다
    gpu.queue.writeBuffer(this.sliceUniform, 4, new Float32Array([scene.cloud.seed, this.cloudTime, scene.cloud.coverage]));
    gpu.queue.writeBuffer(this.fadeUniform, 0, new Float32Array([this.cloudRow / this.cloudSize, 0, 0, 0]));
    this.bg.skyView ??= gpu.bind(cp.skyView, { 0: this.skyTex, 1: this.transTex, 2: this.multiTex, 3: gpu.linear, 4: this.skyUniform });
    this.bg.clouds ??= this.cloudPages.map((page) => gpu.bind(cp.clouds, { 0: page, 1: this.transTex, 2: this.skyTex, 3: gpu.linear, 4: this.skyUniform, 5: this.sliceUniform }));
    this.bg.fade ??= [0, 1, 2].map((i) => gpu.bind(cp.cloudFade, { 0: this.cloudTex, 1: this.cloudPages[(i + 1) % 3], 2: this.cloudPages[(i + 2) % 3], 3: this.fadeUniform }));
    let p = enc.beginComputePass({ label: 'sky', timestampWrites: this.stamp('sky') });
    p.setPipeline(cp.skyView); p.setBindGroup(0, this.bg.skyView); p.dispatchWorkgroups(32, 24);
    p.setPipeline(cp.clouds); for (const page of all ? [0, 1, 2] : [this.cloudPage]) { p.setBindGroup(0, this.bg.clouds[page]); p.dispatchWorkgroups(this.cloudSize / 8, rows / 8); }
    p.setPipeline(cp.cloudFade); p.setBindGroup(0, this.bg.fade[this.cloudPage]); p.dispatchWorkgroups(this.cloudSize / 8, this.cloudSize / 8);
    p.end();
    this.cloudRow = (this.cloudRow + rows) % this.cloudSize; if (!all && this.cloudRow === 0) this.cloudPage = (this.cloudPage + 1) % 3;
    if (!all && this.cloudRow !== 0) return;

    const mipView = (t, m) => t.createView({ baseMipLevel: m, mipLevelCount: 1 });
    this.mipUniforms ??= Array.from({ length: 6 }, (_, i) => gpu.uniform(new Float32Array([Math.max(0.03, i / 5), 0, 0, 0])));
    this.bg.env ??= {
      capture: gpu.bind(cp.envCapture, { 0: this.skyTex, 1: this.cloudTex, 2: gpu.linear, 3: this.skyUniform, 4: mipView(this.envCapture, 0) }),
      down: [1, 2, 3, 4, 5, 6].map((m) => gpu.bind(cp.envDown, { 2: gpu.linear, 4: mipView(this.envCapture, m), 5: mipView(this.envCapture, m - 1) })),
      filter: [0, 1, 2, 3, 4, 5].map((m) => gpu.bind(cp.envFilter, { 2: gpu.linear, 4: mipView(this.envTex, m), 5: this.envCapture, 7: this.mipUniforms[m] })),
      sh: gpu.bind(cp.envSH, { 2: gpu.linear, 5: this.envCapture, 6: this.shBuf }),
    };
    p = enc.beginComputePass({ label: 'env', timestampWrites: this.stamp('env') });
    p.setPipeline(cp.envCapture); p.setBindGroup(0, this.bg.env.capture); p.dispatchWorkgroups(32, 32);
    p.setPipeline(cp.envDown);
    this.bg.env.down.forEach((g0, i) => { p.setBindGroup(0, g0); p.dispatchWorkgroups(Math.max(1, 16 >> i), Math.max(1, 16 >> i)); });
    p.setPipeline(cp.envFilter);
    this.bg.env.filter.forEach((g0, i) => { p.setBindGroup(0, g0); p.dispatchWorkgroups(Math.max(1, 32 >> i), Math.max(1, 32 >> i)); });
    p.setPipeline(cp.envSH); p.setBindGroup(0, this.bg.env.sh); p.dispatchWorkgroups(1);
    p.end();
  }

  // ── 프레임 정보 ─────────────────────────────────────────────────────
  computeCascades(scene, camera) {
    const L = scene.sun.dir;
    const fwd = camera.forward;
    const f = scene.focus;
    const at = (d) => add(camera.position, mul(fwd, d));
    const spheres = [[f.center, f.radius], [at(5.5), 8], [at(20), 27], [at(80), 110]];
    const up = Math.abs(L[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const x = norm(cross(up, L)), y = cross(L, x);
    return spheres.map(([c, r], i) => {
      const texel = (2 * r) / SHADOW_SIZE;
      const sx = Math.round(dot(c, x) / texel) * texel, sy = Math.round(dot(c, y) / texel) * texel, sz = dot(c, L);
      const near = [170, 170, 240, 420][i], back = [r + 2, r + 10, r + 30, r + 120][i];
      const eye = add(add(mul(x, sx), mul(y, sy)), mul(L, sz + near));
      const view = new Float32Array([x[0], y[0], L[0], 0, x[1], y[1], L[1], 0, x[2], y[2], L[2], 0, -dot(x, eye), -dot(y, eye), -dot(L, eye), 1]);
      return { m: mat4Mul(mat4OrthoRev(r, 0, near + back), view), r, texel, range: near + back, near, center: c };
    });
  }

  packFrame(scene, camera, lights) {
    const d = this.frameData;
    const aspect = this.w / this.h;
    const proj = mat4PerspectiveRevInf(camera.fov, aspect, camera.near);
    const view = mat4LookAt(camera.position, add(camera.position, camera.forward), camera.up ?? [0, 1, 0]);
    const clean = mat4Mul(proj, view);
    const j = HALTON[this.frameIndex % 16];
    const jx = (j[0] * 2) / this.w, jy = (j[1] * 2) / this.h;
    const pj = new Float32Array(proj);
    pj[8] -= jx; pj[9] -= jy; // w = -z 이므로 부호가 뒤집힌다
    const vp = mat4Mul(pj, view);
    // 먼 땅을 맡은 단계 3은 두 장에 한 번만 다시 그리고, 그 사이에는 그릴 때의 행렬로 읽는다. 시야가 한 장에 4m 넘게 옮겨 가면 바로 다시 그린다
    const made = this.computeCascades(scene, camera), last = this.cascades?.[3];
    this.farShadow = !last || this.historyReset || this.frameIndex % 2 === 0 || Math.hypot(...last.center.map((v, i) => v - made[3].center[i])) > 4;
    if (!this.farShadow) made[3] = last;
    this.cascades = made;
    if (this.historyReset) this.prevViewProj = clean;
    d.set(vp, 0); d.set(clean, 16); d.set(this.prevViewProj, 32); d.set(view, 48); d.set(mat4Invert(vp), 64);
    this.cascades.forEach((c, i) => { d.set(c.m, 80 + i * 16); d.set([c.r, c.texel, c.range, 0], 144 + i * 4); });
    d.set([...camera.position, scene.time], 160);
    d.set([...camera.forward, Math.tan(camera.fov / 2)], 164);
    d.set([...scene.sun.dir, this.prevTime ?? scene.time], 168);
    d.set([...scene.sun.color, scene.sun.sky], 172);
    d.set([this.w, this.h, 1 / this.w, 1 / this.h], 176);
    d.set([jx, jy, ...this.prevJitter], 180);
    d.set([this.frameIndex, camera.near, 1, lights], 184);
    d.set([scene.wind.dir[0], 0, scene.wind.dir[1], scene.wind.strength], 188);
    d.set(scene.fog, 192);
    this.gpu.queue.writeBuffer(this.frameBuf, 0, d);
    this.cascades.forEach((c, i) => { d.set(c.m, 0); d[147] = c.texel; this.gpu.queue.writeBuffer(this.shadowFrame[i], 0, d); }); d[147] = 0;
    d.set(vp, 0);
    this.clean = clean; this.jitter = [jx, jy]; this.vp = vp;
  }

  packLights(scene, camera) {
    // 가까운 등불부터 담는다. 그림자가 있는 등불은 가까운 네 개만 그림자를 새로 그린다.
    const list = scene.lights.filter((l) => l.intensity > 0).map((l) => ({ l, d: Math.hypot(l.pos[0] - camera.position[0], l.pos[1] - camera.position[1], l.pos[2] - camera.position[2]) }))
      .filter(({ l, d }) => d - l.radius < 120).sort((a, b) => a.d - b.d).slice(0, MAX_LIGHTS).map((e) => e.l);
    const data = new Float32Array(list.length * (LIGHT_BYTES / 4) || 4);
    const shadows = [];
    list.forEach((l, i) => {
      const o = i * (LIGHT_BYTES / 4);
      let si = -1, m = null;
      if (l.shadow && shadows.length < MAX_LAMP_SHADOWS) {
        si = shadows.length;
        const p = mat4PerspectiveRevInf(2 * Math.acos(l.dir ? Math.max(l.cosOuter, 0.2) : 0.3), 1, 0.12);
        const up = Math.abs(l.dir[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0];
        m = mat4Mul(p, mat4LookAt(l.pos, add(l.pos, l.dir), up));
        shadows.push({ light: l, m });
      }
      data.set([...l.pos, l.radius], o);
      data.set([l.color[0] * l.intensity, l.color[1] * l.intensity, l.color[2] * l.intensity, l.size ?? 0.08], o + 4);
      data.set(l.dir ? [...l.dir, l.cosOuter] : [0, -1, 0, -1], o + 8);
      data.set([si, l.cosInner ?? 1, 0.01, 0], o + 12);
      if (m) data.set(m, o + 16);
    });
    this.gpu.queue.writeBuffer(this.lightBuf, 0, data);
    this.lampShadows = shadows;
    return list.length;
  }

  // ── 그리기 ─────────────────────────────────────────────────────────
  drawList(pass, list, kind) {
    let family = null;
    for (const d of list) {
      const f = this.families[d.family];
      if (f !== family) { pass.setPipeline(f[kind]); family = f; }
      pass.setBindGroup(1, d.group);
      d.vertex.forEach((v, i) => pass.setVertexBuffer(i, v));
      if (d.index) {
        pass.setIndexBuffer(d.index, 'uint32');
        pass.drawIndexed(d.indexCount, d.instances, d.firstIndex, 0, d.firstInstance);
      } else pass.draw(d.indexCount, d.instances, 0, d.firstInstance);
      this.stats.drawCalls++;
      this.stats.triangles += (d.indexCount / 3) * d.instances;
    }
  }

  stamp(name) {
    if (!this.query || this.stampNames.length >= STAMPS) return undefined;
    const i = this.stampNames.push(name) - 1;
    return { querySet: this.query, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 };
  }

  render(scene, camera) {
    const { gpu, cp } = this;
    this.stats.drawCalls = 0; this.stats.triangles = 0; this.stampNames = [];
    const target = gpu.context.getCurrentTexture();
    this.resize(target.width, target.height);
    const lights = this.packLights(scene, camera);
    this.packFrame(scene, camera, lights);
    const enc = gpu.device.createCommandEncoder();
    const k = this.frameIndex & 1;
    this.updateSky(enc, scene, this.skyDirty);
    if (this.skyDirty) { this.skyDirty = false; }

    const order = Object.keys(FAMILIES), byFamily = (list) => list.sort((a, b) => order.indexOf(a.family) - order.indexOf(b.family)); // 거리 안에 든 만여 개를 통째로 정렬하면 CPU를 0.4ms 쓴다. 단계마다 고르고 남은 수백 개만 정렬한다
    const planes = frustumPlanes(this.clean), [px, py, pz] = camera.position;
    const camDist = ({ center: c }) => Math.sqrt((c[0] - px) ** 2 + (c[1] - py) ** 2 + (c[2] - pz) ** 2);
    const inRange = [...scene.drawables].filter((d) => {
      d.aim?.(camera, planes);
      if (!d.visible || !(d.instances > 0) || !(d.indexCount > 0)) return false;
      const q = camDist(d); return q - d.radius < d.maxDistance && q >= d.minDistance;
    });
    const seen = byFamily(inRange.filter((d) => !d.sunOnly && sphereVisible(planes, d.center, d.radius)));
    const opaque = seen.filter((d) => !FAMILIES[d.family].transparent), clear = seen.filter((d) => FAMILIES[d.family].transparent);

    for (let i = 0; i < (this.farShadow ? 4 : 3); i++) {
      const c = this.cascades[i];
      const [lx, ly, lz] = scene.sun.dir, [cx, cy, cz] = c.center;
      const list = byFamily(inRange.filter((d) => {
        if (!d.castShadow || i > d.maxCascade || i < d.minCascade || FAMILIES[d.family].transparent) return false;
        const x = d.center[0] - cx, y = d.center[1] - cy, z = d.center[2] - cz, t = x * lx + y * ly + z * lz;
        const perp = Math.sqrt(Math.max(0, x * x + y * y + z * z - t * t));
        return perp < c.r * 1.42 + d.radius && t > -(c.r * 1.5 + d.radius + 40) && t < c.near + d.radius;
      }));
      const pass = enc.beginRenderPass({ label: `shadow${i}`, colorAttachments: [], timestampWrites: this.stamp(`shadow${i}`), depthStencilAttachment: { view: this.shadowViews[i], depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } });
      pass.setBindGroup(0, this.group0Shadow[i]);
      this.drawList(pass, list, 'shadow');
      pass.end();
    }
    this.lampShadows.forEach(({ light, m }, i) => {
      const d = this.frameData; const keep = d.slice(0, 160); d.set(m, 0); d[147] = -1; light.pos.forEach((x, k) => { d[151 + k * 4] = x; }); // 등불의 그림자라는 표시와 등불의 자리
      gpu.queue.writeBuffer(this.shadowFrame[4 + i], 0, d); d.set(keep, 0);
      const pl = frustumPlanes(m);
      const list = byFamily(inRange.filter((q) => q.castShadow && !FAMILIES[q.family].transparent && !q.sunOnly
        && Math.hypot(q.center[0] - light.pos[0], q.center[1] - light.pos[1], q.center[2] - light.pos[2]) < light.radius + q.radius && sphereVisible(pl, q.center, q.radius)));
      const pass = enc.beginRenderPass({ label: `lamp${i}`, colorAttachments: [], depthStencilAttachment: { view: this.lampViews[i], depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } });
      pass.setBindGroup(0, this.group0Shadow[4 + i]);
      this.drawList(pass, list, 'shadow');
      pass.end();
    });

    {
      const pass = enc.beginRenderPass({ label: 'pre', timestampWrites: this.stamp('pre'), colorAttachments: [
        { view: this.normal.createView(), clearValue: [0.5, 1, 0.5, 1], loadOp: 'clear', storeOp: 'store' },
        { view: this.velocity.createView(), clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' },
      ], depthStencilAttachment: { view: this.depth.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } });
      pass.setBindGroup(0, this.group0Geo);
      this.drawList(pass, opaque, 'pre');
      pass.end();
    }
    const groups = [Math.ceil(this.w / 8), Math.ceil(this.h / 8)];
    const run = (name, jobs) => {
      const p = enc.beginComputePass({ label: name, timestampWrites: this.stamp(name) });
      for (const [pipe, bg, x, y, z = 1] of jobs) { p.setPipeline(pipe); p.setBindGroup(0, bg); p.dispatchWorkgroups(x, y, z); }
      p.end();
    };
    run('ao', [[cp.ao, this.bg.ao, ...this.aoSize.map((n) => Math.ceil(n / 8))], [cp.aoSun, this.bg.aoSun, ...groups], [cp.aoBlur, this.bg.aoBlur, ...groups]]);
    run('fog', [[cp.fogInject, this.bg.fog[k].inject, 40, 23, 18], [cp.fogIntegrate, this.bg.fog[k].integrate, 20, 12]]);
    {
      const pass = enc.beginRenderPass({ label: 'main', timestampWrites: this.stamp('main'), colorAttachments: [
        { view: this.hdr.createView(), clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' },
        { view: this.sss.createView(), clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' },
      ], depthStencilAttachment: { view: this.depth.createView(), depthReadOnly: true } });
      pass.setBindGroup(0, this.group0Lit);
      this.drawList(pass, opaque, 'main');
      pass.end();
    }
    run('sss', [[cp.sss, this.bg.sssX, ...groups], [cp.sss, this.bg.sssY, ...groups]]);
    run('composite', [[cp.composite, this.bg.composite, ...groups]]);
    if (clear.length) {
      clear.sort((a, b) => (b.sortBias ?? 0) - (a.sortBias ?? 0) || camDist(b) - camDist(a));
      const pass = enc.beginRenderPass({ label: 'transparent', timestampWrites: this.stamp('transparent'), colorAttachments: [
        { view: this.lit.createView(), loadOp: 'load', storeOp: 'store' }],
      depthStencilAttachment: { view: this.depth.createView(), depthReadOnly: true } });
      pass.setBindGroup(0, this.group0Trans);
      this.drawList(pass, clear, 'main');
      pass.end();
    }
    gpu.queue.writeBuffer(this.taaOpt, 0, new Float32Array([this.historyReset ? 1 : 0, 0, 0, 0]));
    const K = this.look;
    const dt = clamp(scene.time - (this.prevTime ?? scene.time), 0, 0.1);
    gpu.queue.writeBuffer(this.meterOpt, 0, new Float32Array([this.historyReset ? 1 : 1 - Math.exp(-dt * 1.6), K.exposureMin, K.exposureMax, K.exposure]));
    gpu.queue.writeBuffer(this.lookBuf, 0, new Float32Array([K.fade, K.sharpen, 0, 0]));
    run('taa', [[cp.taa, this.bg.taa[k], ...groups]]);
    const g2 = (i) => [Math.ceil((this.w >> (i + 1)) / 8), Math.ceil((this.h >> (i + 1)) / 8)];
    run('bloom', [
      ...this.bloom.map((_, i) => [cp.bloomDown, i === 0 ? this.bg.bloomDown[0][k] : this.bg.bloomDown[i], ...g2(i)]),
      ...this.bloomUp.map((_, i) => i).reverse().map((i) => [cp.bloomUp, this.bg.bloomUp[i], ...g2(i)]),
      [cp.meter, this.bg.meter, 1, 1],
    ]);
    {
      const pass = enc.beginRenderPass({ label: 'final', timestampWrites: this.stamp('final'), colorAttachments: [{ view: target.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
      pass.setPipeline(this.finalPipeline); pass.setBindGroup(0, this.bg.final[k]); pass.draw(3); pass.end();
    }
    let read = null;
    if (this.query) {
      const n = this.stampNames.length;
      enc.resolveQuerySet(this.query, 0, n * 2, this.queryBuf, 0);
      read = this.queryPool.pop() ?? gpu.device.createBuffer({ size: STAMPS * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      enc.copyBufferToBuffer(this.queryBuf, 0, read, 0, STAMPS * 16);
    }
    gpu.queue.submit([enc.finish()]);
    if (read) {
      const names = this.stampNames.slice();
      read.mapAsync(GPUMapMode.READ).then(() => {
        const t = new BigInt64Array(read.getMappedRange());
        let lo = t[0], hi = t[0];
        names.forEach((nm, i) => {
          const ms = Number(t[i * 2 + 1] - t[i * 2]) / 1e6;
          this.stats.passes[nm] = (this.stats.passes[nm] ?? ms) * 0.9 + ms * 0.1;
          if (t[i * 2] < lo) lo = t[i * 2];
          if (t[i * 2 + 1] > hi) hi = t[i * 2 + 1];
        });
        this.stats.gpuMs = Number(hi - lo) / 1e6;
        read.unmap(); this.queryPool.push(read);
      }).catch(() => {});
    } else { // 카드가 시간을 재 주지 않으면 보낸 때부터 다 그린 때까지로 어림한다
      const sent = performance.now(); gpu.queue.onSubmittedWorkDone().then(() => { this.stats.gpuMs = performance.now() - sent; }).catch(() => {});
    }
    this.prevViewProj = this.clean; this.prevJitter = this.jitter; this.prevTime = scene.time;
    this.historyReset = false; this.frameIndex++;
    this.lastTarget = target;
  }
}
