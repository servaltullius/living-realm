"""MetaHuman의 통계 얼굴 모델(geo_and_bindpose.pca)을 읽는다. 실제 사람 얼굴들이 서로 어떻게 다른지를 구역마다 몇십 개의 방향으로 적어 둔 것이다.

얼굴 = 원형 + 방향들 × 계수. 계수가 작으면 실제로 있을 법한 얼굴이다. 구역은 22개이고 이웃끼리 겹치며, 겹친 곳의 무게는 더해서 1이다.
구역마다 계수가 따로라 그대로 풀면 경계에 금이 간다. agree가 이웃한 구역이 겹친 곳에서 같은 모양을 내는지를, bend가 표면이 실제 얼굴끼리의 차이보다 심하게 휘는지를 잰다."""
from pathlib import Path

import numpy as np

FACE = Path("G:/Epic/UE_5.9/Engine/Plugins/MetaHuman/MetaHumanCharacter/Content/Face/IdentityTemplate")
BONES = 870  # 앞쪽 점들은 뼈의 자리다. 그 뒤로 그물의 점이 이 차례로 놓인다
MESHES = {"head": 24049, "teeth": 4246, "eyeLeft": 770, "eyeRight": 770}


def rows(ids):
    """점 번호들을 x, y, z를 편 줄의 번호로 바꾼다."""
    return (np.asarray(ids)[:, None] * 3 + np.arange(3)).ravel()


class FaceModel:
    def __init__(self, path=FACE / "rig_calibration_models" / "geo_and_bindpose.pca"):
        self.data, self.at = Path(path).read_bytes(), 0
        if self.int() != 0x88770001 or self.int() != 1:
            raise ValueError(f"읽을 수 있는 통계 얼굴 모델이 아니다: {path}")
        count = self.int()
        self.mean = self.matrix("<f4").reshape(-1, 3)
        self.regions = {}
        for _ in range(count):
            name, modes, ids, weight = self.text(), self.matrix("<f4"), self.matrix("<i4").ravel(), self.matrix("<f4").ravel()
            names = int.from_bytes(self.data[self.at:self.at + 8], "little")
            self.at += 8
            for _ in range(names):
                self.text()
            self.regions[name] = (modes, ids, weight.astype(float))
        if self.at != len(self.data):
            raise ValueError(f"통계 얼굴 모델의 끝이 맞지 않는다: {path}")
        self.data, first, self.span = None, BONES, {}
        for word, size in MESHES.items():
            self.span[word] = (first, size)
            first += size
        ends = np.cumsum([0] + [modes.shape[1] for modes, *_ in self.regions.values()])
        self.columns = {name: slice(int(a), int(b)) for name, a, b in zip(self.regions, ends, ends[1:])}
        self.size = int(ends[-1])

    def int(self):
        self.at += 4
        return int.from_bytes(self.data[self.at - 4:self.at], "little")

    def text(self):
        length = self.int()
        self.at += length
        return self.data[self.at - length:self.at].decode()

    def matrix(self, kind):
        height, width = self.int(), self.int()
        found = np.frombuffer(self.data, kind, height * width, self.at).reshape(width, height).T
        self.at += height * width * 4
        return found

    def basis(self, word):
        """칸 하나의 점들이 계수마다 얼마나 움직이는지. (점 × 3) × 계수"""
        first, size = self.span[word]
        out = np.zeros((size * 3, self.size), np.float32)
        for name, (modes, ids, _) in self.regions.items():
            mine = (ids >= first) & (ids < first + size)
            out[rows(ids[mine] - first), self.columns[name]] = modes[np.repeat(mine, 3)]
        return out

    def shift(self, word, form):
        """form({구역: 계수들})만큼 칸 하나의 점들을 옮길 거리(릭의 cm)."""
        first, size = self.span[word]
        out = np.zeros((size, 3))
        for name, values in form.items():
            modes, ids, _ = self.regions[name]
            mine = (ids >= first) & (ids < first + size)
            np.add.at(out, ids[mine] - first, (modes[np.repeat(mine, 3)] @ np.asarray(values, float)).reshape(-1, 3))
        return out

    def agree(self):
        """겹친 곳에서 두 구역이 내는 모양의 차이를 재는 행렬. 계수 x의 x·A·x가 어긋남의 제곱의 합(cm²)이다."""
        out, (first, size) = np.zeros((self.size, self.size)), self.span["head"]
        names = list(self.regions)
        for i, a in enumerate(names):
            modes_a, ids_a, weight_a = self.regions[a]
            for b in names[i + 1:]:
                modes_b, ids_b, weight_b = self.regions[b]
                both, at_a, at_b = np.intersect1d(ids_a, ids_b, return_indices=True)
                mine = (both >= first) & (both < first + size)
                at_a, at_b = at_a[mine], at_b[mine]
                if not len(at_a):
                    continue
                share = np.sqrt(weight_a[at_a] * weight_b[at_b])
                left = modes_a[rows(at_a)].astype(float) * np.repeat(share / weight_a[at_a], 3)[:, None]
                right = modes_b[rows(at_b)].astype(float) * np.repeat(share / weight_b[at_b], 3)[:, None]
                p, q = self.columns[a], self.columns[b]
                out[p, p] += left.T @ left
                out[q, q] += right.T @ right
                cross = left.T @ right
                out[p, q] -= cross
                out[q, p] -= cross.T
        return out


def bent(field, edges):
    """점마다 둘레의 평균에서 벗어난 만큼. 표면이 얼마나 휘었는지를 잰다."""
    ends = np.concatenate([edges, edges[:, ::-1]])
    total = np.zeros_like(field)
    np.add.at(total, ends[:, 0], field[ends[:, 1]])
    count = np.maximum(np.bincount(ends[:, 0], minlength=len(field)), 1)
    return total / count.reshape(-1, *[1] * (field.ndim - 1)) - field
