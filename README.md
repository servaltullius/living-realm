# living-realm

해 질 녘 마을을 걷는 3인칭 판타지 RPG의 첫 장면입니다. 외부 라이브러리 없이 WebGPU로 직접 그립니다.

**[게임 하기](https://servaltullius.github.io/living-realm/)**

![해 질 녘 호숫가 길에 선 금발 여기사](docs/images/lake.jpg)

설치할 것은 없습니다. 처음 열 때 약 24MB를 받습니다.

## 필요한 것

- 키보드와 마우스가 있는 컴퓨터
- WebGPU를 지원하는 최신 Chrome이나 Edge
- 외장 그래픽 카드를 권합니다. 느리면 게임이 해상도를 스스로 낮춥니다. Esc를 누르면 화질을 직접 고를 수 있습니다.

## 조작

| 키 | 하는 일 |
|---|---|
| W A S D | 걷기 |
| Shift | 뛰기 |
| 마우스 | 둘러보기 |
| 휠 | 가까이, 멀리 |
| F | 맡기기, 넘겨받기. 맡기면 주인공이 스스로 걷습니다 |
| E | 갑옷을 벗거나 입기 |
| Esc | 멈춤 |

## 지금 할 수 있는 것

![마을 길을 걷는 금발 여기사](docs/images/hero.jpg)

마을을 걷고 달리며 구경합니다. 마을 사람들은 하루 일을 마치고 여관과 벤치와 우물을 오가며 저녁을 보냅니다. 전투와 퀘스트는 아직 없습니다. 잰 값과 남은 약점은 [docs/status.md](docs/status.md)에 있습니다.

## 내 컴퓨터에서 켜기

Node.js가 있어야 합니다. Windows에서는 `play.cmd`를 두 번 누릅니다. 다른 곳에서는 아래 명령을 실행하고 `http://127.0.0.1:5320`을 엽니다.

```sh
node tools/serve.mjs
```

시험은 `node --test tests/*.test.mjs`로 돌립니다. 엔진의 짜임새는 [docs/engine.md](docs/engine.md)에 있습니다.

## 권리

코드와 문서의 사용 허락은 아직 정하지 않았습니다. 주인공의 얼굴과 머리칼(`assets/hero`)은 Epic Games의 MetaHuman으로 만든 것이라 따로 떼어 쓸 수 없습니다. 자세한 것은 [NOTICE.md](NOTICE.md)에 있습니다.
