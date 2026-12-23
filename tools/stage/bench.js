// 정해진 자리마다 한 프레임에 드는 시간을 잰다. grab.js의 setup()이 준 것을 받는다.
//   s.job(() => bench(s, 3840, 2160))  →  s.result에 자리마다 { gpu, gpu95, cpu, cpu95, tris, draws }
const SPOTS = [['들머리', 2.2, -50, 0.05], ['여관 앞', -1, -4, 0.3], ['광장', 4, 24, 0.1], ['광장에서 여관 쪽', 4, 34, 3.1], ['호숫가', 12, 78, 0.1], ['호수를 등지고', 12, 78, 3.2]];
const at = (list, q) => { const s = [...list].sort((a, b) => a - b); return +s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(2); };

export async function bench(S, w = 3840, h = 2160, frames = 150) {
  const { d, game } = S, { renderer } = game, out = {}; d.size(w, h);
  for (const [name, x, z, yaw] of SPOTS) {
    await S.stand(x, z, yaw); const gpu = [], cpu = []; d.hold('KeyW');
    for (let i = 0; i < frames; i++) {
      const t = performance.now(); d.step(); game.render(); const spent = performance.now() - t; await game.gpu.queue.onSubmittedWorkDone(); await new Promise((r) => setTimeout(r));
      if (i >= 30) { cpu.push(spent); gpu.push(renderer.stats.gpuMs); }
    }
    d.hold(); out[name] = { gpu: at(gpu, 0.5), gpu95: at(gpu, 0.95), cpu: at(cpu, 0.5), cpu95: at(cpu, 0.95), tris: +(renderer.stats.triangles / 1e6).toFixed(1), draws: renderer.stats.drawCalls };
  }
  d.size(1280, 720); return out;
}

/** 실제로 1초에 몇 장이 나오는지 잰다. 게임처럼 앞 장이 다 그려지기를 기다리지 않고 두 장까지 겹쳐 보낸다. 화면 주사율에는 묶이지 않는다. */
export async function flow(S, w = 3840, h = 2160, seconds = 5) {
  const { d, game } = S, out = {}; d.size(w, h);
  for (const [name, x, z, yaw] of SPOTS) {
    await S.stand(x, z, yaw); d.hold('KeyW'); const sent = [], gaps = []; let last = 0; const begun = performance.now();
    while (performance.now() - begun < seconds * 1000) { d.step(); game.render(); sent.push(game.gpu.queue.onSubmittedWorkDone().then(() => { const t = performance.now(); if (last && t - begun > 700) gaps.push(t - last); last = t; })); if (sent.length > 1) await sent.shift(); }
    await Promise.all(sent); d.hold(); out[name] = { fps: +(1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length)).toFixed(1), ms95: at(gaps, 0.95), ms99: at(gaps, 0.99) };
  }
  d.size(1280, 720); return out;
}

/** 종류(family)마다 숨겼을 때 줄어드는 시간(ms)을 잰다. 다른 일이 돌고 있으면 흔들리므로 숨긴 때와 아닌 때를 번갈아 잰다. */
export async function cost(S, spot = 1, w = 3840, h = 2160, rounds = 3) {
  const { d, game } = S, { renderer, scene, gpu } = game, [, x, z, yaw] = SPOTS[spot]; d.size(w, h); await S.stand(x, z, yaw);
  const measure = async () => { const list = []; for (let i = 0; i < 22; i++) { d.step(); game.render(); await gpu.queue.onSubmittedWorkDone(); await new Promise((r) => setTimeout(r)); if (i >= 6) list.push(renderer.stats.gpuMs); } return at(list, 0.5); };
  const all = [...scene.drawables], kinds = [...new Set(all.map((o) => o.family))], out = {}; const full = [];
  for (const k of kinds) { let sum = 0; for (let n = 0; n < rounds; n++) { const a = await measure(), mine = all.filter((o) => o.family === k && o.visible !== false); mine.forEach((o) => scene.drawables.delete(o)); const b = await measure(); mine.forEach((o) => scene.drawables.add(o)); sum += a - b; full.push(a); } out[k] = +(sum / rounds).toFixed(2); }
  d.size(1280, 720); return { 전체: at(full, 0.5), ...Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1])) };
}
