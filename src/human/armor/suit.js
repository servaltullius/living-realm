// 갑옷을 입힌다. 빚은 그물과 재질표와 새김 그림을 화면에 올리고, 머리칼이 갑옷을 피하도록 겉면까지의 거리를 알려 준다.
import { forgeKnight, overArmor, underArmor } from './knight.js';
import { engrave, SIZE, frameOf } from './ornament.js';
import { STUFF } from './forge.js';
import { LAYER } from '../../gpu/materials.js';
import { picture } from '../../gpu/picture.js';

/** 재질마다 [색, 거칠기, 무늬 층, 무늬 크기(1/m), 결, 금속]. 색은 옷차림(look.armor)에서 바꿀 수 있다. */
const TABLE = {
  steel: { color: [0.56, 0.565, 0.58], rough: 0.30, bump: 0.16, metal: 1 }, gold: { color: [0.74, 0.50, 0.21], rough: 0.33, bump: 0.12, metal: 1 },
  leather: { color: [0.120, 0.057, 0.032], rough: 1, layer: 'leather', scale: 6, bump: 1.0 }, strap: { color: [0.082, 0.040, 0.024], rough: 0.92, layer: 'leather', scale: 7, bump: 0.9 },
  mail: { color: [0.50, 0.50, 0.51], rough: 0.36, layer: 'mail', scale: 100 / 9, bump: 1.0 }, wine: { color: [0.150, 0.014, 0.030], rough: 1, layer: 'wool', scale: 9, bump: 0.8 }, navy: { color: [0.030, 0.052, 0.125], rough: 1, layer: 'wool', scale: 9, bump: 0.8 },
  gem: { color: [0.010, 0.16, 0.85], rough: 0.06, bump: 1.6 }, cord: { color: [0.36, 0.235, 0.095], rough: 0.5, bump: 0.3, metal: 0.4 },
};
const SEWN = 'hem';

/** 새김 그림은 한 세계에 한 장만 만든다. */
export const engraving = (world, down) => (world.engraving ??= picture(world.gpu, { data: engrave(), width: SIZE[0], height: SIZE[1] }, down, 'engraving'));
/** 겉옷 자락의 자수가 새김 그림에 놓인 자리. */
export const sewn = () => frameOf(SEWN);

/** 갑옷 한 벌의 그물과 묶음. armor는 재질마다 바꿀 색이다. over(worn, at)은 갑옷의 겉면까지, under(at)은 살이 넘지 못할 안쪽 한계까지의 거리다. */
export function dress(world, bones, shape, armor, down) {
  const { gpu, renderer } = world, suit = forgeKnight(shape), { vertex, index } = suit.pack(), kit = new Float32Array(Object.keys(STUFF).length * 8 + 4);
  for (const [k, i] of Object.entries(STUFF)) { const m = TABLE[k]; kit.set([...(armor[k] ?? m.color), m.rough, m.layer ? LAYER[m.layer].id : -1, m.scale ?? 1, m.bump, m.metal ?? 0], i * 8); } kit.set([0.40, armor.mud ?? 0.35, 0, 0], kit.length - 4);
  return { mesh: { vertex: gpu.vertex(vertex, 'armor'), index: gpu.index(index, 'armor'), indexCount: index.length }, group: renderer.group('plate', { 0: bones, 1: gpu.uniform(kit, 'kit'), 2: engraving(world, down).createView() }), over: (worn, at) => overArmor(suit.verts, worn, at), under: (at) => underArmor(shape, at) };
}
