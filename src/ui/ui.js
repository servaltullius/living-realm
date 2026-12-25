// 화면 위의 글과 단추. 불러오는 중, 잠깐 멈춤, 조작 안내, 오류를 보여 준다.
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const store = { get(k, d) { try { const v = localStorage.getItem(`living-realm.${k}`); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(`living-realm.${k}`, JSON.stringify(v)); } catch { /* 저장이 막힌 창에서는 이번만 쓴다 */ } } };

export const QUALITY = { auto: '자동', high: '높음', medium: '중간', low: '가벼움' };
const fullWord = () => (document.fullscreenElement ? '창으로 보기' : '전체 화면');
const KEYS = [['W A S D', '걷기'], ['Shift', '뛰기'], ['마우스', '둘러보기'], ['휠', '가까이 · 멀리'], ['F', '맡기기 · 넘겨받기'], ['E', '갈아입기'], ['Esc', '멈춤']];

export class Ui {
  constructor(root) {
    this.root = root; this.settings = { volume: store.get('volume', 0.8), quality: store.get('quality', 'auto') }; this.changed = null; this.resumed = null;
    this.load = el('section', 'load'); this.load.append(el('h1', '', '첫 마을')); this.bar = el('div', 'bar'); this.fill = el('i'); this.bar.append(this.fill); this.bar.setAttribute('role', 'progressbar'); this.word = el('p', 'word', '불러오는 중'); this.word.setAttribute('aria-live', 'polite'); this.load.append(this.bar, this.word); root.append(this.load);
    this.hint = el('p', 'hint'); this.hint.setAttribute('aria-live', 'polite'); this.keys = el('ul', 'keys'); for (const [k, t] of KEYS) { const li = el('li'); li.append(el('kbd', '', k), el('span', '', t)); this.keys.append(li); } root.append(this.hint, this.keys);
    document.addEventListener('fullscreenchange', () => { if (this.full) this.full.textContent = fullWord(); }); // Esc로 빠져나와도 단추의 글이 맞아야 한다
  }
  progress(part, word) { this.fill.style.transform = `scaleX(${part})`; this.bar.setAttribute('aria-valuenow', Math.round(part * 100)); this.word.textContent = word; }
  ready() { this.load.classList.add('gone'); setTimeout(() => this.load.remove(), 1600); this.showKeys(9); }
  showKeys(seconds) { this.keys.classList.add('on'); clearTimeout(this.keyTimer); this.keyTimer = setTimeout(() => this.keys.classList.remove('on'), seconds * 1000); }
  say(text, seconds = 3.2) { this.hint.textContent = text; this.hint.classList.add('on'); clearTimeout(this.hintTimer); this.hintTimer = setTimeout(() => this.hint.classList.remove('on'), seconds * 1000); }
  fail(title, why) { this.load.remove(); this.menu?.remove(); this.menu = null; this.keys.classList.remove('on'); const s = el('section', 'load fail'); s.setAttribute('role', 'alert'); s.append(el('h1', '', title), el('p', 'word', why)); const b = el('button', '', '다시 불러오기'); b.onclick = () => location.reload(); s.append(b); this.root.append(s); b.focus(); }

  get paused() { return !!this.menu; }
  pause() {
    if (this.menu) return; this.keys.classList.remove('on'); const m = (this.menu = el('section', 'menu')); m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', '멈춤'); const box = el('div', 'box'); m.append(box); box.append(el('h2', '', '잠깐 멈춤'));
    const go = el('button', 'main', '계속하기'); go.onclick = () => this.resume(); box.append(go);
    const vol = el('label'); vol.append(el('span', '', '소리')); const range = el('input'); Object.assign(range, { type: 'range', min: 0, max: 1, step: 0.05, value: this.settings.volume }); range.oninput = () => this.set('volume', Number(range.value)); vol.append(range); box.append(vol);
    const q = el('div', 'row'); q.append(el('span', '', '화질')); const set = el('div', 'choices'); for (const [k, t] of Object.entries(QUALITY)) { const b = el('button', '', t); b.setAttribute('aria-pressed', this.settings.quality === k); b.onclick = () => { this.set('quality', k); set.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); }; set.append(b); } q.append(set); box.append(q);
    const full = (this.full = el('button', '', fullWord())); full.onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { this.say('이 창에서는 전체 화면을 켤 수 없습니다'); } }; box.append(full);
    const list = this.keys.cloneNode(true); list.className = 'keys inside'; box.append(list); this.root.append(m); go.focus();
  }
  resume() { this.menu?.remove(); this.menu = null; this.resumed?.(); }
  set(k, v) { this.settings[k] = v; store.set(k, v); this.changed?.(k, v); }
}
