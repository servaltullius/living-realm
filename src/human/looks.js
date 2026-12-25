// 사람들의 생김새와 옷차림.
import { wearColors } from './person.js';

const WINE = [0.066, 0.007, 0.021], NAVY = [0.026, 0.045, 0.110], HIDE = [0.056, 0.033, 0.024], DARK_HIDE = [0.040, 0.024, 0.018], THREAD = [0.36, 0.235, 0.095], LINEN = [0.072, 0.070, 0.070], SHORTS = [0.034, 0.033, 0.034];
/** 주인공의 몸. 애쉬 블론드 머리를 틀어 올린 여자다. 장비를 모두 벗으면 이대로 민소매와 짧은 바지 차림이 되고, 어떤 장비든 이 몸 위에 입힌다. bare는 팔과 다리의 맨살과 그 두 벌을 그린다는 뜻이다. */
export const BODY = {
  scale: 0.985, headSize: 1.02, likeness: 'assets/hero',
  build: { torso: 0.88, reach: 0.90, chest: 0.935, waist: 1.01, hips: 0.965, neck: 0.83, throat: 0.74, gullet: 0.93, shoulder: 0.71, arm: 1.0, fore: 1.0, hand: 0.90, thigh: 1.10, shin: 0.91, foot: 0.90, stance: 0.865 }, // 가슴과 골반이 넉넉하고 허리가 잘록한 체형. 갑옷을 벗긴 몸의 윤곽을 기준 그림(.face/v3_glamour_reference)의 맨몸에 맞췄다
  shape: { faceWidth: 0.975, faceLength: 0.91, nose: 0.72, jaw: 0.94, brow: 0.0, cheek: 0.58, lips: 1.06, eyeOpen: 0.89, age: 0, ears: 0.82, noseBridge: 0.30, chin: 0.26, smile: 0.32, feminine: 1, weight: -0.10, muscle: 0.15, knife: 0, cuff: 9, form: { ribs: 1.03, belly: 0.91, bust: 2.14, bustLow: 2.38, blade: 3.4, seat: 1.7, seatLow: 2.1, thigh: 1.2, calf: 0.75, collar: 1.7 } },
  skin: { tone: [0.520, 0.372, 0.286], rough: 0.50, red: 0.42, grime: 0.03, eye: [1, 1, 1], pupil: 0.22 }, // 살색은 얼굴 그림의 목 아래와 같다
  hair: { style: 'flowing', root: [0.31, 0.235, 0.165], tip: [0.60, 0.485, 0.365], grey: 0, wide: 1.7, flow: 1.7 },
  face: { stubble: 0, color: [0.125, 0.071, 0.046], tip: [0.168, 0.100, 0.066], browWide: 1.5, lash: [0.014, 0.010, 0.008], lashWide: 2.1 },
  bare: true, skip: ['tunic', 'trousers', 'gear', 'boots', 'cowl'],
  wear: wearColors({ outer: LINEN, trousers: SHORTS, leather: HIDE, leatherDark: DARK_HIDE, mud: [0, 0] }),
  motion: { sway: 0.95, width: 0.82, armOut: 15, toeOut: 5, swing: 1.05, left: 0.45, pump: 0.72, loose: 1.0, energy: 1.8, warm: 1, tuck: 1.45, rest: 1, tilt: 3.9, lift: 6.6 },
};
/** 기사의 장비 한 벌. 온몸을 덮으므로 맨살은 그리지 않는다. 옷 색은 갑옷의 천(armor)과 자락(cloth)이 함께 쓴다. */
export const KNIGHT = {
  bare: false, skip: [], shape: { bootTop: 42, snug: 1, hood: 0 },
  armor: { wine: WINE, navy: NAVY, cord: THREAD, leather: HIDE, strap: DARK_HIDE, mud: 0.2 },
  wear: wearColors({ outer: WINE, trousers: [0.022, 0.021, 0.020], leather: HIDE, leatherDark: DARK_HIDE, mud: [0.30, 0.35] }),
  cloth: { skirt: { length: 0.28, waist: 0.90, flare: 1.12, full: 0.10, deep: 0.35, gap: 1.2, cols: 60, rows: 14, stiff: 0.4, weight: 0.8, trim: [0.20, 0.130, 0.062], trimWidth: 0.010, cut: { side: NAVY, front: [0.097, 0.120, 0.037, 0.06], back: [0.076, 0.132, 0.018, 0.36], rise: 0.063, mail: 0.225, thread: THREAD } } },
};
/** 몸(body)에 장비 한 벌(set)을 입힌 모습. 장비에 적힌 것이 몸에 적힌 것을 대신하고, 몸의 치수(shape)에는 장비의 치수를 더한다. */
export const equip = (body, set) => ({ ...body, ...set, shape: { ...body.shape, ...set.shape } });
/** 게임을 시작할 때의 주인공. */
export const HERO = equip(BODY, KNIGHT);
/** 주인공이 갈아입을 수 있는 차림. 게임에서는 이 차례로 바뀐다. */
export const OUTFITS = { knight: { title: '기사 갑옷', look: HERO }, none: { title: '장비를 벗은 차림', look: BODY } };

// ── 마을 사람들 ─────────────────────────────────────────────────────────
const LEATHER = { leather: [0.115, 0.064, 0.038], leatherDark: [0.070, 0.042, 0.028] };
const CROWD = { grain: { face: 1.3, hands: 1.75, cloth: 1.12 } }; // 주민의 얼굴, 손, 옷의 그물은 주인공보다 이만큼 성기다. 눈꺼풀과 입술, 얇은 옷은 너무 성기면 구멍이 난다
const crowdHair = (o) => ({ points: 12, width: 0.00030, wave: 0.32, curl: 0.12, grey: 0, ...o });
const beard = (o) => ({ beard: 3600, beardLength: [0.7, 1.4], stubble: 0.75, brow: 480, browLift: -0.2, browThick: 1.8, ...o });
const bare = (o) => ({ beard: 0, beardLength: [0, 0], stubble: 0, brow: 330, browLift: -0.05, browThick: 1.2, lash: 1.1, ...o });

/** 대장장이. 마흔 줄, 떡 벌어진 어깨와 그을린 얼굴 */
const SMITH = {
  ...CROWD, scale: 1.02, habit: 'belt', motion: { sway: 0.8, armOut: 14, toeOut: 10, stoop: 0.12, swing: 0.9, loose: 1.2 },
  shape: { faceWidth: 1.06, faceLength: 1.0, nose: 1.12, jaw: 1.12, brow: 0.9, cheek: 0.05, lips: 0.95, eyeOpen: 0.52, age: 0.55, ears: 1.05, noseBridge: 0.8, chin: 0.7, muscle: 1, weight: 0.35, vest: 0, bracers: 1, knife: 0, hood: 0, bootTop: 30 },
  skin: { tone: [0.40, 0.250, 0.180], rough: 0.50, red: 0.9, grime: 0.65, eye: [0.060, 0.050, 0.036], pupil: 0.24 },
  hair: crowdHair({ style: 'short', count: 9000, seed: 31, root: [0.026, 0.016, 0.011], tip: [0.050, 0.031, 0.020], grey: 0.12 }), face: beard({ beard: 5200, beardLength: [1.2, 2.6], grey: 0.14, tip: [0.062, 0.036, 0.022] }),
  wear: wearColors({ outer: [0.250, 0.205, 0.150], outerCloth: 'linen', trousers: [0.070, 0.062, 0.056], ...LEATHER, linen: [0.42, 0.37, 0.29] }), cloth: { skirt: { length: 0.50, flare: 1.45, apron: { cloth: 'leather', color: [0.100, 0.056, 0.034], half: 0.30 } } },
};
/** 농부. 쉰 줄, 볕에 탄 마른 몸에 챙 넓은 모자 */
const FARMER = {
  ...CROWD, scale: 0.985, habit: 'belt', motion: { stoop: 0.30, toeOut: 11, swing: 0.9, loose: 1.25 },
  shape: { faceWidth: 0.96, faceLength: 1.05, nose: 1.15, jaw: 0.95, brow: 0.6, cheek: -0.35, lips: 0.85, eyeOpen: 0.50, age: 0.75, ears: 1.15, noseBridge: 0.7, chin: 0.45, muscle: 0.5, weight: -0.05, vest: 0, bracers: 0, knife: 0, hood: 0, hat: 2, bootTop: 34 },
  skin: { tone: [0.43, 0.265, 0.185], rough: 0.56, red: 0.8, grime: 0.45, eye: [0.075, 0.090, 0.100], pupil: 0.22 },
  hair: crowdHair({ style: 'short', count: 7000, seed: 41, root: [0.075, 0.056, 0.040], tip: [0.120, 0.095, 0.070], grey: 0.45 }), face: beard({ beard: 2600, beardLength: [0.35, 0.7], grey: 0.5, tip: [0.110, 0.088, 0.068] }),
  wear: wearColors({ outer: [0.150, 0.165, 0.110], trousers: [0.120, 0.095, 0.070], ...LEATHER, linen: [0.46, 0.41, 0.32], extra: [0.210, 0.150, 0.080], extraCloth: 'linen' }), cloth: { skirt: { length: 0.34, flare: 1.50 } },
};
/** 농부의 아내. 머릿수건과 긴 치마, 흰 앞치마 */
const FARMWIFE = {
  ...CROWD, scale: 0.925, habit: 'front', motion: { sway: 1.25, width: 0.8, armOut: 12, toeOut: 6, loose: 1.45 }, skip: ['trousers'],
  shape: { faceWidth: 1.02, faceLength: 0.93, nose: 0.92, jaw: 0.98, brow: 0.1, cheek: 0.35, lips: 0.98, eyeOpen: 0.72, age: 0.45, ears: 0.62, noseBridge: 0.4, chin: 0.35, smile: 0.22, feminine: 1, muscle: 0.3, weight: 0.30, vest: 1, bracers: 0, knife: 0, hood: 0, hat: 3, bootTop: 24 },
  skin: { tone: [0.50, 0.320, 0.235], rough: 0.54, red: 0.85, grime: 0.18, lip: 0.3, eye: [0.070, 0.060, 0.040], pupil: 0.24 },
  hair: crowdHair({ style: 'bun', count: 8000, seed: 51, root: [0.055, 0.032, 0.019], tip: [0.110, 0.066, 0.038], grey: 0.08 }), face: bare({ color: [0.050, 0.030, 0.018] }),
  wear: wearColors({ outer: [0.420, 0.385, 0.310], outerCloth: 'linen', trousers: [0.09, 0.08, 0.07], ...LEATHER, leather: [0.110, 0.072, 0.048], extra: [0.400, 0.360, 0.290], extraCloth: 'linen' }), cloth: { skirt: { length: 0.84, flare: 2.35, cols: 60, rows: 14, stiff: 0.25, slot: 0, color: [0.082, 0.098, 0.128], apron: { color: [0.44, 0.41, 0.34], half: 0.24 } } },
};
/** 나무꾼. 서른 줄, 큰 키에 붉은 수염과 털모자 */
const WOODCUTTER = {
  ...CROWD, scale: 1.045, habit: 'hang', motion: { swing: 1.05, toeOut: 9, loose: 1.3 },
  shape: { faceWidth: 1.02, faceLength: 1.03, nose: 1.02, jaw: 1.06, brow: 0.7, cheek: -0.1, lips: 0.95, eyeOpen: 0.60, age: 0.30, ears: 1.0, noseBridge: 0.8, chin: 0.65, muscle: 0.9, weight: 0.08, hood: 0, hat: 1, knife: 1, bootTop: 40 },
  skin: { tone: [0.50, 0.320, 0.240], rough: 0.54, red: 0.95, grime: 0.35, eye: [0.060, 0.085, 0.095], pupil: 0.23 },
  hair: crowdHair({ style: 'swept', count: 9000, seed: 61, root: [0.085, 0.034, 0.014], tip: [0.170, 0.070, 0.028] }), face: beard({ beard: 5600, beardLength: [1.0, 2.2], tip: [0.190, 0.080, 0.032] }),
  wear: wearColors({ outer: [0.175, 0.058, 0.040], trousers: [0.082, 0.076, 0.062], ...LEATHER, linen: [0.46, 0.42, 0.33], extra: [0.066, 0.062, 0.056], extraCloth: 'knit' }), cloth: { skirt: { length: 0.36 } },
};
/** 어부. 예순에 가까운 짧은 흰 수염, 푸른 두건 달린 옷 */
const FISHER = {
  ...CROWD, scale: 0.97, habit: 'hang', motion: { stoop: 0.35, toeOut: 13, width: 1.2, swing: 0.85, loose: 1.3 },
  shape: { faceWidth: 1.0, faceLength: 0.98, nose: 1.08, jaw: 1.0, brow: 0.75, cheek: -0.15, lips: 0.85, eyeOpen: 0.46, age: 0.85, ears: 1.12, noseBridge: 0.6, chin: 0.5, muscle: 0.5, weight: 0.18, vest: 0, bracers: 0, knife: 0, hood: 1, bootTop: 44 },
  skin: { tone: [0.44, 0.275, 0.200], rough: 0.58, red: 1.0, grime: 0.35, eye: [0.085, 0.110, 0.130], pupil: 0.21 },
  hair: crowdHair({ style: 'short', count: 8000, seed: 71, root: [0.170, 0.158, 0.140], tip: [0.300, 0.285, 0.260], grey: 0.8 }), face: beard({ beard: 4200, beardLength: [0.7, 1.5], grey: 0.85, color: [0.190, 0.178, 0.160], tip: [0.360, 0.345, 0.320] }),
  wear: wearColors({ outer: [0.062, 0.082, 0.108], trousers: [0.098, 0.086, 0.070], ...LEATHER, linen: [0.44, 0.40, 0.32], cloak: [0.052, 0.068, 0.088] }), cloth: { skirt: { length: 0.36, flare: 1.50 } },
};
/** 가게 주인. 스물 끝, 겨자색 치마에 묶은 머리 */
const SHOPKEEPER = {
  ...CROWD, scale: 0.935, habit: 'front', motion: { sway: 1.3, width: 0.75, armOut: 10, toeOut: 6, loose: 1.5, warm: 0.6 }, skip: ['trousers'],
  shape: { faceWidth: 0.96, faceLength: 0.93, nose: 0.84, jaw: 0.94, brow: 0.05, cheek: 0.30, lips: 1.02, eyeOpen: 0.80, age: 0.10, ears: 0.85, noseBridge: 0.4, chin: 0.35, smile: 0.25, feminine: 1, muscle: 0.2, weight: 0.05, vest: 1, bracers: 0, knife: 0, hood: 0, bootTop: 24 },
  skin: { tone: [0.47, 0.295, 0.205], rough: 0.50, red: 0.65, grime: 0.05, lip: 0.55, eye: [0.050, 0.036, 0.022], pupil: 0.25 },
  hair: crowdHair({ style: 'bun', count: 11000, seed: 81, root: [0.016, 0.011, 0.008], tip: [0.036, 0.023, 0.016] }), face: bare({ color: [0.020, 0.013, 0.010], lash: 1.4 }),
  wear: wearColors({ outer: [0.480, 0.440, 0.360], outerCloth: 'linen', trousers: [0.09, 0.08, 0.07], ...LEATHER, leather: [0.062, 0.052, 0.040] }), cloth: { skirt: { length: 0.86, flare: 2.45, cols: 60, rows: 14, stiff: 0.25, slot: 0, color: [0.230, 0.140, 0.038], trim: [0.066, 0.044, 0.026] } },
};
/** 여관 주인. 쉰 줄, 넉넉한 몸집에 앞치마 */
const INNKEEPER = {
  ...CROWD, scale: 0.98, habit: 'belt', motion: { sway: 1.1, toeOut: 12, armOut: 17, width: 1.25, swing: 0.85, loose: 1.25, warm: 0.5 },
  shape: { faceWidth: 1.10, faceLength: 0.96, nose: 1.05, jaw: 1.06, brow: 0.35, cheek: 0.55, lips: 1.0, eyeOpen: 0.56, age: 0.55, ears: 1.05, noseBridge: 0.4, chin: 0.5, smile: 0.25, muscle: 0.4, weight: 0.85, vest: 1, bracers: 0, knife: 0, hood: 0, bootTop: 26 },
  skin: { tone: [0.53, 0.335, 0.250], rough: 0.46, red: 1.1, grime: 0.10, eye: [0.060, 0.046, 0.030], pupil: 0.24 },
  hair: crowdHair({ style: 'short', count: 7500, seed: 91, root: [0.060, 0.040, 0.026], tip: [0.110, 0.078, 0.052], grey: 0.3 }), face: beard({ beard: 1500, beardLength: [0.3, 0.6], stubble: 0.5, grey: 0.25, tip: [0.100, 0.070, 0.046] }),
  wear: wearColors({ outer: [0.440, 0.400, 0.320], outerCloth: 'linen', trousers: [0.075, 0.066, 0.060], ...LEATHER, leather: [0.088, 0.034, 0.028] }), cloth: { skirt: { length: 0.62, flare: 1.50, slot: 1, apron: { color: [0.46, 0.43, 0.36], half: 0.40 } } },
};
/** 노인. 뒷짐을 지고 천천히 걷는다 */
const ELDER = {
  ...CROWD, scale: 0.945, habit: 'back', motion: { stoop: 0.95, toeOut: 14, width: 1.15, swing: 0.6, bob: 0.8, energy: 0.6, loose: 1.1 },
  shape: { faceWidth: 0.95, faceLength: 1.03, nose: 1.22, jaw: 0.93, brow: 0.7, cheek: -0.55, lips: 0.78, eyeOpen: 0.42, age: 1.0, ears: 1.28, noseBridge: 0.8, chin: 0.45, muscle: 0.15, weight: -0.15, vest: 0, bracers: 0, knife: 0, hood: 1, bootTop: 26 },
  skin: { tone: [0.50, 0.325, 0.250], rough: 0.58, red: 0.8, grime: 0.12, eye: [0.090, 0.105, 0.115], pupil: 0.19 },
  hair: crowdHair({ style: 'swept', count: 7000, seed: 101, root: [0.330, 0.320, 0.300], tip: [0.480, 0.470, 0.445], grey: 1 }), face: beard({ beard: 5600, beardLength: [2.2, 4.6], grey: 1, color: [0.360, 0.350, 0.330], tip: [0.500, 0.490, 0.465] }),
  wear: wearColors({ outer: [0.108, 0.088, 0.078], trousers: [0.090, 0.078, 0.066], ...LEATHER, linen: [0.50, 0.46, 0.38], cloak: [0.088, 0.072, 0.064] }), cloth: { skirt: { length: 0.62, flare: 2.05, cols: 48, rows: 12 } },
};
export const FOLK = { smith: SMITH, farmer: FARMER, farmwife: FARMWIFE, woodcutter: WOODCUTTER, fisher: FISHER, shopkeeper: SHOPKEEPER, innkeeper: INNKEEPER, elder: ELDER };
