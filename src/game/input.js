// 키보드, 마우스, 게임패드. 매 프레임 read()가 움직임과 시선을 돌려준다.
import { clamp } from '../core/math.js';

const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const DEAD = 0.16;

export class Input {
  constructor(canvas) {
    this.canvas = canvas; this.down = new Set(); this.turn = [0, 0]; this.wheel = 0; this.pressed = new Set(); this.dragging = false; this.any = null; this.paused = false;
    const on = (t, e, f, o) => t.addEventListener(e, f, o);
    on(window, 'keydown', (e) => { if (e.ctrlKey || e.altKey || e.metaKey) return; if (!this.paused && (MOVE[e.code] || e.code === 'Space' || e.code === 'Tab')) e.preventDefault(); if (!e.repeat) this.pressed.add(e.code); this.down.add(e.code); this.any?.(); });
    on(window, 'keyup', (e) => this.down.delete(e.code)); on(window, 'blur', () => { this.down.clear(); this.dragging = false; });
    on(window, 'pointerdown', () => this.any?.()); on(canvas, 'pointerdown', (e) => { if (this.paused || e.button > 2) return; if (this.locked && e.button === 0) this.pressed.add('Click'); this.dragging = true; canvas.focus(); if (e.pointerType === 'mouse' && !this.locked) canvas.requestPointerLock?.({ unadjustedMovement: true })?.catch?.(() => canvas.requestPointerLock()?.catch?.(() => {})); else canvas.setPointerCapture?.(e.pointerId); });
    on(window, 'pointerup', () => { this.dragging = false; }); on(canvas, 'contextmenu', (e) => e.preventDefault());
    on(window, 'pointermove', (e) => { if (this.locked || this.dragging) { const k = 0.0021; this.turn[0] -= clamp(e.movementX, -300, 300) * k; this.turn[1] += clamp(e.movementY, -300, 300) * k; } });
    on(canvas, 'wheel', (e) => { e.preventDefault(); const far = e.deltaY * (e.deltaMode === 1 ? 33 : 1); this.wheel += Math.sign(far) * Math.min(1, Math.abs(far) / 100); }, { passive: false });
  }
  get locked() { return document.pointerLockElement === this.canvas; }
  release() { if (this.locked) document.exitPointerLock(); }
  /** any()는 키나 마우스나 게임패드를 건드린 순간마다 불린다. 돌려주는 값은 { move:[오른쪽, 앞] 길이 0..1, run, turn:[좌우, 위아래] 라디안, zoom, wheel, pressed:Set }. zoom은 휠과 게임패드를 합친 것이고, wheel은 휠만이며 한 칸이 1이다. 마우스를 잡고 있을 때의 왼쪽 단추는 pressed에 Click으로 들어간다. */
  read(dt) {
    let x = 0, y = 0; for (const k of this.down) if (MOVE[k]) { x += MOVE[k][0]; y += MOVE[k][1]; } let run = this.down.has('ShiftLeft') || this.down.has('ShiftRight'); const turn = this.turn, pressed = this.pressed; const { wheel } = this; let zoom = wheel; this.turn = [0, 0]; this.wheel = 0; this.pressed = new Set();
    for (const p of navigator.getGamepads?.() ?? []) {
      if (!p?.connected || p.mapping !== 'standard') continue; const stick = (i) => { const a = p.axes[i], b = p.axes[i + 1], l = Math.hypot(a, b); if (l < DEAD) return [0, 0]; const k = Math.min(1, (l - DEAD) / (1 - DEAD)) / l; return [a * k, b * k]; };
      const [mx, my] = stick(0), [tx, ty] = stick(2); x += mx; y -= my; turn[0] -= tx * Math.abs(tx) * 3.0 * dt; turn[1] += ty * Math.abs(ty) * 2.0 * dt; run ||= p.buttons[7]?.value > 0.3 || p.buttons[10]?.pressed; zoom += ((p.buttons[13]?.pressed ? 1 : 0) - (p.buttons[12]?.pressed ? 1 : 0)) * dt * 4;
      const was = (this.pad ??= {})[p.index] ?? []; const names = { 0: 'KeyE', 2: 'KeyC', 3: 'KeyF', 9: 'Escape', 12: 'ArrowUp', 13: 'ArrowDown' }; for (const b in names) if (p.buttons[b]?.pressed && !was[b]) pressed.add(names[b]); const busy = !!(mx || my || tx || ty) || p.buttons.some((b) => b.pressed); if (busy && !was.busy) this.any?.(); this.pad[p.index] = Object.assign(p.buttons.map((b) => b.pressed), { busy });
    }
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    return this.paused ? { move: [0, 0], run: false, turn: [0, 0], zoom: 0, wheel: 0, pressed } : { move: [x, y], run, turn, zoom, wheel, pressed };
  }
}
