// 켜진 게임(index.html?debug)에서 주인공을 사람이나 문 곁에 바로 세운다. 대화와 부탁을 눈으로 볼 때 쓴다. 개발 서버에서만 쓴다.
//   const m = (await import('/tools/stage/meet.js')).meet(window.game)
//   const s = await (await import('/tools/stage/meet.js')).story(window.game); s.by('fisher'); await s.d.run(1); await s.snap('fisher.jpg')      손으로 굴리며 글까지 얹어 찍는다
import { drive } from './drive.js';

export function meet({ game }) {
  /** [x, z]에서 way(rad) 쪽으로 far(m) 떨어진 곳에 서서 그쪽을 본다. */
  const put = ([x, z], way, far) => {
    const p = game.player, [px, pz] = game.space.push(x + Math.sin(way) * far, z + Math.cos(way) * far, 0.34, []); p.part(); p.auto = false; p.drop(); p.idle = -60; p.pos = [px, game.space.heightAt(px, pz), pz]; p.yaw = Math.atan2(x - px, z - pz); p.speed = 0; p.vel = [0, 0]; game.camera.cut(p.yaw); game.camera.mine = 20; return p.pos;
  };
  return {
    /** 그 사람 앞에 선다. 집 안에 있으면 그 문 앞에 선다. */
    by(id, far = 1.8, turn = 0) { const m = game.village.mind(id), door = m.inside && game.village.doors[m.inside]; if (door) put([door.pos[0], door.pos[2]], door.yaw, 1.9); else put(m.body.body, m.body.yaw + turn, far); return { id, inside: m.inside, action: m.body.action, carry: m.body.carry }; },
    at(x, z, way = 0, far = 1.6) { return put([x, z], way, far); },
    get state() { const e = game.encounter, { memory, minds } = game.village; return { focus: e.focus && `${e.focus.kind} ${e.focus.id}`, talk: e.panel, lines: minds.filter((m) => m.body.line).map((m) => `${m.def.id}: ${m.body.line}`), stages: memory.stages, carry: game.player.carry, known: Object.fromEntries(minds.map((m) => [m.def.id, memory.view(m.def.id).map((k) => `${k.deed.favor} ${k.deed.kind} ${k.how}${k.from ? ` ${k.from}` : ''}`)])) }; },
  };
}

/** 게임을 손으로 굴리며 화면의 글까지 얹어 찍는다. 창 크기는 w×h로 맞춘다. */
export async function story(world, w = 1280, h = 720) {
  const view = world.canvas.ownerDocument.defaultView, doc = view.document; if (view.frameElement) Object.assign(view.frameElement.style, { width: `${w}px`, height: `${h}px` });
  const m = meet(world), d = await drive(world), { game, ui, gpu } = world, css = (await (await fetch(new URL('src/ui/ui.css', doc.baseURI))).text()) + '.load { display: none !important; } #ui * { transition: none !important; }'; game.renderer.look.fade = 1; d.size(w, h);
  /** 지금 화면에 뜬 글을 그림으로 */
  const words = async () => {
    const copy = ui.root.cloneNode(true); for (const [i, e] of [...ui.root.querySelectorAll('input')].entries()) copy.querySelectorAll('input')[i].setAttribute('value', e.value);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml"><style>${css.replace(/[<&]/g, (c) => `&#${c.charCodeAt(0)};`)}</style>${new XMLSerializer().serializeToString(copy)}</div></foreignObject></svg>`, img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; await img.decode(); return img;
  };
  return Object.assign(m, {
    d, async snap(name, frames = 16) {
      for (let i = 0; i < frames; i++) { d.step(); game.render(); if (i < frames - 1) await gpu.queue.onSubmittedWorkDone(); } ui.meet(game.encounter, game.view); for (const e of [...ui.world.children]) if ([...ui.tags.values()].some((t) => t.e === e)) e.classList.add('on'); else e.remove();
      const tex = game.renderer.lastTarget, px = await gpu.readTexture(tex, 4); if (gpu.format === 'bgra8unorm') for (let i = 0; i < px.length; i += 4) { const t = px[i]; px[i] = px[i + 2]; px[i + 2] = t; } for (let i = 3; i < px.length; i += 4) px[i] = 255;
      const c = new OffscreenCanvas(w, h), x = c.getContext('2d'); x.putImageData(new ImageData(new Uint8ClampedArray(px.buffer), tex.width, tex.height), 0, 0); x.drawImage(await words(), 0, 0);
      const r = await fetch(`/__shot?name=${encodeURIComponent(name)}`, { method: 'POST', body: await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 }) }); if (!r.ok) throw new Error(`화면을 저장하지 못했습니다: HTTP ${r.status}`); return m.state;
    },
    /** 단추를 누르고 seconds만큼 굴린다. */
    async press(key, seconds = 0.5) { d.press(key); await d.run(seconds); return m.state; },
    /** when()이 참이 될 때까지 굴린다. 끝내 안 되면 던진다. */
    async until(when, most, what) { for (let t = 0; t < most; t += 0.25) { if (when()) return t; await d.run(0.25); } throw new Error(`${most}초 안에 ${what}`); },
    /** 대화에서 n번째 대답을 고르고 상대의 다음 말까지 기다린다. */
    async answer(n) { const was = game.encounter.talk; await d.run(0.4); game.encounter.choose(n); await d.run(3); return { over: !game.encounter.talk || game.encounter.talk !== was, ...m.state }; },
  });
}
