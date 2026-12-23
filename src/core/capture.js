// 만드는 동안 화면을 파일로 남기는 도구. 개발 서버(--dev)에서만 동작한다.

/** 압축은 일꾼 하나가 맡는다. 창이 가려지면 화면 쪽의 압축은 1초에 한 번만 돌기 때문이다. */
let worker = null, last = 0; const waiting = new Map();
function press() {
  if (worker) return worker;
  const code = `onmessage = async ({ data: { id, px, w, h, type, url } }) => {
    try { const c = new OffscreenCanvas(w, h); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px), w, h), 0, 0); const r = await fetch(url, { method: 'POST', body: await c.convertToBlob({ type, quality: 0.93 }) }); postMessage({ id, error: r.ok ? null : 'HTTP ' + r.status }); } catch (e) { postMessage({ id, error: String(e) }); }
  };`;
  worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
  worker.onmessage = ({ data }) => { const { done, fail } = waiting.get(data.id); waiting.delete(data.id); if (data.error) fail(new Error(`화면을 저장하지 못했습니다: ${data.error}`)); else done(); };
  return worker;
}

/** 방금 그린 화면을 그림 파일로 만들어 개발 서버에 보낸다. */
export async function saveShot(gpu, texture, name) {
  const { width: w, height: h } = texture, px = await gpu.readTexture(texture, 4);
  if (gpu.format === 'bgra8unorm') for (let i = 0; i < px.length; i += 4) { const t = px[i]; px[i] = px[i + 2]; px[i + 2] = t; }
  for (let i = 3; i < px.length; i += 4) px[i] = 255;
  const id = ++last; const saved = new Promise((done, fail) => waiting.set(id, { done, fail }));
  press().postMessage({ id, px: px.buffer, w, h, type: name.endsWith('.jpg') ? 'image/jpeg' : 'image/png', url: new URL(`/__shot?name=${encodeURIComponent(name)}`, location.href).href }, [px.buffer]);
  await saved; return `${name} ${w}x${h}`;
}
