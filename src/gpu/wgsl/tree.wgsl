// 나무 한 그루의 자리와 모양. 잎(leaf)과 껍질(bark)이 함께 읽는다. JS 쪽 짝은 trees.js다.
struct Tree { at: vec4f, q: vec4f, look: vec4f, id: vec4u }; // at: 자리, 크기. q: 돌아선 방향. look: 물든 정도, 밝기, 바람 위상, 남은 잎의 비율. id: x 모양 번호, y 세로로 늘인 배율(f32의 비트)
struct Form { lo: vec4f, ext: vec4f, crown: vec4f, shape: vec4f, id: vec4u, wood: vec4u }; // lo·ext: 잎이 든 상자(lo.w 잎 크기, ext.w 멀어질 때 키우는 배율). crown: 우듬지 가운데와 반지름. shape: x 우듬지 반 높이, y 껍질 무늬 층, z 이끼, w 밑동 반지름. id: 첫 잎, 잎 수, 종류. wood: 성긴 나무의 첫 꼭짓점
struct Band { a: vec4f, b: vec4f }; // a: 가까운 끝, 먼 끝, 그림자용인지, 거리 1m마다 잎이 커지는 정도. b: x 물건 하나의 꼭짓점 수, y 성긴 것인지
@group(1) @binding(0) var<storage, read> trees: array<Tree>;
@group(1) @binding(1) var<storage, read> forms: array<Form>;
@group(1) @binding(3) var<uniform> band: Band;
/** 카메라에서 우듬지 겉까지의 거리쯤. 큰 나무는 가까운 잎을 기준으로 삼는다. */
fn reachOf(tree: Tree, form: Form) -> f32 { return max(distance(frame.camPos.xyz, tree.at.xyz + turnBy(tree.q, form.crown.xyz * sizeOf(tree))) - form.crown.w * tree.at.w * 0.75, 0.0); }
/** 옆과 위로 키우는 배율. 같은 모양이라도 나무마다 키와 너비의 비율이 다르다. */
fn sizeOf(tree: Tree) -> vec3f { return vec3f(tree.at.w, tree.at.w * bitcast<f32>(tree.id.y), tree.at.w); }
fn turnBy(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
