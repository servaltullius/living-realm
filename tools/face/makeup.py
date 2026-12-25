"""살결 그림에 화장을 한다. 볼과 입술의 색, 주근깨, 얼룩은 borrow.py가 그림에서 읽어 온다. 자리는 원형 얼굴의 자리에서 고르고, 눈썹과 속눈썹은 실제로 난 자리를 따른다. 색은 모두 선형이다."""
import numpy as np
from PIL import Image

from parts import nearest
from sculpt import smooth

# 이름: (뜻, 기본값)
MAKEUP = {
    "tone": ("볼의 살색을 이 색에 맞춘다. 없으면 그대로 둔다", None),
    "even": ("넓게 번진 얼룩을 고르게 하는 정도(0..1)", 0.0), "sheen": ("이마, 콧등, 광대 위의 윤기(0..1)", 0.0),
    "blush": ("볼의 혈색(0..1). 그림에서 넓은 그늘을 걷을 때 혈색도 옅어지므로 되살린다", 0.0),
    "brow": ("눈썹 아래를 browColor로 칠하는 정도(0..1)", 0.0), "browColor": ("눈썹 색", [0.06, 0.03, 0.02]),
    "liner": ("위 속눈썹의 뿌리를 따라 긋는 선", 0.0), "nook": ("눈구석을 흰자와 분홍 살로 칠하는 정도(0..1)", 0.0), "crease": ("쌍꺼풀 골의 짙기(0..1)", 0.0), "lid": ("눈꺼풀의 발그레한 살빛", 0.0), "under": ("아래 눈꺼풀의 발그레한 그늘", 0.0),
    "rim": ("눈꺼풀 가장자리의 붉고 젖은 살빛", 0.0), "gloss": ("입술의 윤기(0..1)", 0.0),
    "bareLids": ("스캔에 남은 눈 화장을 지우는 정도(0..1)", 0.0),
    "iris": ("홍채를 irisColor로 물들이는 정도(0..1)", 0.0), "irisColor": ("홍채 색", [0.10, 0.13, 0.16]), "heart": ("동공 둘레에 도는 호박빛", 0.0), "ring": ("홍채 가장자리의 짙은 테", 0.0),
}


FOLD = [[1.8, 0.05], [2.03, 0.29], [2.43, 0.61], [3.12, 0.79], [3.64, 0.75], [4.15, 0.62], [4.65, 0.29], [4.9, 0.1]]  # 원형 얼굴에서 쌍꺼풀이 접히는 길(x, y)


LASHES = [[2.0, -0.03], [2.3, 0.1], [2.6, 0.28], [2.9, 0.38], [3.2, 0.43], [3.5, 0.42], [3.8, 0.35], [4.1, 0.25], [4.4, 0.1], [4.65, -0.05]]  # 원형 얼굴에서 스캔한 위 속눈썹이 난 길


def linear(srgb):
    s = srgb.astype(np.float32) / 255
    return np.where(s <= 0.04045, s / 12.92, ((s + 0.055) / 1.055) ** 2.4)


def encoded(light):
    s = np.clip(light, 0, 1)
    return np.round(np.where(s <= 0.0031308, s * 12.92, 1.055 * s ** (1 / 2.4) - 0.055) * 255).astype(np.uint8)


def resize(image, size, how=Image.BICUBIC):
    layers = image[..., None] if image.ndim == 2 else image
    out = np.stack([np.asarray(Image.fromarray(layers[..., k].astype(np.float32)).resize((size, size), how)) for k in range(layers.shape[2])], 2)
    return out[..., 0] if image.ndim == 2 else out


def blur(image, sigma):
    reach = int(np.ceil(sigma * 3))
    k = np.exp(-0.5 * (np.arange(-reach, reach + 1) / sigma) ** 2)
    k /= k.sum()
    for axis in (0, 1):
        wide = np.pad(image, [(reach, reach) if a == axis else (0, 0) for a in range(image.ndim)], "edge")
        image = np.apply_along_axis(lambda row: np.convolve(row, k, "valid"), axis, wide)
    return image


def cells(uv, small):
    spot = np.clip((uv * small).astype(int), 0, small - 1)
    return spot[:, 1] * small + spot[:, 0]


def spread(uv, value, size, small=256):
    """점마다의 값을 그림의 같은 자리로 옮긴다."""
    grid = lambda w: blur(np.bincount(cells(uv, small), weights=w, minlength=small * small).reshape(small, small), 1.6)  # noqa: E731
    count, total = grid(np.ones(len(uv))), grid(value)
    return resize(np.where(count > 1e-4, total / np.maximum(count, 1e-6), 0), size)


def sprout(uv, size, sigma, share, small=512):
    """가닥이 난 자리. 빽빽한 곳(share 백분위)에서 1이다."""
    grid = blur(np.bincount(cells(uv, small), minlength=small * small).reshape(small, small).astype(float), sigma)
    return np.clip(resize(grid / np.percentile(grid[grid > grid.max() * 0.05], share), size), 0, 1)


def crease(arch, look):
    """점마다 쌍꺼풀 골의 짙기(0..1). 그림에 칠하면 골 속에 접힌 살까지 물들어, 눈을 감아 살이 펴질 때 멍든 듯 드러난다. 그래서 face.wgsl이 눈을 감는 만큼 걷는다."""
    a, b, spot = np.array(FOLD[:-1]), np.array(FOLD[1:]), np.c_[np.abs(arch[:, 0]), arch[:, 1]][:, None]
    along = np.clip(((spot - a) * (b - a)).sum(2) / ((b - a) ** 2).sum(1), 0, 1)[..., None]
    near = np.linalg.norm(spot - a - along * (b - a), axis=2).min(1)
    return look.get("crease", MAKEUP["crease"][1]) * np.exp(-0.5 * (near / 0.07) ** 2) * (arch[:, 2] > 3)


def paint(color, rough, uv, arch, look, brows, lashes, seen=None):
    """화장한 (색, 거칠기) 그림. brows와 lashes는 가닥의 뿌리가 놓인 그림의 자리다. seen은 borrow.py가 그림 속 사람에게서 읽은 (살의 색, 읽은 정도, 얼굴인 정도, 입술인 정도)다."""
    v = {name: look.get(name, default) for name, (_, default) in MAKEUP.items()}
    size, light, face = len(color), linear(color), arch[:, 2] > 3
    x, y = np.abs(arch[:, 0]), arch[:, 1]
    where = lambda weight: spread(uv[face], weight[face], size)[..., None]  # noqa: E731
    lips = np.exp(-0.5 * ((x / 2.45) ** 6 + ((y + 7.2) / 1.15) ** 6))

    if v["bareLids"]:  # 눈두덩의 넓은 색만 둘레의 살빛으로 당기고, 결과 속눈썹 선은 둔다
        wide = resize(resize(light, 128, Image.BOX), size)
        lid, ring = where(np.exp(-0.5 * (((x - 3.2) / 1.9) ** 4 + ((y - 0.4) / 1.25) ** 4)))[..., 0], where(smooth(1.6, 2.2, y) * smooth(3.4, 2.6, y) * smooth(5, 4, x))[..., 0]
        skin = np.median(light[ring > 0.6], 0)
        light = light * np.clip(skin / np.maximum(wide, 1e-3), 0.5, 4) ** (v["bareLids"] * lid)[..., None]
        far, above = np.linalg.norm(np.c_[x - 3.15, y, arch[:, 2] - 7.0], axis=1), y - np.interp(x, *np.array(LASHES).T)  # 스캔한 속눈썹의 자국이 띠로 남아 있다. 바로 위의 살빛으로 덮는다
        lid = smooth(1.38, 1.45, far) * smooth(1.76, 1.68, far) * smooth(1.8, 2.2, x) * smooth(4.95, 4.7, x)
        trace, plain = (spread(uv[face], (lid * w)[face], size, 512) for w in (smooth(0.26, 0.14, above) * smooth(-0.32, -0.2, above), smooth(0.16, 0.22, above) * smooth(0.4, 0.32, above)))
        light = light + (np.median(light[plain > 0.6], 0) - light) * (v["bareLids"] * trace)[..., None]
    if v["even"]:
        small = resize(light, 256, Image.BOX)
        pull = np.clip(resize(blur(small, 9) / np.maximum(small, 1e-3), size), 0.6, 1.7)
        keep = where(np.maximum(np.exp(-0.5 * ((x / 2.6) ** 4 + ((y + 7.2) / 1.4) ** 4)), np.exp(-0.5 * (((x - 3.15) / 2.2) ** 4 + (y / 1.2) ** 4))))
        light = light * pull ** (v["even"] * np.clip(1 - keep, 0, 1))
    if v["tone"]:  # 살 전체에 같은 비를 곱하므로 볼과 이마와 코의 색 차이는 남는다
        cheek = where(np.exp(-0.5 * (((x - 4.5) / 1.2) ** 4 + ((y + 4) / 1.2) ** 4)))[..., 0] > 0.6
        light = light * (np.array(v["tone"]) / np.median(light[cheek], 0))
    if seen:  # 읽은 곳은 그림의 살빛을, 둘레는 스캔한 결에 그 살빛을 입혀 쓴다
        borrowed, read, face_, _ = seen
        small = resize(light, 512, Image.BOX)
        grain = np.clip(light / np.maximum(resize(blur(small, 5), size), 1e-3), 0.6, 1.5)
        body = borrowed * np.array(v["tone"])
        light = light + (body * (grain + (1 - grain) * read[..., None]) - light) * face_
    if v["blush"]:
        light = light * (1 - v["blush"] * where(np.exp(-0.5 * (((x - 4.5) / 1.45) ** 2 + ((y + 3.1) / 1.25) ** 2))) * [0.02, 0.24, 0.30])
    if v["sheen"]:
        zone = np.exp(-0.5 * ((x / 0.75) ** 2 + ((y + 0.9) / 2.2) ** 4)) + np.exp(-0.5 * ((x / 2.4) ** 2 + ((y - 4.2) / 1.5) ** 2)) + np.exp(-0.5 * (((x - 4.0) / 1.3) ** 2 + ((y + 1.9) / 0.65) ** 2)) + np.exp(-0.5 * ((x / 1.0) ** 2 + ((y + 10.0) / 0.8) ** 2))
        rough = np.round(rough * (1 - v["sheen"] * where(np.minimum(zone, 1)))).astype(np.uint8)
    if v["gloss"]:  # 둘레의 살보다 붉은 곳만 입술로 본다
        red = light[..., 0] / np.maximum(light[..., 1], 1e-3)
        lip = seen[3] if seen else where(lips)[..., 0] * smooth(1.12, 1.47, red / np.median(red))
        if not (lip > 0.5).any():
            raise ValueError("그림에서 입술을 찾지 못했다")
        rough = np.round(rough * (1 - v["gloss"] * lip[..., None])).astype(np.uint8)
    if v["brow"]:
        light = light + (np.array(v["browColor"]) - light) * (v["brow"] * sprout(brows, size, 2.2, 70))[..., None]
    gap = np.linalg.norm(np.c_[x - 3.15, y, arch[:, 2] - 7.0], axis=1)  # 눈알 가운데에서 떨어진 거리
    if v["rim"]:  # 속눈썹 안쪽의 좁은 살. 볼과 같은 빛이면 눈 밑에 흰 테가 생겨 부릅뜬 듯하다
        below = smooth(1.66, 1.56, gap) * smooth(0.1, -0.15, y)  # 아래에서는 속눈썹이 눈알에서 0.2cm 떨어져 나므로 그 사이까지 붉다
        light = light * (1 - v["rim"] * where(np.maximum(smooth(1.42, 1.33, gap), below)) * [0.42, 0.60, 0.58])
    if v["lid"]:  # 눈알을 덮은 눈꺼풀은 볼보다 얇아 붉고 어둡다. 같은 빛이면 속눈썹 위에 밝은 띠가 뜬다
        light = light * (1 - v["lid"] * where(smooth(1.74, 1.58, gap) * smooth(0.0, 0.3, y)) * [0.27, 0.45, 0.38])
    if v["liner"]:
        root = nearest(uv[face], lashes, 1)[0][:, 0]
        rx, ry = x[face][root], y[face][root]
        steps = np.linspace(2.0, 4.6, 14)
        edge = np.interp(x, steps, [np.median(ry[(ry > -0.15) & (np.abs(rx - s) < 0.2)]) for s in steps])  # 위 속눈썹의 뿌리가 난 높이
        line = spread(uv[face], (smooth(0.19, 0.09, y - edge) * smooth(-0.30, -0.16, y - edge) * smooth(1.66, 1.56, gap) * smooth(1.8, 2.3, x) * smooth(4.95, 4.7, x))[face], size, 512)  # 뿌리에서 눈알 쪽의 좁은 살까지만 칠한다. 위로 넓게 번지면 눈매가 갈색 띠로 보인다
        light = light + (np.array([0.012, 0.007, 0.006]) - light) * (v["liner"] * line)[..., None]
    if v["nook"]:  # 눈구석에서는 눈알보다 살이 앞에 있다. 그림은 누구나 같은 자리를 쓴다
        b, a = (np.mgrid[0:size, 0:size] + 0.5) / size
        a, b = np.abs(a - 0.5), np.abs(b - 0.3815)
        wet = v["nook"] * smooth(1.2, 0.8, b / (0.0018 + 0.0062 * np.clip((a - 0.072) / 0.016, 0, 1))) * smooth(0.0685, 0.0710, a) * smooth(0.094, 0.088, a)
        white = smooth(0.0765, 0.0835, a)[..., None]
        light = light + (np.array([0.30, 0.13, 0.11]) * (1 - white) + np.array([0.36, 0.315, 0.32]) * white - light) * wet[..., None]
        around = (a > 0.05) & (a < 0.094) & (b < 0.02)
        dry = np.where(around[..., None], np.maximum(rough, 140), rough)  # 둘레에 흩어진 젖은 점을 지우고 눈구석만 젖게 한다
        rough = np.round(dry + (45.0 - dry) * wet[..., None]).astype(np.uint8)
        tail = where(np.exp(-0.5 * (((x - 4.95) / 0.35) ** 4 + ((y + 0.05) / 0.40) ** 4)))  # 눈꼬리 살에 남은 젖은 점은 해를 받으면 흰 점으로 반짝인다
        rough = np.round(rough + np.maximum(140.0 - rough, 0) * np.clip(tail * 1.5, 0, 1)).astype(np.uint8)
    if v["under"]:  # 아래 속눈썹 밑의 살도 얇아 붉고 어둡다. 볼과 같은 빛이면 눈 밑이 하얗게 뜬다
        light = light * (1 - v["under"] * where(np.exp(-0.5 * (((x - 3.1) / 1.2) ** 4 + ((y + 1.0) / 0.27) ** 2))) * [0.32, 0.58, 0.62])
    return encoded(light), rough


def tint_eye(color, look):
    """눈 그림의 홍채를 물들인다. 결의 밝고 어두움은 남긴다. 홍채의 반지름은 그림의 0.155다."""
    v = {name: look.get(name, default) for name, (_, default) in MAKEUP.items()}
    if not (v["iris"] or v["ring"] or v["heart"]):
        return color
    light, size = linear(color[..., :3]), len(color)
    y, x = (np.mgrid[:size, :size] + 0.5) / size - 0.5
    r = np.hypot(x, y)
    inside, glow = smooth(0.172, 0.150, r), light @ [0.3, 0.6, 0.1]
    full = np.median(glow[(r > 0.07) & (r < 0.14)])
    steps = np.arange(0.058, 0.150, 0.006)
    ring = np.interp(r, steps, [np.median(glow[np.abs(r - a) < 0.004]) for a in steps])
    glow = glow * (full / ring) ** (0.9 * smooth(0.050, 0.062, r) * smooth(0.160, 0.146, r))  # 스캔한 홍채는 안쪽이 어둡고 동그란 띠가 겹쳐 있다. 띠를 고르고 바퀴살 같은 결만 남긴다
    glow = np.where(r > 0.135, np.minimum(glow, full), glow)  # 흰자의 밝기에 홍채 색을 입히면 테두리 밖에 푸른 띠가 돈다
    glow = full * (glow / full) ** 1.5  # 홍채의 실결을 또렷하게 한다. 물들이면 결이 묻혀 유리구슬 같다
    light = light + (np.array(v["irisColor"]) * (glow / full)[..., None] - light) * (v["iris"] * inside)[..., None]
    light = light + light * (v["heart"] * np.exp(-0.5 * ((r - 0.066) / 0.022) ** 2))[..., None] * [1.15, 0.62, 0.10]
    light = light * (1 - v["ring"] * smooth(0.108, 0.146, r) * smooth(0.180, 0.164, r))[..., None]  # 사람의 홍채는 바깥 4분의 1이 서서히 짙어진다
    return np.dstack([encoded(light), color[..., 3:]])
