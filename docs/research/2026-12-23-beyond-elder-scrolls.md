> 2026-12-23 GPT-6.3 Astra 웹 조사 원문. Claude가 확인한 것:
> - 원문 대조함: KCD2 주민 약 2,400명(GDC Vault), 행동 묶음과 시간표 비율(Paavo 분석, 작성자도 단순 비교는 안 된다고 밝힘), Bethesda 2026-07-17 공지, FF12 갬빗 개발자 인터뷰.
> - Reddit·국내 커뮤니티 글, 모드 다운로드 집계, 나머지 개발자 글은 원문을 열어 확인하지 못했다.

# 엘더스크롤을 넘어서는 오리지널 판타지 RPG 조사

**조사 기준일은 2026년 12월 23일이다.** Windows PC, 싱글플레이, 스카이림과 비슷한 시야에서 주로 3인칭으로 플레이하고, AI 코딩 모델을 활용해 장기간 개발하는 조건으로 조사했다.

## 핵심 결론

스카이림이 지금도 사랑받는 가장 큰 이유는 **주어진 이야기를 따라가지 않아도 그 세계에서 하루를 보내는 것 자체가 재미있기 때문**이다. 실제로 2026년에도 퀘스트를 진행하지 않고 생활하거나, 빠른 이동을 포기하고 길에서 우연한 사건을 만나는 즐거움을 이야기하는 이용자가 많다. [생활형 플레이 토론, 2026.07.20](https://www.reddit.com/r/skyrim/comments/1v20but/anyone_else_play_skyrim_more_like_a_life_sim_than/) · [도보 탐험 토론, 2026.12.04](https://www.reddit.com/r/skyrim/comments/1yck4w7/do_you_prefer_walking_everywhere_in_skyrim_or/)

반면 가장 아쉬운 부분은 그렇게 자유롭게 살아온 **내 삶을 세계가 제대로 기억하지 못한다는 것**이다. 길드장이 되어도 달라지지 않는 대우, 전쟁 이후의 부족한 변화, 직업과 선택이 대화에 미치는 제한적인 영향이 반복해서 지적된다. [스카이림 불만 토론, 2024.12.05](https://www.reddit.com/r/skyrim/comments/1h7bb5w/what_disappoints_you_most_about_skyrim_other_than/) · [반대 의견을 포함한 토론, 2025.08.27](https://www.reddit.com/r/skyrim/comments/1n13xrx)

따라서 내가 이 게임을 만든다면 가장 먼저 다음 목표를 잡겠다.

> 산에서 약초를 캐다가 우연히 만난 사람을 도와줬다. 며칠 뒤 마을에 돌아오니 그 사람이 다시 일하고 있고, 가족이 나를 알아보며, 그의 가게에 새로운 물건이 들어왔다. 그 사건에 관여하지 않았을 때에는 다른 결과가 생긴다. 그리고 그 모든 과정을 직접 싸우거나, 동료에게 맡기거나, 그냥 지켜볼 수도 있다.

이런 경험을 게임 전체에 일관되게 구현하는 것이 가장 큰 차별점이라고 판단한다.

---

## 1. 최신 버전과 조사 기준

| 작품 | 확인한 PC판 상태 |
|---|---|
| 대거폴 | 공식 패치 **1.07.213**. [Steam 공식 공지, 2022.06.07](https://steamcommunity.com/app/1812390/allnews/) |
| 모로윈드 | GOTY판 판매 중. 최종 버전 1.6.1820은 이용자 자료에서 확인했다. 공식 패치 원문은 확인 못함. [Steam 상점](https://store.steampowered.com/app/22320) · [버전 확인 토론, 2022.04.28](https://steamcommunity.com/app/22320/discussions/0/3278066986684715014/) |
| 오블리비언 원작 | GOG판 **1.2.0416 v4**. 2026년에도 호환성 개선이 적용됐다. [GOG 변경 기록, 2026.11.07](https://www.gog.com/en/game/elder_scrolls_iv_oblivion_game_of_the_year_edition_deluxe_the) |
| 오블리비언 리마스터 | PC 최신 공개 패치는 **1.2**. 2026년 추가 공지는 Switch 2용이다. [공식 업데이트 목록](https://elderscrolls.bethesda.net/en-US/oblivion-remastered) · [1.2 패치, 2025.07.16](https://elderscrolls.bethesda.net/en-US/news/z6mnBpAhnJtZeSalaTCew/the-elder-scrolls-iv-oblivion-remastered-update-1-2) |
| 스카이림 SE·AE | Steam **1.7.104**, GOG **1.6.1179**. 공식 8월 업데이트와 SKSE 개발진 호환표를 대조했다. [Bethesda, 2026.08.20](https://elderscrolls.bethesda.net/en-EU/news/skyrim-update-august-20) · [SKSE 호환표, 조사일 확인](https://skse.silverlock.org/) |
| 스타필드 | **1.16.244**까지 공식 확인. Free Lanes와 Terran Armada가 출시된 상태다. [공식 패치, 2026.06.11](https://bethesda.net/en-US/news/starfield-update-1-16-244-june-2026) |
| 엘더스크롤 6 | 공식 부제 **Sentinel** 발표. 개발 중이며 출시일은 확인 못함. [공식 발표 영상, 2026.11.03](https://www.youtube.com/watch?v=mFu8t9735IY) |

이 작품들은 조사 대상 싱글플레이 본편 기준으로 시즌 구분을 적용하지 않았다.

### 이용자 평가 규모

조사 당시 Steam 영어권 평가 스냅숏이다.

| 작품 | 긍정 비율 | 평가 수 |
|---|---:|---:|
| [모로윈드](https://store.steampowered.com/app/22320) | 95% | 18,051 |
| [스카이림 SE](https://store.steampowered.com/app/489830/Skyrim_Special_Edition/) | 94% | 134,734 |
| [스타필드](https://store.steampowered.com/app/1716740/Starfield) | 57% | 86,486 |

스타필드는 최근 30일 평가에서도 64%였다. 업데이트 이후 개선을 체감한 이용자가 있지만 기존 작품과의 평가 격차는 여전히 크다.

이 통계는 전체적인 만족도를 보여준다. 특정 불만을 몇 퍼센트의 이용자가 공유하는지까지 알려주지는 않는다.

**이하 근거의 구분**

- **반복 의견**은 서로 다른 토론이나 매체에서 거듭 확인한 내용이다.
- **개별 사례**는 특정 이용자의 경험이다.
- **개발자 자료**는 당사자의 글, 인터뷰, 발표 자료를 우선했다.
- 영상은 공개 설명과 접근 가능한 강연 자료·기록을 확인했다. 전체 영상을 직접 재생해 검증하지는 못했다.
- 과거 자료는 원작의 특징과 개발 과정 확인에 사용했다. 이후 패치로 해결된 문제는 구분했다.

---

# 2. 작품별로 무엇이 사랑받았고 무엇을 잃었나

## 대거폴 — 모험가로 살아가는 시뮬레이션

### 지금도 사랑받는 점

- 어마어마한 세계의 규모와 실제로 먼 여행을 떠난다는 감각.
- 지역별 은행과 신용장, 무게가 있는 금화.
- 길드와 세력별 평판.
- 여행 시간과 의뢰 기한을 고려해야 하는 생활.
- 주인공이 개입하기 전부터 돌아가던 세계의 일원이 된다는 느낌.

은행과 이동 시간 자체가 각 왕국을 독립된 사회처럼 느끼게 한다는 후기가 있다. [대거폴 팬 토론, 2020.06.17](https://www.reddit.com/r/Daggerfall/comments/ha6pjm) · [PC Gamer 시리즈 회고, 2016.11.03](https://www.pcgamer.com/the-evolution-of-the-elder-scrolls/2/)

### 반복되는 불만

절차적으로 만들어진 거대한 던전, 지나치게 불명확한 목표물 위치, 반복적인 공간과 초기 진입 장벽이다.

특히 대거폴 유니티에서 작은 던전 설정을 사용하는지 묻는 토론에서는 긴 미궁을 좋아한다는 사람과 의뢰 하나에 몇 시간씩 쓰기 싫다는 사람이 갈린다. [2025.10.07 토론](https://www.reddit.com/r/Daggerfall/comments/1nzwl9g) · [2026.06.19 장단점 토론](https://www.reddit.com/r/Daggerfall/comments/1uae6im/what_do_you_love_hate_the_most_about_daggerfall/)

**가져올 것**은 금융·평판·여행·시간이 연결되는 구조다. 공간 생성 기술은 활용하되 지역의 개성과 중요한 사건까지 무작위 생성에 맡기면 같은 불만이 재현될 가능성이 높다.

---

## 모로윈드 — 낯선 세계를 이해하면서 강해지는 RPG

### 지금도 사랑받는 점

- 외계 행성 같은 동식물과 건축, 종교, 역사.
- 지도를 읽고 주민에게 길을 물어 찾아가는 탐험.
- 길드 승진에 실제 능력을 요구하는 역할극.
- 주문 제작, 공중부양, 이동 마법을 통한 규칙의 응용.
- 시작할 때 무력했던 캐릭터가 압도적으로 강해지는 성장.

Bethesda 개발진도 독특한 경관과 깊은 세계관을 작품의 핵심으로 회고했다. [Bethesda 제작 회고, 2022.04.29](https://bethesda.net/en-US/news/making-morrowind-20th-anniversary)

### 반복되는 불만

- 무기가 닿아도 능력치 판정으로 빗나가는 전투.
- 초반 이동 속도와 피로 관리.
- 길 안내를 잘못 해석했을 때 복구하기 어려운 구조.
- 지나치게 강력한 마법과 연금술 조합.

[초보자 가이드 토론, 2025.01.27](https://www.reddit.com/r/Morrowind/comments/1ibevjs/tips_for_a_new_player_in_2025/) · [길 찾기 토론, 2025.06.05](https://www.reddit.com/r/Morrowind/comments/1l3x5rq/playing_morrowind_for_the_first_time_is_it_normal/)

한국어 이용자도 주사위 전투와 불편한 요소를 견디고 나면 메인·팩션 이야기의 깊이가 후속작보다 인상적이었다고 평가했다. 이 부분은 개별 후기다. [엘더스크롤 갤러리, 2026.02.19](https://gall.dcinside.com/mgallery/board/view/?id=skyrim&no=273304)

**가져올 것**은 상식을 깨는 마법과 문화적 이질감이다. 길 안내는 자세한 일지를 기본으로 제공하고 원할 때 방향 표시와 자동 이동을 추가하는 편이 좋다.

---

## 오블리비언 — 주민과 길드가 기억에 남는 RPG

### 지금도 사랑받는 점

- 다크 브라더후드와 도둑길드의 독창적인 임무.
- 정해진 시간에 출근하고 식사하며 잠드는 주민.
- 직업과 출생 별자리, 주문 제작.
- 전사도 무기를 내려놓지 않고 마법을 사용하는 방식.
- 예상치 못한 NPC 행동에서 생기는 웃음과 사건.

### 반복되는 불만

- 캐릭터의 성장에 맞춰 적까지 강해지면서 발생하는 역성장.
- 효율적인 레벨업을 위해 특정 기술의 사용을 의식적으로 제한하는 기형적인 플레이.
- 반복되는 던전과 오블리비언 게이트.
- 어색한 대화와 전투.

스카이림보다 퀘스트와 마법이 좋다는 평가와 스카이림의 성장 방식이 훨씬 편하다는 평가가 함께 존재한다. [비교 토론, 2025.04.21](https://www.reddit.com/r/oblivion/comments/1k4s838/ive_never_played_oblivion_before_how_well_does_it/) · [비교 토론, 2025.04.23](https://www.reddit.com/r/oblivion/comments/1k3y4jf)

### 리마스터에서 달라진 점

2025년 리마스터는 UE5 기반의 화면, 카메라, 애니메이션, 성장과 소지 무게 관련 요소 등을 개선했다. [Xbox 공식 소개, 2025.04.22](https://news.xbox.com/en-us/2025/04/22/elder-scrolls-iv-oblivion-remastered/)

1.2 패치는 플레이어와 적의 피해 설정을 세분화하고 야외 이동 시 발생하는 끊김을 줄였다. [공식 패치, 2025.07.16](https://elderscrolls.bethesda.net/en-US/news/z6mnBpAhnJtZeSalaTCew/the-elder-scrolls-iv-oblivion-remastered-update-1-2)

하지만 2026년 12월에도 PC판의 이동 중 끊김을 보고하는 이용자가 있다. 그래도 구매할 가치가 충분하다는 의견과 불편해서 모드를 설치했다는 의견이 갈린다. [이용자 토론, 2026.12.01](https://www.reddit.com/r/oblivion/comments/1yad16c/is_the_performance_of_the_remaster_really_as/)

VGC는 뛰어난 퀘스트 설계와 낡은 전투가 공존한다고 평가했다. [VGC 리뷰, 2025.04.27](https://www.videogameschronicle.com/review/the-elder-scrolls-iv-oblivion-remastered-review/)

**가져올 것**은 각 길드가 요구하는 행동 자체가 다른 퀘스트와 주민의 생활이다. 레벨에 따른 세계 전체의 자동 강화는 피하는 것이 좋겠다.

---

## 스카이림 — 언제든 돌아와 살 수 있는 세계

### 지금도 사랑받는 점

- 산과 숲, 눈보라, 오로라, 음악이 만드는 강한 장소성.
- 멀리 보이는 폐허에 직접 걸어 들어갈 수 있는 자유.
- 물건을 집어 들고 옮기며 집을 꾸미는 물리적 상호작용.
- 본편을 미뤄두고 다른 삶을 시작할 수 있다는 감각.
- 다양한 캐릭터 빌드와 방대한 모드 생태계.

[세계의 생동감에 관한 토론, 2024.08.17](https://www.reddit.com/r/skyrim/comments/1eujkqh) · [음악 평가, 2026.09.19](https://www.reddit.com/r/skyrim/comments/1wkbxqy/the_music_from_this_game_is_gorgeous/) · [Bethesda 음향 제작 인터뷰, 2021.11.05](https://elderscrolls.bethesda.net/en-EU/news/sounds-of-skyrim)

### 반복되는 불만

- 상대의 반응이 약하고 반복 공격으로 끝나는 근접전.
- 3인칭의 조준 오차와 좁은 실내 카메라.
- 길드에 들어간 지 얼마 되지 않아 최고 지위에 오르는 전개.
- 선택지가 이야기와 세계에 실질적으로 미치는 영향 부족.
- 일정한 형태의 던전 진행과 보상.
- 작은 도시, 제한적인 동료 대화, 후반에 남아도는 돈.

[대표 불만 토론, 2024.12.05](https://www.reddit.com/r/skyrim/comments/1h7bb5w/what_disappoints_you_most_about_skyrim_other_than/) · [3인칭 이용자 토론, 2026.10.25](https://www.reddit.com/r/skyrim/comments/1xfbx47/are_you_a_1st_or_3rd_person_skyrim_player/) · [경제 토론, 2026.02.03](https://www.reddit.com/r/skyrim/comments/1qui6k1)

한국어 커뮤니티에서는 선한 전사를 연기할 때도 특정 보상을 위해 도둑길드에 관여해야 하는 점이 불편하다는 지적이 있었다. [개별 후기, 2026.12.18](https://gall.dcinside.com/mgallery/board/view/?id=skyrim&no=279457&page=1)

반대로 누구나 여러 기술을 배우고 여러 길드를 경험할 수 있는 편의성, 복잡한 조작을 요구하지 않는 전투를 장점으로 보는 이용자도 있다. [반대 의견 토론, 2025.08.27](https://www.reddit.com/r/skyrim/comments/1n13xrx)

### 후속작으로 오면서 특히 아쉬워하는 요소

| 사라지거나 약해진 요소 | 되살릴 때 주의할 점 |
|---|---|
| 대거폴의 은행·평판·여행 비용 | 지나친 생활비와 반복적인 심부름 |
| 모로윈드의 상세한 일지와 길 안내 | 길을 잃은 사람을 위한 복구 수단 |
| 공중부양·공간 이동·주문 제작 | 지형과 퀘스트를 건너뛰는 경우 |
| 길드별 가입·승진 조건 | 한 캐릭터로 많은 콘텐츠를 즐기려는 이용자 |
| 출생과 직업, 능력치의 차이 | 잘못 키워서 캐릭터를 버리는 문제 |
| 오블리비언의 무기와 마법 병용 | 단축키 증가와 조작 부담 |

[기존 기능 복귀 요구 토론, 2021.12.03](https://www.reddit.com/r/ElderScrolls/comments/r82er7) · [Sentinel 희망사항, 2026.11.17](https://www.reddit.com/r/TESVI/comments/1xy5woj/wishlists_for_sentinel_whats_yours/)

---

## 스타필드 — 세계가 커질수록 생긴 문제

스타필드의 사례는 이번 프로젝트에서 특히 중요하다.

### 비판받은 구조

1. 목적지 사이의 이동이 메뉴와 로딩에 의존한다.
2. 탐험 중 같은 시설과 배치를 다시 발견한다.
3. 거대한 도시에서도 주민 개개인의 일상이 잘 보이지 않는다.
4. 넓은 활동 범위에 비해 우연히 발견하는 사건의 밀도가 낮다.

[PC Gamer 리뷰](https://www.pcgamer.com/starfield-review/) · [AI 시스템 비교 분석, 2025.06.07](https://blog.paavo.me/radiant-ai/)

### 현재는 얼마나 개선됐나

2026년 4월 Free Lanes 업데이트로 같은 항성계 내 행성 사이의 순항과 이동 중 사건, 장비 커스터마이징 등이 추가됐다. [Bethesda 공식 설명, 2026.04.07](https://bethesda.net/en-US/news/starfield-free-lanes-terran-armada)

이후 이용자 반응도 달라졌다. 처음 보는 장소가 늘어났다고 호평하는 사람과 탐험을 오래 하면 여전히 중복 시설을 만난다는 사람이 함께 있다. [업데이트 직후 토론, 2026.04.12](https://www.reddit.com/r/Starfield/comments/1sjiue7/can_we_scratch_repeating_pois_off_the_list_of/) · [3개월 후 토론, 2026.07.25](https://www.reddit.com/r/Starfield/comments/1v6n7i9/three_months_in_free_lanes_how_do_you_feel/)

**제작 교훈**은 분명하다. 플레이어가 목적지를 정하기 전에도 길에서 할 일이 생겨야 한다. 지역 수를 늘릴 때는 해당 지역에서만 일어나는 사건과 생활방식도 함께 늘려야 한다.

---

# 3. 어디서 가장 크게 앞설 수 있는가

다음 순위는 **내 평가**다. 이용자 만족도 개선 가능성, 여러 시스템에 미치는 효과, 혼자 코드로 장기간 발전시킬 가능성을 함께 고려했다.

개발 비용은 상대적인 구현·검증 난도를 뜻한다. 실제 금액과 기간은 엔진, 모델, 그래픽 자산 제작 방식이 결정되지 않아 확인 못함.

| 순위 | 영역 | 기대 개선 폭 | 개발 비용 |
|---:|---|---|---|
| 1 | 주민의 일과·기억·사회적 반응 | 매우 큼 | 매우 높음 |
| 2 | 퀘스트와 선택의 결과 | 매우 큼 | 높음 |
| 3 | 자동 이동·전투·관전과 접근성 | 매우 큼 | 중간~높음 |
| 4 | 3인칭 움직임과 카메라 | 매우 큼 | 높음 |
| 5 | 세계와 탐험 | 매우 큼 | 매우 높음 |
| 6 | 성장과 마법 | 큼 | 높음 |
| 7 | 동료 | 큼 | 높음 |
| 8 | 대화와 이야기 | 큼 | 매우 높음 |
| 9 | 전투 | 큼 | 매우 높음 |
| 10 | 경제와 제작 | 큼 | 중간~높음 |
| 11 | 던전 | 큼 | 높음 |
| 12 | 말과 이동 | 큼 | 높음 |
| 13 | 화면 구성·UI | 큼 | 중간 |
| 14 | 도시 규모 | 큼 | 매우 높음 |
| 15 | 버그·성능·저장 안정성 | 필수 | 높음 |
| 16 | 화면과 소리 | 필수 | 매우 높음 |

순위가 낮은 영역도 생략할 수 없다. 특히 저장 안정성과 카메라는 처음부터 설계해야 한다. 순위는 경쟁작과 비교해서 앞서기 좋은 정도를 나타낸다.

---

# 4. 영역별 조사와 구체적인 개선 방법

## ① 주민의 일과와 반응

**가장 유력한 비교 대상은 《Kingdom Come: Deliverance II》와 《Dwarf Fortress》다.**

스카이림 주민은 시간표대로 생활하지만, 자기 주변에서 일어난 사건을 장기간 기억하고 그에 따라 직업과 관계를 바꾸는 범위가 제한적이다. 전투가 끝난 직후 상황에 맞지 않는 경비병 대사도 몰입을 깨뜨린다는 후기가 있다. [2026.07.20 토론](https://www.reddit.com/r/skyrim/comments/1v1iy8y/guards_lines_that_break_immersion/)

Warhorse는 KCD2에서 한 지도에 약 2,400명의 지속적으로 존재하는 NPC를 구현하고, 그중 절반 가까이를 한 도시에 배치했다고 설명했다. 거리에 따라 AI 시뮬레이션의 상세도를 조절한다. [개발자 강연 영상, 2026.06.19](https://www.youtube.com/watch?v=yMlTT-yqdmc) · [GDC 발표 자료, 2025년](https://media.gdcvault.com/gdc2025/Slides/Marko_Matej_CombiningGOAPandMBTs.pdf#page=19)

**적용 방안**

- NPC마다 집, 직업, 가족, 재산, 건강, 기술, 성격, 기억을 둔다.
- 목표와 현재 상황을 계산해서 행동을 결정한다.
- 가까운 주민은 실제 동작까지 실행한다.
- 먼 주민은 일정과 결과만 계산한다.
- 사건을 직접 본 사람과 전해 들은 사람의 지식을 구분한다.

**비용과 반례**는 행동 충돌, 길 찾기, 저장 데이터 증가다. KCD2에서도 범죄를 은폐하는 과정이 재미있다는 후기와 목격자가 없는데 경비병이 알아내는 것처럼 느껴진다는 후기가 공존한다. [긍정 사례, 2025.02.18](https://www.reddit.com/r/kingdomcome/comments/1iscn79/kcd2_crime_works_if_you_follow_some_rules_never/) · [반대 사례, 2026.06.02](https://www.reddit.com/r/kingdomcome/comments/1tukux4/kcd2_theft_and_witness_system/)

---

## ② 퀘스트와 선택의 결과

**비교 대상은 《Baldur's Gate 3》와 《Disco Elysium》이다.**

BG3는 종족·직업·배경에 따라 상황을 이해하는 방법, 대화, 보상이 달라진다. 출시 후 추가한 에필로그에서는 동료의 변화, 편지, 소식 등을 통해 선택의 장기적인 결과를 보여준다. [Larian 개발자 설명, 2023.09.14](https://blog.playstation.com/2023/09/14/how-your-choices-in-baldurs-gate-3s-character-creator-carry-through-your-entire-playthrough/?sf268955541=1) · [에필로그 업데이트, 2023.11.30](https://baldursgate3.game/news/community-update-25-ain-t-no-party-like-a-withers-party_100)

Disco Elysium은 능력 판정 실패에도 새로운 대화와 사건이 발생한다. 실패 때문에 더 기억에 남는 이야기를 경험했다는 평가가 있다. [PC Gamer, 2020.01.29](https://www.pcgamer.com/why-i-love-failing-in-disco-elysium/)

**적용 방안**

도둑에게 빼앗긴 물건을 되찾는 임무라면 다음 경로를 모두 허용한다.

- 전투로 회수
- 협상 또는 매입
- 몰래 훔치기
- 경비대 신고
- 도둑 편에 서기
- 다른 물건으로 대체
- 의뢰를 방치해 사건이 진행되도록 두기

이후 소유권, 평판, 당사자의 생활과 지역 치안이 바뀌게 한다.

**비용**은 분기 조합과 진행 불능 검증이다. 모든 분기를 직접 작성하면 감당하기 어렵다. 사건의 원인과 결과를 공통 데이터로 만들어 여러 의뢰가 재사용하도록 설계하는 것이 유리하다.

---

## ③ 장시간 조작 부담과 관전

이 영역은 사용자의 조건에서 특히 중요하다. 별도 항목에서 상세히 다룬다.

처음부터 주인공도 NPC와 같은 행동 체계를 사용하게 하면 직접 조작, 목적지 지정, 전투 지시, 완전 자동 행동을 함께 지원하기가 쉬워진다.

이것은 구현 방향에 관한 내 제안이다.

---

## ④ 3인칭 움직임과 카메라

**비교 대상은 《Ghost of Tsushima》, 《The Last of Us Part I》, 《God of War》다.**

스카이림에서 3인칭을 선호하는 이용자도 활 조준, 마법, 좁은 터널, 작은 물건 습득 때문에 1인칭으로 전환한다는 의견이 반복된다. [2026.10.18 토론](https://www.reddit.com/r/skyrim/comments/1x9f5rb/does_anyone_even_use_skyrims_3rd_person_view/) · [2026.10.25 토론](https://www.reddit.com/r/skyrim/comments/1xfbx47/are_you_a_1st_or_3rd_person_skyrim_player/)

The Last of Us는 이동 방향으로 카메라를 보정하는 기능과 자동 표적 전환을 제공한다. PC판에도 접근성 기능이 포함됐다. [개발사 기능 설명, 2022.08.26](https://blog.playstation.com/2022/08/26/the-last-of-us-part-i-full-list-of-accessibility-features/?sf259889547=1) · [PC판 발표, 2023.03.09](https://blog.playstation.com/2023/03/09/the-last-of-us-part-i-pcs-features-and-specs-detailed/?sf265215934=1)

**적용 방안**

- 카메라와 이동 방향을 분리한 360도 이동.
- 좌우 어깨 전환과 거리·높이·화각 조절.
- 실내에서 벽과 천장을 감지해 자연스럽게 위치 보정.
- 활과 마법의 실제 발사 위치를 반영한 조준점.
- 표적 고정과 자유 공격을 선택 가능하게 제공.
- 달리기·대화·전투·승마별 카메라 설정.
- 흔들림과 강제 연출을 끌 수 있도록 제공.

**비용**은 카메라 자체보다 애니메이션 전환, 발 미끄러짐, 무기 충돌과의 연동이 크다. 근접 카메라는 타격감을 높이는 대신 주변 상황을 놓치기 쉽다. [God of War 개발자 설명, 2018.08.16](https://blog.playstation.com/2018/08/16/fighting-a-god-behind-the-scenes-of-god-of-wars-first-boss-battle/)

주로 3인칭이라는 조건이라면 기본 조작 검증부터 모두 3인칭으로 해야 한다.

---

## ⑤ 세계와 탐험

**비교 대상은 《젤다의 전설 브레스 오브 더 와일드》와 《Ghost of Tsushima》다.**

닌텐도 개발진은 삼각형 형태의 산과 구조물을 배치해 길을 선택하게 하고, 그 너머를 궁금하게 만드는 설계를 설명했다. [개발 발표를 다룬 Game Developer, 2017.10.03](https://www.gamedeveloper.com/design/enjoy-a-bit-of-fresh-insight-into-how-nintendo-built-i-breath-of-the-wild-i-)

Ghost of Tsushima는 바람과 주변 환경을 길 안내에 활용한다. [Sucker Punch 개발자 글, 2020.07.09](https://blog.playstation.com/?p=333111)

**적용 방안**

- 산등성이에서 멀리 보이는 성, 연기, 거대한 나무, 폭포를 실제 목적지로 만든다.
- 지도에는 아직 듣지도 못한 장소를 과도하게 표시하지 않는다.
- 주민의 소문과 상인의 이동, 동물의 행동이 탐험 단서가 되게 한다.
- 절차적 지형 위에 지역 고유의 역사와 사건을 배치한다.

**비용과 반대 의견**은 이동 시간이다. 풍경을 즐기고 싶은 날과 반복 이동을 빨리 끝내고 싶은 날이 다르다는 후기가 확인된다. [2026.12.04 이용자 토론](https://www.reddit.com/r/skyrim/comments/1yck4w7/do_you_prefer_walking_everywhere_in_skyrim_or/)

따라서 도보, 자동 여행, 마차, 빠른 이동을 함께 제공하는 편이 좋다.

---

## ⑥ 성장과 마법

**비교 대상은 《Noita》와 모로윈드 자체다.**

Noita는 주문을 조합하고 물질과 환경을 변화시키는 마법을 핵심으로 삼는다. [공식 게임 설명](https://www.noitagame.com/) · [공식 변경 기록, 2025.01.25까지 확인](https://www.noitagame.com/release_notes/)

**적용 방안**

주문을 다음과 같은 구성요소로 조립한다.

| 구성요소 | 예시 |
|---|---|
| 속성 | 화염, 냉기, 전격, 물, 바람, 중력 |
| 전달 방식 | 투사체, 접촉, 광선, 범위, 함정 |
| 발동 조건 | 명중, 시간 경과, 접근, 사망 |
| 변형 | 분열, 추적, 연쇄, 지속 |
| 세계 반응 | 연소, 결빙, 감전, 밀어내기, 지형 변화 |

강을 얼려 건너고, 밀가루 창고에 불이 번지고, 공중부양으로 성벽을 넘을 수 있게 한다.

**이득**은 소수의 규칙으로 많은 조합이 생기는 것이다. **비용**은 예측하지 못한 무한 반복, 성능 저하, 퀘스트 우회다. Noita도 재귀 문제와 주문 관련 충돌을 여러 차례 수정했다. [공식 패치 기록](https://www.noitagame.com/release_notes/)

지나치게 강한 조합을 발견하는 즐거움도 중요한 팬 의견이다. [모로윈드 기능 비교 토론, 2021.12.03](https://www.reddit.com/r/ElderScrolls/comments/r82er7)

싱글플레이인 만큼 재미있는 사기 조합은 일정 부분 허용하고, 저장 손상과 게임 진행 불능만 엄격하게 방지하는 방향을 추천한다.

---

## ⑦ 동료

**비교 대상은 《Dragon's Dogma 2》와 《Baldur's Gate 3》다.**

Dragon's Dogma 2의 동료는 전투 조언을 하고 승리 후 몸짓으로 교감한다. BG3는 개인적 가치관과 플레이어의 결정에 따른 관계 변화를 강조한다. [DD2 체험 기사, 2023.09.26](https://blog.playstation.com/2023/09/26/dragons-dogma-2-hands-on-report-with-capcoms-upcoming-ps5-action-rpg/) · [동료 설계 GDC 강연 자료, 2025.03](https://media.gdcvault.com/gdc2025/Slides/Moberly%26Dollarhyde_Lis%26Kate_DesigningRelationshipsHow.pdf)

**적용 방안**

- 각 동료에게 독립적인 목표와 가족, 직업, 가치관을 부여한다.
- 함께 다녀온 장소와 겪은 사건을 기억한다.
- 전투, 정찰, 제작, 협상, 운반 역할을 맡길 수 있게 한다.
- 헤어진 동료도 자기 삶을 계속 살아간다.
- 동료가 대신 싸우고 주인공은 관찰하거나 지시할 수 있게 한다.

**반대 후기**도 중요하다. DD2에서 반복적인 길 안내와 사다리 언급, 플레이어보다 먼저 행동하는 동료에 대한 불만이 있다. [2024.04.02 토론](https://www.reddit.com/r/DragonsDogma2/comments/1bts0x6/what_pawn_dialogue_drives_you_crazy_every_time/) · [2025.01.15 토론](https://www.reddit.com/r/DragonsDogma2/comments/1i1lrbo)

동료의 발언 빈도, 힌트 수준, 자율 행동 범위를 개별 조절할 수 있어야 한다.

---

## ⑧ 대화와 이야기

**비교 대상은 《Hades》와 《Baldur's Gate 3》다.**

Hades의 개발진은 플레이어가 게임으로부터 자신의 행동을 알아봐 준다는 느낌을 받도록 하는 것을 목표로 삼았다고 설명했다. [Greg Kasavin 인터뷰 인용, 2020.02.13](https://www.gamedeveloper.com/design/how-supergiant-weaves-narrative-rewards-into-i-hades-i-cycle-of-perpetual-death)

**적용 방안**

NPC가 다음 정보를 참고해 대사를 고르게 한다.

- 실제로 알 수 있는 사건
- 플레이어와의 과거 관계
- 직업과 출신
- 현재 감정과 건강
- 날씨와 시간
- 마지막 대화 시점
- 최근 발생한 지역 사건

처음에는 조건부 수작업 대사와 문장 조합을 구축하는 것이 좋다. 이후 언어 모델을 도입하더라도 대화가 세계의 확정된 사실을 벗어나지 않도록 제약할 수 있다.

**비용**은 대사 작성량과 사실관계 검증이다. 모든 NPC에게 실시간 생성형 AI를 적용했을 때의 장기적인 일관성, 실행 비용, 한국어 품질은 이번 조사에서 신뢰할 만한 비교 결과를 확인 못함.

AI 코딩 모델로 게임을 제작하는 것과 실행 중 언어 모델을 사용하는 것은 별개의 선택이다.

---

## ⑨ 전투

**비교 대상은 《Ghost of Tsushima》다.**

Sucker Punch는 적의 첫 공격에는 반응할 시간을 주고, 이후 연속 공격은 플레이어가 예측할 수 있게 설계했다고 설명한다. 빠른 공격만 반복하면 이기는 문제가 초기 개발 과정에서 실제로 발생했다. [개발자 전투 설계 글, 2020.06.23](https://blog.playstation.com/2020/06/23/ghost-of-tsushima-mastering-the-katana/)

**적용 방안**

- 실제 무기 길이와 궤적을 이용한 판정.
- 방패, 갑옷, 신체 부위에 따른 반응.
- 베기·찌르기·둔기의 역할 차이.
- 자세 붕괴와 밀치기, 반격, 무장 해제.
- 상대의 항복과 도주.
- 적 수에 따른 공격 순서와 포위 행동.

**반대 의견**은 스카이림의 쉬운 전투를 좋아하는 사람도 많다는 것이다. 정확한 충돌을 추가한 Precision 모드에서도 작은 적이 잘 맞지 않거나 벽에 무기가 걸리는 불편이 보고된다. [모드 이용 후기, 2025.04.21](https://www.reddit.com/r/skyrimmods/comments/1k48fup)

공격 보정, 방어 타이밍, 자동 회피, 적의 공격 빈도를 별도 설정으로 제공하는 것이 좋겠다.

---

## ⑩ 경제와 제작

**비교 대상은 《Mount & Blade II: Bannerlord》다.**

스카이림은 제작품의 가치가 높아지면 상인이 살 돈이 부족하고, 후반에는 플레이어가 돈을 쓸 곳이 부족해진다. [상인 자금 부족, 2025.02.26](https://www.reddit.com/r/skyrim/comments/1iydogr) · [후반 자금 과잉, 2026.02.03](https://www.reddit.com/r/skyrim/comments/1qui6k1)

Bannerlord 개발진은 마을과 작업장의 생산, 가격과 도시 발전을 연결하는 경제 설계를 설명했다. [TaleWorlds 개발자 글, 2019.04.25](https://www.taleworlds.com/en/Games/Bannerlord/Blog/107)

**적용 방안**

```text
광산 생산 감소
→ 철광석 부족
→ 대장간 생산 감소
→ 무기 가격 상승
→ 경비대 장비 부족
→ 도적 활동 증가
→ 운송 호위와 광산 복구 의뢰 발생
```

플레이어는 광산을 구하거나, 다른 지역에서 철을 수입하거나, 대장간에 투자할 수 있다.

**비용**은 경제 붕괴와 물가 폭등이다. 생필품 비축량, 수입 대체, 가격 변화 속도 제한 등 안전장치가 필요하다. NPC의 모든 식사를 개별 금화 단위까지 계산하면 계산량과 오류 가능성이 커진다.

---

## ⑪ 던전

**비교 대상은 《Elden Ring》의 대형 던전이다.**

스톰빌 성은 정문을 통해 강한 방어선을 돌파하거나 다른 통로로 침투할 수 있다. 공식 설명에서도 여러 입구와 경로를 설계 특징으로 소개한다. [Bandai Namco, 2026.06.05](https://en.bandainamcoent.eu/elden-ring/news/elden-ring-the-best-of-the-souls-series)

스카이림의 입구로 돌아오는 지름길을 편하다고 보는 의견과 구조를 예측하기 쉬워진다고 보는 의견이 갈린다. [2023.03.28 비교 토론](https://www.reddit.com/r/oblivion/comments/124gr2d) · [2026.12.18 비교 토론](https://www.reddit.com/r/OblivionRemaster/comments/1ynjlk9/i_prefer_oblivions_dungeons_to_skyrims/)

**적용 방안**

- 던전의 원래 용도부터 결정한다. 광산, 저수시설, 무덤, 군사기지 등이다.
- 정문과 우회로, 높은 곳이나 지하를 통한 침입을 지원한다.
- 적이 잠자고 식사하며 물자를 보관하는 공간을 둔다.
- 주인을 제거한 후 다른 세력이 점령하거나 주민들이 복구하게 한다.
- 필요하면 귀환 수단을 제공한다.

**비용**은 생성된 구조의 접근성과 퍼즐 검증이다. 자동으로 길 연결, 열쇠 위치, 탈출 가능성을 검사할 수 있다는 점은 코드 기반 제작에 유리하다.

---

## ⑫ 말과 이동

**비교 대상은 《Red Dead Redemption 2》와 《Horizon Forbidden West》다.**

Rockstar는 말의 이동 전환, 지형 분석, 장애물 회피를 별도로 설계했다. [개발자 강연, 2022.01.11](https://www.youtube.com/watch?v=8vtCqfFAjKQ) · [GDC 2021 발표 자료](https://media.gdcvault.com/GDC%2B2021/making_horses_gdc2021.pdf)

스카이림에서는 말이 사라지거나 전투에 개입해 죽는 문제와 승마를 적극 활용할 이유가 부족하다는 의견이 있다. [2025.01.23 토론](https://www.reddit.com/r/skyrim/comments/1i8bqqe) · [2025.12.30 토론](https://www.reddit.com/r/skyrim/comments/1pytqch/i_wish_skyrims_landscape_and_gameplay_encouraged/)

**적용 방안**

- 휘파람 호출, 짐가방, 전투 회피.
- 승마 상태에서 채집과 상호작용.
- 목적지까지 자동으로 도로 이동.
- 동료와 마차의 이동 속도 일치.
- 지형과 장애물에 맞춘 몸 기울기와 발 배치.

Horizon은 탈것의 도로 자동 추적과 자동 달리기를 지원한다. [공식 접근성 설명, 2022.02.10](https://blog.playstation.com/2022/02/10/accessibility-features-in-horizon-forbidden-west/)

**비용**은 말과 기수의 애니메이션 동기화 및 장애물 처리다. 자동 이동이 엉뚱한 방향을 선택하거나 멈춘다는 다른 게임의 실제 후기도 있다. [AC Valhalla 이용 사례, 2024.05.05](https://www.reddit.com/r/AssassinsCreedValhala/comments/1ckpwjy)

---

## ⑬ 화면 구성과 UI

스카이림 PC판에서 가장 분명한 장기 수요 중 하나다.

SkyUI는 아이템 검색, 정렬, 추가 정보 열, 거래와 보관함의 목록 기능을 개선했다. [SkyUI 원문](https://www.nexusmods.com/skyrimspecialedition/mods/12604?source_placement=requirements) · [6.12 업데이트, 2026.12.06](https://www.nexusmods.com/skyrimspecialedition/mods/12604?tab=files)

BG3는 패드 사용자를 위해 원형 메뉴에 행동과 주문을 조직했다. [Larian 개발자 글, 2023.09.05](https://blog.playstation.com/2023/09/05/how-baldurs-gate-3-adapts-its-expansive-rpg-gameplay-for-your-dualsense-controller/)

**적용 방안**

- 키보드·마우스는 검색 가능한 목록과 비교표.
- 패드는 원형 메뉴와 즐겨찾기.
- 장비 세트와 주문 조합 저장.
- 제작 재료 자동 정리.
- 아이템을 보관한 장소까지 검색.
- UI 크기, 글자, 투명도, 정보량 조절.
- HUD를 숨겨도 환경 단서로 탐험 가능.

**부작용**은 정보 과잉과 중요한 아이템 누락이다. Diablo IV의 전리품 필터는 더 좋은 효과를 가진 장비까지 숨기는 문제가 발생해 2026년 4월 패치에서 수정됐다. [공식 패치 기록, 2026.04.28](https://news.blizzard.com/en-us/article/24271857/diablo-iv-patch-notes-3-0)

자동 정리와 필터에는 항상 전체 보기와 되돌리기 기능이 있어야 한다.

---

## ⑭ 도시 규모

스카이림의 도시가 작다는 불만은 흔하다. 다만 모든 건물에 들어가고 주민의 이름을 기억할 수 있는 작은 도시가 익명의 군중으로 가득한 도시보다 좋다는 반대 의견도 강하다. [2026.02.18 토론](https://www.reddit.com/r/skyrim/comments/1r891c7)

**비교 대상**

- KCD2의 개별 주민과 도시 시뮬레이션. [개발자 발표, 2026.06.19](https://www.youtube.com/watch?v=yMlTT-yqdmc)
- 위쳐 3 보클레어의 건축 자산 재사용과 환경 제작 비용 관리. [CD Projekt Red GDC 강연, 2017년](https://gdcvault.com/play/1023965/Building-Beauclair-Capital-City-in)

**적용 방안**

중심 시장, 장인 구역, 빈민가, 귀족가, 성채, 외곽 농지를 실제 기능으로 연결한다. 집마다 누구의 집인지, 어디서 일하는지, 도시가 어떤 물자를 외부에 의존하는지 설명할 수 있어야 한다.

**비용**은 대규모 길 찾기와 실내외 렌더링이다. 처음에는 완전하게 생활하는 주민이 있는 중소 도시 하나를 구현하고, 같은 시스템의 확장성을 검증하는 편이 합리적이다.

---

## ⑮ 버그와 성능

**비교 대상은 《Factorio》와 BG3의 자동 검증 방식이다.**

Factorio 개발진은 게임 규칙의 결과가 예상과 일치하는지 자동으로 확인하고, 그래픽 출력 없이도 GUI 조작을 시험하는 체계를 설명했다. [개발자 글, 2014.11.14](https://www.factorio.com/blog/post/fff-60) · [후속 설명, 2021.06.18](https://www.factorio.com/blog/post/fff-366)

Larian도 NPC를 여러 지역으로 이동시키고 기본 충돌과 성능을 확인하는 테스트 봇을 사용했다. [PC Gamer의 개발진 설명 보도, 2020년](https://www.pcgamer.com/larian-explains-how-a-quality-assurance-bot-helps-test-baldurs-gate-3/)

혼자 AI 코딩 모델로 장기간 개발한다면 다음 기능을 초기부터 포함시키는 것을 가장 강하게 권한다.

- 게임 세계를 화면 없이 며칠·몇 년 진행하는 시험.
- 모든 마을과 던전의 이동 가능 여부 검사.
- 주요 NPC가 사망한 상태에서 퀘스트 진행 시험.
- 저장과 불러오기 전후 세계 상태 비교.
- 이전 버전의 저장 데이터 변환.
- 자동 전투와 자동 여행을 이용한 반복 플레이 시험.
- 평균 FPS와 함께 최악 구간 프레임 시간 기록.

자동화된 시험은 새로운 코드가 기존 기능을 깨뜨린 시점을 찾는 데 특히 가치가 크다. 다만 실제 재미와 애니메이션의 어색함은 별도로 관찰해야 한다.

---

## ⑯ 화면과 소리

스카이림은 이 영역에서 여전히 경쟁력이 높다. 음악만 들어도 특정 지역과 당시의 경험이 떠오른다는 이용자 후기가 이어지고 있다. [2026.09.19 토론](https://www.reddit.com/r/skyrim/comments/1wkbxqy/the_music_from_this_game_is_gorgeous/)

Ghost of Tsushima 개발진은 전역 바람을 풀과 연기, 폭발 등 여러 효과가 공유하도록 만들었다. 음악은 여러 층으로 분해하여 게임 상황에 맞게 재생하는 방식으로 제작했다. [시각 효과 개발자 글, 2021.01.12](https://blog.playstation.com/2021/01/12/how-stunning-visual-effects-bring-ghost-of-tsushima-to-life/) · [음악 제작기, 2020.07.02](https://blog.playstation.com/2020/07/02/score-of-tsushima-the-soundtrack-of-ghost-of-tsushima/)

**적용 방안**

- 바람의 방향이 나무, 옷, 머리카락, 연기, 눈보라에 일관되게 반영된다.
- 비가 오면 주민이 피하고 노면이 젖으며 발소리가 바뀐다.
- 광산이 멈추면 도시의 망치 소리도 줄어든다.
- 낮과 밤, 계절, 지역, 사건에 따라 환경음과 음악이 변한다.
- 전투가 끝나면 위험도가 정상으로 복귀했는지 확인한다.

스카이림의 전투 음악이 계속 재생되는 문제도 실제 이용자 불만이 있다. [2025.01.23 사례](https://www.reddit.com/r/skyrim/comments/1i814s1)

이 영역은 제작 비용이 매우 크다. 코드로 효과를 연결할 수 있지만 고품질 캐릭터, 동작, 재질, 음악 자체를 얼마나 확보할 수 있는지는 별도 검증이 필요하다.

---

# 5. 살아 있는 세계를 만드는 핵심

## Radiant AI는 무엇을 약속했나

2005년 Gavin Carter는 NPC에게 언제 배가 고픈지, 어디서 자는지, 무엇을 구하고 어느 가게를 이용할지 설정하고 스스로 행동하게 하는 시스템을 설명했다. [개발자 인터뷰 원문, 2005.03.08](https://www.gamesfirst.com/articles/2005/the-elder-scrolls-iv-oblivion-an-interview-with-bethesda-softworks/)

같은 해 Todd Howard의 E3 시연에서는 NPC가 사격 연습을 하고 물약을 사용하며 식량을 얻는 행동을 소개했다. [E3 2005 시연 영상, 2017.04.13 재게시](https://www.youtube.com/watch?v=8ZJ4Osk2yNo) · [시연 대사와 실제 구현 비교, 2025.06.07](https://blog.paavo.me/radiant-ai/)

실제 출시판에도 상당한 기능이 남아 있다.

- NPC가 자기 소지품과 능력치를 사용한다.
- 시간과 조건에 따른 행동 패키지가 있다.
- 사냥꾼에게 사슴고기를 찾게 하면 고기를 가진 사슴을 발견해 사냥할 수 있다.
- 개인의 책임감에 따라 다른 사람의 물건을 취할 수도 있다.

[실제 게임 데이터·시스템 분석, 2025.06.07](https://blog.paavo.me/radiant-ai/)

## 왜 줄였나

| 이유 | 근거 수준 |
|---|---|
| NPC가 훔친 물건을 이용자가 버그로 오해할 수 있음 | Pete Hines의 2006년 인터뷰를 인용한 분석으로 확인. 원 잡지 본문 직접 대조는 확인 못함 |
| 자율적인 절도와 폭력이 연쇄적으로 발생 | 당시 보도와 사후 분석에서 확인 |
| 성능·개발 도구·애니메이션 제약 | 기술 분석자의 추정 |
| 모든 주민이 서로 죽여 AI를 대폭 삭제했다는 이야기 | 널리 퍼진 일화 전체의 원 출처는 확인 못함 |

[PC Zone 165호, 2006.03](https://archive.org/details/PC_Zone_165_March_2006/page/n31/mode/2up) · [GamesBeat 당시 비평, 2010년](https://gamesbeat.com/dimming-the-radiant-ai-in-oblivion/) · [출처 추적 및 기술 분석, 2025.06.07](https://blog.paavo.me/radiant-ai/)

정확히 어떤 기능을 얼마나 삭제했는지 보여주는 공식 변경 목록은 확인하지 못했다.

## 스카이림에서는 어떻게 달라졌나

스카이림은 주변에서 일어난 사건과 조건에 맞춰 퀘스트의 등장인물과 물건을 동적으로 선택하는 Radiant Story와 장면 시스템을 발전시켰다.

예를 들어 플레이어가 물건을 떨어뜨렸을 때 주변 주민 중 조건에 맞는 사람을 선택해 다툼을 일으키는 장면을 구성할 수 있다. [기술 분석, 2025.06.07](https://blog.paavo.me/radiant-ai/)

전직 리드 디자이너 Bruce Nesmith는 AI가 자연스러워질수록 이용자가 그 기술을 의식하지 않게 된다고 설명했다. [인터뷰, 2025.10.16](https://frvr.com/blog/news/elder-scrolls-designer-explains-that-radiant-ai-is-an-enormous-investment-for-bethesda-but-every-improvement-actually-makes-it-less-noticeable-to-players/)

흥미로운 자료도 있다.

| 게임 | AI 행동 패키지 수 | 시간표가 있는 비율 |
|---|---:|---:|
| 오블리비언 | 약 7,200 | 약 50% |
| 스카이림 | 약 6,000 | 약 25% |
| 스타필드 | 약 3,500 | 약 6% |

[Paavo의 게임 데이터 분석, 2025.06.07](https://blog.paavo.me/radiant-ai/)

이 수치는 공식 통계가 아니다. 작성자도 작품마다 패키지 활용 방식이 달라 단순 비교할 수 없다고 지적한다. 스타필드의 2026년 업데이트 이후 동일 분석을 재실행한 결과는 확인 못함.

## 이후 게임이 더 잘한 것

### Kingdom Come: Deliverance II

주민의 원하는 상태를 행동 트리로 정하고, 현재 상태에서 목표에 도달할 방법을 계획하는 방식이다. 개발진은 GOAP와 모듈식 행동 트리를 결합했다. [GDC 강연 개요, 2025년](https://gdcvault.com/play/1035576/Game-AI-Summit-Combining-GOAP) · [발표 자료](https://media.gdcvault.com/gdc2025/Slides/Marko_Matej_CombiningGOAPandMBTs.pdf)

대장장이가 힘이 세고 망치를 들고 다녀서 위협에도 다르게 반응한다는 구체적인 사례도 있다. [Epic Games 개발 취재, 2024년](https://store.epicgames.com/news/kingdom-come-deliverance-ii-medieval-rpg-preview?lang=en-US)

### Dwarf Fortress

개발자 Tarn Adams의 실제 테스트 기록이 특히 인상적이다.

드워프가 용의 동굴에 유물을 찾으러 갔지만 유물이 이미 사라졌다. 술집에서 소문을 수집하자 두 계절 전에 다른 용병이 먼저 가져가 인간 사원에 돌려주었다는 사실을 알아냈다.

이 과정은 소문을 수집하는 기능을 시험하다 발견한 결과였다. [개발자 원문, 2017.09.07](https://www.bay12games.com/dwarves/dev_2017.html)

이 게임은 인물의 본명과 가명에 따라 주민이 알고 있는 평판도 분리했다. [개발자 기록, 2017.01.04~10](https://www.bay12games.com/dwarves/dev_2017.html)

### 이 두 방식을 판타지 RPG에 합치면

다음은 내 설계 제안이다.

| 주민이 살아 있다고 느끼는 순간 | 가짜로 느끼는 순간 |
|---|---|
| 출근하던 상인이 길에서 사고를 당해 가게가 닫힘 | 사고를 당해도 가게는 항상 영업함 |
| 범죄 목격자가 경비대까지 달려가 신고함 | 아무도 못 봤는데 모든 경비병이 즉시 알아냄 |
| 죽은 상인의 가족이 가게를 물려받음 | 죽자마자 영원히 상점 기능이 사라짐 |
| 전쟁 후 부상병과 난민이 도시로 들어옴 | 승전 대사만 바뀌고 도시가 그대로임 |
| 동료가 과거에 함께 구했던 사람을 알아봄 | 오래 함께 다녀도 늘 같은 대사만 함 |
| 농작물 피해가 식량 가격과 의뢰로 연결됨 | 시장의 상품과 가격이 항상 같음 |

여기서 중요한 것은 **인과관계가 이용자에게 보이는 것**이다.

NPC가 복잡하게 행동해도 이용자가 이유를 알아낼 수 없다면 버그처럼 느낄 수 있다. 소문, 영업 안내문, 목격자 증언, 일지, 실제 물건의 변화가 함께 있어야 한다.

---

# 6. 스카이림 모드가 지난 10여 년 동안 고쳐온 것

## 실제 다운로드 규모

Nexus의 누적 추천 목록과 2026년 12월 18일 갱신된 m0use의 Nexus 기반 다운로드 집계를 비교했다.

아래 수치는 후자의 집계다. 해당 자료가 추적하는 378개 모드 기준이며 전체 Nexus를 빠짐없이 조사한 순위는 아니다. 재설치와 업데이트도 포함될 수 있으므로 고유 이용자 수로 해석하면 안 된다.

[집계 원문, 2026.12.18](https://m0use.net/mod-database/skyrim-special-edition/) · [Nexus 누적 추천 목록, 조사일 확인](https://www.nexusmods.com/skyrimspecialedition/mods/topalltime)

| 모드 | 누적 다운로드 약 | 해결하거나 개선한 것 |
|---|---:|---|
| SSE Engine Fixes | 3,087만 | 엔진 오류와 안정성 |
| USSEP | 2,889만 | 퀘스트·아이템·세계 데이터 오류 |
| Address Library | 2,755만 | 네이티브 모드 개발과 버전 대응 기반 |
| SkyUI | 2,697만 | 인벤토리, 검색, 정렬, 모드 설정 |
| SMIM | 1,778만 | 사물과 건축물의 입체감 |
| Ordinator | 1,679만 | 기술과 캐릭터 성장 다양성 |
| Apocalypse | 1,660만 | 주문 종류와 마법 활용 방식 |
| Relationship Dialogue Overhaul | 1,401만 | 관계에 따른 대화 |
| Alternate Start | 1,190만 | 반복되는 도입부와 출신 선택 |
| True Directional Movement | 975만 | 360도 이동과 3인칭 플레이 |
| Immersive Citizens | 810만 | 주민의 일과와 위협 반응 |

모드의 수요를 보면 그래픽, RPG 시스템, 조작감, 안정성, 생활감이 모두 중요하다.

## 특히 참고할 만한 모드

| 모드 | 원문과 확인한 기능 | 자체 제작 시 반영할 점 |
|---|---|---|
| [True Directional Movement, 2026.09.01 갱신](https://www.nexusmods.com/skyrimspecialedition/mods/51614) | 방향 자유 이동, 표적 관련 기능 | 기본 캐릭터 조작에 통합 |
| [SmoothCam](https://github.com/mwilsnd/SkyrimSE-SmoothCam/blob/master/README.md?plain=1) | 카메라 보간, 조준 위치 계산 | 상황별 카메라와 조준 보정 |
| [Precision, 2026.09.01 갱신](https://www.nexusmods.com/skyrimspecialedition/mods/72347?tab=description) | 무기 충돌, 피격 반응, 타격 정지 | 전투 판정과 난도 보정 |
| [Immersive Citizens, 2022.06.21 갱신](https://www.nexusmods.com/skyrimspecialedition/mods/173) | 주민 생존 행동과 생활 일정 | 위험 평가와 대피 |
| [AI Overhaul, 2026.06.19 갱신](https://www.nexusmods.com/skyrimspecialedition/mods/21654) | 기존 주민 행동 확장 | 생활 역할과 일정 데이터 |
| [Skyrim Reputation, 2019.12.25 갱신](https://www.nexusmods.com/skyrimspecialedition/mods/22374) | 행적과 도덕적 평판 | 지역별·개인별 평판 분리 |
| [Ordinator, 2025.10.12 갱신](https://www.nexusmods.com/skyrimspecialedition/mods/1137) | 퍽과 캐릭터 빌드 다양화 | 새로운 플레이 방식을 여는 성장 |
| [Alternate Start](https://www.nexusmods.com/skyrimspecialedition/mods/272) | 여러 출신과 시작 상황 | 직업·출신에 따른 시작 |
| [Convenient Horses](https://www.nexusmods.com/skyrimspecialedition/mods/9519?source_placement=requirements) | 말 호출과 동료 승마 | 기본 이동 기능으로 통합 |

일부 모드의 정확한 최신 갱신일과 1.7.104 완전 호환 여부는 확인 못함. 여기서는 설치 추천보다 설계 사례로 조사했다.

한국어 커뮤니티에도 SmoothCam의 상황별 위치를 직접 조절해 전투 경험을 개선했다는 사례가 있다. [엘더스크롤 갤러리, 2021.02.01](https://gall.dcinside.com/mgallery/board/view/?id=skyrim&no=131183)

## 모드로도 완전히 해결하기 어려운 구조적 문제

| 문제 | 기존 게임에서 어려운 이유 | 처음부터 만들 때의 이점 |
|---|---|---|
| 주민의 지속적인 삶 | 기존 NPC와 퀘스트의 상태 의존성 | 모든 주민이 공통 생활 규칙 사용 |
| 선택에 따른 세계 변화 | 기존 대사와 이야기 분기 부족 | 사건 기록을 모든 시스템이 공유 |
| 도시 확장 | 기존 건물 위치와 이동 경로, 퀘스트 충돌 | 도시 생성과 이동 체계를 함께 구현 |
| 완전한 경제 | 상점과 생산·소비가 별개로 구성됨 | 실제 재고와 생산을 공통으로 관리 |
| 일관된 3인칭 전투 | 애니메이션·카메라·판정 모드 간 조율 | 하나의 입력과 물리 체계로 통합 |
| 장기 저장 호환성 | 실행 파일과 플러그인 변경 | 저장 형식과 변환 절차를 직접 관리 |

AI Overhaul은 다른 모드와의 충돌을 조정하기 위한 공식 패치 모음이 별도로 유지된다. [패치 허브, 2026.11.30](https://www.nexusmods.com/skyrimspecialedition/mods/35823)

2026년 스카이림 실행 파일 업데이트 이후에도 네이티브 플러그인 대응 문제가 반복됐다. [SKSE 개발진 공지](https://skse.silverlock.org/) · [2026.12.18 모드 집계 설명](https://m0use.net/mod-database/skyrim-special-edition/)

이러한 기능을 모드로 절대 구현할 수 없다는 증거는 확인 못했다. 다만 기존 게임 전체가 공유하는 규칙을 바꾸려면 호환성 비용과 검증 범위가 크게 늘어난다는 근거는 충분하다.

오리지널 게임을 만드는 가장 강력한 명분이 여기에 있다.

---

# 7. 엘더스크롤 6은 현재 어디까지 확정됐나

## 공식 확인

| 항목 | 상태 |
|---|---|
| 정식 부제 | **The Elder Scrolls VI: Sentinel** |
| 개발 엔진 | Creation Engine 3 |
| 개발 상태 | Bethesda의 핵심 개발 프로젝트 |
| 내부 플레이 | 개발진이 매일 플레이 중이라고 발표 |
| 세계관 단서 | 해머펠의 여왕 Iradne과 나방 사제 Yazar, 4시대 206년 언급 |
| 출시일 | 확인 못함 |
| 실제 플레이 영상과 구체적인 시스템 | 확인 못함 |
| 최종 지원 플랫폼 | 확인 못함 |

[Bethesda 개발 현황 공식 발표, 2026.07.17](https://bethesda.net/en-US/news/a-note-from-bethesda-game-studios) · [공식 명칭 공개 영상, 2026.11.03](https://www.youtube.com/watch?v=mFu8t9735IY) · [엘더스크롤 공식 홈페이지](https://elderscrolls.bethesda.net/en-US)

해머펠 관련 단서는 공식 발표에 등장한다. 플레이 가능한 전체 지역과 정확한 시작 연도까지 확정된 것은 확인 못했다.

## 아직 소문인 것

- 거의 느껴지지 않는 로딩 전환.
- 완전히 새로운 애니메이션 시스템.
- 대규모 항해와 해상전.
- 정확한 출시 연도와 지도 범위.

로딩과 애니메이션에 관한 최근 보도가 있지만 공식 기능 발표까지 확인되지는 않는다. [MP1st 보도, 2026.12.15](https://mp1st.com/news/the-elder-scrolls-vi-could-make-loading-screens-unnoticeable)

한국어 커뮤니티에서도 해상전과 심리스 이동을 놓고 여러 예상이 나오고 있다. [해상전 관련 개인 분석, 2026.11.10](https://gall.dcinside.com/mgallery/board/view/?id=skyrim&no=278850&page=1) · [로딩 관련 토론, 2026.12.17](https://gall.dcinside.com/mgallery/board/view/?id=skyrim&no=279429&page=1)

## 팬들이 원하는 것과 걱정하는 것

| 기대 | 우려 |
|---|---|
| 반응성 높은 전투 | 액션 난도만 높아지는 것 |
| 주문 제작과 자유로운 마법 | RPG 시스템의 추가 단순화 |
| 평판과 범죄의 장기적 결과 | 주인공의 행동이 무시되는 세계 |
| 다양한 길드와 역할극 | 한 캐릭터가 모든 길드의 대표가 되는 전개 |
| 밀도 높은 도시와 야외 탐험 | 스타필드식 반복 시설과 이동 단절 |
| 자유로운 모딩 | 업데이트와 모드 생태계 문제 |

[팬 희망사항, 2026.11.10](https://www.reddit.com/r/TESVI/comments/1xsmrrp/what_are_your_smaller_hopes_for_sentinel/) · [2026.11.17](https://www.reddit.com/r/TESVI/comments/1xy5woj/wishlists_for_sentinel_whats_yours/) · [2026.11.25](https://www.reddit.com/r/TESVI/comments/1y4yyz2/what_are_you_hoping_for_in_sentinel/) · [우려 사항 토론, 2026.05.21](https://www.reddit.com/r/ElderScrolls/comments/1tj3mkd/whats_your_greatest_fears_regarding_tesvi/)

아직 출시되지 않은 Sentinel의 완성도를 기준으로 경쟁력을 평가할 수는 없다. 현재 플레이 가능한 게임들의 장점을 조합하는 것이 타당하다.

---

# 8. 오래 조작하기 힘든 사람도 즐길 수 있는 방법

이 부분은 게임의 주요 차별점으로 발전시킬 가치가 매우 높다.

Microsoft의 최신 접근성 지침도 반복 입력, 장시간 누르기, 동시 입력이 필요한 동작에 대체 조작을 제공하도록 권장한다. [Xbox Accessibility Guideline 107, 2026.11.13 갱신](https://learn.microsoft.com/en-us/xbox/accessibility/xbox-accessibility-guidelines/107)

## 실제 게임의 사례

| 게임 | 기능 | 장점과 한계 |
|---|---|---|
| [AC Valhalla, 2021.01.25](https://news.ubisoft.com/en-us/article/5Rys9UeXZh9bAjnHBZN4pC/assassins-creed-valhalla-bringing-accessibility-to-a-viking-epic) | 말과 배의 자동 경로 추적 | 이동 부담 감소. 경로 선택 오류가 있을 수 있음 |
| [Horizon Forbidden West, 2022.02.10](https://blog.playstation.com/2022/02/10/accessibility-features-in-horizon-forbidden-west/) | 자동 달리기, 회복, 활공, 탈것 도로 추적 | 필요한 보조만 선택 가능 |
| [The Last of Us Part I, 2022.08.26](https://blog.playstation.com/2022/08/26/the-last-of-us-part-i-full-list-of-accessibility-features/?sf259889547=1) | 자동 조준, 카메라 방향 보정, 입력 방식 변경 | 직접 플레이를 유지하면서 부담 완화 |
| [Final Fantasy XVI, 2023.08.04 접근성 리뷰](https://caniplaythat.com/2023/08/04/final-fantasy-xvi-accessibility-review/) | 자동 회피, 한 버튼 연속 공격 | 전투 부담이 크게 감소하지만 당시 강제 QTE가 남아 있었음 |
| [Final Fantasy XII, 개발자 인터뷰 2017.07.07](https://blog.playstation.com/archive/2017/07/07/extended-play-how-final-fantasy-xiis-gambit-created-one-of-the-most-distinct-rpgs-ever) | 조건을 정해 자동으로 전투하는 갬빗 | 설계와 관찰의 재미. 설정이 복잡할 수 있음 |
| [AC Discovery Tour, 2017.09.27](https://news.ubisoft.com/en-us/article/13sXevEgX278m7jxcX5uhM/assassins-creed-origins-discovery-tour-shows-a-different-side-of-ancient-egypt) | 전투 없는 자유 관람과 안내 | 편안한 탐험. 긴장감과 목표 부족 |
| [WorldBox, Steam 2021.12.02 출시](https://store.steampowered.com/app/1206560/WorldBox_God_Simulator/) | 문명이 성장하고 전쟁하는 과정을 관찰 | 조작 없이도 사건이 이어짐. 개인 캐릭터 중심 RPG와 경험이 다름 |

### 이용자들의 실제 반응

FF12 이용자 중에는 회복과 일반 공격을 완전히 자동화하고 중요한 순간에만 개입하는 사람이 있다. 반대로 주인공을 직접 조작하고 나머지 동료만 자동으로 쓰는 사람도 있다. [2026.10.27 토론](https://www.reddit.com/r/FinalFantasy/comments/1xgehw4/when_you_guys_play_final_fantasy_xii_do_you_set/)

Discovery Tour는 조작이 어려운 가족이 편하게 풍경을 보도록 도와줬다는 후기가 있는 한편, 교육적이지만 게임으로서는 재미가 부족하다는 평가도 있다. [2022.03.13 토론](https://www.reddit.com/r/assassinscreed/comments/tdjd19) · [긍정 후기, 2025.11.17](https://www.reddit.com/r/AssassinsCreedOrigins/comments/1ozpg0e/is_it_bad_that_im_enjoying_the_discovery_tours/)

## 이 게임에 추천하는 조작 방식

다음은 기존 사례를 종합한 내 설계안이다.

| 단계 | 플레이 방식 |
|---|---|
| 직접 조작 | 일반적인 3인칭 액션 RPG |
| 조작 보조 | 자동 달리기, 회피, 조준, 채집, 회복 |
| 자동 여행 | 목적지만 정하면 걷거나 말을 타고 이동 |
| 전술 지시 | 누구를 먼저 공격할지, 어떤 방식을 쓸지 지정 |
| 자동 모험 | 캐릭터와 동료가 탐험하고 전투하며 필요할 때 보고 |
| 생활 관전 | 캐릭터가 자기 직업과 일정을 수행하는 모습을 관찰 |
| 세계 관전 | 특정 주민, 상단, 군대, 마을을 자유 카메라로 따라감 |

예를 들어 다음과 같이 플레이할 수 있다.

```text
북쪽 항구도시까지 여행한다.
가능하면 대로를 이용한다.
여관이 나오면 쉬어 간다.
강한 적은 우회한다.
약초를 발견하면 채집한다.
동료가 위험해지면 보호한다.
중요한 대화와 선택에서는 멈춘다.
```

그리고 사용자는 말 위에서 지나가는 풍경을 보며 필요할 때만 개입한다.

### 반드시 갖춰야 할 안전장치

- 아무 때나 직접 조작으로 복귀.
- 자동 행동 중 일시정지와 시간 배속.
- 사망 위험, 중요 선택, 고가 거래 직전 정지.
- 자동 판매 금지 품목 지정.
- 길이 막히면 우회하거나 이용자에게 알림.
- 자동 행동 기록과 직전 저장 복구.
- 직접 플레이와 자동 플레이 사이의 성장 보상 차별 없음.

자동화를 켜면 중요한 발견까지 전부 지나쳐버리는 문제가 생길 수 있다. 새로운 장소나 특별한 사건을 발견했을 때 잠시 멈추고 보여주는 기능도 필요하다.

---

# 9. 혼자 AI 코딩 모델로 만든다면 어떤 구조가 유리한가

여기부터는 조사 자료를 바탕으로 한 내 기술적 판단이다.

## 모든 기능이 같은 세계 상태를 공유하도록 만든다

```text
세계의 시간과 날씨
        │
        ▼
지형 · 건물 · 사물 · 자원
        │
        ▼
주민 · 동물 · 플레이어 · 세력
        │
        ▼
욕구 · 목표 · 행동 · 이동 · 전투
        │
        ▼
사건 기록 · 기억 · 소문 · 평판
        │
        ▼
경제 · 퀘스트 · 대화 · 관계 변화
        │
        ▼
3인칭 화면 · 애니메이션 · 소리 · UI
```

플레이어와 주민이 동일한 세계 규칙을 사용하면 여러 장점이 있다.

- 주민이 할 수 있는 활동을 플레이어도 배울 수 있다.
- NPC용 길 찾기를 자동 여행에 활용할 수 있다.
- 동료 전투 AI를 주인공의 자동 전투로 활용할 수 있다.
- 세계 시뮬레이션을 그대로 자동 시험에 활용할 수 있다.
- 관전 중에도 세계가 계속 진행된다.

이 구조가 이번 프로젝트에서 가장 큰 개발 효율을 가져올 가능성이 있다.

## 코드 기반 제작과 궁합이 좋은 부분

| 영역 | 가능성 | 이유 |
|---|---|---|
| 세계 시뮬레이션 | 매우 높음 | 규칙과 데이터 중심 구현 |
| 경제·무역·생산 | 매우 높음 | 자동 계산 및 장기 시험 가능 |
| 평판·기억·소문 | 매우 높음 | 사건 기록 재사용 가능 |
| 자동 이동과 전투 | 높음 | 주민 행동 시스템과 기능 공유 |
| 주문 조합 | 높음 | 공통 효과의 조합으로 확장 |
| 절차적 지형과 건물 | 높음 | 생성 규칙과 자동 검사 가능 |
| 퀘스트 구조 | 높음 | 상태와 조건 자동 검증 가능 |
| 자연스러운 캐릭터 동작 | 어려움 | 실제 동작 품질과 시각 검수 필요 |
| 고품질 얼굴과 복장 | 어려움 | 조형과 재질의 일관성 필요 |
| 장대한 음악과 전문 성우 수준 연기 | 매우 어려움 | 별도 제작 기술과 자산 필요 |

AI 코딩 모델만 활용해서 어느 정도의 3D 그래픽과 연기 품질까지 달성할 수 있는지 객관적으로 입증한 사례는 이번 조사에서 확인 못했다.

---

# 10. 가장 먼저 만들어야 할 검증용 세계

대륙 전체를 만들기 전에 아래와 같은 지역 하나가 실제로 살아 움직이도록 만드는 것을 추천한다. 장기 목표는 그대로 유지한다.

### 구성

- 성벽과 시장이 있는 도시 하나
- 농촌 마을 세 곳
- 광산과 제재소
- 숲, 강, 산, 목초지
- 도적단과 경비대
- 골짜기를 통과하는 무역로
- 여러 방식으로 진입 가능한 던전
- 독립적인 생활을 하는 주민과 동료
- 말을 이용한 자동 여행

### 실제로 벌어져야 하는 사건

어느 날 광산에서 사고가 발생한다.

1. 부상자가 생기고 광부들의 출근이 중단된다.
2. 대장간의 철 공급이 줄어든다.
3. 상인이 다른 마을에서 철을 구하려 한다.
4. 광부 가족이 치료비를 구한다.
5. 경비대가 광산 주변을 통제한다.
6. 도적이 운송 경로의 변화를 이용한다.
7. 플레이어가 직접 구조하거나 동료를 보낼 수 있다.
8. 아무것도 하지 않아도 주민들이 대응한다.
9. 사건이 끝나면 광산, 시장, 주민 관계와 소문에 변화가 남는다.
10. 그 과정을 직접 플레이하거나 처음부터 끝까지 구경할 수 있다.

이 시나리오 하나에 탐험, NPC, 물리, 경제, 전투, 동료, 퀘스트, 대화, 이동, 접근성, 저장이 모두 들어간다.

### 초기 완성도를 판단할 기준

다음 수치는 공식 통계가 아닌 **내가 제안하는 개발 목표**다.

| 검증 항목 | 목표 |
|---|---|
| 세계 지속성 | 플레이어가 개입하지 않아도 100일 이상 정상적인 생활 유지 |
| 주민 행동 | 근무지가 없어지거나 길이 막혀도 대체 행동 수행 |
| 선택 결과 | 동일 사건에서 최소 5개의 실질적으로 다른 해결 방식 |
| 기억 | 사건 당사자와 목격자, 무관한 주민의 반응 차이 |
| 자동 여행 | 장거리 이동 중 길 막힘과 위험 상황에서 정상 복구 |
| 3인칭 | 실내·전투·활·마법·루팅 모두 시점 전환 없이 이용 |
| 저장 | 다양한 시점에서 저장 후 불러와도 세계의 인과관계 유지 |
| 성능 | 도심·숲·대규모 전투에서 프레임 지연과 메모리 증가 측정 |

---

# 최종 판단

오리지널 판타지 RPG를 장기간 만든다는 조건이라면 참고 작품을 다음처럼 정리하는 것이 좋겠다.

| 가져올 장점 | 가장 중요한 참고 작품 |
|---|---|
| 돌아와 살고 싶은 세계 | 스카이림 |
| 세계의 규모와 생활의 자유 | 대거폴 |
| 문화와 마법의 깊이 | 모로윈드 |
| 기억에 남는 길드 퀘스트 | 오블리비언 |
| 주민의 실제 일상 | Kingdom Come: Deliverance II |
| 역사와 사건의 인과관계 | Dwarf Fortress |
| 선택의 결과 | Baldur's Gate 3 |
| 3인칭 전투와 자연스러운 탐험 | Ghost of Tsushima |
| 환경과 마법의 상호작용 | Noita |
| 동료와 함께 떠나는 모험 | Dragon's Dogma 2 |
| 경제와 지역 변화 | Bannerlord |
| 승마 | Red Dead Redemption 2 |
| 자동 전투와 전술 설정 | Final Fantasy XII |
| 무조작 관람 | Discovery Tour, WorldBox |
| 자동 검증과 안정성 | Factorio |

**가장 앞설 가능성이 높은 부분은 살아 있는 세계와 자유로운 플레이 방식의 결합이다.**

직접 검을 들고 싸우고 싶은 날에는 3인칭 액션 RPG로 즐긴다. 피곤한 날에는 동료에게 전투를 맡기고 말을 타고 경치를 본다. 아무것도 조작하기 싫은 날에는 여관에 앉아 주민들의 하루와 세계에서 벌어지는 사건을 지켜본다.

그러면서 어제 도와준 사람과 일주일 전 벌어진 전쟁이 오늘의 세계에 남아 있다.

이 경험을 일관되게 구현한다면 기존 엘더스크롤 시리즈에서 충분히 발전시키지 못했던 부분을 크게 앞설 수 있다고 판단한다.

