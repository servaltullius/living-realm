// 주민이 하는 말. 누가 무엇을 아는지는 memory.js가 정하고, 여기서는 그 사람이 아는 것만 그 사람의 말투로 옮긴다.
import { FAVORS } from './memory.js';

/** 부를 때의 이름 */
export const NAMES = { smith: '브란', farmer: '오르빈', farmwife: '마렌', woodcutter: '토르벤', fisher: '헤이크', shopkeeper: '리사벳', innkeeper: '고르단', elder: '이소르 어르신' };

/**
 * 한 일을 말하는 토막. what 무엇을(say가 그 일을 겪은 사람이면 own[그 사람]을 쓴다), past '-다면서요'와 '-대요' 앞, now '-는 걸 봤다' 앞, was 이름 앞에 붙는 꼴, who 짧게 부르는 말
 */
const TALE = {
  fish: {
    did: { what: '헤이크네 물고기를 여관까지', own: { fisher: '내 물고기를 여관까지' }, past: '날라 줬', now: '날라 주는', was: '날라 준', who: '물고기 날라 준' },
    refused: { what: '헤이크 부탁을', own: { fisher: '내 부탁을' }, past: '거절했', now: '거절하는', was: '거절한', who: '헤이크 부탁 거절한' },
    quit: { what: '맡은 물고기를 헤이크한테 도로', own: { fisher: '맡은 물고기를 나한테 도로' }, past: '돌려줬', now: '돌려주는', was: '돌려준', who: '물고기 돌려준' },
  },
  water: {
    did: { what: '이소르 어르신께 우물물을', own: { elder: '나한테 우물물을' }, past: '길어다 드렸', now: '길어다 드리는', was: '길어다 드린', who: '물 길어다 드린' },
    refused: { what: '이소르 어르신 부탁을', own: { elder: '내 부탁을' }, past: '거절했', now: '거절하는', was: '거절한', who: '어르신 부탁 거절한' },
    quit: { what: '맡은 물통을 어르신께 도로', own: { elder: '맡은 물통을 나한테 도로' }, past: '돌려드렸', now: '돌려드리는', was: '돌려드린', who: '물통 돌려드린' },
  },
  word: {
    did: { what: '마렌 말을 오르빈한테', own: { farmwife: '제 말을 오르빈한테', farmer: '마렌 말을 저한테' }, past: '전해 줬', now: '전해 주는', was: '전해 준', who: '마렌 말 전해 준' },
    refused: { what: '마렌 부탁을', own: { farmwife: '제 부탁을' }, past: '거절했', now: '거절하는', was: '거절한', who: '마렌 부탁 거절한' },
    quit: { what: '마렌 말을 못 전하겠다고', own: { farmwife: '제 말을 못 전하겠다고' }, past: '했', now: '하는', was: '한', who: '마렌 말 못 전하겠다던' },
  },
};
/** 어르신이 스스로에게 '드렸다'고 하지 않게 한다. */
const plain = (id, t) => (id !== 'elder' ? t : { ...t, past: t.past.replace('드렸', '줬'), was: t.was.replace('드린', '준') });
const tale = (id, { favor, kind }) => { const t = TALE[favor][kind]; return plain(id, { ...t, what: t.own[id] ?? t.what }); };

/** 이름에 '이'나 '가'를 붙인다. */
const subject = (name) => name + ((name.charCodeAt(name.length - 1) - 0xac00) % 28 ? '이' : '가');

/** 말투 셋. 해요체(yo), 하게체(hage), 하오체(hao) */
const TONE = {
  yo: {
    heard: (t, from) => `${t.what} ${t.past}다면서요? ${from}한테 들었어요.`, saw: (t) => `${t.what} ${t.now} 거 봤어요.`, self: (t) => `${t.what} ${t.was} 거, 기억하고 있어요.`,
    pass: (t, how) => `저분이 ${t.what} ${t.past}${how === 'heard' ? '대요.' : '어요. 제가 봤어요.'}`,
    again: (t) => `다시 오셨네요! 지난번에 ${t.what} ${t.was} 거, 잊지 않았어요.`, back: '다시 오셨네요. 그동안 잘 지내셨어요?', more: '그리고',
    mind: { did: ['고마운 일이에요.', '요즘 그런 분 드물어요.'], refused: ['바쁘셨나 봐요.', '사정이 있으셨겠죠.'], quit: ['못 하겠으면 돌려주는 게 맞죠.'] },
    hello: { warm: ['또 뵙네요. 반가워요!', '오셨어요? 안 그래도 이야기하던 참이에요.'], even: ['또 뵙네요.', '아직 마을에 계셨네요.'], cool: ['아, 네. 무슨 일이세요?', '…안녕하세요.'] },
    hail: { warm: (t) => `${t.who} 분이죠? 반가워요!`, even: '안녕하세요.', cool: '아… 네, 안녕하세요.' }, door: '누구세요?', bye: { warm: '언제든 또 들러요.', even: '네, 살펴 가세요.', cool: '네, 그럼.' },
  },
  hage: {
    heard: (t, from) => `${t.what} ${t.past}다지? ${from}한테 들었네.`, saw: (t) => `${t.what} ${t.now} 걸 봤네.`, self: (t) => `${t.what} ${t.was} 걸 기억하고 있네.`,
    pass: (t, how) => `저 사람이 ${t.what} ${t.past}${how === 'heard' ? '다더군.' : '네. 내 눈으로 봤어.'}`,
    again: (t) => `다시 왔구먼. 지난번에 ${t.what} ${t.was} 걸 잊지 않았네.`, back: '다시 왔구먼. 그동안 별일 없었나?', more: '그리고',
    mind: { did: ['기특하구먼.', '젊은 사람이 마음씨가 곱네.'], refused: ['뭐, 바쁠 수도 있지.', '사정이 있었겠지.'], quit: ['못 할 일이면 그것도 방법이지.'] },
    hello: { warm: ['왔는가. 반갑네.', '자네로군. 이리 오게.'], even: ['또 보는구먼.', '아직 마을에 있었나.'], cool: ['흠, 자네인가.', '무슨 일인가.'] },
    hail: { warm: (t) => `${t.who} 젊은이로구먼. 반갑네!`, even: '또 보는구먼.', cool: '흠….' }, door: '게 누군가?', bye: { warm: '또 오게나.', even: '그래, 살펴 가게.', cool: '그러게.' },
  },
  hao: {
    heard: (t, from) => `${t.what} ${t.past}다고 ${subject(from)} 그러더군.`, saw: (t) => `${t.what} ${t.now} 걸 봤소.`, self: (t) => `${t.what} ${t.was} 일, 기억하고 있소.`,
    pass: (t, how) => `저 사람이 ${t.what} ${t.past}${how === 'heard' ? '다고 합디다.' : '소. 내가 봤소.'}`,
    again: (t) => `돌아왔군. 지난번에 ${t.what} ${t.was} 일, 기억하고 있소.`, back: '돌아왔군. 별일 없었소?', more: '그리고',
    mind: { did: ['좋은 일 했소.', '말보다 손이 먼저 가는 사람이 좋소.'], refused: ['사정이 있었겠지.', '뭐, 억지로 할 일은 아니오.'], quit: ['못 할 일을 붙들고 있는 것보다는 낫소.'] },
    hello: { warm: ['왔소? 반갑소.', '마침 잘 왔소.'], even: ['또 보는군.', '아직 마을에 있었소?'], cool: ['무슨 일이오.', '…왔소.'] },
    hail: { warm: (t) => `${t.who} 사람이군. 반갑소.`, even: '또 보는군.', cool: '…흠.' }, door: '누구요?', bye: { warm: '또 봅시다.', even: '가 보시오.', cool: '그러시오.' },
  },
};

/** 사람마다 말투(tone), 처음 만났을 때의 말(first), 이야깃거리(topics). 부탁에 얽힌 이야깃거리는 그 부탁이 끝나면 after로 바뀐다. */
const VOICE = {
  smith: { tone: 'hao', first: '처음 보는 얼굴이군. 나는 브란이오. 이 마을 쇠붙이는 다 내 손을 거치지.', topics: ['쇠는 식으면 말을 안 듣소. 그래서 해 질 녘이 제일 바쁘지.', { favor: 'fish', before: '헤이크 영감이 물고기를 들고 여관 앞을 빙 돌아 다니더군. 외상이 밀린 눈치요.', after: '헤이크 영감이 이제 여관에 떳떳하게 드나들더군. 외상을 갚은 모양이오.' }, '토르벤이 도끼날을 또 상하게 했소. 그 친구는 나무가 아니라 돌을 패는 모양이오.'] },
  farmer: { tone: 'yo', first: '못 보던 분이네요. 오르빈이에요. 저쪽 서쪽 밭을 부치고 있죠.', topics: [{ favor: 'water', before: '이소르 어르신 무릎이 영 안 좋으신가 봐요. 빈 물통만 들고 다니시더라고요.', after: '이소르 어르신 댁에서 차 끓이는 냄새가 나던데요. 오늘은 기분이 좋으신가 봐요.' }, '올해는 밀이 잘됐어요. 이제 비만 며칠 참아 주면 되는데.', '한번 앉으면 일어나기가 싫어요. 마렌이 알면 한소리 할 텐데.'] },
  farmwife: { tone: 'yo', first: '어머, 손님이네요. 저는 마렌이에요. 밭일 하고 빵 굽다 보면 하루가 어떻게 가는지 모르겠어요.', topics: ['빵은 저녁에 반죽해서 새벽에 구워요. 그래야 아침에 따뜻하죠.', '리사벳네 가게에 새 실이 들어왔대요. 구경만 한다는 게 늘 뭘 사 들고 오지 뭐예요.', '토르벤은 목소리가 커서 멀리서도 어디 있는지 알아요.'] },
  woodcutter: { tone: 'yo', first: '오, 처음 보는 분이네! 토르벤이에요. 나무 벨 일 있으면 불러요.', topics: ['동쪽 숲은 단풍이 한창이에요. 벨 때마다 좀 미안하다니까요.', '브란 형님은 도끼날을 벼려 주면서 잔소리도 같이 벼려요.', '일 끝나고 여관에서 한잔하는 맛에 살죠. 고르단 아저씨 맥주만 한 게 없어요.'] },
  fisher: { tone: 'hage', first: '못 보던 젊은이구먼. 나는 헤이크, 호수에서 고기를 잡네.', topics: ['저녁놀이 붉으면 이튿날은 날이 좋네. 오늘 같으면 내일은 배를 띄울 만하지.', '잔교 끝에 한번 서 보게. 이 시간에는 호수가 온통 금빛이야.', '젊을 때는 팔뚝만 한 놈을 잡았는데, 아무도 안 믿더군.'] },
  shopkeeper: { tone: 'yo', first: '어서 오세요. 가게는 닫았지만 이야기는 공짜예요. 리사벳이라고 해요.', topics: ['소문은 우물가에서 제일 빨리 돌아요. 거기서 한 말은 저녁이면 온 마을이 알죠.', { favor: 'word', before: '마렌 언니가 오르빈 씨를 찾던데요. 오늘도 의자에 붙어 앉아 계신가 봐요.', after: '마렌 언니네는 오늘 수프를 같이 먹었나 봐요. 두 분 다 얼굴이 폈던데요.' }, { favor: 'fish', before: '헤이크 아저씨가 물고기를 든 채로 여관 앞을 서성이더라고요. 왜 안 들어가시는지 모르겠어요.', after: '헤이크 아저씨가 웬일로 여관에서 웃으면서 나오시더라고요.' }] },
  innkeeper: { tone: 'yo', first: '어이쿠, 먼 길 오셨나 봐요. 여관을 하는 고르단이에요. 방은 늘 있지요.', topics: ['저녁이면 다들 저희 집으로 모여요. 조용한 날이 하루도 없어요.', { favor: 'fish', before: '헤이크 영감 외상 장부가 제일 두꺼워요. 그래도 그 양반 물고기만 한 게 없죠.', after: '헤이크 영감 외상은 이제 깨끗해요. 장부가 얇아지니 허전할 지경이에요.' }, { favor: 'water', before: '이소르 어르신은 꼭 광장 우물물만 드세요. 요즘은 통 못 길어 가시더라고요.', after: '이소르 어르신이 오늘은 차를 끓이셨다고 자랑하시던데요.' }] },
  elder: { tone: 'hage', first: '허허, 젊은 사람이 다 오고. 나는 이소르일세. 이 마을에서 제일 오래 묵은 사람이지.', topics: ['저 참나무는 내가 꼬마일 때도 저만했네. 변한 건 나뿐이야.', '사람은 가도 소문은 남는 법이지. 이왕이면 좋은 소문을 남기게.', '토르벤은 제 할아버지를 쏙 빼닮았어. 목소리 큰 것까지.'] },
};

/**
 * 부탁마다의 대사. offer는 주인공이 먼저 묻는 말, ask는 부탁, yes와 no는 주인공의 대답과 그에 대한 말이다.
 * give는 받는 사람에게 건네는 말과 답, back은 못 하겠다고 돌려줄 때다. goal은 화면 귀퉁이에 적는 할 일이다.
 */
const SCRIPT = {
  fish: {
    offer: '무슨 걱정 있으세요?', ask: '이 물고기를 고르단한테 갖다줘야 하는데, 외상이 밀려서 낯을 못 들겠네. 자네가 여관까지 대신 들어다 주겠나?', yes: ['제가 갖다드릴게요.', '고맙네! 고르단이 안 보이거든 여관 문을 두드려 보게.'], no: ['미안해요, 어렵겠어요.', '…그런가. 하는 수 없지.'],
    later: ['아까 그 물고기, 제가 갖다드릴게요.', '마음을 바꿨나? 고맙네. 여관의 고르단한테 전해 주게.'], wait: '물고기는 아직인가? 고르단은 여관이나 광장에 있을 걸세.', full: '아니, 손에 든 것부터 갖다주고 오게.',
    give: ['헤이크 씨가 보낸 물고기예요.', '헤이크 영감이요? 허, 직접 올 것이지. 싱싱하네요. 외상은 이걸로 지워 두죠. 날라다 줘서 고마워요!'], back: ['이 물고기, 못 갖다드리겠어요.', '그런가. 이리 주게. 내가 어떻게든 해 보지.'], thanks: ['자네 덕에 외상을 지웠네. 정말 고맙네!'], got: ['헤이크 영감 물고기로 끓인 수프가 벌써 바닥났어요. 고마워요!'], goal: { taken: '물고기를 여관 주인 고르단에게 건네기' },
  },
  water: {
    offer: '빈 물통은 왜 들고 계세요?', ask: '우물까지는 어찌어찌 가겠는데, 무릎이 이래서 두레박을 못 올리겠네. 물 한 통만 길어다 주겠나?', yes: ['길어다 드릴게요.', '아이고, 고맙네. 우물은 광장 한가운데에 있네.'], no: ['미안해요, 지금은 어려워요.', '괜찮네. 늙으면 기다리는 것도 일이지.'],
    later: ['아까 그 물, 제가 길어다 드릴게요.', '오, 해 주겠나? 고맙네. 우물은 광장 한가운데에 있네.'], wait: '우물은 광장 한가운데에 있네. 천천히 하게.', full: '아니, 손에 든 것부터 갖다주고 오게.',
    give: ['물 길어 왔어요.', '아이고, 가득도 채웠네. 오늘 저녁은 자네 덕에 따뜻한 차를 마시겠어.'], back: ['이 물통, 도로 드릴게요.', '그래, 이리 주게. 마음만 받겠네.'], thanks: ['자네가 길어다 준 물로 차를 끓였네. 달더군.'], got: [], goal: { taken: '광장 우물에서 물통 채우기', ready: '물통을 이소르에게 가져다주기' },
  },
  word: {
    offer: '누구 찾으세요?', ask: '오르빈이 여태 안 들어와요. 수프가 식기 전에 집에 오라고 좀 전해 주실래요? 저는 이 짐부터 갖다 놔야 해서요.', yes: ['제가 전할게요.', '고마워요! 또 어디 의자에 붙어 앉아 있을 거예요.'], no: ['미안해요, 어렵겠어요.', '아니에요, 제가 찾아볼게요.'],
    later: ['오르빈 씨한테 제가 전할게요.', '정말요? 고마워요. 광장 의자부터 찾아보세요.'], wait: '오르빈은 만나셨어요? 광장 의자부터 찾아보세요.', full: '',
    give: ['마렌 씨가 수프 식기 전에 오래요.', '아이고, 벌써 그렇게 됐나요. 얼른 가야겠네요. 일부러 전해 줘서 고마워요!'], back: ['오르빈 씨한테 못 전하겠어요.', '그래요? 알겠어요. 제가 찾아볼게요.'], thanks: ['덕분에 오르빈이 수프 식기 전에 왔어요. 고마워요!'], got: ['그때 안 알려 주셨으면 식은 수프를 먹을 뻔했어요. 고마워요.'], goal: { taken: '농부 오르빈에게 저녁이 다 됐다고 전하기' },
  },
};

const pick = (list, n) => list[n % list.length], tone = (id) => TONE[VOICE[id].tone];
const mood = (memory, id) => { const r = memory.regard(id); return r > 0 ? 'warm' : r < 0 ? 'cool' : 'even'; };
/** 그 사람이 아는 일 하나를 주인공에게 하는 말 */
const recall = (id, { deed, how, from }) => tone(id)[how](tale(id, deed), NAMES[from]);
const thanks = (id, { favor, kind }) => (kind !== 'did' ? null : FAVORS[favor].from === id ? SCRIPT[favor].thanks[0] : FAVORS[favor].to === id ? SCRIPT[favor].got[0] : null);

/** 화면 귀퉁이에 적을 할 일. 맡은 부탁이 없으면 빈 목록이다. [{ favor, text }] */
export const goals = (memory) => Object.keys(FAVORS).filter((f) => memory.active(f)).map((favor) => ({ favor, text: SCRIPT[favor].goal[memory.stages[favor]] }));
/** 주민끼리 주인공의 일을 옮기는 말 */
export const rumor = (id, { deed, how }) => tone(id).pass(tale(id, deed), how);
/** 가까이 온 주인공에게 건네는 짧은 말. 만난 적도 없고 아는 일도 없으면 null이다. */
export function hail(memory, id) {
  const known = memory.view(id)[0], h = tone(id).hail; if (!known) return memory.met(id) ? h.even : null; const m = mood(memory, id); return m === 'warm' && known.deed.kind === 'did' ? h.warm(tale(id, known.deed)) : m === 'cool' ? h.cool : h.even;
}
/** 문을 두드렸을 때 안에서 나온 사람의 말 */
export const atDoor = (memory, id) => (memory.met(id) ? tone(id).hello[mood(memory, id)][0] : tone(id).door);

/** 말을 걸었을 때의 첫마디. 새로 안 일이 있으면 그것부터 꺼낸다. 꺼낸 일은 told에 적는다. */
function greeting(memory, id, told) {
  const { hello, mind, again, back } = tone(id), n = memory.people[id].met, first = !memory.met(id), returned = memory.returned(id), news = memory.news(id)[0], known = memory.view(id)[0];
  if (news) { memory.say(id, news.deed); told.add(news.deed.favor); const own = thanks(id, news.deed), said = own ?? `${recall(id, news)} ${pick(mind[news.deed.kind], news.deed.id)}`; return first ? `${VOICE[id].first} ${said}` : said; }
  if (first) return VOICE[id].first; const due = Object.keys(FAVORS).find((f) => FAVORS[f].from === id && memory.stages[f] === 'taken'); if (due) return SCRIPT[due].wait; if (returned) { if (!known) return back; told.add(known.deed.favor); return again(tale(id, known.deed)); } return pick(hello[mood(memory, id)], n);
}

/** 돌아가며 꺼내는 마을 이야기 */
function topic(memory, id) { const t = pick(VOICE[id].topics, memory.topic(id)); return typeof t === 'string' ? t : memory.stages[t.favor] === 'done' ? t.after : t.before; }

/**
 * 주민 id와 나누는 이야기 한 판. yield마다 { text, choices, moves }를 내고, 고른 차례(0부터)를 next로 받는다. 끝나면 헤어지는 말을 돌려준다.
 * moves에는 고르면 부탁이 옮겨 가는 차례에만 [move, favor]가 있다.
 * act(move, favor)는 부탁을 실제로 옮긴다. 손에서 손으로 물건이 넘어가고 본 사람이 기억하는 일은 그쪽이 맡는다.
 */
export function* converse(memory, id, act) {
  const T = tone(id), told = new Set(); let text = greeting(memory, id, told); memory.greet(id); // told는 이번 판에서 이미 꺼낸 일
  for (;;) {
    const options = [];
    for (const favor of Object.keys(FAVORS)) {
      const { from, to } = FAVORS[favor], s = SCRIPT[favor], stage = memory.stages[favor];
      if (to === id && memory.can('finish', favor)) options.push([s.give[0], function* () { act('finish', favor); memory.say(id, memory.view(id).find((k) => k.deed.favor === favor).deed); return [s.give[1], true]; }, ['finish', favor]]);
      if (from !== id) continue;
      if (stage === 'open') options.push([s.offer, function* () {
        const free = memory.can('accept', favor), said = free ? s.ask : `${s.ask} ${s.full}`, n = yield { text: said, choices: [free ? s.yes[0] : '이것부터 갖다주고 올게요.', s.no[0]], moves: [free && ['accept', favor]] };
        if (n === 1) { act('refuse', favor); memory.say(id, memory.view(id).find((k) => k.deed.favor === favor).deed); return [s.no[1], true]; } if (!free) return [T.bye.even, true]; act('accept', favor); return [s.yes[1], true];
      }]);
      else if (stage === 'refused' && memory.can('accept', favor)) options.push([s.later[0], function* () { act('accept', favor); return [s.later[1], true]; }, ['accept', favor]]);
      else if (memory.active(favor) && !(to === id && memory.can('finish', favor))) options.push([s.back[0], function* () { act('quit', favor); memory.say(id, memory.view(id).find((k) => k.deed.favor === favor).deed); return [s.back[1], true]; }, ['quit', favor]]);
    }
    const rest = memory.view(id).filter((k) => !told.has(k.deed.favor)).slice(0, 2);
    if (rest.length) options.push(['제 이야기를 들으셨어요?', function* () { for (const k of rest) { told.add(k.deed.favor); if (!k.said) memory.say(id, k.deed); } return [rest.map((k) => recall(id, k)).join(` ${T.more} `), false]; }]);
    else options.push(['마을 이야기 좀 들려주세요.', function* () { return [topic(memory, id), false]; }]);
    const shown = options.slice(0, 2), leave = '이만 가 볼게요.', n = yield { text, choices: [...shown.map(([label]) => label), leave], moves: shown.map(([, , move]) => move) }; if (n >= shown.length) return T.bye[mood(memory, id)];
    let end; [text, end] = yield* shown[n][1](); if (end) return text;
  }
}
