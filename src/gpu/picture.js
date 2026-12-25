// 그림 한 장을 올리고 작은 단계들을 만든다.

/** image는 ImageBitmap이거나 { width, height, data }(점마다 네 바이트)다. down은 textures.wgsl의 줄이기 계산이다. */
export function picture(gpu, image, down, label) {
  const { width, height } = image, mips = Math.floor(Math.log2(Math.max(width, height))) + 1, U = GPUTextureUsage, t = gpu.texture(width, height, 'rgba8unorm', U.TEXTURE_BINDING | U.STORAGE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT, { mips, label });
  if (image.data) gpu.queue.writeTexture({ texture: t }, image.data, { bytesPerRow: width * 4 }, [width, height]); else gpu.queue.copyExternalImageToTexture({ source: image }, { texture: t, premultipliedAlpha: false }, [width, height]);
  const view = (m) => t.createView({ baseMipLevel: m, mipLevelCount: 1 }); for (let m = 1; m < mips; m++) gpu.dispatchNow(down, [gpu.bind(down, { 0: view(m), 3: view(m - 1), 4: gpu.linear })], Math.ceil(Math.max(1, width >> m) / 8), Math.ceil(Math.max(1, height >> m) / 8)); return t;
}
