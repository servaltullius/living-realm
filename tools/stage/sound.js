// 소리 무대. 게임이 부르는 그대로 Sound를 굴려, 섞여 들리는 소리를 .shots/<이름>.wav로 뽑는다.
//   (await import('/tools/stage/sound.js')).listen('street')   아무 화면에서나 부를 수 있다. 장면은 아래 SCENES에 있다
import { Sound } from '../../src/audio/sound.js';
import { Random } from '../../src/core/random.js';
import { BUILDINGS, LAKE, PROPS, fromBuilding } from '../../src/world/layout.js';

/** 24비트 WAV. */
export function encodeWav(channels, rate) {
  const n = channels[0].length, c = channels.length, bytes = new Uint8Array(44 + n * c * 3), v = new DataView(bytes.buffer), text = (at, s) => { for (let i = 0; i < 4; i++) bytes[at + i] = s.charCodeAt(i); };
  text(0, 'RIFF'); v.setUint32(4, bytes.length - 8, true); text(8, 'WAVE'); text(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, c, true); v.setUint32(24, rate, true); v.setUint32(28, rate * c * 3, true); v.setUint16(32, c * 3, true); v.setUint16(34, 24, true); text(36, 'data'); v.setUint32(40, n * c * 3, true);
  for (let i = 0, at = 44; i < n; i++) for (let k = 0; k < c; k++, at += 3) { const x = Math.round(Math.max(-1, Math.min(1, channels[k][i])) * 8388607); bytes[at] = x & 255; bytes[at + 1] = (x >> 8) & 255; bytes[at + 2] = (x >> 16) & 255; } return bytes;
}

/** 걷는 길은 [x, z], 멈춤은 숫자(초), 낱말은 그 자리에서 일어나는 일이다. */
const SCENES = {
  street: { night: 0.15, wind: 0.5, path: [[2.2, -50], [3, -26], [-1, -6], [-1.4, 2]] },
  inn: { night: 0.3, wind: 0.35, path: [[1.4, 24], [-1, 28], 'door', [-5.5, 33], 9, [3, 34], 4], folk: [{ at: [-6.5, 28.5], woman: false }, { at: [-5.6, 28.9], woman: true }] },
  lake: { night: 0.4, wind: 0.4, path: [[12, 72], [16, 92], [17, 99], [17, 107], 7] },
  night: { night: 0.85, wind: 0.25, path: [6, [-24, 24], [-30, 26], 18], from: [-20, 21] },
  gale: { night: 0.2, wind: 1, path: [4, [6.5, -20], 16], from: [3, -28] },
  run: { night: 0.1, wind: 0.4, speed: 3.6, path: [[3, 40], [6, 50], [12, 72]] },
  grove: { night: 0.1, wind: 0.6, path: [[-9, 60], [-3.4, 66], [6, 72], 5], from: [-14, 54] },
};
const PLACES = (h) => { const at = (id, up) => { const b = BUILDINGS.find((q) => q.id === id), [x, z] = fromBuilding(b, 0, b.d / 2 - 0.5); return [x, h(x, z) + up, z]; }, w = PROPS.find((p) => p.kind === 'well').at; return { inn: at('inn', 1.6), smithy: at('smithy', 0.9), lake: [17, LAKE.level, LAKE.shoreZ], well: [w[0], h(...w) + 0.8, w[1]] }; };

/** 장면 하나를 소리로 뽑는다. quiet에 적은 것(예: 'footstep')은 부르지 않는다. */
export async function listen(name, { seconds, quiet = [], file = `snd_mix_${name}.wav`, seed = 0, warm = 0 } = {}) {
  const { heightAt, groundKind } = await import('../../src/world/terrain.js'), S = SCENES[name], speed = S.speed ?? 1.35, beat = speed > 2 ? 1 / 2.75 : 1 / 1.9, r = new Random(77 + seed), moves = []; let at = S.from ?? S.path[0], t = 0;
  for (const p of S.path) { if (typeof p === 'number') { moves.push({ t, end: (t += p), a: at, b: at }); } else if (typeof p === 'string') moves.push({ t, end: t, does: p }); else { const d = Math.hypot(p[0] - at[0], p[1] - at[1]); if (d > 0.01) moves.push({ t, end: (t += d / speed), a: at, b: p, walk: true }); at = p; } }
  const long = seconds ?? t, rate = 48000, ctx = new OfflineAudioContext(2, Math.ceil(long * rate), rate), sound = new Sound(), began = performance.now(); sound.open(ctx); await sound.baked; const baked = Math.round(performance.now() - began); sound.setVolume(1); for (let i = 0; i < seed; i++) sound.r.next(); sound.clock = warm;
  const places = PLACES(heightAt), dt = 1 / 60; let step = 0, i = 0, face = [0, 1]; const update = () => {
    const now = ctx.currentTime; while (i < moves.length - 1 && now >= moves[i].end) { if (moves[i].does === 'door' && !moves[i].done) { sound.door(places.inn); moves[i].done = true; } i++; } const m = moves[i], u = m.end > m.t ? Math.min(1, (now - m.t) / (m.end - m.t)) : 1, a = m.a ?? at, b = m.b ?? at, x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u, y = heightAt(x, z);
    if (m.walk) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = 0.04; face = [face[0] + ((b[0] - a[0]) / l - face[0]) * k, face[1] + ((b[1] - a[1]) / l - face[1]) * k]; if (now >= step && !quiet.includes('footstep')) { sound.footstep({ pos: [x, y, z], surface: S.surface ?? groundKind(x, z), strength: speed > 2 ? 0.9 : 0.55, run: speed > 2, self: true }); step = Math.max(step, now - dt) + beat * (1 + r.bell() * 0.04); } }
    const f = Math.hypot(...face); sound.update({ dt, time: now + seed * 100, listener: { pos: [x - (face[0] / f) * 3.2, y + 1.7, z - (face[1] / f) * 3.2], forward: [face[0] / f, 0, face[1] / f] }, places, night: S.night, wind: S.wind }); for (const [k, p] of (S.folk ?? []).entries()) sound.murmur([p.at[0], heightAt(...p.at) + 1.5, p.at[1]], now % 14 < 12 && Math.floor(now / 3.5) % 2 === k, { id: k, woman: p.woman });
  };
  const next = (when) => { if (when < long - 0.02) ctx.suspend(when).then(() => { update(); next(when + dt); ctx.resume(); }); }; next(0); const out = await ctx.startRendering(), drawn = Math.round(performance.now() - began - baked), body = encodeWav([out.getChannelData(0), out.getChannelData(1)], rate);
  await fetch(`/__shot?name=${encodeURIComponent(file)}`, { method: 'POST', body }); return { file, seconds: long, bakedMs: baked, renderMs: drawn };
}

export async function show(world, scene, lr) { lr.listen = listen; }
