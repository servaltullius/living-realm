// 화면 위의 글과 단추. 불러오는 중, 잠깐 멈춤, 조작 안내, 오류를 보여 준다.
import { store } from '../core/store.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export const QUALITY = { auto: '자동', high: '높음', medium: '중간', low: '가벼움' };
const fullWord = () => (document.fullscreenElement ? '창으로 보기' : '전체 화면');
const KEYS = [['W A S D', '걷기'], ['Shift', '뛰기'], ['마우스', '둘러보기'], ['휠', '가까이 · 멀리'], ['E', '말 걸기 · 앉기 · 두드리기'], ['F', '맡기기 · 넘겨받기'], ['C', '갈아입기'], ['Esc', '멈춤']];

export class Ui {
  constructor(root) {
    this.root = root; this.settings = { volume: store.get('volume', 0.8), quality: store.get('quality', 'auto') }; this.changed = null; this.resumed = null; this.picked = null; this.forget = null; // picked(차례)는 대답을 마우스로 골랐을 때, forget()은 기억을 지울 때 부른다
    this.load = el('section', 'load'); this.load.append(el('h1', '', '첫 마을')); this.bar = el('div', 'bar'); this.fill = el('i'); this.bar.append(this.fill); this.bar.setAttribute('role', 'progressbar'); this.word = el('p', 'word', '불러오는 중'); this.word.setAttribute('aria-live', 'polite'); this.load.append(this.bar, this.word); root.append(this.load);
    this.hint = el('p', 'hint'); this.hint.setAttribute('aria-live', 'polite'); this.keys = el('ul', 'keys'); for (const [k, t] of KEYS) { const li = el('li'); li.append(el('kbd', '', k), el('span', '', t)); this.keys.append(li); }
    this.world = el('div', 'world'); this.tags = new Map(); this.todo = el('ul', 'todo'); this.todoText = ''; this.talk = el('section', 'talk'); this.talk.setAttribute('aria-label', '대화'); this.who = el('h2'); this.role = el('span', 'role'); this.said = el('p', 'said'); this.said.setAttribute('aria-live', 'polite'); this.answers = el('ol', 'answers'); const head = el('header'); head.append(this.who, this.role); this.talk.append(head, this.said, this.answers); this.shown = null;
    root.append(this.world, this.todo, this.talk, this.hint, this.keys);
    document.addEventListener('fullscreenchange', () => { if (this.full) this.full.textContent = fullWord(); }); // Esc로 빠져나와도 단추의 글이 맞아야 한다
  }
  progress(part, word) { this.fill.style.transform = `scaleX(${part})`; this.bar.setAttribute('aria-valuenow', Math.round(part * 100)); this.word.textContent = word; }
  ready() { this.load.classList.add('gone'); setTimeout(() => this.load.remove(), 1600); this.showKeys(9); }
  showKeys(seconds) { this.keys.classList.add('on'); clearTimeout(this.keyTimer); this.keyTimer = setTimeout(() => this.keys.classList.remove('on'), seconds * 1000); }
  say(text, seconds = 3.2) { this.hint.textContent = text; this.hint.classList.add('on'); clearTimeout(this.hintTimer); this.hintTimer = setTimeout(() => this.hint.classList.remove('on'), seconds * 1000); }
  fail(title, why) { this.load.remove(); this.menu?.remove(); this.menu = null; this.keys.classList.remove('on'); const s = el('section', 'load fail'); s.setAttribute('role', 'alert'); s.append(el('h1', '', title), el('p', 'word', why)); const b = el('button', '', '다시 불러오기'); b.onclick = () => location.reload(); s.append(b); this.root.append(s); b.focus(); }

  // ── 마을과 주고받는 글 ──
  /** 매 장 부른다. meeting은 Encounter, view는 카메라다. 바뀐 것만 고친다. */
  meet(meeting, view) { this.showTalk(meeting.panel); this.showTags(meeting.tags(), view, meeting.head); const text = meeting.goals.join('\n'); if (text !== this.todoText) { this.todoText = text; this.todo.classList.toggle('on', !!text); if (text) this.todo.replaceChildren(...text.split('\n').map((t) => el('li', '', t))); } }
  showTalk(p) {
    const was = this.shown; this.shown = p; this.root.classList.toggle('talking', !!p); this.talk.classList.toggle('on', !!p); if (!p) return; const mine = p.chosen !== null, line = mine ? p.choices[p.chosen] : p.text;
    if (was?.name !== p.name || was?.text !== p.text || (was?.chosen ?? null) !== p.chosen) { this.who.textContent = mine ? '나' : p.name; this.role.textContent = mine ? '' : p.role; this.said.textContent = line; this.talk.classList.toggle('mine', mine); this.answers.replaceChildren(...(mine ? [] : p.choices).map((t, i) => { const li = el('li'), b = el('button'); b.tabIndex = -1; b.append(el('kbd', '', String(i + 1)), el('span', '', t)); b.onpointerdown = (e) => { e.preventDefault(); this.picked?.(i); }; li.append(b); return li; })); }
    [...this.answers.children].forEach((li, i) => li.classList.toggle('at', i === p.at));
  }
  /** 세계의 자리에 붙는 글을 화면 자리로 옮긴다. 갈 곳(goal)이 화면 밖이면 가장자리에 붙인다. 주인공의 머리(head)를 덮을 글은 그 위로 올린다. */
  showTags(list, { position, forward: f, fov }, head) {
    const flat = Math.hypot(f[0], f[2]) || 1, r = [-f[2] / flat, 0, f[0] / flat], u = [-(f[0] * f[1]) / flat, flat, -(f[2] * f[1]) / flat], k = innerHeight / 2 / Math.tan(fov / 2), live = new Set();
    const spot = (at) => { const d = at.map((v, i) => v - position[i]), z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2], right = d[0] * r[0] + d[2] * r[2], far = Math.max(z, 0.05); return { z, right, x: innerWidth / 2 + (right / far) * k, y: innerHeight / 2 - ((d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / far) * k, big: k / far }; };
    const hero = spot(head), wide = hero.big * 0.13;
    for (const { key, kind, at, name, text } of list) {
      let { z, right, x, y } = spot(at);
      if (kind === 'goal') { if (z < 0.05) x = right < 0 ? -1 : innerWidth + 1; const edge = x < 70 || x > innerWidth - 70; x = Math.min(innerWidth - 70, Math.max(70, x)); y = edge && z < 0.05 ? innerHeight * 0.45 : Math.min(innerHeight * 0.8, Math.max(70, y - 26)); } else if (z < 0.05) continue; else { y -= 10; if (hero.z > 0.05 && Math.abs(x - hero.x) < wide + 90 && y > hero.y - wide && y < hero.y + wide + 60) y = hero.y - wide * 1.3; }
      live.add(key); let t = this.tags.get(key); if (!t) { t = { e: el('div', `tag ${kind}`), text: null }; this.tags.set(key, t); this.world.append(t.e); requestAnimationFrame(() => t.e.classList.add('on')); }
      const all = `${name}|${text}`; if (t.text !== all) { t.text = all; t.e.replaceChildren(...(kind === 'act' ? [el('kbd', '', 'E')] : []), ...(name ? [el('b', '', name)] : []), ...(text ? [el('span', '', text)] : [])); } t.e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
    for (const [key, t] of this.tags) if (!live.has(key)) { this.tags.delete(key); t.e.classList.remove('on'); setTimeout(() => t.e.remove(), 260); }
  }

  get paused() { return !!this.menu; }
  /** trouble은 메뉴에 적어 둘 걱정거리다. 없으면 null이다. */
  pause(trouble = null) {
    if (this.menu) return; this.keys.classList.remove('on'); const m = (this.menu = el('section', 'menu')); m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', '멈춤'); const box = el('div', 'box'); m.append(box); box.append(el('h2', '', '잠깐 멈춤')); if (trouble) box.append(el('p', 'trouble', trouble));
    const go = el('button', 'main', '계속하기'); go.onclick = () => this.resume(); box.append(go);
    const vol = el('label'); vol.append(el('span', '', '소리')); const range = el('input'); Object.assign(range, { type: 'range', min: 0, max: 1, step: 0.05, value: this.settings.volume }); range.oninput = () => this.set('volume', Number(range.value)); vol.append(range); box.append(vol);
    const q = el('div', 'row'); q.append(el('span', '', '화질')); const set = el('div', 'choices'); for (const [k, t] of Object.entries(QUALITY)) { const b = el('button', '', t); b.setAttribute('aria-pressed', this.settings.quality === k); b.onclick = () => { this.set('quality', k); set.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); }; set.append(b); } q.append(set); box.append(q);
    const full = (this.full = el('button', '', fullWord())); full.onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { this.say('이 창에서는 전체 화면을 켤 수 없습니다'); } }; box.append(full);
    const reset = el('button', 'quiet', '기억을 지우고 새로 시작하기'); let sure = false; reset.onclick = () => { if (sure) { this.forget?.(); return; } sure = true; reset.textContent = '한 번 더 누르면 마을 사람들이 나를 모두 잊습니다'; reset.classList.add('warn'); }; reset.onblur = () => { sure = false; reset.textContent = '기억을 지우고 새로 시작하기'; reset.classList.remove('warn'); }; box.append(reset);
    const list = this.keys.cloneNode(true); list.className = 'keys inside'; box.append(list); this.root.append(m); go.focus();
  }
  resume() { this.menu?.remove(); this.menu = null; this.resumed?.(); }
  set(k, v) { this.settings[k] = v; store.set(k, v); this.changed?.(k, v); }
}
