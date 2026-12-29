// 무엇이 언제 어디서 소리를 내는지 정한다. 소리를 만들고 섞는 일은 audio/sound.js가 한다.
import { Sound } from '../audio/sound.js';
import { groundKind, heightAt } from '../world/terrain.js';
import { BUILDINGS, LAKE } from '../world/layout.js';
import { FOLK } from '../human/looks.js';
import { saturate, wrapAngle } from '../core/math.js';

const NIGHT = 0.42; // 해 질 녘의 어두움(0 낮, 1 밤). 새소리와 풀벌레가 함께 들린다
const BREEZE = 0.42; // 화면의 바람(sky.js의 strength)을 소리의 바람(0 고요, 1 센 바람)으로 바꾸는 비율. 잎과 망토가 살랑이는 만큼만 들린다
const TOOL_REACH = 0.7; // 연장이 닿는 곳은 몸에서 이만큼 앞이다(m)

export class Noises {
  constructor(game) {
    this.game = game; this.sound = new Sound(); const { player, folk, town } = game;
    const at = (id) => { const [x, z] = BUILDINGS.find((b) => b.id === id).at; return [x, heightAt(x, z) + 1.6, z]; }; this.places = { inn: at('inn'), smithy: at('smithy'), lake: [0, LAKE.level, LAKE.shoreZ] };
    player.motion.onStep = (s) => this.step(s, true); this.facing = player.yaw; this.seated = false;
    this.folk = (folk?.list ?? []).map((r) => { r.motion.onStep = (s) => this.step(s, false); r.act.onHit = (tool) => this.hit(tool, r.data); return { r, woman: (FOLK[r.data.id].shape.feminine ?? 0) > 0.5, talking: false, inside: !r.data.visible }; });
    this.town = town; this.doors = Object.values(town.doors).map((d) => d.pos);
  }
  /** 첫 조작 뒤에 부른다. 브라우저는 그 전에 소리를 내지 못하게 한다. */
  start() { return this.sound.start(); }
  /** 브라우저가 소리를 막고 있는가 */
  get asleep() { return this.sound.ctx?.state === 'suspended'; }
  setVolume(v) { this.sound.setVolume(v); }
  pause(on) { this.sound.pause(on); }
  end() { this.sound.end(); }

  step({ pos, speed, run }, self) {
    const [x, , z] = pos; this.sound.footstep({ pos, self, run, strength: saturate(0.25 + speed * 0.28), surface: this.town.floorAt(x, z) > heightAt(x, z) ? 'wood' : groundKind(x, z) });
  }
  hit(tool, { pos, yaw }) { const x = pos[0] + Math.sin(yaw) * TOOL_REACH, z = pos[1] + Math.cos(yaw) * TOOL_REACH; this.sound.tool(tool, [x, this.game.space.heightAt(x, z) + (tool === 'hammer' ? 0.9 : 0.05), z]); }

  knock(pos) { this.sound.knock(pos); }
  winch(pos) { return this.sound.winch(pos); }
  pour(pos) { this.sound.pour(pos); }

  update(dt) {
    const { game, sound } = this, { player, camera } = game;
    // 자리에 앉고 일어날 때, 몸을 크게 돌릴 때 옷이 스친다
    const turn = Math.abs(wrapAngle(player.yaw - this.facing)); if (turn > 1.1 || !!player.seat !== this.seated) { if (player.speed < 1) sound.cloth(player.seat ? 0.9 : 0.6); this.facing = player.yaw; this.seated = !!player.seat; } else if (player.speed > 1) this.facing = player.yaw;
    for (const f of this.folk) {
      const { data, head } = f.r; if (data.visible === f.inside) { f.inside = !data.visible; const [x, z] = data.pos, near = this.doors.reduce((a, d) => (Math.hypot(d[0] - x, d[2] - z) < Math.hypot(a[0] - x, a[2] - z) ? d : a)); if (Math.hypot(near[0] - x, near[2] - z) < 3) sound.door([near[0], near[1] + 1.1, near[2]]); }
      const talking = data.visible && (data.action === 'talk' || data.action === 'sit' || data.attending || data.line) && data.gesture > 0.1; if (talking || f.talking) sound.murmur(head, talking, { id: data.id, woman: f.woman }); f.talking = talking;
    }
    const speaking = game.encounter.speaking; if (speaking || this.speaking) sound.murmur(game.village.heroHead, speaking, { id: 'hero', woman: true }); this.speaking = speaking;
    sound.update({ dt, time: game.time, listener: { pos: camera.view.position, forward: camera.view.forward }, places: this.places, night: NIGHT, wind: saturate(game.scene.wind.strength * BREEZE) });
  }
}
