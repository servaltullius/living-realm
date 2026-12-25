"""긴 생머리를 뒤로 빗어 올려 뒤통수 위쪽에서 둥글게 튼다. 귀와 목이 드러나고, 몇 올만 얼굴 옆으로 흘러내린다.

자리는 cm, 두 눈의 가운데가 (0, 0, 7), 앞이 +z, 왼쪽이 +x다. 가닥은 (가닥, 점, 3)이다. 빗은 머리의 겉(SURFACE)과 튼 자리는 그림에서 잰 것이다."""
import numpy as np

from scalp import CENTRE, Scalp, bring_down, evenly, faces, fly, front_line, lanes, snagged, thicken, trail, unit
from sculpt import smooth

# 앞머리가 나기 시작하는 선. 얼굴을 앞에서 본 자리(가운데에서 옆으로, 눈에서 위로)다
HAIRLINE = [[0, 7.0], [0.8, 7.05], [1.6, 6.9], [2.5, 6.55], [3.3, 6.0], [4.0, 5.3], [4.6, 4.5], [5.1, 3.5], [5.5, 2.5], [5.95, 1.5], [6.45, 0.1]]
# 빗어 넘긴 머리의 겉이 놓인 자리. 앞의 것은 옆모습의 위와 뒤, 뒤의 것은 앞모습의 왼쪽과 오른쪽을 평균 낸 것이다
SURFACE = np.array([[0, 8.8, 8.1], [0, 9.9, 7.4], [0, 10.7, 6.6], [0, 11.7, 5.3], [0, 12.35, 3.8], [0, 12.65, 2.3], [0, 12.7, 0.4], [0, 12.55, -1.4], [0, 12.2, -2.9], [0, 11.6, -4.4], [0, 10.7, -6.5], [0, 9.6, -7.6],
                    [0, 4.4, -10.6], [0, 3.0, -11.2], [0, 1.4, -11.5], [0, -0.4, -11.3], [0, -1.9, -10.9], [0, -3.6, -10.0], [0, -5.0, -8.9], [0, -6.2, -7.9],
                    [4.4, 11.9, -1.5], [5.5, 10.8, -1.5], [6.7, 9.35, -1.5], [7.55, 8.25, -1.5], [8.15, 6.7, -1.5], [8.5, 4.95, -1.5], [8.65, 3.1, -1.5], [8.7, 1.8, -1.5]])
KNOT, AXIS = np.array([0, 8.2, -8.8]), np.array([0, 0.627, -0.779])  # 머리를 모아 묶은 자리와 튼 머리가 솟은 쪽
COIL = {"lift": 2.0, "shift": 0.05, "turns": 1.75, "ring": (3.55, 1.2), "climb": (-0.7, 2.3), "thick": (2.15, 1.9), "twist": 11.0, "locks": 5, "count": 11000}  # 튼 머리: 묶은 자리에서 솟은 높이와 위로 옮긴 거리, 감은 바퀴 수, 감은 줄의 반지름(처음, 끝), 오르는 높이(처음, 끝), 줄의 굵기(처음, 끝), 줄이 꼬인 각(줄 하나에 라디안), 줄을 이룬 갈래와 올의 수
NAPE = 2.7  # 목덜미의 머리 선을 내리는 거리
TAPER = [[0, -9.0], [2.6, -8.2], [3.6, -7.3], [4.6, -6.3], [5.6, -5.1], [6.4, -4.0], [7.2, -2.8]]  # 목덜미의 머리 선(가운데에서 옆으로, 높이). 귀 뒤에서 가운데로 좁아진다
EAR = (np.array([-1.6, -0.6]), np.array([1.5, 2.25]))  # 머리칼이 비켜 가는 귀의 가운데와 크기(y, z)
TIED = -2.0  # 이 높이 위의 머리칼은 묶여 있어 흔들리지 않는다
WISPS = (  # 얼굴 옆으로 흘러내린 가는 가닥: 뿌리의 높이(앞에서 본 자리), 지나는 자리, 끝의 높이, 올의 수
    (6.2, ((4.3, 5.1, 7.2), (5.2, 3.5, 6.8), (5.9, 1.9, 6.2), (6.6, 0.6, 5.2), (7.2, -0.6, 4.3)), -0.9, 34),
    (3.6, ((6.5, 1.8, 5.2), (7.2, -0.4, 4.2), (7.5, -2.3, 3.4), (7.4, -4.0, 2.8)), -3.6, 16),
    (1.2, ((7.45, -0.6, 2.9), (7.95, -2.7, 2.2), (8.35, -4.6, 1.8), (8.2, -6.6, 1.7), (7.6, -8.4, 1.8), (7.0, -10.0, 2.0)), -8.6, 22))


def thickness(scalp):
    """본 쪽마다 머리칼이 두피에서 겉까지 쌓인 두께를 주는 함수."""
    out = SURFACE - CENTRE
    look, deep = unit(out), np.linalg.norm(out, axis=1) - scalp(unit(out))
    look, deep = np.concatenate([look, look * [-1, 1, 1]]), np.concatenate([deep, deep])
    print(f"  쌓인 두께(cm) 위와 뒤 {deep[:20].round(1).tolist()}, 옆 {deep[20:28].round(1).tolist()}")

    def at(way):
        near = np.exp((way.reshape(-1, 3) @ look.T - 1) / np.radians(14) ** 2)
        return np.clip((near @ deep) / np.maximum(near.sum(1), 1e-9), 0.35, None).reshape(way.shape[:-1])
    return at


def around_ear(curve):
    """귀를 가로지르는 자리를 귀의 둘레로 밀어낸다. 앞에서 난 올은 위로, 뒤에서 난 올은 뒤로 돌아간다."""
    off = (curve[..., 1:] - EAR[0]) / EAR[1]
    far = np.linalg.norm(off, axis=-1)
    pushed = EAR[0] + off / np.maximum(far, 1e-6)[..., None] * EAR[1]
    inside = smooth(1.0, 0.86, far) * smooth(4.5, 6.0, np.abs(curve[..., 0]))
    curve = curve.copy()
    curve[..., 1:] += (pushed - curve[..., 1:]) * inside[..., None]
    return curve


def sweep(q, scalp, deep, rng, size):
    """왼쪽 머리(뿌리 q)를 빗어 넘겨 묶은 자리로 모은다. 뿌리에서 멀리 온 올일수록 겉에 놓인다."""
    n, t = len(q), np.linspace(0, 1, 56)
    a, knot = unit(q - CENTRE), unit(KNOT - CENTRE)
    come = a - (a @ knot)[:, None] * knot  # 묶은 자리로 들어오는 쪽
    come = unit(come + rng.normal(0, 0.05, (n, 3)))
    end = KNOT + come * rng.uniform(0.5, 1.7, n)[:, None]
    c = unit(end - CENTRE)
    wide = np.arccos(np.clip((a * c).sum(1), -1, 1))[:, None]
    look = (a[:, None] * np.sin(wide * (1 - t))[..., None] + c[:, None] * np.sin(wide * t)[..., None]) / np.sin(np.maximum(wide, 1e-3))[..., None]
    side = smooth(1.5, 5.5, q[:, 0]) * smooth(-2.0, 2.0, q[:, 2])  # 옆에서 난 올은 처졌다가 올라간다. 곧장 당기면 잡아맨 듯하다
    sag = side * (0.26 + 0.30 * smooth(8.0, 3.5, q[:, 1]) + 0.20 * smooth(4.5, 2.5, q[:, 1])) * smooth(0.3, 1.2, wide[:, 0])  # 관자놀이의 올은 귀 끝을 덮고 지나간다
    low = smooth(-0.5, -3.0, q[:, 2]) * smooth(1.0, -3.5, q[:, 1])  # 목덜미
    sag -= 0.34 * smooth(0.0, -2.5, q[:, 2]) * smooth(1.0, -4.0, q[:, 1]) * smooth(0.0, 2.0, q[:, 0])  # 귀 뒤와 목덜미의 올은 위로 먼저 올라간다. 가장 가까운 길로 가면 뒤로 누워 머리 끝이 비질한 듯하다
    look = unit(look + np.array([0, -1.0, 0]) * (sag[:, None] * np.sin(np.pi * t ** 0.85))[..., None])
    wave = lambda k, s: np.sin(q @ np.array(k) + s)  # noqa: E731
    fan = np.sin(np.pi / 2 * np.clip((q[:, 0] + rng.normal(0, 0.35, n)) / 2.3, -0.3, 1)) * smooth(3.0, 5.0, q[:, 1]) * smooth(3.5, 6.0, q[:, 2]) * (0.30 + 0.09 * wave((2.3, 1.7, 0.6), 0.9))  # 앞머리는 가운데에서 부채처럼 갈라져 옆으로 쓸려 갔다가 뒤로 넘어간다. 곧게 위로 빗으면 가발을 얹은 듯하다
    look = unit(look + np.array([1.0, -0.25, 0]) * (fan[:, None] * np.sin(np.pi * t ** 0.62))[..., None])
    across = unit(np.cross(a, c))
    bend = 0.045 * np.sin(6.0 * t + 2.6 * np.sin(q @ np.array([0.9, 0.7, 0.5]))[:, None]) + 0.022 * np.sin(11.0 * t + 4.0 * np.sin(q @ np.array([-1.7, 1.2, 1.4]))[:, None])
    bend *= 1 - (smooth(1.8, 0.2, q[:, 0]) * smooth(0.0, -3.0, q[:, 2]))[:, None]  # 왼쪽과 오른쪽은 서로 반대로 휜다. 뒤통수 한가운데에서도 휘면 틈이 벌어진다
    look = unit(look + across[:, None] * (bend * np.sin(np.pi * t) * smooth(0.2, 0.9, wide))[..., None])
    flat = CENTRE + look * (scalp(look) + 0.3)[..., None]
    way = np.concatenate([np.zeros((n, 1)), np.linalg.norm(np.diff(flat, axis=1), axis=2).cumsum(1)], 1)
    # 자리마다 가장 멀리서 온 올이 온 거리를 재어, 온 거리의 비로 쌓는다
    cell = lambda v: ((np.degrees(np.arctan2(v[..., 0], v[..., 2])) + 180) // 6).astype(int) * 40 + ((np.degrees(np.arcsin(np.clip(v[..., 1], -1, 1))) + 90) // 6).astype(int)  # noqa: E731
    key, longest = cell(look), np.zeros(61 * 40)
    order = np.argsort(way.ravel())
    longest[key.ravel()[order]] = way.ravel()[order]
    grid = longest.reshape(61, 40)
    for _ in range(2):
        filled = grid > 0
        total = sum(np.roll(grid, d, axis) * np.roll(filled, d, axis) for axis in (0, 1) for d in (-1, 0, 1))
        count = sum(np.roll(filled, d, axis).astype(float) for axis in (0, 1) for d in (-1, 0, 1))
        grid = np.where(filled, total / np.maximum(count, 1), 0)
    share = np.clip(way / (grid.ravel()[key] + 0.4), 0, 1) ** 0.75
    lift = deep(look) * (0.10 + 0.86 * share + rng.uniform(-0.04, 0.04, (n, 1)))
    # 손으로 빗어 올린 머리는 갈래마다 조금씩 들뜨고 옆으로 휜다. 이웃한 뿌리는 함께 움직인다
    puff = 0.5 * wave((1.9, 1.1, 0.7), 0.4) + 0.5 * wave((-1.2, 2.3, 1.6), 2.1)
    lift *= 1 + (0.24 * puff[:, None] + 0.09 * np.sin(9 * t + 5 * wave((0.8, 1.3, -0.9), 1.0)[:, None])) * smooth(0.0, 0.25, t) * smooth(0.80, 0.45, t)  # 묶은 자리로 모일수록 고르다. 끝까지 들쭉날쭉하면 정수리의 능선에 뿔이 선다
    lift *= smooth(-0.1, 0.9, way / (1.4 + 4.6 * low + 2.0 * smooth(3.0, 5.5, q[:, 1]) * smooth(4.0, 6.5, q[:, 2]))[:, None])  # 목덜미의 올은 살에 붙어 올라간다. 뿌리부터 띄우면 단발머리 위에 튼 머리를 얹은 듯하다. 이마의 올도 서서히 솟는다. 바로 띄우면 앞머리가 챙처럼 튀어나온다
    high = np.linalg.norm(end - CENTRE, axis=1) - scalp(c)
    lift += (high[:, None] - lift) * smooth(0.72, 1.0, t)
    curve = scalp.over_ear(around_ear(CENTRE + look * (scalp(look) + lift)[..., None]))
    curve[:, 0] = q
    for _ in range(4):
        curve[:, 1:-1] = (curve[:, :-2] + 2 * curve[:, 1:-1] + curve[:, 2:]) / 4
    tuck = end[:, None] + (AXIS * np.array([0.1, 0.5, 1.4])[:, None])[None] - come[:, None] * np.array([0.45, 0.9, 1.2])[:, None]  # 끝은 안으로 먼저 들어가 튼 머리 속으로 숨는다. 솟으면서 들어가면 묶은 자리 둘레에 뿔이 선다
    return evenly(np.concatenate([curve, tuck], 1), size)


def coil(rng, size):
    """둥글게 튼 머리. 여러 갈래로 꼬인 굵은 줄 하나가 바깥에서 안으로 감겨 들어가며 솟는다. 올은 줄을 따라가다가 두 끝에서 줄 속으로 묻힌다."""
    n, part, L = COIL["count"], COIL, COIL["locks"]
    aside = np.array([1.0, 0, 0])
    up = np.cross(AXIS, aside)
    long = rng.uniform(0.28, 0.46, n)
    begin = rng.uniform(-0.12, 1.02 - 0.5 * long, n)
    way = np.linspace(0, 1, size)
    s = begin[:, None] + long[:, None] * way
    held = np.clip(s, 0, 1)
    lock = rng.integers(0, L, n)
    place, high, phase = np.arange(L) * 2 * np.pi / L + rng.normal(0, 0.14, L), rng.uniform(0.88, 1.10, L), rng.uniform(0, 2 * np.pi, (3, L))
    spot, inner = rng.uniform(0, 2 * np.pi, n), np.sqrt(rng.uniform(0, 1, n)) * rng.uniform(0.75, 1.0, n)  # 갈래의 단면에서 올이 놓인 자리
    broad = 0.74 * (1 + 0.18 * np.sin(5 * s + phase[1][lock][:, None]))
    turn = place[lock][:, None] + part["twist"] * s + 0.22 * np.sin(4.2 * s + phase[0][lock][:, None])
    deep = high[lock][:, None] * (1 + 0.07 * np.sin(6.3 * s + phase[2][lock][:, None])) - 0.15
    twist = spot[:, None] + 2.0 * s
    deep, turn = deep + 0.15 * inner[:, None] * np.cos(twist), turn + broad * inner[:, None] * np.sin(twist)
    stray = rng.uniform(size=n) < 0.022
    deep += np.where(stray, rng.uniform(0.10, 0.24, n), 0)[:, None] * np.sin(np.pi * way)
    deep *= (1 - 0.5 * smooth(0.16, 0.0, way) - 0.5 * smooth(0.84, 1.0, way)) * (1 - 0.35 * smooth(1.0, 1.06, s))
    mix = lambda name: part[name][0] + (part[name][1] - part[name][0]) * held ** 1.1  # noqa: E731
    angle = 2 * np.pi * part["turns"] * s + 2.2
    # 손으로 튼 머리라 고리가 반듯한 동그라미가 아니다
    ring, climb, thick = mix("ring") * (1 + 0.09 * np.sin(2 * angle + 0.7)), mix("climb") + 0.28 * np.sin(angle + 1.1), mix("thick") * (1 + 0.10 * np.sin(1.7 * angle + 2.0))
    first, last = smooth(0.14, -0.12, s), smooth(0.90, 1.10, s)  # 줄의 두 끝은 묶은 자리와 고리 속으로 숨는다. 그대로 두면 잘린 줄의 단면이 보인다
    ring, thick = ring * (1 - 0.75 * first) * (1 - 0.5 * last), thick * (1 - 0.35 * first) * (1 - 0.35 * last)
    climb = climb - 1.1 * first - 1.7 * last
    out = aside * np.cos(angle)[..., None] + up * np.sin(angle)[..., None]
    middle = KNOT + AXIS * part["lift"] - up * part["shift"]
    return middle + out * (ring + thick * deep * np.cos(turn))[..., None] + AXIS * (climb + 0.95 * thick * deep * np.sin(turn))[..., None]


def hang(roots, scalp, rng, size):
    """얼굴 옆으로 흘러내린 왼쪽 가닥들."""
    made = []
    for high, path, stop, count in WISPS:
        near = np.argsort(np.abs(roots[:, 1] - high) + 0.8 * rng.uniform(size=len(roots)))[: 3 * count]
        pick = roots[rng.choice(near, count, replace=False)]
        loose = np.where(rng.uniform(size=count) < 0.4, 2.6, 1.0)[:, None]
        aside = np.cumsum(rng.normal(0, 0.10, (2, count, len(path))), 2) * loose
        aside[0] = np.maximum(aside[0], -0.35)  # 얼굴 안쪽으로는 흩어지지 않는다
        made.append(trail(pick, path, aside, stop + rng.normal(0, 1.1, count), scalp, size))
    return np.concatenate(made)


def drift(curves, start):
    """정수리의 머리를 좌우로 조금씩 흘린다. 왼쪽과 오른쪽을 따로 빗으므로 그대로 두면 한가운데에 곧은 금이 선다."""
    x, y, z = np.moveaxis(curves, 2, 0)
    much = smooth(4.0, 0.0, np.abs(x)) * smooth(7.0, 9.5, y) * smooth(-7.0, -4.0, z)
    curves = curves.copy()
    curves[..., 0] += smooth(3.0, 0.0, np.abs(x)) * smooth(-6.5, -8.5, z) * smooth(-7.0, -4.0, y) * smooth(7.0, 4.0, y) * 0.30 * np.sin(0.7 * y + 0.8 * np.sin(2.1 * start[:, None]))
    curves[..., 0] += much * 0.42 * np.sin(0.55 * z + 0.6 + 0.5 * np.sin(1.3 * start[:, None]))
    return curves


def lower_nape(q, scalp):
    """목덜미의 뿌리를 두피를 따라 내린다. 스캔한 머리는 목덜미가 높아 귀 뒤가 휑하다."""
    look = unit(q - CENTRE)
    rise = np.arcsin(look[:, 1]) - NAPE / np.linalg.norm(q - CENTRE, axis=1) * smooth(3.0, -3.5, q[:, 1]) * smooth(-1.5, -3.5, q[:, 2])
    level = unit(look * [1, 0, 1])
    low = level * np.cos(rise)[:, None] + np.array([0, 1.0, 0]) * np.sin(rise)[:, None]
    return CENTRE + low * (scalp(low) + np.linalg.norm(q - CENTRE, axis=1) - scalp(look))[:, None]


def updo(places, wide, points, triangles, seed=11):
    """(가닥, 폭, 이마 선에서 난 잔머리인 정도)"""
    rng, scalp = np.random.default_rng(seed), Scalp(points, triangles)
    size = places.shape[1]
    places, wide = thicken(bring_down(places, points, HAIRLINE), wide, rng)
    root = places[:, 0]
    side = np.where(root[:, 0] >= 0, 1.0, -1.0)
    r = root * faces(side)[:, 0]
    r = lower_nape(r, scalp)
    rimmed = np.sqrt(((r[:, None] - front_line(points, HAIRLINE)[None]) ** 2).sum(2)).min(1)
    edge = smooth(1.3, 0.1, rimmed)  # 머리 선에서 난 올은 가늘다
    out = sweep(r, scalp, thickness(scalp), rng, size)
    out = lanes(lanes(out, rng, (0.42, 0.74), every=420, pull=0.22, high=0.16), rng, (0.46, 0.78), high=0.12) * faces(side)
    out = drift(out, r[:, 2])
    kept = rng.uniform(size=len(r)) > 0.80 * smooth(0.75, 0.0, rimmed + 0.26 * np.sin(4.3 * r[:, 0] + 2.0 * side) + 0.14 * np.sin(10.7 * r[:, 0] + side))  # 한 줄로 빽빽하게 나면 가발을 쓴 듯하다
    burn = smooth(2.6, 1.0, r[:, 1]) * smooth(0.8, 2.0, r[:, 2])  # 귀 앞의 올은 성기고 가늘다
    kept &= rng.uniform(size=len(r)) > 0.75 * burn
    behind = r[:, 2] < -1.5
    floor = np.full(12, np.nan)  # 목덜미의 머리 선: 옆으로 1cm마다 가장 낮은 뿌리
    for k in range(12):
        here = behind & (np.floor(r[:, 0]).astype(int) == k)
        if here.sum() > 20:
            floor[k] = np.percentile(r[here, 1], 1)
    known = ~np.isnan(floor)
    above = r[:, 1] - np.maximum(np.interp(r[:, 0], np.arange(12)[known] + 0.5, floor[known]), np.interp(r[:, 0], *np.array(TAPER).T))
    kept &= ~behind | (above > -0.2)
    nape = smooth(1.5, 0.0, above + 0.30 * np.sin(3.7 * r[:, 0] + side) + 0.2 * np.sin(9.1 * r[:, 0])) * behind
    kept &= rng.uniform(size=len(r)) > 0.9 * nape
    edge, wide = np.maximum(edge, 0.8 * nape), wide * (1 - 0.35 * nape)
    edge, wide = np.maximum(edge, burn), wide * (1 - 0.45 * edge) * (1 - 0.3 * burn)
    kept &= ~snagged(out)
    kept &= ~((np.abs(out[..., 0]) > 6.0) & (np.abs(out[..., 1] + 2.9) < 1.9) & (np.abs(out[..., 2] - EAR[0][1]) < 1.6)).any(1)  # 귓바퀴 한가운데를 가로지르는 올
    high = np.where(kept & (r[:, 1] > 3) & (edge < 0.2))[0]
    loose = fly(out[high], rng, 260, long=(4, 9))
    loose = loose[np.abs(loose[..., 0]).max(1) < 9.0]  # 귀 위에서 옆으로 뜬 한 올은 고리처럼 말려 보인다
    rim = np.where((rimmed < 0.9) & (r[:, 1] > 0))[0]
    fallen = [hang(r[rim][side[rim] == s], scalp, rng, size) * [s, 1, 1] for s in (1.0, -1.0)]
    knot = coil(rng, size)
    usual = np.median(wide[high])
    parts = ((out[kept], wide[kept], edge[kept]), (loose, np.full(len(loose), usual), np.zeros(len(loose))), (np.concatenate(fallen), np.full(sum(map(len, fallen)), 1.1 * usual), np.full(sum(map(len, fallen)), 0.45)),
             (knot, 1.35 * rng.choice(wide[high], len(knot)), np.zeros(len(knot))))
    print("  빗어 올린 올 {}개, 삐져나온 올 {}개, 흘러내린 올 {}개, 튼 머리 {}개".format(*(len(p) for p, *_ in parts)))
    mix = rng.permutation(sum(len(p) for p, *_ in parts))  # 앞에서부터 잘라도 고르게 줄게 한다
    return tuple(np.concatenate([part[k] for part in parts])[mix] for k in range(3))
