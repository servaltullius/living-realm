# 엔진 쓰는 법

외부 라이브러리와 자료 파일 없이 WebGPU로 직접 그린다. 이 문서는 마을 부품을 만드는 사람이 지킬 약속이다.

## 좌표와 단위

- 오른손 좌표계, 위가 +Y, 단위는 미터다. 캐릭터와 건물의 앞은 제 좌표의 +Z다.
- 삼각형은 바깥에서 볼 때 반시계 방향이 앞면이다.
- 색은 모두 선형 밝기다. 화면에서 고른 색(sRGB)을 그대로 넣지 않는다.
- 자리와 배치는 `src/world/layout.js`만 정한다.

## 고정물 쌓기

`src/gpu/mesh.js`의 `MeshBuilder`에 면을 쌓고 `build(world, family, { label, instances, draw })`로 `Drawable`을 만든 뒤 `scene.drawables.add(...)`로 올린다.

- `use(재질, 색, 바람, 틈어둠)`: 이어서 쌓을 면의 재질이다. 재질은 `MAT.timber`처럼 이름으로 쓴다. 색은 0.5가 원래 색이고 0.25면 절반 밝기다.
- `box`, `beam`, `tube`, `lathe`, `quad`, `tri`, `vertex`가 있다. 무늬 좌표는 미터 단위이고 나무와 짚의 결은 v(둘째 좌표) 방향이다.
- 같은 모양을 여러 번 놓을 때는 `Instances`에 행렬을 담아 `build`에 넘긴다.
- 넓게 퍼진 물건은 가까운 것끼리 나누어 여러 `Drawable`로 만든다. 보이지 않는 덩어리는 그리지 않는다. `draw: { maxDistance, maxCascade, castShadow }`로 멀리서 빼거나 그림자를 줄인다.

`static`은 단단한 것, `foliage`는 잎과 풀이다. `foliage`는 양면이고 `use`의 셋째 값(0..1)만큼 바람을 탄다.

## 무늬

그림 파일은 없다. `src/gpu/wgsl/tex_*.wgsl`의 함수가 불러올 때 한 번 계산한다. 함수는 이음매 없는 `uv`(0..1)를 받아 `T { albedo, h, rough, ao }`를 돌려준다. 도구는 `tex_common.wgsl`의 `pn`, `pfbm`, `pcell`이다. 노멀은 `h`에서 저절로 구한다. 층과 재질의 이름은 `src/gpu/materials.js`에 있다.

## 재질군

셰이더가 따로 필요하면 `src/gpu/families.js`에 한 줄을 더하고 `src/gpu/wgsl/<이름>.wgsl`을 만든다. 진입점은 `vs`, `fsPre`(노멀과 움직임), `fsMain`(빛)이고, 구멍 뚫린 것은 `alphaTest: true`와 `fsShadow`를 더한다. `vs`의 위치에는 `@invariant`를 붙인다. 투명한 것은 `transparent: true`와 `blend`를 주고 `fsMain`만 쓴다. 이때 묶음 0의 12번이 뒤쪽 화면, 13번이 깊이, 14번이 공기다.

빛은 `lit.wgsl`의 `Surf`를 채워 `shade(s)`로 구한다. 움직이는 것은 지난 프레임 자리로 `prev`를 채워야 잔상이 없다.

## 등불

`scene.lights`에 `{ pos, radius, color, intensity, size, dir?, cosInner?, cosOuter?, shadow? }`를 넣는다. `dir`이 있으면 한쪽만 비춘다. 그림자는 카메라에 가까운 네 개만 생긴다.

## 막힌 곳과 카메라

`src/game/space.js`의 `Space`가 막힌 곳을 안다. 부품은 `colliders`로 상자 `{ at, half, yaw, height }`나 기둥 `{ at, r, height }`를 돌려준다.

- 사람은 모든 막힌 곳에서 밀려난다. 카메라는 벽에 막히지만 가는 기둥(반지름 0.45m 아래)과 낮고 얇은 울타리는 지나친다. 마루 위의 난간처럼 높이로 가릴 수 없는 것에는 `seeThrough: true`를 적는다.
- 카메라(`camera.js`)는 옆으로 더듬어 곧 막힐 자리를 미리 알고 다가간다. 벽에는 곧바로, 땅과 마루 턱에는 조금 떠오르며 부드럽게 당겨진다. 벽에 밀려 몸에 닿으면 주인공을 그리지 않는다.
- 카메라 48cm 안으로 들어온 몸은 성기게 비워 사라지게 한다(`frame.wgsl`의 `tooNear`). 지나가는 주민이 화면을 가리지 않게 하려는 것이라, 사람을 그리는 재질군을 새로 만들면 `fsPre`에서 함께 부른다.
- 물가와 잔교 끝과 마을 둘레는 `src/game/bounds.js`가 되돌린다. 되돌리는 양이 자리에 따라 이어져 변해야 끝을 따라 걸을 때 몸이 튀지 않는다.
- 발 디디는 높이는 땅(`heightAt`)과 마루(`buildBuildings`가 주는 `floorAt`) 가운데 높은 쪽이다.

## 사람

- 생김새와 옷은 `src/human/looks.js`에 수로 적는다. 몸과 얼굴의 모양은 `human_body.wgsl`, `human_head.wgsl`의 거리 함수이고 불러올 때 그물로 바뀐다.
- 눈썹 모양은 `hair.js`(올)와 `skin.wgsl`의 `browAt`(멀리서 보이는 색)에, 눈이 열린 모양은 `human_head.wgsl`의 `lidCurve`와 `hair.js`(속눈썹)에 함께 있다. 한쪽을 고치면 다른 쪽도 고친다.
- 천은 `src/sim/cloth.js`가 계산한다. 망토의 앞섶에는 심(`facing`)이 있고 양옆은 정한 너비(`spread`)보다 가까이 모이지 않아 등 쪽으로 말리지 않으며, 손은 천의 바깥에 머문다. 한 번에 나아가는 시간이 `LONGEST`보다 길거나 몸이 지나온 자리를 빼먹으면 다리가 천을 지나쳐 치마가 걸리고, 걸린 치마는 저절로 풀리지 않는다.
- 주인공은 `player.js`가 움직인다. 조작이 들어온 그 프레임에 넘겨받고, 손을 놓고 3.5초가 지나면 스스로 걷는다.

## 주민의 저녁

`src/sim/village.js`는 누가 어디로 가서 무엇을 하는지 정하고 화면은 모른다. `src/game/folk.js`가 그것을 읽어 몸을 움직인다.

- 주민의 이름, 걸음, 좋아하는 일은 `village.js`의 `CAST`, 생김새는 `looks.js`의 `FOLK`에 있고 `id`로 잇는다.
- 저녁은 사람마다 적은 각본(`OPENING`, `ERRANDS`, `PASTIMES`)이 이어 간다. 각본은 끝나지 않는다.
- 길 찾기(`paths.js`)의 지도와 의자 자리는 주민과 주인공이 함께 쓴다. 앉으러 가는 사람이 의자를 먼저 맡으므로 둘이 한 의자에 앉지 않는다. `motion.update`에 `sit: { pos }`를 넘기면 엉덩이는 그 자리로, 두 발은 그 앞 `SEAT_FEET`만큼으로 옮겨 딛는다. 넘기기를 멈추면 앉았던 자리에서 천천히 일어선다. 가던 일을 그만두면 `Wanderer.release()`로 의자를 돌려준다.
- 지도는 막힌 곳에서 0.42m 떨어진 데만 열려 있다. 집과 울타리 사이처럼 더 좁은 틈에 들어간 사람은 `Net.leave()`가 틈을 따라 데리고 나온다.
- 멀어질수록 천을 성기게 계산하고 머리칼을 덜 그리며, 그림자는 거리에 맞는 단계까지만 드리운다.
- 손에 드는 물건은 `gear.js`에 있다. 일할 때 두 손에 드는 것은 `folk.js`의 `WORK`와 `OFFHAND`가 정한다. 대장장이의 망치는 `act.js`에 적힌 높이의 모루를 치므로 모루 높이를 바꾸면 함께 고친다.

## 소리

`src/audio/synth.js`가 소리를 만들고 `sound.js`가 섞는다. 무엇이 언제 소리를 내는지는 `src/game/noises.js`만 정한다. 새 소리는 `synth.js`의 `recipes`에 이름과 만드는 법을 더하면 불러오는 동안 여러 벌이 만들어진다.

발소리는 `motion.onStep`(발이 닿은 순간), 연장 소리는 `act.onHit`(망치, 괭이, 비가 닿은 순간)에서 나온다. 브라우저는 사용자가 누르기 전에는 소리를 막으므로 처음 누를 때 켜진다. 막힌 동안에는 소리의 시계가 멈춰 있어서, 소리를 트는 함수는 모두 `awake`를 먼저 본다. 화면의 바람(`sky.js`)과 소리의 바람은 눈금이 달라 `noises.js`의 `BREEZE`로 맞춘다.

## 켜고 끄기

`play.cmd`가 `tools/serve.mjs --open`을 띄운다. 5320번 자리를 다른 프로그램이 쓰고 있으면 다음 자리로 옮기고, 이 폴더의 게임이 이미 돌고 있으면 창만 연다. 게임 창을 모두 닫으면 서버도 꺼진다. 화질의 자동은 그래픽 카드가 한 장을 그리는 시간을 보고 해상도를 바꾼다. 카드가 시간을 재 주지 않으면 보낸 때부터 다 그린 때까지로 어림한다.

## 확인하기

`node --test tests/*.test.mjs`는 화면 없이 주민의 저녁과 움직임, 치마, 소리가 나는 때, 지은 것의 면을 본다.

개발 서버의 `/tools/stage/index.html?show=<이름>`이 `tools/stage/<이름>.js`의 `show(world, scene, lr)`를 부른다. 브라우저에서 `__lr.look([눈], [볼 곳], 시야각)`과 `await __lr.shot('이름.png')`을 부르면 `.shots` 폴더에 화면이 남는다.

켜진 게임은 `index.html?debug`로 열고 `tools/stage/`의 도구로 찍거나 잰다. `grab.js`는 자리와 시점을 정해 찍고, `faces.js`는 주인공 얼굴을 늘 같은 자리에서 찍고, `bench.js`는 정해진 여섯 자리의 프레임 시간(`bench`)과 종류마다 드는 시간(`cost`), 1초에 나오는 장 수(`flow`)를 잰다. `check.js`는 그리지 않고 오래 굴리며 카메라와 주민이 벽이나 몸속에 드는지, 여행자가 막히는지 세고, 망토가 덮는 너비를 5초마다 적는다. `record.js`는 그림과 소리를 같은 시각에 맞춰 뽑고 `python tools/film.py <이름>`이 영상으로 묶는다. `{ pictures: false }`를 주면 소리만 30초쯤에 뽑는다. 브라우저 창이 가려지면 화면이 1초에 두 번도 갱신되지 않으므로, 실제 속도는 창이 보일 때만 잰다. 소리만은 `node tools/stage/sound.mjs <이름>`으로 뽑는다.
