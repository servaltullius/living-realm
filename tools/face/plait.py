"""긴 생머리를 빗어 넘기고 땋는다. 옆머리는 뒤로 넘겨 양옆의 땋은 머리에 물리고, 두 갈래는 뒤통수에서 만나 등으로 내려간다.

자리는 cm, 두 눈의 가운데가 (0, 0, 7), 앞이 +z, 왼쪽이 +x다. 가닥은 (가닥, 점, 3)이다.
땋은 머리는 세 갈래가 엇갈리는 곡선이다. 갈래는 옆으로 sin θ, 앞뒤로 -sin 2θ를 따라 움직이므로 바깥에 있던 갈래가 가운데 위로 넘어가고 밑으로 돌아 나온다.
옆머리는 다발로 모여 바깥에 나온 갈래에 얹히고, 그 갈래와 함께 한 번 넘어간 뒤 밑으로 들어간다."""
import numpy as np

from parts import nearest
from sculpt import smooth

CENTRE = np.array([0.0, 2.0, 0.0])  # 머리의 가운데
EAR, EAR_STEP, EAR_SLOPE = ((-7.0, 3.5), (-5.0, 3.5)), 0.1, 0.55  # 귀를 살피는 네모(y와 z, cm)와 칸의 크기, 귀를 덮은 올이 귀 밖으로 내려가는 비탈
DOTS = 72  # 땋은 머리 한 올의 점 수. 한 번 엇갈릴 때마다 일곱은 있어야 꺾여 보이지 않는다

# 땋은 머리마다: 지나는 자리, 너비(cm: 처음, 가장 굵은 곳, 묶은 곳), 묶은 뒤 풀어 둔 길이, 올의 수, 두피에서 뜬 높이(cm), 바람에 흔들리는 정도, 머리결 속에서 솟아 나오는 구간의 비율, 갈래가 한 바퀴 엇갈리는 길이(너비의 배). 옆머리는 왼쪽만 적고 오른쪽은 뒤집어 쓴다
SIDE = {"path": [[4.1, 8.8, 5.4], [6.4, 6.9, 1.0], [7.4, 4.9, -2.4], [7.3, 3.0, -5.8], [5.4, 1.2, -8.8], [2.8, -0.8, -11.0], [0.9, -2.8, -12.0], [0.2, -4.8, -12.2]], "wide": (2.4, 3.4, 1.9), "tail": 0, "count": 4400, "lift": 1.0, "sway": 0.0, "rise": 0.12, "loop": 3.0}
THIN = {"path": [[6.3, 0.6, -8.0], [6.1, -4.0, -11.0], [5.8, -9.0, -13.3], [5.7, -15.0, -14.6], [5.9, -21.0, -15.6]], "wide": (0.9, 1.25, 1.0), "tail": 5, "count": 900, "lift": 1.3, "sway": 0.7, "loop": 2.6}
BACK = {"path": [[0, -1.2, -11.0], [0, -4.0, -12.9], [0, -8, -13.9], [0, -14, -14.4], [0, -20, -14.8], [0, -28, -15.4]], "wide": (2.0, 4.9, 2.7), "tail": 11, "count": 7000, "lift": 1.1, "sway": 0.45, "loop": 2.6}
FRONT = {"path": [[-5.8, -0.8, -5.6], [-7.0, -4.6, -4.0], [-7.7, -9.0, -0.6], [-8.0, -13.0, 4.0], [-8.0, -18.0, 8.6], [-7.8, -24.0, 11.0], [-7.6, -28.0, 11.5]], "wide": (1.6, 3.5, 2.2), "tail": 5, "count": 5000, "lift": 0.6, "sway": 0.3, "loop": 2.5}
WOVEN = ((SIDE, False), (SIDE, True), (THIN, False), (THIN, True), (BACK, False), (FRONT, False))  # (땋은 머리, 뒤집어 쓰는가)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


# 어깨 앞으로 흘린 머리의 갈래. 몫, 앞뒤 자리(0이 앞), 길이의 비율, 물결의 시작
SHED = np.array([[0.52, 0.42, 1.00, 0.00], [0.32, 0.62, 0.90, 0.07], [0.16, 0.20, 0.80, 0.16]])  # 물결의 시작이 크게 다르면 갈래 사이가 벌어져 부서진 그림처럼 보인다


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

    def lay(self, points, lift):
        """두피에서 lift(cm)만큼 뜬 자리."""
        look = unit(points - CENTRE)
        return CENTRE + look * (self(look) + lift)[..., None]

    def clear(self, points, lift):
        """머리 속에 든 점만 밖으로 꺼낸다. 목 아래는 두고 본다."""
        out = points - CENTRE
        far, look = np.linalg.norm(out, axis=-1), unit(out)
        short = np.maximum(0, self(look) + lift - far) * smooth(-6, -2, points[..., 1])
        return points + look * short[..., None]


def weave(part, scalp):
    """땋은 머리의 세 갈래. 길이를 따라 고르게 찍은 점마다 갈래의 가운데(mid), 옆(side)과 겉(up)을 보는 방향, 그 두 방향의 굵기(thick), 엇갈리는 각(turn)을 준다."""
    path, wide, tail, loop, lift, rise = (part.get(k, 0) for k in ("path", "wide", "tail", "loop", "lift", "rise"))
    fine = 600
    line = spline(np.array(path, float), fine)
    line = scalp.clear(line, lift if tail else lift * (1 - 0.8 * smooth(0.84, 1, np.linspace(0, 1, fine))))  # 묶지 않은 끝은 가운데의 땋은 머리 밑으로 들어간다
    if rise:  # 처음은 머리결 속에 묻혀 있다가 솟는다. 겉에서 시작하면 붙인 장식처럼 보인다
        up = smooth(0, rise, np.linspace(0, 1, fine))
        line += (scalp.lay(line, up * lift - 0.5 * (1 - up)) - line) * smooth(rise * 1.3, rise * 0.9, np.linspace(0, 1, fine))[:, None]
    for _ in range(60):
        line[1:-1] = line[1:-1] * 0.5 + (line[:-2] + line[2:]) * 0.25
    if tail:
        line = np.concatenate([line, line[-1] + unit(line[-1] - line[-20]) * np.linspace(0, tail, fine // 4)[1:, None]])
    line = evenly(line[None], fine)[0]
    s = np.linalg.norm(line[-1] - line[-2]) * np.arange(fine)
    body = s[-1] - tail
    ahead = unit(np.gradient(line, axis=0))
    axis = np.array([0, np.clip(line[:, 1].max(), -4, 2), -1.0])  # 머리와 목의 가운데에서 바깥을 본다
    away = line - axis
    away[:, 1] *= smooth(-4, 3, line[:, 1])
    out = unit(away - (away * ahead).sum(1, keepdims=True) * ahead)
    side = np.cross(ahead, out)
    t = np.clip(s / body, 0, 1)
    w = np.interp(t, [0, 0.35, 1], wide) if tail else np.interp(t, [0, 0.45, 1], wide)
    tied = smooth(body - 1.3 * wide[2], body - 0.1, s) if tail else np.zeros(fine)
    early = smooth(2.4 * rise, 0.6 * rise, t) if rise else np.zeros(fine)  # 땋기 시작하는 곳에서는 이마에서 온 납작한 다발 셋이 나란히 들어온다. 처음부터 꼬면 끝이 뿔처럼 동그랗게 드러난다
    turn = 2 * np.pi * np.cumsum(np.gradient(s) / (loop * w) * (1 - 0.92 * early))
    loose = smooth(body, body + tail * 0.5, s) if tail else 0

    # 갈래마다 가운데 줄과 그것을 둘러싼 타원
    cross = []
    for k in range(3):
        a = turn + 2 * np.pi * k / 3
        mid = line + side * (0.255 * w * np.sin(a) * (1 - tied) * (1 + 0.5 * early))[:, None] + out * (-0.150 * w * np.sin(2 * a) * (1 - tied) * (1 - early))[:, None]
        go = unit(np.gradient(mid, axis=0))
        up = unit(out - (out * go).sum(1, keepdims=True) * go)
        cross.append((mid, np.cross(go, up), up))
    if tail:
        loose = loose * (1 - 0.8 * smooth(body + tail * 0.35, body + tail, s))  # 묶은 끝은 부풀었다가 붓끝처럼 모인다
    bunch = wide[2] / 2.5  # 묶은 자리와 풀어 둔 끝의 굵기는 땋은 너비를 따른다
    thick = (0.250 * w * (1 - tied) * (1 + 0.5 * early) + (0.36 + 0.60 * loose) * bunch * tied, 0.165 * w * (1 - tied) * (1 - 0.6 * early) + (0.33 + 0.45 * loose) * bunch * tied)
    return {"cross": cross, "thick": thick, "turn": turn, "tied": tied, "s": s, "body": body, "line": line, "frame": (ahead, side, out), "wide": w}


def braid(part, scalp, rng):
    """(가닥, 점마다 골에 묻힌 정도). 모든 올의 같은 번째 점은 땋은 머리의 같은 높이에 놓인다."""
    lines = weave(part, scalp)
    tail, count, bunch, rise = part["tail"], part["count"], part["wide"][2] / 2.5, part.get("rise", 0)
    cross, thick, tied, s, body = (lines[k] for k in ("cross", "thick", "tied", "s", "body"))
    fine = len(s)
    which = rng.integers(0, 3, count)
    far, angle = np.sqrt(rng.uniform(0.45, 1, count)), rng.uniform(0, 2 * np.pi, count)
    stray = rng.uniform(size=count) < 0.05
    far = np.where(stray, rng.uniform(1.0, 1.22, count), far)
    row = np.linspace(0, fine - 1, DOTS)
    last = 0.06 - 0.62 * rng.uniform(size=count) ** 1.6 if tail else np.zeros(count)  # 길이가 모두 같으면 자른 솔처럼 뭉툭하다
    places, deep = np.empty((count, DOTS, 3)), np.empty((count, DOTS))
    pick = lambda a: np.stack([np.interp(row, np.arange(fine), a[:, q]) for q in range(a.shape[1])], 1)  # noqa: E731
    mids, sides, ups = (np.stack([pick(c[q]) for c in cross]) for q in range(3))
    ta, tb = (np.interp(row, np.arange(fine), a) for a in thick)
    knot = np.interp(row, np.arange(fine), tied)
    wob = rng.normal(0, 1, (count, 2)) * 0.10
    phase = np.linspace(0, 1, DOTS)
    for k in range(3):
        n = which == k
        spin = angle[n, None] + 0.9 * phase + wob[n, :1] * np.sin(9 * phase + angle[n, None])
        r = far[n, None] * (1 + wob[n, 1:] * np.sin(14 * phase + 3 * angle[n, None]))
        p = mids[k] + sides[k] * (ta * r * np.cos(spin))[..., None] + ups[k] * (tb * r * np.sin(spin))[..., None]
        edge = np.abs(np.cos(spin)) ** 3 * (1 - knot)  # 갈래의 옆구리는 이웃한 갈래 쪽으로 말려 들어가 어둡다
        shade = np.maximum(1.1 * (1 - np.clip(r, 0, 1)), 0.55 * edge)
        for j in range(3):
            if j == k:
                continue
            d = p - mids[j]
            gap = np.sqrt(((d * sides[j]).sum(2) / ta) ** 2 + ((d * ups[j]).sum(2) / tb) ** 2)
            under = smooth(-0.1, 0.5, ((mids[j] - mids[k]) * ups[k]).sum(1) / tb)  # 위로 지나는 갈래만 그늘을 드리운다
            shade = np.maximum(shade, smooth(1.75, 1.0, gap) * (0.4 + 0.6 * under) * (1 - knot))
        if rise:  # 올마다 다른 자리에서 머리결 밖으로 나온다. 함께 나오면 붙인 끈의 끝처럼 잘려 보인다
            begin = rng.uniform(0.3, 3.0, n.sum()) * rise * body
            gone = np.interp(row, np.arange(fine), s)[None] - begin[:, None]
            p = p - ups[k] * (1.5 * smooth(0, -3.0, gone))[..., None]
            shade = np.maximum(shade, 0.3 * smooth(5, 0, gone))  # 갓 나온 자리는 둘레의 머리결만큼 어둡다
        places[n], deep[n] = p, np.clip(shade, 0, 1)
    if tail:  # 풀어 둔 끝은 올마다 길이가 다르다
        fall = np.maximum(0, s[-1] * phase - body)[None] * last[:, None]
        places += unit(lines["line"][-1] - lines["line"][-20]) * fall[..., None]
        free = np.interp(row, np.arange(fine), smooth(body, body + tail * 0.6, s))  # 풀린 올은 저마다 조금씩 굽는다
        places += rng.normal(0, 0.16 * bunch, (count, 1, 3)) * (free * np.sin(np.interp(row, np.arange(fine), s) * 1.4 + rng.uniform(0, 6.3, (count, 1))))[..., None]
    return places, deep


# 앞머리가 나기 시작하는 선. 얼굴을 앞에서 본 자리(가운데에서 옆으로, 눈에서 위로, cm)다. 이마는 가운데가 높고 관자놀이로 둥글게 내려온다
HAIRLINE = [[0, 7.4], [1, 7.2], [2, 6.75], [3, 6.05], [4, 5.1], [5, 3.8], [5.7, 2.5], [6.2, 1.2], [6.5, 0.1]]


TRESS = np.array([  # 얼굴 옆 가는 가닥 셋이 이마에서 턱까지 앞뒤로 흔들리는 폭(cm). 둘째는 귀 바로 앞으로 내려온다. 셋이 나란히 휘면 줄무늬로 보인다
    [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [-0.5, -1.5, -2.6, -3.0, -2.5, -2.2, -2.0], [0.1, 0.5, 0.2, -0.6, -0.9, -0.2, 0.2]])
HOOKED = (0.09, 0.72)  # 옆머리 다발이 얹히는 구간. 땋은 머리 길이의 비율이다
BASE = 0.65  # 다발로 모으지 않고 그 밑에 고르게 까는 올의 몫. 없으면 다발 사이가 구멍처럼 벌어진다
LOCK = ((4.5, 5.2, 7.4), (6.15, 2.4, 6.0), (7.25, -0.8, 5.4), (6.75, -5.0, 5.6), (7.2, -9.5, 5.2), (6.5, -14.0, 5.0), (6.7, -18.0, 4.8))  # 이마 끝에서 난 가는 가닥이 지나는 자리
TEMPLE = ((7.05, -0.4, 3.75), (7.25, -3.3, 2.65), (7.25, -6.2, 2.5), (7.45, -8.4, 2.7), (7.5, -10.6, 2.0), (7.7, -13.5, 1.5), (7.9, -18.0, 1.6))  # 관자놀이에서 난 다발이 귀 바로 앞을 지나 턱뼈의 각을 덮고 내려가는 자리
TEMPLES, GATHER = 340, (1.40, 0.95, 0.50, 0.38, 0.36, 0.45, 0.55)  # 그 다발의 올의 수(한쪽)와 자리마다 앞뒤로 퍼진 너비(cm)
FLY = 420  # 겉으로 삐져나온 잔머리의 수
NEXT = 0.12  # 땋은 머리 바로 곁에서 난 올이 뿌리보다 이만큼(땋은 머리 길이의 비율) 뒤에서 물린다. 바로 옆에서 물리면 1cm 길에서 꺾여 엉킨 실뭉치가 된다
LAYER = 0.07  # 넘긴 옆머리가 뿌리에서 1cm 갈 때마다 뜨는 높이(cm)
DRAPE = 1.3  # 이마에서 난 머리가 관자놀이로 처지는 정도(cm)
SEAM = 1.5  # 가르마에서 이만큼(cm) 안에서 난 올을 더 촘촘히 심는다
PUFF = 0.8  # 정수리의 머리가 두피에서 더 뜨는 높이(cm). 없으면 머리에 물을 발라 붙인 듯 납작하다


RIM, FAN = 0.38, 2.7  # CURTAIN에서 이마 선인 구간의 비율, 그 사이에 돋은 올이 관자놀이에서 차지하는 너비(cm)
VEIL = 2800  # 이마 선과 가르마에서 나와 관자놀이로 흘러내려 귀 위로 넘어가는 올의 수(한쪽). 없으면 머리 선이 성겨 이마가 넓어 보인다
CURTAIN = [[0.35, 7.35, 9.0], [1.3, 7.2, 8.8], [2.4, 6.75, 8.3], [3.5, 6.0, 7.6], [4.6, 5.0, 6.9], [5.6, 3.9, 6.0], [6.3, 2.8, 4.9], [6.8, 1.75, 3.6], [7.1, 0.85, 2.1], [7.4, 0.2, 0.5], [7.7, 0.0, -1.3], [7.6, 0.3, -3.3], [7.0, 0.8, -5.5], [5.8, 1.2, -7.9]]  # 그 올들의 아래쪽 가장자리. 관자놀이에서 둥글게 물러나 귀 끝을 덮고, 땋은 머리 밑에서 끝난다
GROUND = 0.65  # 그 가운데 뿌리째 들어 올리는 몫. 뿌리를 두피에 두고 올만 띄우면 가르마가 V자 홈으로 파인다


def puff(look):
    """정수리의 머리가 더 뜨는 높이(cm). 옆까지 띄우면 앞에서 본 머리가 넓적하다."""
    return PUFF * smooth(0.68, 0.94, look[..., 1])


def front_line(points):
    """왼쪽 머리 선이 살 위에 놓인 자리."""
    front = points[(points[:, 2] > 2) & (points[:, 0] > -0.5)]
    way = np.linspace(0, len(HAIRLINE) - 1, 60)
    x, y = (np.interp(way, np.arange(len(HAIRLINE)), np.array(HAIRLINE, float)[:, k]) for k in range(2))
    z = [front[np.hypot(front[:, 0] - a, front[:, 1] - b) < 0.5][:, 2].max() for a, b in zip(x, y)]
    return np.c_[x, y, z]


def bring_down(places, points):
    """머리 선을 HAIRLINE까지 내린다. 선에서 난 올이 가장 많이, 정수리로 갈수록 적게 두피를 따라 내려온다."""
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
    for x, y in HAIRLINE:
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


def veil(count, scalp, rng, size):
    """이마 선과 가르마에서 난 왼쪽 올. 관자놀이를 덮고 귀 위로 넘어간다. 이마 선을 따라가며 새로 돋은 올이 먼저 난 올을 위로 밀어 올리므로 서로 엇갈리지 않고 부챗살처럼 퍼진다. 모두 가르마에서 나와 이마 선과 나란히 가면 머리띠를 두른 듯하다."""
    line = np.linspace(0, 1, 96)
    edge = spline(np.array(CURTAIN, float), len(line))
    out = unit(np.cross(np.gradient(edge, axis=0), edge - CENTRE))
    out *= np.sign(out[:, 1:2])  # 얼굴에서 멀어지는 쪽
    brow = rng.uniform(size=count) < 0.6  # 이마 선에서 난 올. 나머지는 가르마에서 난다
    begin = np.where(brow, RIM * rng.beta(1, 1.25, count), 0)
    seam = np.where(brow, 0, 3.0 * rng.beta(1, 1.8, count))  # 가르마에서 앞머리 끝까지의 거리. 멀수록 성겨 뒤의 머리와 섞인다
    push = lambda t: FAN * np.minimum(t / RIM, 1) ** 0.8  # noqa: E731  이마 선을 t만큼 따라가는 동안 돋은 올의 너비
    lane = seam + FAN - push(begin)  # 관자놀이에서의 자리
    many = 34
    heart = np.sort(rng.uniform(-0.1, FAN + 2.4, many))
    lock = np.abs(lane[:, None] + rng.normal(0, 0.22, (count, 1)) - heart).argmin(1)
    aside = np.clip(lane - heart[lock], -0.7, 0.7)  # 다발의 가운데에서 벗어난 거리
    stray = np.where(rng.uniform(size=count) < 0.04, rng.uniform(-0.7, 0, count), 0)  # 몇 올은 가장자리 밖으로 흘러내린다
    ragged = np.where(brow, 0.30 * np.abs(rng.normal(size=count)) + 0.16 * np.sin(23 * begin / RIM + 1) - 0.12, 0)  # 뿌리가 모두 한 곡선에 놓이면 이마 선이 테두리처럼 매끈하다
    t = begin[:, None] + (1 - begin[:, None]) * line
    since = t - begin[:, None]
    wave = lambda n, pick, high: high * np.sin(2 * np.pi * (rng.uniform(0.6, 1.5, (n, 1))[pick] * t + rng.uniform(size=(n, 1))[pick]))  # noqa: E731
    away = (seam + ragged)[:, None] + push(t) - push(begin)[:, None] + (stray[:, None] - 0.5 * aside[:, None] + wave(count, np.arange(count), 0.08) + wave(many, lock, 0.28) * smooth(0.0, 0.8, lane)[:, None]) * smooth(0, 0.22, since)
    away *= 1 - 0.15 * smooth(0.5, 0.8, t)
    on = lambda path: np.stack([np.interp(t, line, path[:, k]) for k in range(3)], 2)  # noqa: E731
    curve = on(edge) + on(out) * away[..., None]
    root = np.c_[rng.uniform(0.0, 0.3, count), 7.5 + 0.55 * seam, 9.1 - 1.55 * seam]
    curve += (root - curve[:, 0])[:, None] * (smooth(0.12, 0, t) * ~brow[:, None])[..., None]
    layer, sunk = rng.uniform(size=(count, 1)), rng.uniform(0.08, 0.32, (count, 1))  # 솟아 나오는 자리가 올마다 달라야 뒤의 머리와 금이 가지 않는다
    lift = (0.08 + 0.13 * np.minimum(away, 3) + 0.14 * layer + (0.16 * rng.normal(size=many)[lock] - 0.5 * np.minimum(aside ** 2, 0.4))[:, None]) * smooth(0, 1, since / np.where(brow[:, None], 0.10, sunk)) + 0.35 * smooth(0.45, 0.7, t)
    curve = scalp.over_ear(scalp.lay(curve, np.maximum(lift, 0) + puff(unit(curve - CENTRE)) * (GROUND + (1 - GROUND) * smooth(0, 0.07, since))))
    return evenly(curve, size)


def thicken(places, wide, rng):
    """가르마 둘레를 메운다. 꺼낸 머리칼은 가르마를 덮는 올이 한 겹이 안 돼 두피가 넓은 띠로 드러난다. 뒤통수 속에 묻혀 보이지 않는 올을 가르마 곁에 옮겨 심는다."""
    root = places[:, 0]
    near = np.where((np.abs(root[:, 0]) < SEAM) & (root[:, 2] > -1) & (root[:, 1] > 5))[0]
    spare = rng.permutation(np.where((root[:, 2] < -3) & (root[:, 1] > 3))[0])[: 2 * len(near)]
    model = rng.choice(near, len(spare), p=(lambda w: w / w.sum())(1.15 - np.abs(root[near, 0]) / SEAM))
    places, wide = places.copy(), wide.copy()
    places[spare] = places[model] + (rng.normal(0, 0.12, (len(spare), 3)) * [1, 0, 1])[:, None]
    wide[spare] = wide[model]
    print(f"  가르마 둘레에 옮겨 심은 올 {len(spare)}개")
    return places, wide


def snagged(points):
    """귀에 걸려 25도 넘게 꺾인 가닥인가. 다발에서 떨어져 귀 위를 지나는 한 올은 꺾인 데가 철사처럼 보인다."""
    step = unit(np.diff(points, axis=1))
    turn = (step[:, :-1] * step[:, 1:]).sum(2) < np.cos(np.radians(25))
    x, y, z = np.moveaxis(points[:, 1:-1], 2, 0)
    return (turn & (np.abs(x) > 5.5) & (((y + 1.8) / 3.2) ** 2 + ((z + 0.8) / 2.2) ** 2 < 1)).any(1)


def flip(p):
    return p * [-1, 1, 1]


def faces(side):
    """가닥마다 왼쪽(1)과 오른쪽(-1)을 뒤집는 곱."""
    return np.stack([side, np.ones(len(side)), np.ones(len(side))], 1)[:, None]


def loosen(places, side, rng, share=0.8):
    """정수리의 뭉친 올을 푼다. 둘레의 올이 함께 가는 길을 따르게 하되, 땋은 머리 아래의 물결은 그대로 둔다. 뭉친 채로 두면 틈으로 어두운 속이 보여 옆머리와 결이 갈린다."""
    face = np.c_[side, np.ones((len(side), 2))]
    root, way = places[:, 0] * face, (places - places[:, :1]) * face[:, None]
    guide = rng.permutation(len(root))[:700]
    around, _ = nearest(root, root[guide], min(260, len(root)))
    flow = way[around].mean(1)
    ids, gap = nearest(root[guide], root, 6)
    w = 1 / (gap + 0.2) ** 2
    even = (flow[ids] * (w / w.sum(1, keepdims=True))[..., None, None]).sum(1)
    return places + ((even - way) * face[:, None]) * (share * smooth(-5, 2, places[..., 1]))[..., None]


def hooks(plait):
    """옆머리 다발이 얹히는 곳: (길이의 비율, 몇 번째 갈래, 바깥에 나와 얹히기 시작하는 점, 반대쪽 밑으로 들어가는 점, 관자놀이 쪽인가)"""
    found = []
    for k in range(3):
        angle = plait["turn"] + 2 * np.pi * k / 3
        for half in range(int(angle[-1] / np.pi)):
            edge = np.pi * (half + 0.5)
            begin, end = np.searchsorted(angle, [edge + 0.35, edge + np.pi - 0.25])
            if 0 < begin and end < len(angle):
                found.append((begin / len(angle), k, begin, end, half % 2 == 0))
    return [h for h in sorted(found) if HOOKED[0] < h[0] < HOOKED[1]]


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


def press(points, plait, scalp):
    """땋은 머리를 가로지르는 머리칼을 그 밑으로 누른다. 풀어 둔 머리가 위로 지나가면 위쪽 갈래가 덮여, 엇갈린 땋은 머리가 아니라 손가락 같은 다발만 보인다."""
    p = points * np.where(points[..., :1] < 0, [-1.0, 1, 1], [1.0, 1, 1])
    near = np.where((p[..., 1] > -6) & (p[..., 2] < 7))
    at = p[near]
    row = nearest(plait["line"][::4], at, 1)[0][:, 0] * 4
    along, across, height = (((at - plait["line"][row]) * way[row]).sum(1) for way in plait["frame"])
    half = 0.45 * plait["wide"][row]
    drop = np.maximum(0, height + 0.35 * half) * smooth(1.2, 0, np.abs(across) - half) * smooth(1.5, 0.3, np.abs(along)) * smooth(HOOKED[0], SIDE["rise"] + 0.05, row / len(plait["line"]))
    p[near] = scalp.clear(at - plait["frame"][2][row] * drop[:, None], 0.15)
    return np.where(points[..., :1] < 0, flip(p), p)


def shed(curve, lock, rng, count):
    """어깨 앞으로 흘린 머리를 SHED의 갈래로 나눈다. 갈래마다 다른 높이에서 끝나고 따로 물결치며 끝으로 갈수록 가늘어진다. 한 묶음으로 두면 굵은 밧줄이 뭉툭하게 잘린 듯하다."""
    reach = np.clip(SHED[lock, 2] * (1 - np.abs(rng.normal(0, 0.07, len(curve)))), 0.3, 1)
    at = np.linspace(0, curve.shape[1] - 1.001, count) * reach[:, None]
    i, f, row = at.astype(int), (at % 1)[..., None], np.arange(len(curve))[:, None]
    curve, along = curve[row, i] * (1 - f) + curve[row, i + 1] * f, np.linspace(0, 1, count)
    middle = np.stack([curve[lock == k].mean(0) if (lock == k).any() else np.zeros((count, 3)) for k in range(len(SHED))])[lock]
    curve[..., 0::2] += ((middle - curve) * (0.62 * smooth(0.45, 1, along))[None, :, None])[..., 0::2]
    turn = 2 * np.pi * (np.linalg.norm(np.diff(middle, axis=1, prepend=middle[:, :1]), axis=2).cumsum(1) / 10.5 + SHED[lock, 3][:, None] + rng.normal(0, 0.035, (len(curve), 1)))  # 한 갈래는 함께 물결친다
    swing = smooth(0.18, 0.5, along) * (0.85 + rng.normal(0, 0.08, (len(curve), 1)))
    return curve + np.stack([np.sin(turn) * swing, np.zeros_like(turn), 0.6 * np.cos(turn) * swing], -1)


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


def temple(count, scalp, rng, size):
    """귀 앞으로 내려오는 왼쪽 올. 관자놀이를 덮은 머리(CURTAIN) 밑에서 넓게 나와 귀 앞에서 한 다발로 모이고 턱뼈의 각을 덮으며 내려간다. 이것이 없으면 볼에서 귀와 턱까지 맨살이 드러나 옆얼굴이 넓고 각져 보인다."""
    way = rng.beta(1.3, 1.3, count)
    at = 5.0 + 4.6 * way  # CURTAIN의 몇 번째 매듭에서 나오는가
    edge = spline(np.array(CURTAIN, float), 200)
    root = edge[np.round(at / (len(CURTAIN) - 1) * 199).astype(int)] + np.c_[np.zeros(count), 0.35 + np.abs(rng.normal(0, 0.45, count)), np.zeros(count)]  # 덮은 머리 밑에 뿌리를 숨긴다
    root = (root - CENTRE) * (scalp(unit(root - CENTRE)) / np.linalg.norm(root - CENTRE, axis=1))[:, None] + CENTRE
    fine = rng.uniform(size=count) < 0.16  # 몇 올은 다발에서 벗어나 볼과 목에 흩어진다
    lean = 1 - 2 * way + rng.normal(0, 0.35, count)  # 앞에서 난 올은 다발의 앞쪽에, 귀 가까이에서 난 올은 뒤쪽에 놓인다
    sway = np.cumsum(rng.normal(0, 0.075, (2, count, len(TEMPLE))), 2) * np.where(fine, 2.4, 1.0)[:, None]
    sway[1] += lean[:, None] * GATHER * np.where(fine, 1.5, 1.0)[:, None]
    end = np.where(fine, rng.uniform(-11, -5, count), -16 + 9 * rng.beta(1.1, 1.8, count))  # 끝이 고르면 솔처럼 잘려 보인다
    return trail(root, TEMPLE, sway, end, scalp, size)


def dress(places, wide, points, triangles, seed=11):
    """(풀어 둔 가닥, 폭, 이마 선에서 난 잔머리인 정도), (땋은 가닥, 폭, 점마다 묻힌 정도, WOVEN의 몇 번째인가)"""
    rng, scalp = np.random.default_rng(seed), Scalp(points, triangles)
    places, wide = thicken(bring_down(places, points), wide, rng)
    root = places[:, 0]
    part = 0.10 * np.sin(2.1 * root[:, 2] + 0.5) * smooth(-2, 1, root[:, 2]) + rng.normal(0, 0.22, len(root)) * (0.6 + 0.4 * smooth(8.6, 7.2, root[:, 2]))
    side = np.where(root[:, 0] >= part, 1.0, -1.0)  # 가르마 곁의 올은 더러 반대쪽으로 넘어간다. 칼같이 가르면 맨살이 드러나고 정수리가 두 쪽으로 패인다
    r = root * np.c_[side, np.ones(len(root)), np.ones(len(root))]  # 왼쪽으로 옮겨 놓고 센다
    plait = weave(SIDE, scalp)
    guide = plait["line"]
    turn = np.degrees(np.arctan2(r[:, 0], r[:, 2]))
    line = np.interp(-r[:, 2], -guide[:, 2], guide[:, 1])  # 그 자리에서 땋은 머리가 지나는 높이
    rim = front_line(points)
    rimmed = np.sqrt(((r[:, None] - rim[None]) ** 2).sum(2)).min(1)
    edge = smooth(1.3, 0.1, rimmed)  # 머리 선에서 난 올은 잔머리라 가늘고 살에 붙어 눕는다
    wide = wide * (1 - 0.45 * edge)
    jag = rng.normal(0, 0.35, len(root))
    past = r[:, 2] + 0.8 + 0.32 * r[:, 0]
    crown = (past < 2.2 * jag) & ~((r[:, 0] > 4.0 + jag) & (r[:, 2] > -5.5 + jag) & (r[:, 1] > line))  # 옆에서 난 올까지 곧게 떨어뜨리면 땋은 머리 앞을 가로지른다
    swept = ~crown & ((r[:, 1] > line - 0.6 + jag) | (r[:, 2] > -0.5 + jag) & (r[:, 1] > np.interp(r[:, 2], [0, 3.4], [2.6, 1.4]) + 2 * jag))  # 관자놀이 아래에서 난 올까지 끌어 올리면 귀 위가 드러난다
    under = ~swept & (turn < 128 + 8 * jag) & (r[:, 1] < line + 1.0)
    out = places.copy()

    # 옆머리는 다발로 모여 땋은 머리의 바깥 갈래에 얹힌다. 관자놀이 쪽은 아래에서, 정수리 쪽은 위에서 들어가고, 앞에서 난 올일수록 먼저 들어간다
    q, n = r[swept], swept.sum()
    high = smooth(5.5, 11, q[:, 1])
    back = smooth(5.2, 0.4, past[swept]) * high  # 가마에 가까운 올은 뒷머리와 나란히 떨어진다. 비스듬히 끌면 뒤통수에서 두 결이 맞닿아 금이 간다
    share = np.linspace(0, 1, len(guide))
    turned = np.arange(np.argmax(guide[:, 0]), len(guide))[::-1]  # 땋은 머리가 귀 뒤에서 뒤통수로 돌아드는 구간
    fall = np.interp(1.2 * q[:, 0], guide[turned, 0], share[turned])  # 난 자리에서 곧게 떨어질 때 땋은 머리와 만나는 곳
    below = q[:, 1] < np.interp(-q[:, 2], np.r_[-8.7, -guide[:, 2]], np.r_[7.6, guide[:, 1]]) + rng.normal(0, 0.45, n) * smooth(1, 5, q[:, 2])  # 이마 쪽에서는 위아래 다발의 경계가 섞여야 갈라진 틈으로 두피가 보이지 않는다
    beside = np.interp(-q[:, 2], -guide[:, 2], share)  # 난 자리의 바로 옆
    goal = np.where(below, np.maximum(0.06 + 0.46 * np.clip((8.2 - q[:, 1]) / 6.6, 0, 1), beside + NEXT), 0.10 + 0.045 * (7 - q[:, 2]))
    goal += np.where(below, 0, (fall - goal) * back) + rng.normal(0, 0.012, n)
    spots = hooks(plait)
    away = np.abs(goal[:, None] - np.array([h[0] for h in spots])) + 9.0 * (below[:, None] != np.array([h[4] for h in spots]))
    hook = away.argmin(1)
    inside = np.clip((goal - np.array([h[0] for h in spots])[hook]) / 0.12, -0.5, 0.5)  # 다발 가운데에서 벗어난 만큼

    # 갈래에 얹힌 뒤에는 그 갈래를 따라 가운데를 넘어 반대쪽 밑으로 들어간다
    around, off = rng.uniform(0, 2 * np.pi, n), np.sqrt(rng.uniform(0.08, 1, n))
    ride = np.empty((n, 16, 3))
    for i, (_, k, begin, end, _) in enumerate(spots):
        on, row = hook == i, np.linspace(begin, end, ride.shape[1]).astype(int)
        mid, across, up = (v[row] for v in plait["cross"][k])
        wide_, deep_ = (v[row] * np.linspace(1.0, 0.8, len(row)) for v in plait["thick"])
        ride[on] = mid + across * (wide_ * (off * np.cos(around))[on, None])[..., None] + up * (deep_ * (off * np.sin(around))[on, None])[..., None]
    flat = rng.uniform(size=n) < BASE
    row = np.clip((goal[flat] + rng.normal(0, 0.03, flat.sum()))[:, None] * len(guide) + np.linspace(0, 30, ride.shape[1]), 0, 0.94 * len(guide)).astype(int)  # 묶인 자리보다 위에서 끝나야 달릴 때 풀려 날리지 않는다
    ride[flat] = scalp.lay(guide[row], rng.uniform(0.30, 0.85, flat.sum())[:, None])  # 땋은 머리 밑에서 끝난다
    end, along = ride[:, 0], unit(ride[:, 1] - ride[:, 0])
    a, c = unit(q - CENTRE), unit(end - CENTRE)
    low = smooth(4.2, 1.2, q[:, 1])  # 관자놀이 아래에서 난 올은 처졌다가 귀 끝을 덮고 올라간다. 곧장 올라가면 귀 위가 칼로 자른 듯 드러난다
    drape = smooth(3.0, 7.0, q[:, 2]) * smooth(0.5, 3.5, q[:, 1])  # 이마에서 난 올은 관자놀이를 덮고 처졌다가 넘어간다. 곧장 당기면 이마가 넓고 얼굴이 모나 보인다
    hem_ = edge[swept] * smooth(7.0, 5.0, q[:, 1]) * smooth(1.5, 4.0, q[:, 2])  # 관자놀이 선에서 난 올은 더 처져 귀 끝을 덮는다
    reach = np.linalg.norm(end - q, axis=1)
    straight = CENTRE + unit(a + c) * np.linalg.norm(end - CENTRE, axis=1)[:, None]
    sag = np.c_[0.6 * np.ones(n), -0.9 - 1.6 * low - DRAPE * drape - 2.2 * hem_, -0.4 * np.ones(n)] * (np.where(below, 1.0, 0.25) * smooth(1.0, 5.0, reach))[:, None]  # 짧은 올을 긴 올만큼 처지게 하면 고리처럼 말린다
    bend = unit(straight + sag - CENTRE)
    lock = hook * 2 + (side[swept] > 0)
    many = np.maximum(np.bincount(lock), 1)
    core = np.stack([np.bincount(lock, bend[:, k]) / many[: lock.max() + 1] for k in range(3)], 1)[lock]
    bend = unit(bend + (core - bend) * (0.45 * (1 - hem_) * (1 - back) * ~flat)[:, None])  # 가는 길에서도 다발의 가운데로 모인다. 고르게 퍼져 있으면 빗으로 빗어 붙인 듯하다
    join = unit(end - along * np.minimum(0.30 * reach, 2.2)[:, None] - CENTRE)  # 갈래가 가는 쪽으로 미리 돌아서 들어간다
    t = np.linspace(0, 1, 40)[:, None]
    look = unit(a[:, None] * (1 - t) ** 3 + bend[:, None] * 3 * t * (1 - t) ** 2 + join[:, None] * 3 * t ** 2 * (1 - t) + c[:, None] * t ** 3)
    long_ = np.arccos(np.clip((a * c).sum(1), -1, 1))
    ridge = 0.30 - 4.0 * inside ** 2 * smooth(0.2, 0.9, long_) * (1 - back)
    held = 0.15 + ridge * (1 - 0.6 * drape) - 0.45 * drape + 0.12 * back + rng.uniform(-0.05, 0.05, n)
    foot = 0.15 + 0.42 * smooth(6.5, 8.5, q[:, 1:2])  # 가르마에서부터 조금 떠 있어야 정수리가 두 쪽으로 갈라져 보이지 않는다
    lift = held[:, None] * smooth(0, 1, t[:, 0] / (0.42 - 0.24 * low[:, None])) + LAYER * reach[:, None] * t[:, 0]  # 멀리서 온 올일수록 위에 얹힌다. 뜨는 높이가 뒤섞이면 뒤에서 난 짧은 올이 긴 올을 뚫고 나와 결이 토막 난다
    lift = foot * smooth(0, 0.075, t[:, 0]) + lift * np.where(flat, 0.85, 1.0)[:, None]
    lift += puff(look) * (GROUND + (1 - GROUND) * smooth(0, 0.07, t[:, 0]))
    near = 0.65 + PUFF + 0.17 * np.abs(look[..., 0]) * (scalp(look) + 1) + 0.6 * (ridge + rng.uniform(-0.05, 0.05, n))[:, None]  # 가르마 곁부터 고르게 떠야 한다. 옆이 더 높으면 정수리가 두 덩어리로 갈라져 보인다
    lift += (np.minimum(lift, near) - lift) * smooth(0.40, 0.95, look[..., 1])
    lift += (np.linalg.norm(end - CENTRE, axis=1)[:, None] - scalp(look) - lift) * smooth(0.55, 1, t[:, 0])
    curve = scalp.over_ear(CENTRE + look * (scalp(look) + lift)[..., None])
    curve[:, 0] = q + a * GROUND * puff(a)[:, None]
    out[swept] = evenly(np.concatenate([curve, ride[:, 1:]], 1), places.shape[1]) * np.c_[side[swept], np.ones(n), np.ones(n)][:, None]

    # 그 아래에서 난 머리는 귀 위를 지나 뒤로 넘어가 등으로 흘러내린다
    q, n = r[under], under.sum()
    ahead = smooth(-3.0, 1.5, q[:, 2])
    fan, layer = rng.uniform(size=n), rng.uniform(size=n)
    one = np.ones(n)
    ear = np.c_[7.35 + 0.35 * layer, 1.2 + 0.25 * np.clip(q[:, 1] - 0.4, 0, 5) + 0.3 * layer, -2.4 * one]
    first = q * (1 - ahead[:, None]) * 1.0 + ear * ahead[:, None]
    first = first + (np.c_[q[:, 0] * 1.05, q[:, 1] - 0.8, q[:, 2] - 0.8] - q) * (1 - ahead[:, None])
    behind = np.c_[7.7 + 0.5 * layer - 0.9 * fan, -0.4 + 0.3 * np.clip(q[:, 1] - 1.5, 0, 4) + 0.6 * layer, -2.4 - 4.1 * fan]
    down = [np.c_[7.3 + 0.6 * layer, -6 * one, -3.0 - 3.4 * fan - 0.8 * layer], np.c_[6.6 + 2.6 * fan, -13 * one, -5.6 - 2.4 * fan - 1.2 * layer], np.c_[4.4 + 5.6 * fan, -22 * one, -11.5 - layer], np.c_[4.2 + 5.4 * fan, -29 - 5 * rng.uniform(size=n), -12.5 - layer]]
    curve = spline(np.stack([q, first, behind, *down], 1), 64)
    curve = scalp.over_ear(scalp.clear(curve, np.minimum(1, np.linspace(0, 1, 64) / 0.12)[None] * (0.25 + 0.75 * layer)[:, None]))
    curve[:, 0] = q
    out[under] = evenly(curve, places.shape[1]) * np.c_[side[under], one, one][:, None]

    # 앞으로 흘린 머리: 왼 어깨의 물결, 오른쪽 땋은 머리 뒤의 조금, 얼굴 옆의 가는 가닥
    nape = np.where(~swept & ~under & (turn > 105) & (turn < 150) & (r[:, 1] < 3))[0]
    left, right = rng.permutation(nape[side[nape] > 0])[:4600], rng.permutation(nape[side[nape] < 0])[:1100]
    for pick, base in ((left, 8.2), (right, 6.6)):
        q, n = r[pick], len(pick)
        lock, layer, one = rng.choice(len(SHED), n, p=SHED[:, 0]), rng.uniform(size=n), np.ones(n)
        fan = np.clip(SHED[lock, 1] + rng.normal(0, 0.16, n), 0, 1)
        knots = np.stack([q, np.c_[6.8 + 0.6 * layer, -3.2 * one, -2.6 - 4.4 * fan], np.c_[base - 1.6 + 1.6 * layer, -8 * one, -1.0 - 5.0 * fan ** 1.2], np.c_[base + 1.5 * (fan - 0.4), -13 * one, 2.2 + layer - 1.6 * fan], np.c_[base + 2.4 * (fan - 0.4), -18.5 * one, 7.6 + layer], np.c_[base + 2.4 * (fan - 0.4) - 0.4, -23 - 4 * rng.uniform(size=n), 10 + layer]], 1)
        curve = scalp.clear(spline(knots, 64), np.minimum(1, np.linspace(0, 1, 64) / 0.12)[None] * 0.4)
        curve[:, 0] = q
        out[pick] = shed(evenly(curve, 64), lock, rng, places.shape[1]) * [side[pick][0], 1, 1]
    # 이마 끝에서 난 가는 가닥 셋이 관자놀이를 지나 턱까지 물결치며 흘러내린다. 다발이 굵으면 볼을 덮어 얼굴이 좁고 길어 보인다
    hem = np.where((r[:, 2] > 5.6) & (r[:, 0] > 0.4) & (r[:, 0] < 3.2) & (r[:, 1] < np.interp(r[:, 0], *np.array(HAIRLINE, float).T) + 1.1))[0]
    for s in (1.0, -1.0):
        pick = rng.permutation(hem[side[hem] == s])[:150]
        n = len(pick)
        q, lock = r[pick], rng.choice(3, n, p=[0.50, 0.30, 0.20])
        stray = np.where(rng.uniform(size=n) < 0.2, 2.6, 1.0)  # 몇 올은 가닥에서 벗어난다. 고르게 퍼져 있으면 얇은 띠로 보인다
        sway = np.cumsum(rng.normal(0, 0.075, (2, n, 7)), 2) * stray[:, None]  # 올마다 조금씩 다른 길로 간다. 끝까지 나란히 가면 국수처럼 매끈하다
        x, z = np.array([0.0, 0.34, -0.30])[lock][:, None] + sway[0], TRESS[lock] + sway[1]
        end = np.array([-13.0, -10.0, -8.0])[lock] + (2.5 if s < 0 else 0) + rng.normal(0, 1.0, n)
        out[pick] = trail(q, LOCK, np.stack([x, z]), end, scalp, places.shape[1]) * [s, 1, 1]
        wide[pick] *= 0.8

    # 정수리에서 뒤로 넘어가는 머리는 옆머리만큼 뜬다. 두피에 붙어 있으면 옆머리의 끝이 얇은 판처럼 드러난다
    pick = np.where(crown & ~np.isin(np.arange(len(r)), np.r_[left, right]))[0]
    out[pick] = loosen(out[pick], side[pick], rng)
    way = np.c_[np.zeros(len(pick)), np.cumsum(np.linalg.norm(np.diff(out[pick], axis=1), axis=2), 1)]
    out[pick] += unit(out[pick] - CENTRE) * (((1.15 + (1 - GROUND) * puff(unit(out[pick] - CENTRE))) * smooth(0, 4.0, way) + GROUND * puff(unit(out[pick] - CENTRE))) * smooth(-7, 3, out[pick][..., 1]))[..., None]

    # 뒤통수에서 곧게 떨어지는 머리는 등 가운데까지 늘인다
    pick = np.where(~swept & ~under & ~np.isin(np.arange(len(r)), np.r_[left, right]) & (out[:, -1, 1] < guide[-1, 1] + 0.3))[0]  # 묶인 자리 바로 밑에서 끝나는 올이 있으면 달릴 때 그 끝만 날린다
    old, n = out[pick], len(pick)
    fan, layer = old[:, -1, 0] / 9.0, rng.uniform(size=n)
    more = np.stack([old[:, -1], np.c_[8.6 * fan, -20.5 * np.ones(n), -10.8 - 1.6 * layer], np.c_[8.8 * fan, -30 + rng.normal(0, 1.8, n), -11.8 - 1.6 * layer]], 1)
    more[:, 1, 1] = np.minimum(more[:, 1, 1], old[:, -1, 1] - 2)
    out[pick] = evenly(spline(np.concatenate([old[:, :-3:3], more], 1), 80), places.shape[1])

    out[swept] = lanes(out[swept] * faces(side[swept]), rng, (0.45, 0.68)) * faces(side[swept])
    pick = np.where(crown & ~np.isin(np.arange(len(r)), np.r_[left, right]))[0]
    out[pick] = lanes(out[pick] * faces(side[pick]), rng, (0.75, 1.0)) * faces(side[pick])

    # 가마에서 난 올은 곧추선다. 정수리에서는 뿌리에서 간 거리의 0.4배보다 높이 뜨지 않게 눕힌다
    away = out[~swept] - CENTRE
    far, look = np.linalg.norm(away, axis=2), unit(away)
    way = np.c_[np.zeros(len(away)), np.cumsum(np.linalg.norm(np.diff(away, axis=1), axis=2), 1)]
    ahead = smooth(-9.5, -6.0, out[~swept][..., 2]) * smooth(10.0, 7.0, out[~swept][..., 1])  # 땋은 머리에 물리는 옆머리 밑을 지나는 자리. 그보다 뜨면 땋은 머리 위로 끝이 삐져나온다
    over = np.maximum(0, far - scalp(look) - np.minimum(1.0 + PUFF - (0.6 + PUFF) * ahead, 0.3 + GROUND * puff(look) + 0.4 * way))
    out[~swept] -= look * (over * np.maximum(smooth(4, 7, out[~swept][..., 1]), ahead * smooth(-1, 2, out[~swept][..., 1])))[..., None]
    out[~swept] = press(out[~swept], plait, scalp)

    # 이마 선을 덮는 머리. 뒤통수 속에 묻혀 보이지 않는 올을 옮겨 심는다
    spare = rng.permutation(np.where(crown & (r[:, 2] < -3) & ~np.isin(np.arange(len(r)), np.r_[left, right]))[0])
    veiled = np.zeros(len(r), bool)
    for s, pick in ((1.0, spare[:VEIL]), (-1.0, spare[VEIL:2 * VEIL])):
        out[pick], side[pick], edge[pick], veiled[pick] = scalp.over_ear(press(veil(len(pick), scalp, rng, places.shape[1]), plait, scalp)) * [s, 1, 1], s, 0, True
    # 귀 앞으로 흘러내리는 다발도 거기서 옮겨 심는다
    for s, pick in ((1.0, spare[2 * VEIL:][:TEMPLES]), (-1.0, spare[2 * VEIL + TEMPLES:][:TEMPLES])):
        out[pick], side[pick], edge[pick], veiled[pick] = temple(len(pick), scalp, rng, places.shape[1]) * [s, 1, 1], s, 0.6, True
        wide[pick] *= 0.8

    # 땋은 머리
    made = []
    for part, mirrored in WOVEN:
        p, deep = braid(part, scalp, rng)
        made.append((flip(p) if mirrored else p, deep))
    braids = np.concatenate([p for p, _ in made])
    mix = rng.permutation(len(braids))  # 앞에서부터 잘라도 고르게 줄게 한다
    group = np.repeat(np.arange(len(made)), [len(p) for p, _ in made])
    kept = rng.uniform(size=len(r)) < np.maximum(smooth(0.6, 2.4, r[:, 1] + 1.1 * smooth(4.0, 2.5, r[:, 2]) * smooth(0.2, 2.0, r[:, 2])), smooth(0.2, -1.8, r[:, 2]))  # 귀 앞은 아래로 갈수록 성기다. 끝까지 빽빽하면 자른 솔 같다
    kept &= rng.uniform(size=len(r)) > 0.85 * smooth(0.75, 0.05, rimmed + 0.22 * np.sin(5.1 * r[:, 0] + 2.0 * side) + 0.12 * np.sin(11.7 * r[:, 0]))  # 머리 선의 올은 성기고 들쭉날쭉하다. 한 줄로 빽빽하게 나면 가발을 쓴 듯하다
    kept = kept & ~snagged(out) | veiled
    burn = smooth(2.6, 1.2, r[:, 1]) * smooth(-1.0, 0.2, r[:, 2])  # 귀 앞의 올은 뿌리가 가늘어야 한다. 굵게 시작하면 맨살 위에 잘린 토막이 놓인 듯하다
    burn[veiled] = 0
    edge, wide = np.maximum(edge, burn), wide * (1 - 0.3 * burn)
    high = np.where(kept & (r[:, 1] > 3) & (edge < 0.2))[0]
    loose = fly(out[high], rng, FLY * 5 // 4)
    loose = loose[~snagged(loose)][:FLY]
    out, wide, edge = np.r_[out[kept], loose], np.r_[wide[kept], rng.choice(wide[kept], len(loose))], np.r_[edge[kept], np.zeros(len(loose))]
    return (out, wide, edge), (braids[mix], rng.choice(wide, len(braids))[mix], np.concatenate([d for _, d in made])[mix], group[mix])
