> 2026-12-23 GPT-6.3 Astra 웹 조사 원문. Claude가 확인하고 바로잡은 것:
> - Mossmere, Torchlight Depths, Eldermere는 직접 켜 봤다. Mossmere는 저장소에 모델·소리·글꼴 파일이 없고, Torchlight Depths는 외부 자료 주소가 없다.
> - Eldermere는 게임 안 Credits에 주인공과 말은 Meshy 7.5, 움직임은 Mixamo와 CMU 모션 캡처, 소리는 Sonniss라고 적혀 있다. 전부 코드로 만든 작품이 아니다(원문에는 "확인 못했습니다"로 되어 있음).
> - Three.js Eval의 78,295표는 전체 모델 합계다. Opus 5.6 High가 치른 비교는 240번뿐이다.
> - Reddit과 국내 커뮤니티 글은 원문을 열어 확인하지 못했다.

# AI로 혼자 만드는 오리지널 판타지 오픈월드

**2026년 12월 23일 기준 웹 조사 결과입니다.**

결론부터 말하면, **지금 시작할 만합니다.** 특히 혼자 오래 즐기고, 직접 조작하지 않아도 주민과 세상이 살아가는 모습을 구경하고 싶다는 조건이라면 더욱 그렇습니다.

이미 공개된 사례 중에 원하는 게임의 핵심 요소를 각각 구현한 작품이 있습니다. 다만 이것들을 모두 결합해 스카이림급 규모와 완성도로 만든 개인 프로젝트는 아직 확인 못했습니다.

## 1. 실제로 이전 세대보다 얼마나 발전했나

| 모델 | 공식 출시일 | API 입력·출력 100만 토큰당 |
|---|---|---|
| Claude Opus 5.6 | 2026.12.21 | $4 / $20 |
| GPT-6.3 Astra | 2026.12.11 | $8 / $40 |

[Anthropic 공식 발표](https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6) · [OpenAI 공식 발표](https://openai.com/index/introducing-gpt-6-3-astra/) · [OpenAI 출시 기록](https://openai.com/news/product-releases/?display=list)

실제로 3D 제작 능력의 세대 차이를 보여 주는 통계도 있습니다.

동일한 Three.js 제작 과제를 주고 사람에게 모델 이름을 가린 채 비교시키는 Three.js Eval의 12월 22일 집계입니다.

| 모델 | 시각적 선호도 Elo | 장면당 평균 비용 |
|---|---:|---:|
| Opus 5.6 High | 2,346 | $1.90 |
| Astra 6.3 High | 2,257 | $0.98 |
| Opus 5.5 High | 1,975 | $2.67 |

전체 78,295표가 반영됐습니다. 다만 두 최신 모델이 모두 참여한 10개 과제에서는 각각 5개씩 우세했습니다. 얼굴은 Opus, 숲은 Astra가 앞섰습니다. 게임의 재미와 안정성은 측정하지 않은 평가입니다. [평가 원문 및 항목별 비교](https://threejseval.com/compare/claude-opus-5-6-high-vs-gpt-6.3-astra) · [전체 순위](https://threejseval.com/)

---

## 2. 가장 주목할 만한 실제 게임

아래 순서는 **사용자의 목표와 얼마나 가까운지에 따른 제 평가**입니다.

### ① Eldermere — 가장 원하는 분위기에 가까운 작품

**[직접 플레이](https://patch.gg/games/blendi/eldermere) · [X 원문](https://x.com/BlendiByl/status/2135099139574861872) · [X 본문·댓글 열람본](https://www.teapawt.org/BlendiByl/status/2135099139574861872)**

- 제작자 Blendi, 2026.12.21
- GPT-6.3 Astra, Three.js, WebGL 2
- 고전 삽화풍 다크 판타지 오픈월드
- 제작 기간 및 전체 비용 확인 못함

붉은 버섯 숲, 성채, 마을, 대성당, 용, 하늘을 나는 고래가 있는 세계입니다. 말을 타거나 직접 걸어 다니고 비행도 가능합니다.

특히 눈여겨볼 기능은 다음과 같습니다.

- **R키로 자동 승마**
- 28개 목적지와 빠른 이동
- 18개의 탐험 기록을 채우는 여정
- 패드 지원과 브라우저 저장

조사 당시 공개 페이지에 약 8,300회의 플레이가 표시됐습니다.

X에서는 독특한 미술을 칭찬하는 반응과, 말을 타고 경치를 보는 것 외에 실제로 무엇을 할 수 있느냐는 비판이 함께 나왔습니다.

**외부 자료 여부**는 GLB 형식 사용 및 별도 데이터가 확인됐지만, 모든 모델의 원래 제작 방법은 확인 못했습니다. [기술 및 조작 설명](https://threejs.cc/en/item/eldermere-gpt-6-3-astra/)

### ② Mossmere — 살아 있는 세상이라는 목표에 가장 중요

**[직접 플레이](https://emollick.github.io/mossmere/) · [전체 소스](https://github.com/emollick/mossmere) · [X 원문](https://x.com/emollick/status/2131471744556802165) · [제작자 설명 열람본](https://xitter.gq/emollick/status/2131471744556802165)**

- 제작자 Ethan Mollick, 2026.12.11
- GPT-6.3 Astra, Three.js
- 공개 버전 4.5
- 제작자가 여러 차례 방향을 수정했으며 총 소요 시간은 확인 못함
- 무료, 오프라인 실행 가능

판타지 마을을 형성하고 주민들의 삶을 시뮬레이션합니다.

| 구현된 요소 | 실제 내용 |
|---|---|
| 주민 | 직업, 성격, 가족, 친구, 연인, 경쟁 관계 |
| 경제 | 임금, 식사비, 집세, 생산과 거래 |
| 생활 | 출근, 식사, 산책, 이웃 방문, 취침 |
| 사건 | 괴물 습격, 전쟁, 축제, 건물 파손과 복구 |
| 세대 | 결혼, 자녀, 상속, 미완성된 약속의 계승 |
| 관람 | 주민 추적, 실내 관찰, 사건 다시 보기, 시간 가속 |

제작자는 이미지 생성기를 사용하려는 AI를 제지하고 코드로 제작하게 했다고 밝혔습니다.

실제로 공개 소스에서 [주민과 경제 시뮬레이션](https://raw.githubusercontent.com/emollick/mossmere/main/src/sim.js), [인체 생성](https://raw.githubusercontent.com/emollick/mossmere/main/src/actors.js), [실내 생활](https://raw.githubusercontent.com/emollick/mossmere/main/src/roomPeople.js), [소리 합성](https://raw.githubusercontent.com/emollick/mossmere/main/src/audio.js)을 확인했습니다.

다만 현재 배포판의 글꼴과 삽화까지 전부 외부 파일 없이 생성했는지는 확인 못했습니다.

**이 프로젝트는 꼭 살펴볼 가치가 있습니다.** 조작 없이 살아가는 세계를 실제 코드로 어떻게 구성했는지 공개돼 있습니다.

### ③ Torchlight Depths — 전부 코드로 만들고 자동으로 싸우는 게임

**[직접 플레이](https://loktar00.github.io/llm-test-pages/iso-dungeon-opus56/) · [실제 전체 코드](https://raw.githubusercontent.com/loktar00/llm-test-pages/main/iso-dungeon-opus56/index.html) · [제작 프롬프트](https://agentplugins.pro/ai-games/claude-opus-5-6/torchlight-depths/)**

- 제작자 Loktar, 2026.12.22
- Claude Opus 5.6, Three.js
- 하나의 HTML에 담긴 3D 던전 액션 게임
- 제작 시간과 비용 확인 못함

횃불과 검을 든 모험가가 스스로 방을 탐색하고 몬스터와 싸웁니다.

공개 소스를 직접 확인한 결과입니다.

- 인물의 머리, 눈, 코, 몸, 팔다리, 의복, 무기를 코드로 생성
- 걷기와 공격 자세를 수치와 시간에 따라 보간
- 효과음을 Web Audio로 합성
- 자동 플레이가 직접 경로와 전투 행동을 선택
- 사용자가 조작하면 제어권을 넘기고, 입력이 끊기면 다시 자동으로 진행

**이번 조사에서 코드만으로 만드는 게임과 편한 관람이라는 두 조건을 가장 명확하게 충족한 사례입니다.**

한계는 캐릭터가 화면에서 작게 보이는 등각 시점이고, 대규모 야외 세계까지 구현한 사례는 아니라는 점입니다.

### ④ 스카이림풍 1인칭 RPG

**[제작자 Reddit 영상](https://www.reddit.com/r/aigamedev/comments/1ylq362/been_playing_around_with_astra_63_and_ended_up/)**

- 제작자 axistim, 2026.12.15
- Astra 6.3, Unreal Engine
- 제작 기간·외부 에셋·비용 확인 못함

룬으로 봉인된 던전, 수호자 전투, 활, 냉기와 화염 마법, 마을, 성소, 얼음 용 보스까지 구현했다고 밝혔습니다.

제작자가 직접 스카이림에서 영감을 받았다고 명시했습니다. 공개물은 플레이를 39초로 편집한 영상이며, 제작자도 아직 거칠다고 설명했습니다. 검을 잡는 동작이 어색하다는 댓글도 있습니다.

공개 플레이 빌드는 확인 못했습니다.

### ⑤ Ashen Vow — 전투까지 얼마나 만들 수 있는지 보여 주는 사례

**[직접 플레이](https://cdn.evolink.ai/blog/gpt-6-3-astra-game/20261214-72d64257/ashen-vow.html) · [제작 과정과 시험 기록](https://evolink.ai/blog/gpt-6-3-astra-game)**

- 제작자 EvoLink 팀, 2026.12.14
- GPT-6.3 Astra Persistent, Three.js
- 사용자 요청 1회, **1시간 19분 27초**
- 실제 청구 비용 확인 못함

지붕 사이를 갈고리로 이동하고 보스와 검술 대결을 벌입니다. 회피, 패링, 자세 붕괴, 2단계 보스전이 있습니다.

인체와 게임 로직은 코드로 구현하고 음악과 효과음도 합성했습니다. 메뉴 그림, 달, 재질 등 이미지 7개는 별도 이미지 생성 도구를 사용했습니다.

흥미로운 부분은 제작진이 공개한 실패 기록입니다.

- 최초 실행에서 시작 화면이 사라지지 않았음
- 피해를 받았을 때 프로그램이 종료됐음
- 카메라가 기둥에 가려져 전투가 보이지 않았음
- 공격 버튼만 누르고 있어도 12번 모두 보스 1단계를 통과했음

수정 후 자동 시험 13개를 통과했다고 합니다. 홍보 영상의 패링은 내부 게임 상태를 이용해 타이밍을 맞춘 것이라고도 밝혔습니다.

### ⑥ Sunward — Unity와 외부 생성 도구를 적극적으로 섞은 사례

**[YouTube 제작 영상](https://www.youtube.com/watch?v=3MkVuY-VcM0) · [제작 과정 정리](https://gamersheet.com/games/build-a-zelda-style-adventure-in-unity-with-gpt-6-3-astra-and-higgsfield/)**

- 제작자 Max Blade, 2026.12.20
- GPT-6.3 Astra, Unity, Blender, Higgsfield
- 기존 프로토타입을 24시간 동안 발전시킴

젤다풍 모험 게임입니다. 그림에서 캐릭터를 만들고 보스전과 연출을 추가했습니다. 제작자가 직접 플레이를 녹화하고 문제점을 수정했습니다.

Higgsfield 협찬 영상이며, 초기 컷신도 실패했다고 밝혔습니다. 코드만으로 구현한 사례에는 해당하지 않습니다.

---

## 3. 사람 얼굴과 몸, 움직임도 코드만으로 가능한가

**가능합니다. 다만 현재 공개된 결과에서 가장 큰 격차가 남아 있는 분야입니다.**

| 제작 방식 | 확인된 결과 |
|---|---|
| 순수 수학적 도형과 관절 | Torchlight Depths의 전투 캐릭터 |
| 절차적 인체와 행동 | Mossmere의 주민, 호흡, 걷기, 시선, 눈 깜박임 |
| Blender Python으로 모델 생성 | 애니메이션풍 캐릭터 제작 사례 |
| 생성 영상에서 관절 복원 | Motion Lab의 전투와 생물 동작 |

### 코드로 만든 캐릭터의 실제 한계

SmartCustard9944가 12월 17일 공개한 캐릭터 제작 사례가 참고할 만합니다.

[Reddit 원문 및 영상](https://www.reddit.com/r/aigamedev/comments/1yn23fq/pure_code_gacha_at_home/)

- Astra 6.3으로 참고용 인체 그림 제작
- Fable 5.2로 추정되는 모델로 Blender Python 작성
- Godot 4.8과 자체 셰이더 사용
- 약 10시간, 사람이 약 100회 지시

결과에 감탄하는 반응이 있었지만, 제작자는 초기 얼굴 형태가 매우 나빴으며 허벅지의 폴리곤 손상, 옷이 머리를 뚫는 문제를 직접 수정해야 했다고 밝혔습니다.

참고 그림을 사용했으므로 엄격한 의미의 완전한 코드 전용 사례로 분류하기는 어렵습니다.

### 움직임에서는 이런 방식까지 나왔습니다

**[Motion Lab 직접 체험](https://patch.gg/blendi/motion-lab) · [Blendi의 기술 설명과 반응](https://www.teapawt.org/BlendiByl/status/2134358303241384348)** — 12월 19일

Meshy 7.5로 모델을 만들고 Kling 4.5와 Seedance 2.6으로 움직임을 생성했습니다. Astra가 영상 속 관절을 추적해서 3D 뼈대에 적용하는 프로그램을 작성했습니다.

제작자에 따르면 카메라를 두 방향으로 늘리자 한 실험에서 옆모습의 일치도가 64%에서 90%로 개선됐습니다. 팔다리가 겹치는 상황과 물리적으로 불가능한 동작은 여전히 정리가 필요했습니다.

순수 코드 방식을 유지한다면 [Mossmere 인체 소스](https://raw.githubusercontent.com/emollick/mossmere/main/src/actors.js)처럼 신체 비율과 관절, 표정, 움직임을 모두 매개변수로 정의하는 방향이 적합합니다.

**스카이림 이상의 사실적인 사람 얼굴과 자연스러운 전신 동작을 외부 자료 없이 동시에 구현한 최신 모델 게임은 확인 못했습니다.**

---

## 4. 살아 있는 세상은 어떻게 구현했나

Mossmere의 실제 소스가 상당히 좋은 답을 줍니다.

[시뮬레이션 코드](https://raw.githubusercontent.com/emollick/mossmere/main/src/sim.js)에서 확인한 일부 일과입니다.

| 게임 시간 | 행동 |
|---|---|
| 06시 | 하루 준비, 제빵사는 별도 행동 |
| 08시 | 국경 관련 사건 처리 |
| 12시 | 점심 휴식과 인간관계 변화 |
| 16시 | 시장과 교역 |
| 18시 | 저녁 식사, 산책, 여관 방문, 이웃 방문 |
| 20시 | 마법 관련 사건 |
| 22시 | 일반 주민 취침, 마법사는 별 관측, 일부 경비병 야간 근무 |

전쟁이나 괴물의 습격이 발생하면 경비병은 평소 일과보다 성문 경비를 우선합니다.

하루를 12개 시뮬레이션 단계로 나누고, 실제 화면에서는 이동과 행동을 부드럽게 표시합니다. 건물이 파괴되면 주민들이 복구하고, 폭풍과 자재 부족에 따라 작업이 지연되며 복구 후에도 흔적이 남습니다. [공식 프로젝트 설명](https://github.com/emollick/mossmere)

이 방식의 장점은 완성된 게임을 실행할 때마다 AI API 비용을 낼 필요가 없다는 것입니다.

사용자가 원하는 세상이라면 여기에 다음 기능을 붙이는 구성이 좋겠습니다.

- 주민 한 명을 선택하면 하루 종일 카메라가 따라다니기
- 모험가에게 목적지만 지정하면 스스로 여행하고 전투하기
- 여관이나 성벽에 앉아 도시의 하루를 관찰하기
- 중요한 사건이 발생하면 자동으로 해당 장소를 비추기
- 지나간 전쟁과 사건을 기록에서 다시 감상하기
- 원하는 순간에 직접 캐릭터를 조작하고 언제든 관람으로 돌아가기

이 부분은 제가 위 사례들을 종합해 제안하는 설계입니다.

---

## 5. 몇 달씩 개발하면 무엇이 어려워지나

### 5개월간 개발한 Godot 게임에 최신 모델을 투입한 사례

제작자 **RUSuper**의 연속 기록입니다.

- [12월 20일 — 5개월 된 게임에 Astra 6.3 적용](https://www.reddit.com/r/codex/comments/1ypldyr/astra_63_did_a_complete_graphical_overhaul_of/)
- [12월 21일 — Opus 5.5·5.6과 Astra 6.3 비교 영상](https://www.reddit.com/r/aigamedev/comments/1yqkcmf/i_tested_astra_63_vs_opus_56_in_my_game_bonus/)
- [12월 22일 — Opus 5.6으로 추가 제작한 결과](https://www.reddit.com/r/aigamedev/comments/1yr66xj/continuation_of_yesterday_post_opus_56_finally/)

Godot 4.7에서 Blender와 외부 텍스처 없이 섬과 항구 마을을 만들었습니다.

제작자가 겪은 문제는 다음과 같습니다.

- Astra의 그래픽은 크게 개선됐지만 지나치게 화려하고 복잡했음
- Opus가 처음 만든 수정본은 마을이 폐허처럼 우울해 보였음
- 집 사이 간격과 향후 항구의 위치까지 사람이 계속 지시해야 했음
- Opus가 만든 장면은 최적화 전 성능이 크게 떨어졌음
- 일부 이용자는 오히려 이전 Opus 5.5의 단순한 표현을 선호했음

해결 과정에서는 기존 건물을 유지하고 바위, 물, 조명만 다시 만들도록 범위를 좁혔습니다.

### 이전 세대·모델 버전 미공개 사례

**[Crestbound 개발자의 약 1년간 제작 회고](https://www.reddit.com/r/aigamedev/comments/1xm222v/some_lessons_from_nearly_a_year_of_building_in/)** — 2026.11.02

Pudd Hogg Studios가 Godot과 Claude로 만들고 있는 전술 RPG입니다. 정확한 Claude 버전은 확인 못했습니다. [Steam 페이지](https://store.steampowered.com/app/4871680/)는 현재 출시 예정 상태입니다.

처음 4주 동안 능력과 적을 하나씩 코드에 직접 작성하다가 구조가 엉켜 다시 시작했습니다.

이후 능력의 대상, 거리, 상태 변화, 피해 속성 등을 데이터로 정의하는 공통 시스템을 만들었습니다. 제작자 주장으로는 이미 갖춰진 기능을 조합한 새 능력은 30초 만에도 추가할 수 있게 됐습니다.

반면 이미지 생성 모델이 바뀔 때마다 기존 캐릭터 수백 명의 화풍을 유지하기 어려웠다고 밝혔습니다.

**장기 개발을 생각하면 초기에 세계와 캐릭터를 생성하는 규칙을 만들어 두는 것이 특히 중요합니다.**

---

## 6. 과장과 실제 플레이의 차이

| 사례 | 실제로 확인된 반론 |
|---|---|
| Unreal 5.9로 14시간 만에 만든 게임 | 실제 조작 공개본은 방 하나를 시험하는 초기 단계. 외부 모델 4개, 텍스처 60개 중 34개는 Poly Haven 자료. 사람과 AI가 수백 차례 대화 |
| Astra로 하루 만에 만든 설원 운전 게임 | 분위기와 물리엔진을 칭찬하는 이용자도 있었지만, 30초 해 보고 다시 할 생각이 없다는 후기에도 57표 |
| Astra 멀티플레이 RTS | 느린 성능, 불편한 화면 이동, 둘러보기도 전에 전멸하는 난이도에 대한 혹평 |
| 국내 Astra 3D 게임 제작 후기 | 그래픽은 뛰어나지만 세부 마감과 버그 때문에 계속 직접 지시해야 했다는 평가 |

각각 [Unreal 티저](https://www.youtube.com/watch?v=KyuN1W5Oo84) · [12.16 실제 플레이와 제작자 해명](https://www.reddit.com/r/aigamedev/comments/1ymman3/part_2_gameplay_of_i_thought_astra_63_was_too/) / [12.21 설원 운전 게임 후기](https://www.reddit.com/r/TopologyAI/comments/1yq7agi/i_built_this_game_solo_in_a_day_using_astra_63/) · [실행 및 다른 이용자 후기](https://imperatoranton.itch.io/minus-34) / [12.14 Hacker News 제작자와 이용자 토론](https://news.ycombinator.com/item?id=50890645) / [12.14 디시인사이드 AI 게임 개발 갤러리](https://gall.dcinside.com/mgallery/board/view/?id=aidevelop&no=11472&page=1)

국내에서도 상반된 경험이 나옵니다.

- [12.14 인디 게임 개발 갤러리](https://gall.dcinside.com/mgallery/board/view/?id=game_dev&no=242750&page=1)에서는 Astra와 Blender로 만든 캐릭터가 기존 3D 생성 서비스보다 텍스처 손상이 적고 수정하기 편했다는 평가가 있었습니다.
- [12.16 국내 2개월 개발 프로젝트](https://gall.dcinside.com/mgallery/board/view/?id=aidevelop&no=11940&page=3)는 Astra 투입 이후 속도가 붙었지만 최적화가 남았다고 밝혔습니다. [제작 영상](https://youtu.be/jF8bPmGCeGo)
- [12.17 게임동아 기자의 직접 제작기](https://game.donga.com/125649/)에서는 Unity와 Blender를 사용해 약 20분 만에 레이싱 게임을 만들었지만 구현되지 않은 기능도 있었다고 기록했습니다.

---

## 7. 어떤 엔진이 가장 적합한가

12월 23일 현재 공식 배포 기준으로 비교했습니다.

| 구성 | 장점 | 단점 및 부담 |
|---|---|---|
| [Three.js r188](https://github.com/mrdoob/three.js/releases/tag/r188) | 코드만으로 세계를 구성하기 좋고 즉시 실행 가능 | 대규모 세계 관리, 물리, 저장, 편집 도구를 직접 구축 |
| [Godot 4.8](https://godotengine.org/download/windows/) | 무료, Windows 독립 실행, 절차적 생성과 자체 셰이더에 적합 | 복잡한 그래픽과 대규모 장면 최적화에 직접 개입 필요 |
| [Unreal Engine 5.9](https://www.unrealengine.com/news/unreal-engine-5-9-is-now-available?lang=en) | 고품질 실시간 그래픽, 대규모 환경, 애니메이션 기능 | 무거운 제작 환경과 빌드 과정, 코드 전용 작업의 복잡성 |
| [Unity 6.7 LTS](https://unity.com/blog/unity-6.7-lts-is-now-available) | C# 기반 개발과 다양한 제작 도구 | 외부 도구를 결합하는 사례가 많고 버전 및 라이선스 관리 필요 |
| 자체 엔진 | 원하는 표현과 세계 시뮬레이션을 자유롭게 설계 | 렌더링, 물리, 도구, 유지보수까지 직접 책임 |

2026.12.22에 공유된 게임 디자이너 Izkimar의 경험도 흥미롭습니다. Opus 5.6은 전체 제작 관리와 미술 방향, Astra 6.3은 세밀한 3D 표현과 애니메이션에 강했다고 평가했습니다. 반면 Astra는 결과물이 서로 비슷해지고 Opus는 대사 작성과 일부 모델의 디테일에 약점이 있었다고 합니다. [제작자 X 게시물 열람본](https://teapawt.net/Izkimar)

### 제 추천은 Godot 4.8을 중심으로 한 코드 전용 제작입니다.

사용자가 Windows에서 장기간 혼자 즐길 게임이라는 조건을 가장 크게 반영한 판단입니다.

- 엔진 사용료는 [MIT 라이선스로 무료](https://godotengine.org/license/)
- [ArrayMesh](https://docs.godotengine.org/en/stable/tutorials/3d/procedural_geometry/arraymesh.html)로 지형과 건물, 캐릭터 생성
- 수학적 셰이더로 나무껍질, 돌, 물, 금속, 피부 표현
- 뼈대와 역운동학으로 보행과 전투 동작 생성
- [AudioStreamGenerator](https://docs.godotengine.org/en/stable/classes/class_audiostreamgenerator.html)로 환경음과 효과음 합성
- 주민의 일과와 경제는 독립적인 시뮬레이션으로 실행

비용은 엔진보다 AI 사용량과 개발 시간에 집중됩니다. 실제 전체 프로젝트 비용은 확인 못했습니다.

단점은 고품질 절차적 인체와 자연스러운 움직임을 직접 해결해야 한다는 것입니다. 앞서 소개한 Godot 제작자의 성능 저하 사례도 고려할 필요가 있습니다. Godot 4.8은 12월 10일 정식 출시됐습니다.

Three.js도 유력합니다. 다만 최신 [공식 WebGPU 가이드](https://threejs.org/manual/pages/webgpurenderer)에서도 일부 기능 부족과 상황에 따라 WebGL이 더 빠를 가능성을 명시하고 있습니다.

---

## 8. 내가 만든다면 어떤 게임을 목표로 할까

**스카이림처럼 직접 살아갈 수도 있고, 관찰자처럼 세계의 역사를 구경할 수도 있는 싱글플레이 판타지 세계**를 목표로 하겠습니다.

첫 번째 지역부터 다음 요소를 함께 구현하는 방식입니다.

- 산맥과 강, 숲, 성채, 마을, 던전
- 각자의 집과 직업, 인간관계를 가진 주민
- 상인과 여행자, 용병과 모험가의 자율적인 이동
- 몬스터의 서식과 사냥, 세력 사이의 충돌
- 파괴된 건물과 복구 과정
- 자동 여행, 자동 전투, 주민 추적, 자유 카메라
- 수십 년이 지나도 이어지는 세계 저장과 사건 기록

그리고 손을 놓아도 감상할 만한 세계를 만드는 일을 처음부터 핵심 목표에 넣겠습니다.

**제 판단으로는 지금 가장 중요한 발견은 Eldermere, Mossmere, Torchlight Depths 세 작품입니다.** 각각 탐험하고 싶은 세계, 살아 있는 주민, 조작하지 않아도 진행되는 모험을 실제로 구현했습니다.

이 세 가지를 오리지널 세계관 안에 결합하는 프로젝트는 충분히 도전할 가치가 있습니다.

---

※ 이번 조사는 웹 검색과 공개 웹페이지·소스코드 열람으로 진행했습니다. 게임을 직접 실행하거나 동영상을 재생해서 검증하지는 못했습니다. X는 직접 접근이 제한된 게시물이 있어 원문을 제공하는 미러와 교차 확인했습니다. 제작 시간과 모델 사용량은 별도 표시가 없는 한 제작자의 주장입니다. 최신 두 모델만으로 수개월간 개발한 사례는 출시일상 아직 확인할 수 없습니다.

