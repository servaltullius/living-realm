"""얼굴을 맞출 그림(hero_sheet.json)과 그 그림을 본 카메라."""
import json

import numpy as np

PIVOT = np.array([0, -1.3, 2.6])  # 카메라가 보는 자리(cm)


def spin(axis, a):
    c, s = np.cos(a), np.sin(a)
    return np.array({"x": [[1, 0, 0], [0, c, -s], [0, s, c]], "y": [[c, 0, s], [0, 1, 0], [-s, 0, c]], "z": [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis])


class Camera:
    """그림 하나를 본 카메라. q는 어림에서 벗어난 만큼이다."""

    def __init__(self, sheet, view):
        self.nod, self.far, self.turn, self.at, self.q = np.radians(sheet["nod"]), sheet["distance"], np.radians(view["turn"]), np.array(view["at"], float), np.zeros(6)

    def frame(self, q=None):
        q = self.q if q is None else q
        return spin("z", q[2]) @ spin("x", q[1]) @ spin("y", -(self.turn + q[0])) @ spin("x", self.nod)

    def see(self, points, q=None):
        """점들의 그림 속 자리와, 점이 1cm 움직일 때 그 자리가 옮겨 가는 만큼."""
        q = self.q if q is None else q
        turn = self.frame(q)
        p = (points - PIVOT) @ turn.T
        near, size = self.far / (self.far - p[:, 2]), np.exp(q[3])
        flat = size * near[:, None] * p[:, :2] + self.at + q[4:]
        return flat, size * near[:, None, None] * (turn[None, :2] + (p[:, :2] * (near / self.far)[:, None])[:, :, None] * turn[2])

    @classmethod
    def of(cls, sheet, name):
        """fit.py가 찾아 둔 카메라."""
        camera, q = cls(sheet, sheet["views"][name]), sheet["found"][name]
        camera.turn, camera.at, camera.q = np.radians(q["turn"]), np.array(q["at"]), np.r_[0, np.radians([q["pitch"], q["roll"]]), np.log(q["scale"]), 0, 0]
        return camera

    def found(self):
        return {"turn": round(float(np.degrees(self.turn + self.q[0])), 2), "pitch": round(float(np.degrees(self.q[1])), 2), "roll": round(float(np.degrees(self.q[2])), 2), "scale": round(float(np.exp(self.q[3])), 4), "at": (self.at + self.q[4:]).round(3).tolist()}


def written(sheet):
    """그림 파일을 이름마다 한 줄로 적는다."""
    one = lambda v: json.dumps(v, ensure_ascii=False)  # noqa: E731
    parts = []
    for key, value in sheet.items():
        if key in ("lines", "at"):
            views = [f'  {one(view)}: {{\n' + ",\n".join(f"   {one(name)}: {one(v)}" for name, v in rows_.items()) + "\n  }" for view, rows_ in value.items()]
            parts.append(f' {one(key)}: {{\n' + ",\n".join(views) + "\n }")
        elif isinstance(value, dict):
            parts.append(f' {one(key)}: {{\n' + ",\n".join(f"  {one(name)}: {one(v)}" for name, v in value.items()) + "\n }")
        else:
            parts.append(f" {one(key)}: {one(value)}")
    return "{\n" + ",\n".join(parts) + "\n}\n"
