// 시험에 세울 사람. 그래픽 카드 없이 뼈대와 천만 움직인다.
import { HERO } from '../src/human/looks.js';

export const fake = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : fake), apply: () => fake, construct: () => fake, set: () => true });
/** 아무것도 그리지 않는 세계. 새김 그림도 이미 있는 것으로 친다. */
export const NOWHERE = { gpu: fake, renderer: fake, materials: { table: fake }, identity: fake, engraving: fake };
/** 망토와 긴 치마를 두르고 짧은 칼을 찬 나그네. 갑옷이 없는 옷차림과 망토를 이 사람으로 본다. */
export const TRAVELLER = {
  ...HERO, armor: undefined, build: undefined, shape: { ...HERO.shape, bootTop: 38 }, motion: { ...HERO.motion, armOut: 14 },
  cloth: { cloak: { length: 1.06, width: 1.32, weight: 1.5 }, skirt: { length: 0.52, flare: 2.05, cols: 60, rows: 14, stiff: 0.3, slot: 7 } },
};
