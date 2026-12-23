// 게임을 한 장씩 굴리며 그림과 소리를 같은 시각에 맞춰 뽑는다. 창이 가려져 있어도, 그리기가 느려도 결과는 같다.
//   s.job(() => record(s, 'street', 30))  →  .shots/street_0000.jpg … 와 street.wav. 묶기: python tools/film.py street
import { Sound } from '/src/audio/sound.js';
import { saveShot } from '/src/core/capture.js';
import { encodeWav } from './sound.js';

const STEP = 1 / 60, RATE = 48000;

/** each(초)로 장마다 누를 단추나 시선을 바꾼다. 한 번 걸러 한 장씩 남긴다(30장/초). pictures를 끄면 그리지 않고 소리만 빨리 뽑는다. */
export async function record(S, name, seconds, each, { pictures = true } = {}) {
  const { d, game } = S, { gpu, renderer, noises } = game, live = noises.sound, ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE), sound = new Sound(); sound.open(ctx); await sound.baked; sound.setVolume(live.volume); noises.sound = sound;
  const count = Math.floor(seconds / STEP) - 1; let failed = null; renderer.historyReset = true;
  const next = (i) => ctx.suspend(i * STEP).then(async () => {
    try { each?.(i * STEP); d.step(STEP); if (pictures) { game.render(); if (i % 2) await saveShot(gpu, renderer.lastTarget, `${name}_${String(i >> 1).padStart(4, '0')}.jpg`); else await gpu.queue.onSubmittedWorkDone(); } } catch (e) { failed = e; }
    if (i < count && !failed) next(i + 1); ctx.resume();
  });
  next(0); const out = await ctx.startRendering(); noises.sound = live; if (failed) throw failed;
  await fetch(`/__shot?name=${name}.wav`, { method: 'POST', body: encodeWav([out.getChannelData(0), out.getChannelData(1)], RATE) }); return { name, frames: count >> 1, seconds };
}
