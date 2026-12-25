"""MetaHuman의 얼굴 릭(.dna)을 읽고, 표정 하나를 지었을 때 살갗의 점이 옮겨 가는 만큼을 구한다.

자리는 cm이고 +y가 위, +z가 앞, +x가 왼쪽이다. 저장 형식은 엔진의 RigLogicLib/Private/dna/DNA.h를 따른다."""
from pathlib import Path

import numpy as np


class Stream:
    def __init__(self, path):
        self.data, self.at = Path(path).read_bytes(), 0

    def raw(self, size):
        if self.at + size > len(self.data):
            raise ValueError("릭 파일이 잘렸다")
        self.at += size
        return self.data[self.at - size:self.at]

    def u16(self):
        return int.from_bytes(self.raw(2), "big")

    def u32(self):
        return int.from_bytes(self.raw(4), "big")

    def array(self, kind):
        count = self.u32()
        return np.frombuffer(self.raw(count * np.dtype(kind).itemsize), kind).astype(kind.replace(">", "<"))

    def text(self):
        return self.raw(self.u32()).decode("utf-8")

    def many(self, read):
        return [read() for _ in range(self.u32())]

    def vectors(self):
        return np.stack([self.array(">f4") for _ in range(3)], 1).astype(float)


U16, U32, F32 = ">u2", ">u4", ">f4"


class Rig:
    """얼굴 릭. controls는 다룰 수 있는 표정의 이름이다."""

    def __init__(self, path):
        s = Stream(path)
        if s.raw(3) != b"DNA" or s.u16() != 2 or s.u16() < 2:
            raise ValueError(f"읽을 수 있는 릭이 아니다: {path}")
        index = {}
        for _ in range(s.u32()):
            name, _, index[name], _ = s.raw(4).decode(), s.u32(), s.u32(), s.u32()
        self._definition(s, index["defn"])
        self._behavior(s, index["bhvr"])
        self._geometry(s, index["geom"])

    def _definition(self, s, at):
        s.at = at
        for _ in range(4):  # 거리별 단계의 표. 가장 자세한 단계만 쓰므로 읽고 버린다
            s.array(U16), s.many(lambda: s.array(U16))
        s.many(s.text)
        self.controls, self.joints, self.shapes, _, self.meshes = (s.many(s.text) for _ in range(5))
        s.array(U16), s.array(U16)
        self.parent = s.array(U16)
        self.place, self.turn = s.vectors(), s.vectors()

    def _table(self, s):
        return s.array(U16), s.array(U16), *(s.array(F32) for _ in range(4))

    def _behavior(self, s, at):
        s.at = at
        self.fixes = s.u16()
        self._table(s)
        self.psd = s.array(U16), s.array(U16), s.array(F32)
        s.u16(), s.u16()
        self.groups = [(lambda: (s.array(U16), s.array(U16), s.array(U16), s.array(F32), s.array(U16)))() for _ in range(s.u32())]
        s.array(U16)
        self.shape_input, self.shape_output = s.array(U16), s.array(U16)

    def _geometry(self, s, at):
        s.at, self.mesh = at, {}
        for number in range(s.u32()):
            size = s.u32()
            base = s.at
            points = s.vectors()
            uv = np.stack([s.array(F32), s.array(F32)], 1).astype(float)
            s.vectors()
            corners = s.array(U32), s.array(U32)
            s.array(U32)
            faces = s.many(lambda: s.array(U32))
            s.u16()
            weights = s.many(lambda: (s.array(F32), s.array(U16)))
            targets = s.many(lambda: (s.vectors(), s.array(U32), s.u16()))
            s.at = base + size
            self.mesh[self.meshes[number]] = dict(points=points, uv=uv, corners=corners, faces=faces, weights=weights, targets=targets)

    def _world(self, delta):
        """마디마다 세계로 옮기는 행렬(열 벡터 기준). delta는 마디마다 옮김, 돌림(도), 늘림이다."""
        result = np.zeros((len(self.joints), 4, 4))
        for i, up in enumerate(self.parent):
            local = np.eye(4)
            local[:3, :3] = euler(self.turn[i]) @ euler(delta[i, 3:6]) @ np.diag(1 + delta[i, 6:9])
            local[:3, 3] = self.place[i] + delta[i, :3]
            result[i] = local if up == i else result[up] @ local
        return result

    def inputs(self, values):
        """표정 값에 보정 값(둘 이상을 함께 지을 때 더하는 것)을 이어 붙인다."""
        raw = np.zeros(len(self.controls) + self.fixes + 4096)
        for name, value in values.items():
            raw[self.controls.index(f"CTRL_expressions.{name}")] = value
        rows, columns, weight = self.psd
        product = {}
        held = np.clip(raw, 0, 1)
        for row, column, w in zip(rows, columns, weight):
            product[row] = product.get(row, 1.0) * w * held[column]
        for row, value in product.items():
            raw[row] = min(1.0, value)
        return raw

    def pose(self, values):
        """표정을 지은 뒤의 점들. {그물 이름: 점마다 옮겨 간 만큼}"""
        raw = self.inputs(values)
        delta = np.zeros(len(self.joints) * 9)
        for _lods, inputs, outputs, matrix, _joints in self.groups:
            delta[outputs] += matrix.reshape(len(outputs), len(inputs)) @ raw[inputs]
        delta = delta.reshape(-1, 9)
        move = self._world(delta) @ np.linalg.inv(self._world(np.zeros_like(delta)))
        shape = np.zeros(len(self.shapes))
        shape[self.shape_output] = raw[self.shape_input]
        return {name: self._bend(mesh, move, shape) for name, mesh in self.mesh.items() if "lod0" in name}

    def _bend(self, mesh, move, shape):
        points = mesh["points"].copy()
        for deltas, ids, channel in mesh["targets"]:
            if shape[channel]:
                points[ids] += shape[channel] * deltas
        owner = np.repeat(np.arange(len(points)), [len(w) for w, _ in mesh["weights"]])
        weight, joint = (np.concatenate([pair[k] for pair in mesh["weights"]]) for k in range(2))
        spot = points[owner]
        moved = np.einsum("nij,nj->ni", move[joint][:, :3, :3], spot) + move[joint][:, :3, 3]
        result = np.zeros_like(points)
        np.add.at(result, owner, moved * weight[:, None])
        return result - mesh["points"]


def euler(degrees):
    """x, y, z 차례로 도는 회전."""
    (a, b, c), (p, q, r) = np.cos(np.radians(degrees)), np.sin(np.radians(degrees))
    x = np.array([[1, 0, 0], [0, a, -p], [0, p, a]])
    y = np.array([[b, 0, q], [0, 1, 0], [-q, 0, b]])
    z = np.array([[c, -r, 0], [r, c, 0], [0, 0, 1]])
    return z @ y @ x
