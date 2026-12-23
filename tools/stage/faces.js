// 얼굴을 늘 같은 자리에서 찍는다. grab.js의 setup()이 준 것을 받는다.
//   s.job(() => faces(s))
export async function faces(S) {
  const { d, game } = S; d.size(1440, 1440);
  const shots = async (tag, x, z, yaw, list) => {
    await S.stand(x, z, yaw); const p = game.player; const at = (f, y, s) => [p.pos[0] + Math.sin(yaw) * f + Math.cos(yaw) * s, p.pos[1] + y, p.pos[2] + Math.cos(yaw) * f - Math.sin(yaw) * s];
    for (const [n, f, s, turn = 0] of list) { p.lookAt = turn ? at(4, 1.55, turn) : at(f, 1.58, s); await d.run(1.2); await d.still(`f_${tag}${n}.png`, at(f, 1.58, s), at(0.03, 1.555, 0), 0.40, 40); } p.lookAt = null;
  };
  await shots('sun', 8, 66, 0.75, [['front', 0.95, 0.05], ['quarter', 0.72, 0.62, 1.3], ['side', 0.05, 0.95], ['turn', 0.95, 0.05, 3.2]]); await shots('shade', 3.4, -30, 3.3, [['front', 0.95, 0.05], ['quarter', 0.72, -0.62, -1.3]]); await shots('soft', 8, 66, 1.9, [['front', 0.95, 0.05]]);
}
