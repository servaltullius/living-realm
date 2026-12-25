"""긴 머리를 빗는 데 쓰는 것들. 두피와 귀의 겉, 머리 선, 다발, 삐져나온 잔머리.

자리는 cm, 두 눈의 가운데가 (0, 0, 7), 앞이 +z, 왼쪽이 +x다. 가닥은 (가닥, 점, 3)이다."""
import numpy as np

from parts import nearest
from sculpt import smooth

CENTRE = np.array([0.0, 2.0, 0.0])  # 머리의 가운데
EAR, EAR_STEP, EAR_SLOPE = ((-7.0, 3.5), (-5.0, 3.5)), 0.1, 0.55  # 귀를 살피는 네모(y와 z, cm)와 칸의 크기, 귀를 덮은 올이 귀 밖으로 내려가는 비탈
SEAM = 1.5  # 한가운데에서 이만큼(cm) 안을 더 촘촘히 심는다


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def spline(knots, count):
    """(…, 매듭, 3)을 지나는 매끈한 곡선의 점 count개. 매듭 사이는 고르게 나눈다."""
    k = np.concatenate([2 * knots[..., :1, :] - knots[..., 1:2, :], knots, 2 * knots[..., -1:, :] - knots[..., -2:-1, :]], -2)
    t = np.linspace(0, knots.shape[-2] - 1 - 1e-6, count)
    i, f = t.astype(int), (t % 1)[:, None]
    a, b, c, d = (k[..., i + n, :] for n in range(4))
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))


def evenly(curves, count):
    """길이를 따라 고르게 다시 찍는다."""
    way = np.concatenate([np.zeros((len(curves), 1)), np.cumsum(np.linalg.norm(np.diff(curves, axis=1), axis=2), 1)], 1)
    at = np.linspace(0, 1, count) * way[:, -1:]
    row = np.arange(len(curves))[:, None]
    i = np.clip((way[:, None, :] <= at[..., None]).sum(2) - 1, 0, curves.shape[1] - 2)
    f = ((at - way[row, i]) / np.maximum(way[row, i + 1] - way[row, i], 1e-9))[..., None]
    return curves[row, i] * (1 - f) + curves[row, i + 1] * f


class Scalp:
    """머리 가운데에서 본 두피까지의 거리. 귀는 빼고 따로 둔다."""

    def __init__(self, points, triangles, step=5):
        a, b, c = (points[triangles[:, k]] for k in range(3))
        dust = np.concatenate([a * u + b * v + c * (1 - u - v) for u, v in ((1 / 3, 1 / 3), (0.6, 0.2), (0.2, 0.6), (0.2, 0.2))])
        ear = (np.abs(dust[:, 0]) > 7.1) & (dust[:, 2] < 2) & (dust[:, 1] < 3.2)
        dust = dust[~ear & (dust[:, 1] > -9)] - CENTRE
        far = np.linalg.norm(dust, axis=1)
        self.step = step
        turn, rise = np.meshgrid(np.radians(np.arange(-180, 181, step)), np.radians(np.arange(-90, 91, step)))
        look = np.stack([np.sin(turn) * np.cos(rise), np.sin(rise), np.cos(turn) * np.cos(rise)], -1).reshape(-1, 3)
        near = np.exp((look @ (dust / far[:, None]).T - 1) / np.radians(4.5) ** 2)
        self.far = (near @ far / np.maximum(near.sum(1), 1e-9)).reshape(turn.shape)
        self.ear = self._cover(points, triangles)

    @staticmethod
    def _cover(points, triangles):
        """귀를 덮은 천의 높이: 옆에서 본 자리(EAR의 y, z)마다 머리칼이 귀를 뚫지 않으려면 나가 있어야 하는 x. 귀의 둘레는 비탈로 이어 올이 꺾이지 않게 한다."""
        a, b, c = (points[triangles[:, k]] for k in range(3))
        t = np.linspace(0, 1, 6)
        dust = np.concatenate([a * u + b * v + c * (1 - u - v) for u in t for v in t if u + v <= 1.001])
        row, column = (np.round((dust[:, k] - low) / EAR_STEP).astype(int) for k, (low, _) in ((1, EAR[0]), (2, EAR[1])))
        shape = [int(round((high - low) / EAR_STEP)) + 1 for low, high in EAR]
        on = (dust[:, 0] > 7.6) & (row >= 0) & (column >= 0) & (row < shape[0]) & (column < shape[1])
        high = np.zeros(shape)
        np.maximum.at(high, (row[on], column[on]), dust[on, 0])
        i, j = np.where(high > 0)
        y, x = np.mgrid[:shape[0], :shape[1]]
        gap = np.sqrt((y[..., None] - i) ** 2 + (x[..., None] - j) ** 2) * EAR_STEP
        return (high[i, j] + 0.08 - EAR_SLOPE * np.maximum(gap - 0.1, 0)).max(2)

    def over_ear(self, points):
        """귀를 뚫는 자리를 귀 밖으로 밀어낸다. 왼쪽으로 옮겨 놓은 점만 받는다."""
        v, u = ((points[..., k] - low) / EAR_STEP for k, (low, _) in ((1, EAR[0]), (2, EAR[1])))
        within = (v >= 0) & (u >= 0) & (v < self.ear.shape[0] - 1) & (u < self.ear.shape[1] - 1)
        v, u = np.where(within, v, 0), np.where(within, u, 0)
        i, j = v.astype(int), u.astype(int)
        v, u, f = v - i, u - j, self.ear
        high = (f[i, j] * (1 - u) + f[i, j + 1] * u) * (1 - v) + (f[i + 1, j] * (1 - u) + f[i + 1, j + 1] * u) * v
        points = points.copy()
        points[..., 0] = np.maximum(points[..., 0], np.where(within, high, 0))
        return points

    def __call__(self, look):
        turn = (np.degrees(np.arctan2(look[..., 0], look[..., 2])) + 180) / self.step
        rise = (np.degrees(np.arcsin(np.clip(look[..., 1], -1, 1))) + 90) / self.step
        i, j = np.minimum(rise.astype(int), self.far.shape[0] - 2), np.minimum(turn.astype(int), self.far.shape[1] - 2)
        u, v, f = rise - i, turn - j, self.far
        return (f[i, j] * (1 - v) + f[i, j + 1] * v) * (1 - u) + (f[i + 1, j] * (1 - v) + f[i + 1, j + 1] * v) * u

    def clear(self, points, lift):
        """머리 속에 든 점만 밖으로 꺼낸다. 목 아래는 두고 본다."""
        out = points - CENTRE
        far, look = np.linalg.norm(out, axis=-1), unit(out)
        short = np.maximum(0, self(look) + lift - far) * smooth(-6, -2, points[..., 1])
        return points + look * short[..., None]


def front_line(points, hairline):
    """왼쪽 머리 선이 살 위에 놓인 자리."""
    front = points[(points[:, 2] > 2) & (points[:, 0] > -0.5)]
    way = np.linspace(0, len(hairline) - 1, 60)
    x, y = (np.interp(way, np.arange(len(hairline)), np.array(hairline, float)[:, k]) for k in range(2))
    z = [front[np.hypot(front[:, 0] - a, front[:, 1] - b) < 0.5][:, 2].max() for a, b in zip(x, y)]
    return np.c_[x, y, z]


def bring_down(places, points, hairline):
    """머리 선을 hairline까지 내린다. 선에서 난 올이 가장 많이, 정수리로 갈수록 적게 두피를 따라 내려온다."""
    skin = points[(points[:, 1] > -9) & ~((np.abs(points[:, 0]) > 7.1) & (points[:, 2] < 2) & (points[:, 1] < 3.2))] - CENTRE
    size = np.linalg.norm(skin, axis=1)
    face = skin / size[:, None]

    def out(look):
        ids, gap = nearest(face, look, 4)
        w = 1 / (gap + 1e-3)
        return (size[ids] * w).sum(1) / w.sum(1)

    root = places[:, 0] - CENTRE
    look = unit(root)
    turn, rise = np.degrees(np.arctan2(np.abs(look[:, 0]), look[:, 2])), np.degrees(np.arcsin(look[:, 1]))
    front = points[points[:, 2] > 2]
    line = []
    for x, y in hairline:
        near = front[np.hypot(np.abs(front[:, 0]) - x, front[:, 1] - y) < 0.5]
        at = unit(np.array([x, y, near[:, 2].max()]) - CENTRE)
        line.append([np.degrees(np.arctan2(at[0], at[2])), np.degrees(np.arcsin(at[1]))])
    line = np.array(line)
    bins = np.arange(0, line[-1, 0] + 8, 4.0)
    now = np.array([np.percentile(rise[np.abs(turn - b) < 4], 4) for b in bins])
    now = np.interp(turn, bins, np.convolve(np.pad(now, 2, "edge"), np.ones(5) / 5, "valid"))
    drop = np.maximum(0, now - np.interp(turn, *line.T)) * smooth(line[-1, 0] + 12, line[-1, 0], turn)
    low = np.radians(drop * smooth(45, 0, rise - now))
    axis = unit(np.cross(look, [0, 1, 0]))
    cos, sin = np.cos(low), -np.sin(low)

    def tilt(v):
        a, c, s = (q.reshape(q.shape[:1] + (1,) * (v.ndim - 2) + q.shape[1:]) for q in (axis, cos[:, None], sin[:, None]))
        return v * c + np.cross(np.broadcast_to(a, v.shape), v) * s + a * (v * a).sum(-1, keepdims=True) * (1 - c)

    moved = tilt(places - CENTRE)
    look_ = unit(moved[:, 0])
    print(f"  머리 선을 가장 많이 내린 거리 {np.linalg.norm(moved[:, 0] - root, axis=1).max():.1f}cm")
    return CENTRE + moved + (look_ * (out(look_) - out(look))[:, None])[:, None]


def thicken(places, wide, rng):
    """정수리 가운데를 메운다. 스캔한 머리칼은 가르마를 덮는 올이 한 겹이 안 돼 두피가 넓은 띠로 드러난다. 뒤통수 속에 묻혀 보이지 않는 올을 가운데에 고르게 옮겨 심는다. 좁게 심으면 빗어 넘긴 머리의 한가운데가 볏처럼 솟는다."""
    root = places[:, 0]
    near = np.where((np.abs(root[:, 0]) < SEAM) & (root[:, 2] > -1) & (root[:, 2] < 6) & (root[:, 1] > 5))[0]  # 이마 선까지 심으면 거기만 두 배로 빽빽해 밝은 줄이 선다
    spare = rng.permutation(np.where((root[:, 2] < -3) & (root[:, 1] > 3))[0])[: len(near)]
    model = rng.choice(near, len(spare))
    places, wide = places.copy(), wide.copy()
    places[spare] = places[model] + (rng.normal(0, 1, (len(spare), 3)) * [1.1, 0, 0.12])[:, None]
    wide[spare] = wide[model]
    print(f"  정수리 가운데에 옮겨 심은 올 {len(spare)}개")
    return places, wide


def snagged(points):
    """귀에 걸려 25도 넘게 꺾인 가닥인가. 다발에서 떨어져 귀 위를 지나는 한 올은 꺾인 데가 철사처럼 보인다."""
    step = unit(np.diff(points, axis=1))
    turn = (step[:, :-1] * step[:, 1:]).sum(2) < np.cos(np.radians(25))
    x, y, z = np.moveaxis(points[:, 1:-1], 2, 0)
    return (turn & (np.abs(x) > 5.5) & (((y + 1.8) / 3.2) ** 2 + ((z + 0.8) / 2.9) ** 2 < 1)).any(1)


def faces(side):
    """가닥마다 왼쪽(1)과 오른쪽(-1)을 뒤집는 곱."""
    return np.stack([side, np.ones(len(side)), np.ones(len(side))], 1)[:, None]


def lanes(curves, rng, span, every=55, pull=0.42, high=0.10):
    """곁에서 함께 가는 올을 다발로 모으고 다발마다 높이를 달리한다. 고르게 퍼진 올은 결이 없어 모자처럼 매끈하다. span은 다발이 풀리기 시작하는 곳과 다 풀리는 곳(길이의 비율)이다."""
    guide = rng.permutation(len(curves))[: max(len(curves) // every, 1)]
    trait = np.concatenate([curves[:, 1], 0.7 * curves[:, curves.shape[1] // 2]], 1)
    own = nearest(trait[guide], trait, 1)[0][:, 0]
    aside = curves - curves[guide[own]]
    far, t = np.linalg.norm(aside, axis=2), np.linspace(0, 1, curves.shape[1])
    hold = smooth(0.02, 0.22, t) * smooth(span[1], span[0], t)
    level = high * (rng.normal(0, 1, len(guide))[own][:, None] + 0.6 - np.minimum((far / 0.8) ** 2, 1.6))  # 다발의 가운데가 볼록하다
    return curves - aside * (pull * hold * smooth(2.0, 0.8, far))[..., None] + unit(curves - CENTRE) * (level * hold)[..., None]


def fly(strands, rng, count, long=(5, 12)):
    """겉으로 삐져나온 잔머리를 만든다. 빗어 넘긴 올의 한 토막을 베껴 가운데를 띄우고 흔든다. 양 끝은 머리칼 속에 묻힌다. 하나도 없으면 머리가 투구처럼 매끈하다."""
    base = strands[rng.integers(0, len(strands), count)]
    way = np.c_[np.zeros(count), np.cumsum(np.linalg.norm(np.diff(base, axis=1), axis=2), 1)]
    size = np.minimum(rng.uniform(*long, count), way[:, -1] * 0.8)
    begin = rng.uniform(0, 1, count) * (np.minimum(way[:, -1], 26) - size)
    t = np.linspace(0, 1, strands.shape[1])
    out = np.stack([[np.interp(b + s * t, w, p[:, k]) for k in range(3)] for b, s, w, p in zip(begin, size, way, base)]).transpose(0, 2, 1)
    for _ in range(12):  # 베낀 토막에 꺾인 데가 있으면 펴서 넣는다. 다발 속에서는 묻히지만 한 올만 나와 있으면 철사처럼 보인다
        out[:, 1:-1] = (out[:, :-2] + 2 * out[:, 1:-1] + out[:, 2:]) / 4
    up, bow = unit(out - CENTRE), np.sin(np.pi * t ** rng.uniform(0.7, 1.4, (count, 1)))
    aside = np.cross(up, unit(np.gradient(out, axis=1)))
    rise = np.clip(rng.lognormal(-0.9, 0.5, count), 0.15, 1.1) * (1 - 0.7 * smooth(0.7, 0.9, up[:, len(t) // 2, 1]))  # 정수리에서 높이 뜨면 더듬이처럼 보인다
    drift = rng.normal(0, 0.45, (count, 1)) + rng.normal(0, 0.25, (count, 1)) * np.sin(2 * np.pi * t + rng.uniform(0, 6.3, (count, 1)))
    return out + up * (rise[:, None] * bow + 0.35 * bow - 0.15)[..., None] + aside * (drift * bow)[..., None]


def trail(roots, path, aside, end, scalp, size):
    """roots에서 난 올을 path를 따라 흘러내린다. aside는 매듭마다 벗어난 x와 z(2, 올, 매듭), end는 올이 끝나는 높이다."""
    knots = np.array(path) + np.stack([aside[0], np.zeros_like(aside[0]), aside[1]], -1)
    curve = scalp.clear(spline(np.concatenate([roots[:, None], knots], 1), 96), np.minimum(1, np.linspace(0, 1, 96) / 0.15)[None] * 0.45)
    curve[:, 0] = roots
    stop = np.minimum((curve[..., 1] > end[:, None]).sum(1), 95)  # 물결은 높이로 정하고 올마다 다른 자리에서 자른다. 길이의 비율로 정하면 이웃한 올끼리 물결이 어긋나 그물처럼 엇갈린다
    at = np.linspace(0, 1, 64) * stop[:, None]
    i, row = np.minimum(at.astype(int), 94), np.arange(len(roots))[:, None]
    f = (at - i)[..., None]
    return evenly(curve[row, i] * (1 - f) + curve[row, i + 1] * f, size)
