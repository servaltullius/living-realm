// 게임을 켠다. 화면 크기와 화질, 멈춤, 되풀이를 맡는다.
import { Gpu, GpuUnavailable } from './gpu/gpu.js';
import { Game } from './game/game.js';
import { Input } from './game/input.js';
import { Ui } from './ui/ui.js';
import { clamp } from './core/math.js';

const canvas = document.getElementById('view'), ui = new Ui(document.getElementById('ui'));
const SCALES = [1, 0.87, 0.77, 0.67, 0.58, 0.5]; // 그리는 해상도의 단계
const FIXED = { high: 0, medium: 2, low: 4 };
let broken = false, halt = () => {}; const fail = (title, e) => { if (broken) return; broken = true; console.error(e); halt(); ui.fail(title, e?.message ?? String(e)); };
window.addEventListener('error', (e) => fail('문제가 생겨 멈췄습니다', e.error ?? e.message)); window.addEventListener('unhandledrejection', (e) => fail('문제가 생겨 멈췄습니다', e.reason));

if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) new EventSource('/__window'); // 이 창이 열려 있음을 이 PC의 서버에 알린다. 닫히면 서버도 꺼진다. 인터넷으로 열면 그런 서버가 없다

async function start() {
  if (matchMedia('(any-pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) { fail('컴퓨터에서 열어 주세요', new Error('키보드와 마우스로 하는 게임이라 휴대전화와 태블릿에서는 움직일 수 없습니다. 컴퓨터의 최신 Chrome이나 Edge에서 이 주소를 열어 주세요.')); return; }
  const size = () => { const k = window.devicePixelRatio || 1; const w = Math.max(320, Math.round(innerWidth * k)), h = Math.max(200, Math.round(innerHeight * k)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } }; size(); window.addEventListener('resize', size);
  const gpu = await Gpu.create(canvas); gpu.onLost = (info) => { if (info.reason !== 'destroyed') fail('그래픽 카드와 연결이 끊어졌습니다', new Error(info.message || '다시 불러오면 이어서 볼 수 있습니다.')); };
  const input = new Input(canvas), game = await Game.create(gpu, (p, w) => ui.progress(p, w)); const { renderer } = game; game.tell = (text, seconds) => ui.say(text, seconds); ui.picked = (n) => game.encounter.choose(n); ui.forget = () => { if (game.keeper.forget()) location.reload(); else ui.say('이 창에서는 기억을 지울 수 없습니다', 5); };

  // 화질. 자동이면 그래픽 카드가 한 장을 그리는 시간을 보고 해상도를 한 단계씩 바꾼다
  let level = 0, slow = 0, fast = 0; const quality = () => { level = FIXED[ui.settings.quality] ?? level; renderer.scale = SCALES[level]; }; quality();
  const tune = (dt) => { if (ui.settings.quality !== 'auto') return; const ms = renderer.stats.gpuMs; slow = ms > 15 ? slow + dt : 0; fast = ms > 0 && ms < 15 * (SCALES[level] / SCALES[Math.max(0, level - 1)]) ** 2 * 0.82 ? fast + dt : 0; if (slow > 0.7 && level < SCALES.length - 1) { level++; slow = 0; } else if (fast > 4 && level > 0) { level--; fast = 0; } renderer.scale = SCALES[level]; };
  // 소리. 브라우저는 사용자가 누르기 전에는 소리를 막으므로 처음 누를 때 다시 켠다
  const { noises } = game, listen = async () => { if (broken) return; try { await noises.start(); } catch (e) { console.warn('소리를 켜지 못했습니다', e); input.any = null; ui.say('이 컴퓨터에서는 소리가 나지 않습니다', 5); } }; input.any = listen; noises.setVolume(ui.settings.volume);
  ui.changed = (k) => { if (k === 'quality') quality(); else if (k === 'volume') noises.setVolume(ui.settings.volume); };
  const pause = () => { if (broken) return; input.paused = canvas.inert = true; input.release(); noises.pause(true); game.rest(); game.save(); ui.pause(game.keeper.trouble); }; halt = () => { input.paused = canvas.inert = true; input.release(); noises.end(); }; // 멈춘 동안 키보드의 초점은 메뉴 안에 머문다
  ui.resumed = () => { input.paused = canvas.inert = false; noises.pause(false); canvas.focus(); before = performance.now(); };
  document.addEventListener('visibilitychange', () => { before = performance.now(); if (document.hidden) game.save(); }); window.addEventListener('pagehide', () => game.save()); window.addEventListener('storage', () => { game.keeper.check(); game.warn(); }); let wasLocked = false; document.addEventListener('pointerlockchange', () => { if (wasLocked && !input.locked && !ui.paused && document.hasFocus()) pause(); wasLocked = input.locked; }); // Esc는 마우스를 놓으면서 멈춘다

  let before = performance.now(), auto = true, dark = 1;
  const frame = (now) => {
    if (broken) return; requestAnimationFrame(frame); const dt = clamp((now - before) / 1000, 1e-3, 1 / 20); before = now; const read = input.read(dt); if (read.pressed.has('Escape')) { if (ui.paused) ui.resume(); else pause(); }
    if (!ui.paused) { game.update(dt, read); const a = game.player.auto; if (a !== auto) { auto = a; if (!game.encounter.talk) ui.say(a ? '스스로 걷습니다' : '직접 움직입니다', 2.2); } ui.meet(game.encounter, game.view); tune(dt); }
    dark = Math.max(0, dark - dt / 1.4); renderer.look.fade = 1 - dark; game.render();
  };
  game.update(1 / 60, input.read(1 / 60)); game.render(); await gpu.queue.onSubmittedWorkDone(); ui.ready(); canvas.focus(); if (game.keeper.unread) ui.say('지난 기억을 읽지 못해 새로 시작합니다', 6); listen().then(() => { if (noises.asleep) ui.say('아무 키나 누르면 소리가 켜집니다', 6); }); if (new URLSearchParams(location.search).has('debug')) window.game = { game, input, ui, gpu, canvas, stop: () => { broken = true; } };
  before = performance.now(); requestAnimationFrame(frame);
}
start().catch((e) => fail(e instanceof GpuUnavailable ? '이 컴퓨터에서는 열 수 없습니다' : '불러오다가 멈췄습니다', e));
