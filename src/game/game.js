// 첫 마을을 세우고 한 프레임씩 굴린다. 화면 글과 되풀이는 main.js가 맡는다.
import { Renderer } from '../gpu/renderer.js';
import { Materials } from '../gpu/materials.js';
import { Instances } from '../gpu/mesh.js';
import { mat4, damp, lerp } from '../core/math.js';
import { noise2 } from '../core/random.js';
import { makeSky } from '../world/sky.js';
import { buildTerrain, heightAt, groundKind } from '../world/terrain.js';
import { buildWater } from '../world/water.js';
import { buildBuildings } from '../world/buildings.js';
import { buildProps } from '../world/props.js';
import { buildTrees } from '../world/trees.js';
import { buildGrass } from '../world/grass.js';
import { Particles } from '../world/particles.js';
import { SIGHTS } from '../world/layout.js';
import { Extractor } from '../human/extract.js';
import { Person } from '../human/person.js';
import { Likeness } from '../human/likeness.js';
import { Motion } from '../human/motion.js';
import { HERO, OUTFITS } from '../human/looks.js';
import { Village } from '../sim/village.js';
import { Wanderer } from '../sim/paths.js';
import { Space } from './space.js';
import { bounds } from './bounds.js';
import { Camera } from './camera.js';
import { Player } from './player.js';
import { Folk } from './folk.js';
import { Noises } from './noises.js';
import { Encounter } from './encounter.js';
import { Hands } from '../human/gear.js';
import { Keeper } from './keeper.js';
import { store } from '../core/store.js';

const START = { at: [2.2, -50], yaw: 0.05 }; // 들머리를 막 지나 마을로 들어서는 자리

export class Game {
  /** progress(0..1, 말)로 어디까지 되었는지 알린다. */
  static async create(gpu, progress) {
    const g = new Game(gpu); await g.build(progress); return g;
  }
  constructor(gpu) { this.gpu = gpu; this.time = 0; this.times = {}; this.tell = null; this.keeper = new Keeper(store); this.troubled = null; } // tell(글, 초)는 화면에 한마디를 띄운다

  async build(progress) {
    const { gpu, times } = this; let last = performance.now(); const step = async (part, word) => { const now = performance.now(); if (this.stage) times[this.stage] = Math.round(now - last); last = now; this.stage = word; progress(part, word); await new Promise((r) => setTimeout(r)); };
    const ARRIVE = '여행자를 부르는 중', face = Likeness.fetch(new URL(`../../${HERO.likeness}/`, import.meta.url), (part) => { if (this.stage === ARRIVE && part < 1) progress(0.7 + 0.08 * part, `${ARRIVE} (${Math.round(part * 100)}%)`); }); // 가장 큰 자료라 마을을 짓는 동안 함께 받는다
    const GATHER = '마을 사람들을 부르는 중'; let come = 0; const gather = (part) => { come = Math.max(come, part); if (this.stage === GATHER) progress(0.78 + 0.2 * come, GATHER); }, faces = Folk.faces((part) => gather(part * 0.7));
    await step(0.03, '빛과 재질을 준비하는 중'); const materials = Materials.create(gpu); const rendering = materials.then((m) => Renderer.create(gpu, m)); const extracting = Extractor.create(gpu);
    const renderer = (this.renderer = await rendering), world = (this.world = { gpu, renderer, materials: await materials, identity: new Instances().add(mat4()).upload(gpu) });
    const scene = (this.scene = { drawables: new Set(), lights: [], time: 0, focus: { center: [0, 1, 0], radius: 1.35 }, ...makeSky(7.5, 24) }); const ground = (x, z) => Math.max(heightAt(x, z), this.town?.floorAt(x, z) ?? -Infinity), space = (this.space = new Space({ heightAt: ground, open: bounds }));
    await step(0.35, '땅과 호수를 만드는 중'); await buildTerrain(world, scene); await buildWater(world, scene);
    await step(0.45, '집을 짓는 중'); const town = (this.town = buildBuildings(world, scene, heightAt)); space.add(town.colliders).shield(town.shields);
    await step(0.52, '나무와 풀을 심는 중'); const props = (this.props = buildProps(world, scene, heightAt)); space.add(props.colliders).shield(props.shields); space.add((await buildTrees(world, scene, heightAt)).colliders); await buildGrass(world, scene, heightAt, town.floorAt); this.particles = await Particles.create(world, scene, { chimneys: town.chimneys, heightAt });
    await step(0.7, ARRIVE); const extractor = (this.extractor = await extracting); const hero = await Person.create(world, extractor, HERO, { face }); hero.drawables.forEach((d) => scene.drawables.add(d)); this.outfit = 'knight'; this.closet = new Map([[this.outfit, hero]]);
    const village = (this.village = new Village({ doors: town.doors, seats: props.seats, colliders: space.solids, seed: 7, memory: this.keeper.memory })), guide = new Wanderer(5, space.solids);
    this.player = new Player({ person: hero, motion: new Motion(hero, { seed: 3, ...HERO.motion }), space, guide, sights: SIGHTS, at: START.at, yaw: START.yaw }); this.camera = new Camera(space); this.camera.cut(START.yaw); this.hands = new Hands(world, scene, 17); this.hands.show(true); this.encounter = new Encounter(this);
    this.air = { wind: (x, y, z, o) => this.windAt(x, y, z, o), floor: ground };
    await step(0.78, GATHER); this.folk = await Folk.create(world, scene, extractor, village, ground, { faces, progress: (n, all) => { gather(0.7 + (0.3 * n) / all); return new Promise((done) => setTimeout(done)); } });
    this.noises = new Noises(this); await step(1, '저녁이 되었습니다');
  }

  // ── 기억 ──
  /** 기억을 지금 바로 적는다. */
  save() { this.keeper.save(); this.warn(); }
  /** 저장하지 못하게 된 때 한 번 알린다. */
  warn() { const { trouble } = this.keeper; if (trouble !== this.troubled) { this.troubled = trouble; if (trouble) this.tell?.(trouble, 10); } }

  /** 그 자리의 바람(m/s). 센 바람이 물결처럼 지나간다. */
  windAt(x, y, z, o) { const { dir, strength } = this.scene.wind, t = this.time; const gust = 0.55 + 0.75 * noise2((x * dir[0] + z * dir[1]) * 0.09 - t * 0.55, (x * dir[1] - z * dir[0]) * 0.05, 11), k = strength * 1.25 * Math.max(0.05, gust); o[0] = dir[0] * k; o[1] = 0.12 * k * noise2(x * 0.4, t * 0.9 + z * 0.3, 12); o[2] = dir[1] * k; }

  /** 주인공의 차림을 OUTFITS의 name으로 갈아입힌다. 처음 입는 옷은 빚는 데 잠깐 걸리므로 다 될 때까지 입던 옷으로 있는다. 한번 빚은 옷은 간직한다. */
  async dress(name) {
    if (this.fitting || name === this.outfit) return; this.fitting = true; const { title, look } = OUTFITS[name], { player, scene, closet } = this;
    try {
      if (!closet.has(name)) { this.tell?.('갈아입는 중입니다', 20); closet.set(name, await Person.create(this.world, this.extractor, look, { like: player.person })); }
      const old = player.person, next = closet.get(name); player.wear(next); next.appear(); next.update(0, this.air); for (const d of old.drawables) scene.drawables.delete(d); for (const d of next.drawables) scene.drawables.add(d); this.outfit = name; this.tell?.(title, 2.2);
    } catch (e) { console.error(e); this.tell?.('갈아입지 못했습니다', 4); } finally { this.fitting = false; }
  }

  /** dt(초)만큼 나아간다. input은 Input.read()의 결과다. */
  update(dt, input) {
    const { player, scene } = this; input = this.encounter.update(dt, input); this.keeper.update(dt); this.warn(); if (input.pressed.has('KeyC')) { const all = Object.keys(OUTFITS); this.dress(all[(all.indexOf(this.outfit) + 1) % all.length]); } this.time += dt; scene.time = this.time; this.village.update(dt, { pos: [player.pos[0], player.pos[2]], yaw: player.yaw, speed: player.speed }); player.update(dt, input, this.camera.yaw, this.folk.bodies()); this.hands.hold(player.held ? [player.held] : []); player.person.update(dt, this.air, () => this.hands.update(dt, player.person, player.act.side, player.yaw)); this.props.update(this.time);
    this.calm = lerp(this.calm ?? 1, player.auto ? 1 : 0, damp(0.7, dt)); this.view = this.camera.update(dt, { pos: player.pos, yaw: player.yaw, speed: player.speed, sit: !!player.seat, partner: player.partner?.() ?? null }, { ...input, auto: this.calm });
    this.folk.update(dt, this.view, scene, this.air); this.particles.update(dt, this.view, this.time);
    const P = player.pos; scene.focus = { center: [P[0], P[1] + 0.95, P[2]], radius: 1.35 }; for (const d of player.person.drawables) d.visible = !this.camera.inside; player.person.shade(Math.hypot(...P.map((x, i) => x - this.view.position[i]))); this.noises.update(dt);
  }
  /** 멈출 때 한 번 부른다. 다음 update까지 모두 그 자리에 선 것으로 그린다. */
  rest() { for (const p of [this.player.person, ...this.folk.list.map((r) => r.person)]) p.rest(); }
  render() { this.renderer.render(this.scene, this.view); }
}
