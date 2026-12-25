"""그림 속 사람의 살빛을 얼굴 그물의 살결 그림으로 옮긴다.

점 하나하나를 fit.py가 찾은 카메라로 그림에 비추어 색을 읽는다. 그림에는 빛과 그늘과 번들거림이 함께 그려져 있으므로 걷어 내고 살의 색만 남긴다.
피와 주근깨는 붉은빛을 거의 덜지 않으므로, 붉은빛의 밝기가 살이 바라보는 쪽에 따라 어떻게 달라지는지로 빛을 잰다."""
from pathlib import Path

import numpy as np
from PIL import Image

from parts import patch
from sculpt import smooth
from sheet import Camera

SHARP = 1.5  # 그림을 정면으로 본 살일수록 믿는 정도
PALE = 1.0  # 살이 빛의 색보다 이만큼 넘게 푸르면 번들거림이 섞인 것으로 본다
FLAT = 0.75  # 걷어 내고도 남은 넓은 그늘을 고르는 비
FINE, CRISP, CALM = 0.20, 2.0, 0.55  # 이보다 잘은(cm) 주근깨와 모공은 짙게(배), 그보다 굵은 얼룩은 옅게 한다. 게임에서는 살 밑에서 번지는 빛이 잔결의 절반을 지우고, 굵은 얼룩은 그림의 그늘과 번들거림이 덜 걷힌 자국일 때가 많다
STEEP = 0.75, 0.35  # 빛의 로그가 1cm에 이만큼 넘게 바뀌는 살에서는 잔결을 읽지 않는다(앞의 값부터는 아예, 뒤의 값부터 조금씩)
EDGE = 0.12  # 읽지 못한 살에서 이만큼(cm) 안쪽까지는 잔결을 읽지 않는다
BROAD = 0.45  # 이보다 넓게(cm) 번진 색은 좌우와 세 그림에서 평균 낸다. 한쪽에만 진 그늘의 색이 살에 남지 않는다


def unwrap(uv, triangles, values, size):
    """점마다의 값을 살결 그림의 화소로 편다. 삼각형이 덮지 않는 화소는 NaN이다."""
    out = np.full((size, size, values.shape[1]), np.nan, np.float32)
    corners = uv[triangles] * size - 0.5
    low, high = np.ceil(corners.min(1) - 0.01).astype(int), np.floor(corners.max(1) + 0.01).astype(int)
    a, b, c = corners[:, 0], corners[:, 1], corners[:, 2]
    area = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    for i in np.where((np.abs(area) > 1e-9) & (high >= low).all(1) & (low >= 0).all(1) & (high < size).all(1))[0]:
        y, x = np.mgrid[low[i, 1]:high[i, 1] + 1, low[i, 0]:high[i, 0] + 1]
        v = ((x - a[i, 0]) * (c[i, 1] - a[i, 1]) - (y - a[i, 1]) * (c[i, 0] - a[i, 0])) / area[i]
        w = ((b[i, 0] - a[i, 0]) * (y - a[i, 1]) - (b[i, 1] - a[i, 1]) * (x - a[i, 0])) / area[i]
        on = (v >= -0.01) & (w >= -0.01) & (v + w <= 1.01)
        out[y[on], x[on]] = np.stack([1 - v[on] - w[on], v[on], w[on]], 1) @ values[triangles[i]]
    return out


def linear(srgb):
    s = np.asarray(srgb, np.float32) / 255
    return np.where(s <= 0.04045, s / 12.92, ((s + 0.055) / 1.055) ** 2.4)


def sample(image, at):
    """그림의 자리(화소)에서 이웃한 네 점을 섞어 읽는다."""
    x, y = np.clip(at[:, 0] - 0.5, 0, image.shape[1] - 1.001), np.clip(at[:, 1] - 0.5, 0, image.shape[0] - 1.001)
    i, j = x.astype(int), y.astype(int)
    u, v = (x - i)[:, None], (y - j)[:, None]
    return (image[j, i] * (1 - u) + image[j, i + 1] * u) * (1 - v) + (image[j + 1, i] * (1 - u) + image[j + 1, i + 1] * u) * v


def waves(n):
    """빛이 온 쪽에 따른 밝기를 나타내는 매끈한 함수 아홉 개."""
    x, y, z = n.T
    return np.stack([np.ones_like(x), x, y, z, x * y, y * z, x * z, x * x - y * y, 3 * z * z - 1], 1)


def lit(color, normal, open_, plain, calm):
    """살이 바라보는 쪽(normal)과 트인 정도(open_)에 따른 빛의 색. plain은 맨살, calm은 그 가운데 볼의 붉은기가 없는 곳이다."""
    pick = np.where(plain)[0][::7]
    a, open_near, seen, quiet = waves(normal[pick]), open_[pick], color[pick], calm[pick]
    firm = np.diag([0, 0.2, 0.2, 0.2] + [2.0] * 5) * 0.01

    def fit(power, use, channel):
        row = a[use] * open_near[use, None] ** power
        x = np.linalg.solve(row.T @ row + firm * use.sum(), row.T @ seen[use, channel])
        return x, np.mean((row @ x - seen[use, channel]) ** 2)

    use = np.ones(len(pick), bool)
    power = min((0.2, 0.4, 0.6, 0.8, 1.0), key=lambda v: fit(v, use, 0)[1])
    for _ in range(4):
        ratio = seen[:, 0] / np.maximum(a @ fit(power, use, 0)[0] * open_near ** power, 0.05)
        use = (ratio > 0.86) & (ratio < 1.08)  # 번들거리는 곳과 짙은 곳을 빼고 다시 잰다
    ways = np.stack([fit(power, use, 0)[0], *(fit(power, use & quiet, k)[0] for k in (1, 2))], 1)
    return np.maximum(waves(normal) @ ways * open_[:, None] ** power, 0.02)


def wide(image, weight, spread):
    """화소 spread만큼 번지게 한 그림. 무게가 없는 곳은 둘레에서 채운다."""
    small = max(1, int(spread / 3))
    size = len(image)
    weight = weight + 1e-6
    layers = np.dstack([image * weight[..., None], weight])
    shrunk = np.stack([np.asarray(Image.fromarray(layers[..., k].astype(np.float32)).resize((size // small,) * 2, Image.BOX)) for k in range(layers.shape[2])], 2)
    for axis in (0, 1):
        shrunk = sum(np.exp(-0.5 * (k / 3) ** 2) * np.roll(shrunk, k, axis) for k in range(-9, 10))  # 살결 그림의 가장자리에는 얼굴이 없다
    big = np.stack([np.asarray(Image.fromarray(shrunk[..., k].astype(np.float32)).resize((size, size), Image.BILINEAR)) for k in range(shrunk.shape[2])], 2)
    return big[..., :-1] / big[..., -1:]


def readable(flat, sheet):
    """앞모습에서 본 자리가 살빛을 읽어도 되는 곳인지(0..1). 얼굴 옆으로 내려온 머리칼, 속눈썹이 덮은 눈가, 눈썹을 뺀다."""
    x, y = flat[:, 0], flat[:, 1]
    keep = smooth(6.5, 5.9, y)
    for s, side in ((1, "L"), (-1, "R")):
        a = x * s
        hair = np.array(sheet["hair"][side], float)[::-1]
        keep *= np.where(a > 0, smooth(-0.1, -0.7, a - np.interp(y, hair[:, 1], np.abs(hair[:, 0]))), 1)
        top, low = (np.array(sorted([abs(p), q] for p, q in sheet["lines"]["front"][f"{name}{side}"])) for name in ("crease", "lower"))
        keep *= 1 - smooth(1.35, 1.55, a) * smooth(5.45, 5.15, a) * smooth(0.10, 0.0, y - np.interp(a, *top.T)) * smooth(-0.62, -0.42, y - np.interp(a, *low.T))
        low, high = (np.array(sorted([abs(p), q] for p, q in sheet["brows"][name] if p * s > 0)) for name in ("low", "high"))
        keep *= 1 - smooth(0.75, 0.95, a) * smooth(6.0, 5.8, a) * smooth(-0.30, -0.14, y - np.interp(a, *low.T) + 0.25 * smooth(2.2, 1.4, a)) * smooth(0.30, 0.14, y - np.interp(a, *high.T))
    return keep


def shaded(flat, about):
    """앞모습에서 본 자리가 그늘에 묻힌 골인지(0..1). 눈구석과 눈두덩, 코밑, 콧방울이다. 넓게 번진 색은 읽어도 되지만 잔결을 읽으면 그늘의 가장자리가 호로 남는다."""
    x, y = np.abs(flat[:, 0]), flat[:, 1]
    eye = smooth(0.45, 0.65, x) * smooth(5.45, 5.15, x) * smooth(-0.60, -0.40, y) * smooth(1.9, 1.6, y)
    nose = smooth(2.7, 2.3, x) * np.maximum(smooth(-4.4, -4.7, y), smooth(0.8, 1.1, x) * smooth(-2.9, -3.2, y)) * (1 - about)
    return np.maximum(eye, nose)


def _fill(paper, spot, value):
    paper[spot] = value
    return paper


def borrow(sheet, folder, points, normal, open_, triangles, uv, size, log=print):
    """(살의 색, 그림에서 읽은 정도, 얼굴인 정도, 입술인 정도) 그림. 색은 선형이고 맨살이 (1, 1, 1)이 되게 나눈 비다. 읽지 못한 곳은 둘레의 색으로 채운다."""
    book = sheet["picture"]
    image = linear(Image.open(Path(folder) / book["file"]).convert("RGB"))
    zoom = image.shape[1] / book["width"]
    fine = zoom * book["cm"]
    near = (points[triangles][..., 2] > 0).all(1) & (points[triangles][..., 1] > -11).all(1)
    map_ = unwrap(uv, triangles[near], np.c_[points, normal, open_], size)
    spot = np.where(np.isfinite(map_[..., 0]))
    p, n, free = map_[spot][:, :3].astype(float), map_[spot][:, 3:6].astype(float), np.clip(map_[spot][:, 6].astype(float), 0.02, 1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    ahead = Camera.of(sheet, "front").see(p)[0]
    mouth = {name: np.array(sheet["lines"]["front"][name]) for name in ("lipTop", "lipLow")}
    ends = (mouth["lipTop"][[0, -1]] + mouth["lipLow"][[0, -1]]) / 2 + [[-0.6, 0], [0.6, 0]]  # 위아래 입술 선은 입꼬리에서 만난다
    mouth = {name: np.vstack([ends[0], line, ends[1]]) for name, line in mouth.items()}
    x, y = ahead.T
    inside = lambda grow: smooth(grow, grow - 0.12, y - np.interp(x, *mouth["lipTop"].T)) * smooth(-grow, 0.12 - grow, y - np.interp(x, *mouth["lipLow"].T)) * smooth(2.62 + grow, 2.5 - grow, np.abs(x)) * (p[:, 2] > 5)  # noqa: E731
    lips, about = inside(0.06), inside(0.3)
    blood = np.exp(-0.5 * (((np.abs(x) - 4.0) / 1.9) ** 4 + ((y + 3.0) / 1.9) ** 4)) + np.exp(-0.5 * ((x / 1.6) ** 4 + ((y + 3.6) / 1.4) ** 4))  # 볼과 코끝은 본디 붉다
    corner = np.exp(-(((np.abs(x) - 2.65) / 0.5) ** 4 + ((y - ends[:, 1].mean()) / 0.4) ** 4))  # 입꼬리의 그늘은 살빛을 가린다
    allowed = (1 - corner) * readable(ahead, sheet) * smooth(0.42, 0.62, free) * smooth(-9.4, -8.9, p[:, 1]) * smooth(-0.6, -0.35, n[:, 1]) * smooth(1.2, 2.4, p[:, 2])
    cm = float(np.sqrt(np.nanmedian(((map_[1:, :, :3] - map_[:-1, :, :3]) ** 2).sum(2))))  # 화소 하나의 크기
    paper = lambda value, empty=0: _fill(np.full((size, size) + value.shape[1:], empty, np.float32), spot, value)  # noqa: E731
    rest, first = paper(lips), None
    grain, trust, still, broad, sure = np.zeros((len(p), 3)), np.zeros(len(p)), np.zeros(len(p)), 0, 0
    for name, view in sheet["views"].items():
        camera = Camera.of(sheet, name)
        flat, turn = camera.see(p)[0], camera.frame()
        toward, deep = n @ turn[2], p @ turn[2]
        cell = np.floor((flat - flat.min(0)) / 0.1).astype(int)
        key = cell[:, 0] * (cell[:, 1].max() + 1) + cell[:, 1]
        front = np.full(key.max() + 1, -1e9)
        np.maximum.at(front, key, deep)
        good = allowed * (deep > front[key] - 0.3) * smooth(0.12, 0.5, toward)
        if name != "front":
            good *= smooth(-0.15, 0.05, p[:, 0]) * smooth(0.55, 0.7, free) * (1 - smooth(-0.1, 0.2, y) * smooth(1.8, 1.5, x))  # 다른 쪽 볼과 콧대 옆은 앞모습에서만 읽는다
        color = sample(image, np.array(view["origin"]) * zoom + flat * [fine, -fine])
        plain = (good > 0.9) & (about < 0.05) & (y > -9)
        light = lit(color, n @ turn.T, free, plain, blood < 0.3)
        bright = light[:, 0] / np.median(light[plain, 0])
        good = good * smooth(0.3, 0.5, bright)  # 짙은 그늘에서는 살빛을 가릴 수 없다
        around = lambda value, spread: wide(paper(value)[..., None], np.ones((size, size), np.float32), spread / cm)[spot][:, 0]  # noqa: E731
        steep = np.nan_to_num(np.hypot(*np.gradient(paper(np.log(bright), np.nan))))[spot] / cm
        crisp = (1 - shaded(ahead, about)) * np.maximum(smooth(*STEEP, steep := around(steep, 0.08)), lips)  # 밝기가 가파르게 바뀌는 곳에서는 살이 조금만 어긋나도 그늘의 가장자리가 자국으로 남는다
        blue = PALE * light[:, 2] / light[:, 0]
        shine = np.maximum((color[:, 2] - blue * color[:, 0]) / np.maximum(1 - blue, 0.05), 0) * (1 - 0.5 * lips)
        wet = smooth(0.04, 0.12, shine / np.maximum(color[:, 0], 1e-3))
        good = good * smooth(0.35, 0.08, around(wet, 0.10))  # 번들거리는 곳과 그 둘레에는 살빛이 바래 있다
        crisp = good * crisp * np.maximum(smooth(0.55, 0.90, around(good * crisp, EDGE)), lips)  # 콧방울이나 눈꺼풀에 가려진 살의 가장자리에는 가린 것의 색이 묻어 있다
        bare = np.clip((color - np.minimum(shine, 0.5 * color.min(1))[:, None]) / light, 0.05, 1.25)
        bare[:, 1:] = np.clip(bare[:, 1:], bare[:, :1] * [0.72, 0.62] * (1 + 0.2 * about - 0.7 * lips)[:, None], bare[:, :1] * 1.06)
        if first is None:
            first = bare, good
        else:
            both = (first[1] > 0.8) & (good > 0.8)
            bare *= np.median(first[0][both] / bare[both], 0)
        far = wide(paper(bare, 1), paper(good * (1 - lips)), BROAD / cm)  # 넓은 색과 잔결을 나누어 따로 모은다
        share = wide(paper(good * (1 - about) * bright)[..., None], np.ones((size, size), np.float32), BROAD / cm)
        w = (crisp * np.maximum(toward, 0) ** SHARP * (1.6 if name == "front" else 1)) ** 4
        grain, trust = grain + bare / np.where(lips[:, None] > 0.5, 1, far[spot]) * w[:, None], trust + w
        still += w * smooth(0.45, 0.10, steep)
        broad, sure = broad + far * share ** 2, sure + share ** 2
        log(f"  {name}: 읽은 살 {(good > 0.5).mean() * 100:.0f}%, 빛을 걷은 뒤 남은 밝기 차이 {np.std(np.log(bare[plain, 0])):.3f}, 볼의 붉은기 {np.median(bare[(good > 0.9) & (blood > 0.8)], 0).round(3).tolist()}")
    ours = paper(trust)
    theirs = ours[:, ::-1] * smooth(0.25, 0.01, ours)  # 읽지 못한 살은 맞은편의 결로 채운다. 살결 그림은 좌우가 거울처럼 놓인다
    swap = lambda value: value + value[:, ::-1] * (theirs / np.maximum(ours[:, ::-1], 1e-9))[(...,) + (None,) * (value.ndim - 2)]  # noqa: E731
    grain, still, trust = swap(paper(grain))[spot], swap(paper(still))[spot], (ours + theirs)[spot]
    share = paper(smooth(0.01, 0.25, trust))
    share *= smooth(0.5, 1.0, wide(share[..., None], np.ones_like(share), EDGE / cm)[..., 0])  # 읽은 살과 채운 살 사이에 금이 가지 않게 한다
    broad = (broad + broad[:, ::-1]) / np.maximum(sure + sure[:, ::-1], 1e-6)  # 살결 그림은 좌우가 거울처럼 놓인다
    broad = np.where(sure + sure[:, ::-1] > 1e-6, broad, 1)
    level = np.median(broad[..., 0][(share > 0.9) & (rest < 0.1)])
    broad = broad / (broad[..., :1] / level) ** FLAT
    grain = np.where(trust[:, None] > 1e-9, grain / np.maximum(trust, 1e-9)[:, None], 1)
    calm = CALM * (0.3 + 0.7 * still / np.maximum(trust, 1e-9))[:, None]  # 그늘이 가파르던 곳의 얼룩은 살이 아니라 덜 걷힌 그늘이기 쉽다
    blot = wide(paper(grain, 1), share * (1 - rest), FINE / cm)[spot]
    grain = np.where(lips[:, None] > 0.5, grain, np.clip(grain / blot, 0.6, 1.4) ** (CRISP + (1 - CRISP) * about[:, None]) * blot ** (calm + (1 - calm) * about[:, None]))  # 입술의 번진 가장자리는 그대로 둔다
    color = np.where(rest[..., None] > 0.5, paper(grain, 1), (1 + (paper(grain, 1) - 1) * share[..., None]) * broad)
    known = smooth(0.02, 0.20, sure + sure[:, ::-1])[..., 0]  # 잔결은 못 읽어도 넓은 색은 읽은 살
    share = np.where(rest > 0.5, share, np.maximum(share, known))
    hole = share < 0.5
    filled = np.where((rest > 0.5)[..., None], patch(color, hole | (rest < 0.9)), patch(color, hole | (rest > 0.05)))
    around = wide(filled, np.ones_like(share), 0.12 / cm)
    region = np.zeros((size, size), np.float32)
    region[spot] = smooth(0.0, 3.0, p[:, 2]) * smooth(-10.8, -9, p[:, 1])
    return around + (color - around) * share[..., None], share, wide(region[..., None], np.ones_like(share), 0.3 / cm), rest
