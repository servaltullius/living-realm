"""MetaHuman의 몸에서 관절 자리와 뼈 무게를 구한다.

내보낸 몸 그물(Body.skin)에는 뼈가 없다. 표준 몸의 릭(body_model.dna)은 같은 그물 위에 뼈와 무게를 담고 있으므로, 무늬 자리(uv)로 점을 짝지어 무게를 옮긴다.
관절은 체형마다 다른 곳에 있다. 표준 몸에서 관절 둘레의 점들이 이 사람의 몸으로 옮겨 간 만큼을 재어, 관절도 똑같이 옮긴다. 자리는 cm이고 +y가 위, +z가 앞, +x가 왼쪽이다."""
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "face"))
from dna import Rig  # noqa: E402
from parts import Skin, nearest  # noqa: E402

RIG = "G:/Epic/UE_5.9/Engine/Plugins/MetaHuman/MetaHumanCharacter/Content/Body/IdentityTemplate/body_model.dna"
NEAR = 7.0  # 관절에서 이만큼(cm) 떨어진 점의 영향이 1/e로 준다
FINGERS = ("thumb", "index", "middle", "ring", "pinky")
MAIN = ["pelvis", "spine_01", "spine_02", "spine_03", "spine_04", "spine_05", "neck_01", "neck_02", "head"] + [f"{n}_{s}" for s in "lr" for n in
        ["clavicle", "upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball", *(f"{f}_0{k}" for f in FINGERS for k in (1, 2, 3))]]


@lru_cache(1)
def rig():
    r = Rig(RIG)
    return r, r._world(np.zeros((len(r.joints), 9)))[:, :3, 3], r.mesh["body"]


def _owner(joint):
    """잔뼈가 달린 큰 뼈의 차례. 손바닥뼈처럼 큰 뼈 사이에 낀 것은 위쪽 큰 뼈에 맡긴다."""
    r, _, _ = rig()
    while r.joints[joint] not in MAIN:
        up = r.parent[joint]
        if up == joint:
            return 0
        joint = up
    return MAIN.index(r.joints[joint])


class Anatomy:
    """한 사람의 몸. points는 똑바로 선 자세의 점, joints는 {큰 뼈의 이름: 자리}, weights는 점마다 큰 뼈 하나하나의 무게다."""

    def __init__(self, folder):
        r, places, base = rig()
        skin = Skin(Path(folder) / "Body.skin")
        self.points, self.uv, self.faces = skin.points, skin.uv, skin.part("body")[1]
        self.used = skin.part("body")[0]
        corner, mark = base["corners"]
        owner = np.empty(len(base["uv"]), np.int64)
        owner[mark] = corner
        flat = lambda uv: np.c_[uv, np.zeros(len(uv))]

        def twins(uv):
            ids, gaps = nearest(flat(base["uv"]), flat(np.c_[uv[:, 0], 1 - uv[:, 1]]), 1)
            if gaps.max() > 1e-3:
                raise ValueError(f"표준 몸과 무늬 자리가 다르다: {folder}")
            return owner[ids[:, 0]]

        self.twin = twins(skin.uv)
        lump = [_owner(j) for j in range(len(r.joints))]
        table = np.zeros((len(base["points"]), len(MAIN)))
        for v, (weight, joint) in enumerate(base["weights"]):
            for w, j in zip(weight, joint):
                table[v, lump[j]] += w
        table /= np.maximum(table.sum(1, keepdims=True), 1e-9)
        self.weights = table[self.twin]
        # 얼굴 그물에는 목과 윗가슴의 살이 달려 있다. 몸과 같은 뼈를 따라야 어깨에서 갈라지지 않는다
        face = Skin(Path(folder) / "Face.skin")
        ids, self.face_faces = face.part("head")
        self.face_points, self.face_weights = face.points[ids], table[twins(face.uv[ids])]
        rest = base["points"][self.twin]
        self.joints = {name: self._carry(rest, places[r.joints.index(name)]) for name in MAIN}
        for side in "lr":  # 손끝은 마디가 없으므로 끝마디 뼈를 가장 멀리 벗어난 점으로 본다
            for f in FINGERS:
                mine = self.weights[:, MAIN.index(f"{f}_03_{side}")] > 0.9
                way = self.joints[f"{f}_03_{side}"] - self.joints[f"{f}_02_{side}"]
                way /= np.linalg.norm(way)
                self.joints[f"{f}_tip_{side}"] = self.joints[f"{f}_03_{side}"] + way * ((self.points[mine] - self.joints[f"{f}_03_{side}"]) @ way).max()

    def _carry(self, rest, at):
        gap = np.linalg.norm(rest - at, axis=1)
        near = max(NEAR * 0.25, min(NEAR, 1.5 * gap.min() + 0.5))
        w = np.exp(-(gap / near) ** 2)
        keep = w > 1e-4
        a, w = np.c_[rest[keep] - at, np.ones(keep.sum())], np.sqrt(w[keep])[:, None]
        # 점이 적어도 뒤틀리지 않게, 늘이거나 기울이지 않은 옮김을 가볍게 당겨 둔다
        pull = 0.05 * w.sum()
        still, same = np.diag([1, 1, 1, 0]) * pull, np.vstack([np.eye(3), np.zeros(3)]) * pull
        fit, *_ = np.linalg.lstsq(np.r_[a * w, still], np.r_[self.points[keep] * w, same], rcond=None)
        return fit[3]
