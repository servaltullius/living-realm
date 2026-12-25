// 미리 열어 둔 촬영 페이지(/tools/stage/wait.html)에 일감을 맡기고 끝날 때까지 기다린다. 개발 서버(--dev)가 떠 있어야 한다.
//   node tools/shoot.mjs 일감.json [제한 시간(분)]      일감은 [{ "url": "...", "run": "..." }]
import { readFile, rm } from 'node:fs/promises';

const [file, minutes = 8] = process.argv.slice(2), base = `http://127.0.0.1:${process.env.PORT ?? 5320}`, id = Date.now(), out = new URL(`../.shots/done_${id}.json`, import.meta.url);
const say = (body) => fetch(`${base}/__job`, { method: 'POST', body: JSON.stringify(body) }); await say({ id, list: JSON.parse(await readFile(file, 'utf8')) });
for (const end = Date.now() + minutes * 60000; ; await new Promise((r) => setTimeout(r, 500))) {
  const text = await readFile(out, 'utf8').catch(() => null); if (text) { console.log(text); await rm(out); process.exitCode = /"error": |"errors": \[\s*"/.test(text) ? 1 : 0; break; }
  if (Date.now() > end) { console.error(`${minutes}분 안에 끝나지 않았다. 촬영 페이지가 열려 있는지 본다`); await say({ id: 0, list: [] }); process.exitCode = 1; break; }
}
