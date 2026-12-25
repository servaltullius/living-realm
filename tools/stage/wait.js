// 미리 열어 두는 촬영 페이지. tools/shoot.mjs가 일감을 내면 그 장면을 열어 찍고 끝났다고 알린다. 일감이 없을 때는 그래픽 카드를 쓰지 않는다.
// 일감은 [{ url, run }]이다. url의 화면이 준비되면 그 창에서 run을 돌린다. w가 그 창이고, 돌려준 값은 결과에 적힌다.
const now = document.getElementById('now'), nap = (ms) => new Promise((r) => setTimeout(r, ms)); let last = Number(sessionStorage.getItem('job') ?? 0);

/** 무대는 __lr, 게임은 game이 생기면 준비된 것이다. */
async function open(url) {
  const f = document.body.appendChild(document.createElement('iframe')); f.src = url; const w = f.contentWindow;
  for (let i = 0; i < 1800; i++) { await nap(100); if (w.__err) throw new Error(w.__err); const fail = w.document.querySelector('.fail'); if (fail) throw new Error(fail.innerText); if (w.__lr || w.game) return { f, w }; } throw new Error('3분 안에 켜지지 않았다');
}

for (;; await nap(700)) {
  const job = await fetch('/__job').then((r) => (r.status === 200 ? r.json() : null)).catch(() => null); if (!job || job.id <= last) continue;
  last = job.id; sessionStorage.setItem('job', last); const done = [];
  for (const [i, { url, run }] of job.list.entries()) {
    now.textContent = `${i + 1}/${job.list.length} ${url}`; let frame = null, t = performance.now();
    try { const { f, w } = await open(url); frame = f; const result = await new (Object.getPrototypeOf(async () => {}).constructor)('w', run)(w), gpu = w.__lr?.gpu ?? w.game?.gpu; done.push({ url, seconds: (performance.now() - t) / 1000, result, errors: gpu?.errors.slice(0, 8) ?? [] }); gpu?.device.destroy(); } catch (e) { done.push({ url, error: String(e?.stack ?? e) }); }
    frame?.remove(); document.querySelectorAll('iframe').forEach((f) => f.remove());
  }
  await fetch(`/__shot?name=done_${job.id}.json`, { method: 'POST', body: JSON.stringify(done, null, 1) }); now.textContent = '일감을 기다립니다';
}
