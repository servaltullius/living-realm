// 마을의 기억을 이 브라우저에 적고 읽는다. 창이 여럿이면 가장 나중에 적은 창 하나만 이어서 적는다.
import { Memory } from '../sim/memory.js';

const SAVE = 'memory', LOST = 'memory.lost', EVERY = 2; // 기억을 적는 이름, 읽지 못한 기억을 치워 두는 이름, 바뀐 기억을 적는 틈(초)
/** 저장하지 못하는 까닭 */
const WHY = { blocked: '이 창에서는 마을의 기억을 저장할 수 없습니다', elsewhere: '다른 창에서 이 마을을 이어 가거나 지웠습니다. 이 창에서 한 일은 저장되지 않습니다' };

export class Keeper {
  /** store는 core/store.js다. 읽을 수 없는 기억이면 unread가 참이고, 그 글은 치워 둔 다음에만 덮어쓴다. */
  constructor(store) {
    this.store = store; this.text = store.text(SAVE); const memory = Memory.read(this.text); this.unread = !memory; this.lost = memory ? null : this.text; this.memory = memory ?? new Memory(); // text는 이 창이 마지막으로 읽거나 적은 글, lost는 아직 치워 두지 못한 글
    this.saved = -1; this.wait = 0; this.state = 'kept'; // 'kept' 잘 적힘, 'blocked' 적지 못함(되풀이해 본다), 'elsewhere' 다른 창이 맡음, 'forgotten' 지웠음
  }
  /** 저장하지 못하고 있으면 그 까닭, 아니면 null */
  get trouble() { return WHY[this.state] ?? null; }
  get #mine() { return this.state === 'kept' || this.state === 'blocked'; }

  /** 매 장 부른다. 바뀐 기억을 조금 모았다가 적는다. */
  update(dt) { this.wait -= dt; if (this.wait <= 0 && this.memory.changes !== this.saved) this.save(); }
  /** 지금 바로 적는다. 다른 창이 적거나 지운 뒤라면 그대로 둔다. */
  save() {
    this.wait = EVERY; if (!this.check()) return; const { store, memory } = this, text = JSON.stringify(memory); if (this.lost !== null && store.put(LOST, this.lost)) this.lost = null;
    if (this.lost === null && store.put(SAVE, text)) { this.text = text; this.saved = memory.changes; this.state = 'kept'; } else this.state = 'blocked';
  }
  /** 적힌 글이 아직 이 창의 것인가 */
  check() { if (this.#mine && this.store.text(SAVE) !== this.text) this.state = 'elsewhere'; return this.#mine; }
  /** 마을이 주인공을 잊게 한다. 지우지 못했으면 거짓이다. */
  forget() { const { store } = this; if (!store.drop(LOST) || !store.drop(SAVE)) return false; this.state = 'forgotten'; return true; }
}
