"""MetaHuman에서 꺼낸 사람을 게임이 읽는 얼굴로 굽는다. numpy와 Pillow가 있어야 한다.

    python tools/face/build.py tools/face/hero.json <꺼낸 사람들의 폴더> <둘 폴더> [--hair 30000]
    python tools/face/build.py tools/face/folk/smith.json .face/folk assets/folk/smith --crowd

--crowd는 마을 사람처럼 조금 떨어져서 보는 얼굴을 가볍게 굽는다. 그림은 한 변을 반으로 줄이고, 머리칼의 수와 한 올의 점을 줄이고, face.bin 대신 줄여 묶은 face.gz를 둔다.

사람 파일(hero.json)에는 섞을 얼굴과 비중(faces), 살결과 눈과 가닥을 가져올 사람(skin, eyes, hair, brows, lashes. 빼면 비중이 가장 큰 얼굴),
좌우를 맞추는 정도(even), 그림에 맞춘 생김새(form: fit.py가 푼 통계 얼굴 모델의 계수), 평소 표정(rest: 릭의 조종과 세기), 눈 밑의 도톰한 주름을 펴는 정도(bags: 0..1), 화장(makeup: makeup.py의 MAKEUP), 머리 손질(style: style.py의 STYLE), 홍채를 키우는 비(iris)를 적는다.
꺼낸 사람들의 폴더에는 <이름>/parts가 있다. 둘 폴더에는 얼굴 그물, 표정, 가닥이 든 face.bin과 그 차례를 적은 face.json, 살결 그림이 놓인다. 읽는 쪽은 src/human/likeness.js다.
자리는 cm로 다루고, 두 눈알의 가운데가 게임의 눈 자리(EYE)에 오도록 키우고 옮긴다."""
import argparse
import gzip
import json
import os
from pathlib import Path

# numpy는 불러올 때 코어 수만큼 일꾼을 띄운다. 굽기 둘을 나란히 돌리면 서로 기다리느라 1분 일이 8분이 되고 다른 프로그램까지 늦춘다
os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")
import numpy as np  # noqa: E402
from PIL import Image, ImageFilter  # noqa: E402

from dna import Rig  # noqa: E402
from makeup import MAKEUP, crease, encoded, linear, paint, spread, tint_eye  # noqa: E402
from borrow import borrow  # noqa: E402
from model import MESHES, FaceModel  # noqa: E402
from parts import Skin, nearest, patch, read_strands  # noqa: E402
import bun  # noqa: E402
from sculpt import ease_bags, even as level, smooth  # noqa: E402
from style import STYLE, comb, fan, fuller, lower, pluck, restyle, trace

RIG = "G:/Epic/UE_5.9/Engine/Plugins/MetaHuman/MetaHumanCoreTechLib/Content/ArchetypeDNA/SKM_Face.dna"
EYE, HEAD_AT = np.array([3.15, 0.0, 7.0]), np.array([0.0, 166.8, 1.4])  # skeleton.js와 같다

# 게임이 다루는 표정. 이름마다 함께 움직일 릭의 조종과 세기다
EXPRESSIONS = {
    "blinkL": {"eyeBlinkL": 1}, "blinkR": {"eyeBlinkR": 1},
    "squint": {"eyeSquintInnerL": 1, "eyeSquintInnerR": 1},
    "cheek": {"eyeCheekRaiseL": 1, "eyeCheekRaiseR": 1},
    "wide": {"eyeWidenL": 1, "eyeWidenR": 1},
    "lookUp": {"eyeLookUpL": 1, "eyeLookUpR": 1}, "lookDown": {"eyeLookDownL": 1, "eyeLookDownR": 1},
    "lookLeft": {"eyeLookLeftL": 1, "eyeLookLeftR": 1}, "lookRight": {"eyeLookRightL": 1, "eyeLookRightR": 1},
    "browIn": {"browRaiseInL": 1, "browRaiseInR": 1},
    "browOutL": {"browRaiseOuterL": 1}, "browOutR": {"browRaiseOuterR": 1},
    "browDown": {"browDownL": 1, "browDownR": 1, "browLateralL": 0.6, "browLateralR": 0.6},
    "smileL": {"mouthCornerPullL": 1}, "smileR": {"mouthCornerPullR": 1},
    "press": {"mouthLipsPressL": 1, "mouthLipsPressR": 1},
    "jaw": {"jawOpen": 1},
    "nostril": {"noseNostrilDilateL": 1, "noseNostrilDilateR": 1},
}

SPARSE = 84  # 둘레 5mm 안을 지나는 올이 이보다 적으면 한 올씩 보인다(머리칼이 105000올일 때)
ROOTS = np.array([0.32, 0.34, 0.37])  # 이마 선 바로 위의 살이 머리칼의 그늘에 어두워지는 몫. 붉은빛만 덜 줄이면 성긴 올 사이가 주황색으로 비친다
IRIS = 0.62  # 그림에 그려진 홍채의 반지름(cm). gaze.wgsl의 IRIS와 같다
SOFT = 0.35  # 눈을 감을 때 이 얼굴의 생김새를 섞는 둘레(cm). 쌍꺼풀 주름의 너비보다 넓어야 주름이 펴진다
LID = 0.9  # 눈꺼풀의 높이를 잴 세 자리의 간격(cm). gaze.wgsl의 LID와 같다


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def ball(points):
    """점들에 가장 잘 맞는 공의 가운데와 반지름."""
    s = np.linalg.lstsq(np.c_[2 * points, np.ones(len(points))], (points ** 2).sum(1), rcond=None)[0]
    return s[:3], float(np.sqrt(s[3] + s[:3] @ s[:3]))


def normals(points, triangles, same):
    """점마다의 방향. same이 같은 점은 무늬의 이음매로 갈라졌을 뿐 한 자리다."""
    a, b, c = (points[triangles[:, k]] for k in range(3))
    face, total = np.cross(b - a, c - a), np.zeros((same.max() + 1, 3))
    for k in range(3):
        np.add.at(total, same[triangles[:, k]], face)
    return unit(total)[same]


def outward(points, triangles, centre):
    """삼각형의 앞면이 바깥을 보게 차례를 고친다."""
    a, b, c = (points[triangles[:, k]] for k in range(3))
    facing = (np.cross(b - a, c - a) * (a - centre)).sum(1).sum()
    return triangles if facing > 0 else triangles[:, ::-1]


class Match:
    """얼굴의 칸 하나를 릭의 그물과 무늬 좌표로 짝짓는다. 두 자료의 무늬 좌표는 위아래가 뒤집혀 있다."""

    def __init__(self, skin, rig, word):
        self.name = f"{word}_lod0_mesh"
        self.ids, self.triangles = skin.part(word)
        mesh = rig.mesh[self.name]
        flat = mesh["uv"] * [1, -1] + [0, 1]
        found, gap = nearest(np.c_[flat, np.zeros(len(flat))], np.c_[skin.uv[self.ids], np.zeros(len(self.ids))], 1)
        if (good := (gap[:, 0] < 2e-3).mean()) < 0.98:
            raise ValueError(f"{word}: 릭과 무늬 좌표가 맞는 점이 {good:.1%}뿐이다")
        owner = np.zeros(len(flat), int)
        owner[mesh["corners"][1]] = mesh["corners"][0]
        self.rig = owner[found[:, 0]]
        self.uv = skin.uv[self.ids]
        self.same = np.unique(self.rig, return_inverse=True)[1]


def follows(rig, name):
    """점마다 가슴, 목, 머리 뼈를 따르는 비중. 얼굴 속 마디는 그 마디가 달린 몸의 마디로 거슬러 올라가 센다."""
    kind = []
    for i, joint in enumerate(rig.joints):
        up = int(rig.parent[i])
        own = {"head": (0, 0, 1), "neck_02": (0, 0.5, 0.5), "neck_01": (0.15, 0.85, 0)}.get(joint)
        kind.append(own or (kind[up] if up < i and joint.startswith("FACIAL") else (1, 0, 0)))
    kind = np.array(kind, float)
    return np.array([(kind[j] * w[:, None]).sum(0) / w.sum() for w, j in rig.mesh[name]["weights"]])


def soften(rest, step, arch_rest, own, own_step, own_arch, centre):
    """눈을 감을 때 살이 놓일 곳. 감은 눈꺼풀은 매끈하므로 이 얼굴이 릭의 원래 얼굴과 다른 만큼을 둘레에서 고르게 섞어 얹는다.

    뜬 눈의 다른 만큼을 그대로 실으면 쌍꺼풀의 깊은 주름이 눈꺼풀과 함께 내려와 접히고, 눈구석의 붉은 살이 밖으로 삐져나온다.
    rest, step, arch_rest는 옮길 점이고 own은 섞을 때 보는 얼굴 살의 점이다."""
    shut, own_shut = arch_rest + step, own_arch + own_step
    near = np.linalg.norm(own - centre, axis=1) < 4.5
    part = np.where((np.linalg.norm(rest - centre, axis=1) < 4) & (np.linalg.norm(step, axis=1) > 1e-4))[0]
    ids, gap = nearest(own_shut[near], shut[part], min(64, int(near.sum())))
    bell = np.exp(-0.5 * (gap / SOFT) ** 2) + 1e-9
    even = ((own - own_arch)[near][ids] * (bell / bell.sum(1, keepdims=True))[..., None]).sum(1)
    placed, share = rest + step, smooth(0.03, 0.30, np.linalg.norm(step[part], axis=1))[:, None]
    placed[part] += (even - (rest - arch_rest)[part]) * share
    return placed


def close(rest, shut, arch_rest, arch_shut, centre, radius, cornea):
    """감은 눈의 두 눈꺼풀이 꼭 맞닿게 한다. 릭의 원래 얼굴에서 맞닿던 점끼리 이 얼굴에서도 만나게 위 눈꺼풀을 더 옮긴다.

    맞추기 전과 뒤의 가장 큰 어긋남, 그리고 위아래 눈꺼풀 가장자리에서 눈동자의 오른쪽, 앞, 왼쪽에 놓인 점의 번호를 돌려준다."""
    moved = arch_shut - arch_rest
    upper, lower = np.where(moved[:, 1] < -0.45)[0], np.where((moved[:, 1] > -0.30) & (np.linalg.norm(arch_rest - arch_rest[np.argmin(moved[:, 1])], axis=1) < 3))[0]
    ids, gap = nearest(arch_shut[lower], arch_shut[upper], 1)
    touch = gap[:, 0] < 0.07
    up, low = upper[touch], lower[ids[touch, 0]]
    miss = (shut[low] - shut[up]) - (arch_shut[low] - arch_shut[up])
    travel = np.linalg.norm(shut - rest, axis=1)
    part = np.where(travel > 1e-4)[0]
    away = np.abs(rest[part][:, None, 0] - rest[up][None, :, 0])
    weight = np.exp(-(away / 0.12) ** 2) + 1e-9
    weight /= weight.sum(1, keepdims=True)
    share = smooth(0.15, 0.95, travel[part] / (weight @ travel[up])) * (moved[part, 1] < 0)
    shut[part] += (weight @ miss) * share[:, None]
    ray = shut[part] - centre  # 눈알 속으로 파고든 살은 눈알 밖으로 밀어낸다. 앞쪽은 볼록한 각막이 눈길을 따라 돌아다니므로 그 높이까지 민다
    far = np.linalg.norm(ray, axis=1, keepdims=True)
    clear = radius + (cornea - radius) * smooth(0.5, 0.8, ray[:, 2:] / far) + 0.05
    shut[part] = np.where((far < clear) & (ray[:, 2:] > 0), centre + ray / far * clear, shut[part])
    after = (shut[low] - shut[up]) - (arch_shut[low] - arch_shut[up])
    lids = [[int(ids[np.argmin(np.abs(rest[ids, 0] - centre[0] - x))]) for x in (-LID, 0, LID)] for ids in (up, low)]
    return float(np.linalg.norm(miss, axis=1).max()), float(np.linalg.norm(after, axis=1).max()), lids


def seen(points, blockers, directions, cell=0.12, slack=0.25):
    """points에서 directions의 각 방향으로 가려지지 않고 내다보이는지. blockers는 겉을 촘촘히 덮은 점이다."""
    result = np.zeros((len(points), len(directions)), bool)
    for i, d in enumerate(directions):
        x = unit(np.cross(d, [0.3, 0.9, 0.31]))
        frame = np.stack([x, np.cross(d, x)], 1)
        low = blockers @ frame
        origin = low.min(0) - 1
        size = ((low.max(0) - origin) / cell).astype(int) + 2
        depth = np.full(size.prod(), -1e9)
        spot = ((low - origin) / cell).astype(int)
        np.maximum.at(depth, spot[:, 0] * size[1] + spot[:, 1], blockers @ d)
        here = np.clip(((points @ frame - origin) / cell).astype(int), 0, size - 1)
        result[:, i] = points @ d > depth[here[:, 0] * size[1] + here[:, 1]] - slack
    return result


def ahead(points, uv):
    """눈동자(그림의 한가운데)가 똑바로 앞을 보게 눈알을 돌리는 행렬. 꺼낸 눈알은 바깥을 5도쯤 보고 있는데, 게임은 눈동자가 앞을 본다고 치고 눈길을 돌린다."""
    near = (np.hypot(*(uv - 0.5).T) < 0.1) & (points[:, 2] > 0)
    x = unit((np.linalg.lstsq(np.c_[uv[near] - 0.5, np.ones(near.sum())], points[near], rcond=None)[0])[2])
    axis, cos = np.cross(x, [0, 0, 1]), x[2]
    k = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return (np.eye(3) + k + k @ k / (1 + cos)).T


def unpainted(color):
    """어깨에서 칠해지지 않은 회색 자리. 살은 채도가 있어 회색과 뚜렷이 갈린다. 경계에 섞인 색까지 넉넉히 잡는다."""
    grey = np.ptp(color.astype(int), axis=2) < 40
    grey[: int(len(grey) * 0.85)] = False
    return np.asarray(Image.fromarray(grey).convert("L").filter(ImageFilter.MaxFilter(9))) > 0


TILES = 44  # MetaHuman의 살결 그림에 박힌 결 조각이 한 변에서 되풀이되는 횟수


def untile(image):
    """한 변에 TILES번 되풀이되는 결 조각을 걷어 낸다. 가까이서 천을 짠 무늬로 보인다. 잔결은 셰이더가 되풀이 없이 더한다.

    고친 그림과, 되풀이가 둘레의 결보다 몇 배 센지를 고치기 전과 뒤로 돌려준다."""
    size = len(image)
    k = np.round(np.fft.fftfreq(size, 1 / size)).astype(int)
    near = np.abs(k - np.round(k / TILES) * TILES) <= 2  # 얼굴의 자리마다 세기가 달라 이웃한 주기로 조금 번져 있다
    high = np.abs(k) >= TILES * 2
    comb = near[:, None] & near[None] & (high[:, None] | high[None])
    steps = np.arange(4, 20) * TILES
    out, ratio = [], []
    for c in range(image.shape[2]):
        wave = np.fft.fft2(image[..., c].astype(np.float32))
        level = np.median(np.abs(wave[steps[0] : steps[-1], steps[0] : steps[-1]]))
        ratio.append(np.median(np.abs(wave[np.ix_(steps, steps)])) / level)
        wave[comb] *= np.minimum(1, level / np.maximum(np.abs(wave[comb]), 1e-6))
        ratio.append(np.median(np.abs(wave[np.ix_(steps, steps)])) / level)
        out.append(np.fft.ifft2(wave).real)
    return np.clip(np.round(np.stack(out, 2)), 0, 255).astype(np.uint8), max(ratio[0::2]), max(ratio[1::2])


def match(color, share=0.7):
    """얼굴에만 바른 밝은 화장 때문에 목과 귀, 이마 가장자리와 갈리는 색을 얼굴 쪽으로 당긴다. 넓은 색만 옮기고 결과 잔무늬는 둔다.

    고친 그림과, 고치기 전과 뒤의 얼굴과 목의 색 차이(선형 색의 비, 로그)를 돌려준다."""
    size = len(color)
    v, u = np.mgrid[:size, :size] / size
    inside = np.hypot((u - 0.5) / 0.34, (v - 0.5) / 0.30)
    skin = smooth(1.0, 1.35, np.hypot(np.minimum(u, 1 - u) / 0.135, v / 0.165))  # 입속은 그림의 두 위 모서리에 있다
    light = linear(color)
    tone = np.median(light[(inside < 0.75) & (np.abs(u - 0.5) < 0.12) & ((v < 0.36) | (v > 0.66))], 0)  # 눈과 볼연지, 입술을 비켜 이마와 턱에서 고른다
    small = 64
    shrink = lambda a: a.reshape(small, size // small, small, size // small, -1).mean((1, 3))  # noqa: E731
    keep = shrink(skin.astype(np.float32))
    bell = np.exp(-0.5 * (np.subtract.outer(np.arange(small), np.arange(small)) / 1.5) ** 2)
    blur = lambda a: np.einsum("ij,kl,jlc->ikc", bell, bell, a)  # noqa: E731
    wide = blur(shrink(light * skin[..., None])) / np.maximum(blur(keep), 1e-3)
    wide = np.stack([np.asarray(Image.fromarray(wide[..., k].astype(np.float32)).resize((size, size), Image.BICUBIC)) for k in range(3)], 2)
    weight = smooth(0.75, 1.05, inside) * skin * share
    new = light * (tone / np.maximum(wide, 1e-3)) ** weight[..., None]
    neck = (np.abs(u - 0.5) < 0.2) & (v > 0.84) & (v < 0.89)
    gap = lambda a: float(np.abs(np.log(np.median(a[neck], 0) / tone)).max())  # noqa: E731
    return encoded(new), gap(light), gap(new)


def cover_scalp(roots, share, edge=0.55, size=2048, small=256):
    """머리칼 뿌리가 얼마나 빽빽한지를 살결 그림의 자리로 옮긴다. 1이면 두피가 머리칼 빛으로 덮인다. share는 올마다 얼마로 칠지, edge는 칠하기 시작하는 빽빽함이다."""
    spot = np.clip((roots * small).astype(int), 0, small - 1)
    grid = np.bincount(spot[:, 1] * small + spot[:, 0], weights=share, minlength=small * small).reshape(small, small).astype(np.float64)
    bell = np.exp(-0.5 * (np.subtract.outer(np.arange(small), np.arange(small)) / 2.0) ** 2)
    grid = bell @ grid @ bell
    cover = smooth(edge, 1.0, grid / np.percentile(grid[grid > 0.5], 60))
    return np.clip(np.asarray(Image.fromarray(cover.astype(np.float32)).resize((size, size), Image.BICUBIC)), 0, 1)


def hairline(points, uv, line, size=2048):
    """(두피를 머리칼 빛으로 칠해도 되는 정도, 살빛을 어둡게 할 정도) 그림. 이마 선에서는 올이 성겨 살이 비친다. 선의 바로 위까지 칠하면 이마에 뿌연 띠를 두른 듯하다."""
    aside = np.abs(points[:, 0])
    rise = points[:, 1] - np.interp(aside, *np.array(line, float).T)
    front = smooth(2.5, 4.5, points[:, 2])
    middle = smooth(1.3, 0.3, aside)  # 가르마의 끝에서는 두 갈래로 갈라지는 올 사이로 살이 뾰족하게 드러난다
    allow, shade = 1 - front * smooth(1.0 - 0.4 * middle, 0.15 - 0.15 * middle, rise), front * smooth(-0.1, 0.8, rise)
    return tuple(np.clip(spread(uv, value, size), 0, 1) for value in (allow, shade))


def globe(count):
    """공 위에 고르게 놓인 방향들."""
    k = np.arange(count) + 0.5
    y, turn = 1 - 2 * k / count, k * np.pi * (1 + 5 ** 0.5)
    r = np.sqrt(1 - y * y)
    return np.stack([r * np.cos(turn), y, r * np.sin(turn)], 1)


def cover(points, triangles, each=6, seed=3):
    """삼각형마다 점을 뿌려 겉을 덮는다."""
    r = np.random.default_rng(seed).random((len(triangles), each, 2))
    r = np.where(r.sum(2, keepdims=True) > 1, 1 - r, r)
    a, b, c = (points[triangles[:, k]][:, None] for k in range(3))
    return (a + (b - a) * r[..., :1] + (c - a) * r[..., 1:]).reshape(-1, 3)


def thickness(points, normal, triangles, chosen, reach=2.6):
    """chosen 점에서 살 속으로 나아가 맞은편 살갗에 닿기까지의 거리(cm). 귀와 콧방울처럼 얇은 곳만 잰다."""
    result = np.full(len(points), 9.0)
    corner = points[triangles]
    box = np.floor(points[chosen] / 1.5).astype(int)
    for spot in np.unique(box, axis=0):  # 가까운 점끼리 묶어 둘레의 삼각형만 본다
        ids = chosen[(box == spot).all(1)]
        near = corner[(np.abs(corner[:, 0] - (spot + 0.5) * 1.5) < reach + 0.75).all(1)].astype(np.float32)
        a, e1, e2 = near[:, 0], near[:, 1] - near[:, 0], near[:, 2] - near[:, 0]
        d = -normal[ids].astype(np.float32)[:, None]
        h = np.cross(d, e2)
        det = (e1 * h).sum(2)
        det = np.where(np.abs(det) < 1e-9, 1e-9, det)
        s = points[ids].astype(np.float32)[:, None] - a
        u = (s * h).sum(2) / det
        q = np.cross(s, e1)
        v, t = (q * d).sum(2) / det, (e2 * q).sum(2) / det
        result[ids] = np.where((u >= 0) & (v >= 0) & (u + v <= 1) & (t > 0.03), t, 9.0).min(1)
    return result


# ── 가닥 ────────────────────────────────────────────────────────────────
def even(points, counts, chosen, size):
    """고른 가닥을 점 size개로 고르게 다시 나눈다."""
    start = np.concatenate([[0], np.cumsum(counts)[:-1]])
    out = np.empty((len(chosen), size, 3))
    for row, i in enumerate(chosen):
        p = points[start[i]:start[i] + counts[i]]
        way = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        out[row] = np.stack([np.interp(np.linspace(0, way[-1], size), way, p[:, k]) for k in range(3)], 1)
    return out


def transplant(strands, origin, skin, head):
    """원형 머리에 난 가닥을 새 얼굴의 같은 자리로 옮긴다. 뿌리는 둘레의 살을, 멀어질수록 넓은 둘레의 평균을 따른다."""
    source_ids, _ = origin.part(next(iter(origin.sections)))
    zero = lambda uv: np.c_[uv, np.zeros(len(uv))]  # noqa: E731
    match, gap = nearest(zero(skin.uv[head.ids]), zero(origin.uv[source_ids]), 1)
    ok = gap[:, 0] < 1e-3
    if ok.mean() < 0.95:
        raise ValueError(f"가닥이 난 머리와 새 얼굴이 맞는 점이 {ok.mean():.1%}뿐이다")
    source, target = origin.points[source_ids[ok]], skin.points[head.ids[match[ok, 0]]]
    a, b = source - source.mean(0), target - target.mean(0)
    left, stretch, right = np.linalg.svd(a.T @ b)
    turn = (left @ right).T
    size = stretch.sum() / (a ** 2).sum()
    move = lambda p: (p - source.mean(0)) @ turn.T * size + target.mean(0)  # noqa: E731
    strands, source = move(strands.reshape(-1, 3)).reshape(strands.shape), move(source)
    shift, roots = target - source, strands[:, 0]
    ids, gaps = nearest(source, roots, 24)
    if np.median(gaps[:, 0]) > 1:
        raise ValueError(f"가닥의 뿌리가 얼굴에서 {np.median(gaps[:, 0]):.1f}cm 떨어져 있다")
    weight = 1 / (gaps + 0.05) ** 2
    near = (shift[ids] * weight[..., None]).sum(1) / weight.sum(1)[:, None]
    wide = shift[nearest(source, roots[::max(1, len(roots) // 500)], 400)[0]].mean(1)[nearest(roots[::max(1, len(roots) // 500)], roots, 1)[0][:, 0]]
    blend = np.exp(-(np.linalg.norm(strands - roots[:, None], axis=2) / 6) ** 2)[..., None]
    return strands + near[:, None] * blend + wide[:, None] * (1 - blend)


def crowd(places, cell=0.5, fine=4):
    """가닥마다 그 둘레 cell cm 안을 지나는 가닥의 수(가운데값)."""
    t = (np.arange(fine) / fine).astype(np.float32)[:, None]
    p = places.astype(np.float32)
    p = (p[:, :-1, None] * (1 - t) + p[:, 1:, None] * t).reshape(len(p), -1, 3)
    spot = ((p - p.min((0, 1))) / cell).astype(np.int64) + 1
    size = spot.max((0, 1)) + 2
    key = (spot[..., 0] * size[1] + spot[..., 1]) * size[2] + spot[..., 2]
    fresh = np.ones(key.shape, bool)
    fresh[:, 1:] = key[:, 1:] != key[:, :-1]
    grid = np.bincount(key[fresh], minlength=size.prod()).reshape(size).astype(np.float32)
    grid = grid / 2 + sum(np.roll(grid, d, axis) for axis in range(3) for d in (-1, 1)) / 12
    return np.median(grid.ravel()[key], 1)


CROWD = {"hair": 14000, "dots": 12, "side": 1024, "beard": 7000}  # --crowd로 구울 때의 머리칼 수, 한 올의 점, 그림 한 변, 수염의 수


def groom(folder, info, skin, head, count, size, seed):
    """가닥 묶음 하나. 자료의 길은 parts 폴더에서 센다. (가닥마다 점 자리, 남긴 만큼 굵게 한 폭 cm, 뿌리에서 끝까지의 굵기)"""
    counts, points, radius = read_strands(folder / info["strands"])
    rng = np.random.default_rng(seed)
    chosen = rng.permutation(np.where(counts > 1)[0])[:count]  # 뒤섞어 두면 앞에서부터 잘라도 고르게 준다
    places = transplant(even(points, counts, chosen, size), Skin(folder / info["origin"]), skin, head)
    start = np.concatenate([[0], np.cumsum(counts)[:-1]])
    thick = np.array([radius[start[i]:start[i] + counts[i]].max() for i in chosen]) * 2
    print(f"  가닥 {len(counts)}개에서 {len(chosen)}개, 지름 {np.median(thick) * 1e4:.0f}µm, 길이 {np.median(np.linalg.norm(np.diff(places, axis=1), axis=2).sum(1)):.1f}cm")
    return places, thick, len(counts) / len(chosen)


# ── 저장 ────────────────────────────────────────────────────────────────
class Store:
    def __init__(self):
        self.blob, self.index = bytearray(), {}

    def put(self, name, array, kind):
        array = np.ascontiguousarray(array.astype(kind))
        self.blob += b"\0" * (-len(self.blob) % 4)
        self.index[name] = {"at": len(self.blob), "type": kind, "count": int(array.size)}
        self.blob += array.tobytes()


def snorm(v, top=1.0):
    return np.round(np.clip(v / top, -1, 1) * 32767)


def picture(path):
    return np.asarray(Image.open(path).convert("RGB"))


def read_person(path):
    """사람 파일을 읽고 모르는 이름을 거른다."""
    who = json.loads(path.read_text(encoding="utf-8"))
    known = {"": {"faces", "skin", "eyes", "hair", "brows", "lashes", "even", "form", "sheet", "rest", "makeup", "style", "iris", "level", "bags"}, "makeup": set(MAKEUP), "style": set(STYLE)}
    for at, names in known.items():
        if unknown := sorted(set(who if at == "" else who.get(at, {})) - names):
            raise ValueError(f"{path}{at and '의 ' + at}: 모르는 이름 {unknown}")
    return who


def blend(who, people, rig, words):
    """얼굴을 섞고 그림에 맞춘 만큼 옮겨 게임의 자리에 놓는다. (얼굴, 칸마다의 짝, 두 눈알, 원형의 배율, 원형의 두 눈 가운데)를 돌려준다."""
    faces = {name: Skin(people / name / "parts" / "Face.skin") for name in who["faces"]}
    base = max(who["faces"], key=who["faces"].get)
    skin, total = faces[base], sum(who["faces"].values())
    for name, face in faces.items():
        if not np.array_equal(face.uv, skin.uv):
            raise ValueError(f"{name}과 {base}의 그물이 달라 섞을 수 없다")
    part = {w: Match(skin, rig, w) for w in words}
    sclera = {w: np.hypot(*(part[w].uv - 0.5).T) > 0.2 for w in ("eyeLeft", "eyeRight")}  # 각막은 볼록하므로 흰자로만 잰다
    both = lambda get: [ball(get(w)[sclera[w]])[0] for w in sclera]  # noqa: E731
    left, right = both(lambda w: rig.mesh[part[w].name]["points"][part[w].rig])
    canon, arch_size = (left + right) / 2, EYE[0] * 2 / (left[0] - right[0])
    mixed, arch = {w: 0 for w in words}, {w: (rig.mesh[part[w].name]["points"][part[w].rig] - canon) * arch_size + [0, 0, EYE[2]] for w in words}
    for name, share in who["faces"].items():
        points = faces[name].points
        left, right = both(lambda w: points[part[w].ids])
        size = EYE[0] * 2 / (left[0] - right[0])
        for w in words:
            mixed[w] = mixed[w] + share / total * ((points[part[w].ids] - (left + right) / 2) * size + [0, 0, EYE[2]])
    twin = {"eyeLeft": "eyeRight", "eyeRight": "eyeLeft"}
    mixed = {w: level(mixed[w], arch[w], mixed[twin.get(w, w)], arch[twin.get(w, w)], who.get("even", 0)) for w in words}
    if who.get("form"):
        model, step = FaceModel(), {}
        for w in words:
            if w in MESHES:
                step[w] = model.shift(w, who["form"])[part[w].rig] * arch_size
        ids, gap = nearest(arch["head"], arch["cartilage"], 6)  # 눈구석의 붉은 살은 모델에 없다. 둘레의 살을 따라 옮긴다
        share = 1 / (gap + 0.02)
        step["cartilage"] = (step["head"][ids] * (share / share.sum(1, keepdims=True))[..., None]).sum(1)
        left, right = both(lambda w: mixed[w] + step[w])
        size, middle = EYE[0] * 2 / (left[0] - right[0]), (left + right) / 2
        for w in words:
            moved = (mixed[w] + step[w] - middle) * size + [0, 0, EYE[2]] - mixed[w]
            mixed[w] = mixed[w] + moved * (smooth(-19, -13.5, arch[w][:, 1])[:, None] if w == "head" else 1)  # 목은 몸과 이어지므로 두고 본다
    rest = rig.pose(who.get("rest", {}))
    for w in words:
        skin.points[part[w].ids] = mixed[w] + (0 if w in sclera else rest[part[w].name][part[w].rig] * arch_size)
        part[w].arch = arch[w]
    if who.get("bags"):
        skin.points[part["head"].ids] = ease_bags(skin.points[part["head"].ids], arch["head"], who["bags"])
    eyes = [ball(skin.points[part[w].ids[sclera[w]]]) for w in sclera]
    return skin, part, eyes, arch_size, canon


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("person", type=Path)
    ask.add_argument("people", type=Path)
    ask.add_argument("out", type=Path)
    ask.add_argument("--hair", type=int, default=30000, help="남길 머리카락의 수")
    ask.add_argument("--rig", default=RIG)
    ask.add_argument("--crowd", action="store_true", help="마을 사람용으로 가볍게 굽는다")
    o = ask.parse_args()
    if o.crowd:
        o.hair = min(o.hair, CROWD["hair"])
    who = read_person(o.person)
    source = lambda what: o.people / who.get(what, max(who["faces"], key=who["faces"].get)) / "parts"  # noqa: E731
    rig, words = Rig(o.rig), ("head", "cartilage", "teeth", "eyeLeft", "eyeRight")
    o.out.mkdir(parents=True, exist_ok=True)
    store = Store()
    skin, part, eyes, arch_size, canon = blend(who, o.people, rig, words)
    arch = lambda p: (p - canon) * arch_size + [0, 0, EYE[2]]  # noqa: E731

    moves = {name: rig.pose(values) for name, values in EXPRESSIONS.items()}
    whole, lids = {}, {}
    for w in words:
        m = part[w]
        points = skin.points[m.ids]
        triangles = outward(points, m.triangles, points.mean(0))
        stages = []
        for name in EXPRESSIONS:
            step = moves[name][m.name][m.rig] * arch_size
            shut = points + step
            if w in ("head", "cartilage") and name.startswith("blink"):
                c, r = eyes[name == "blinkR"]
                skull = part["head"]
                own, own_step, own_arch = skin.points[skull.ids], moves[name][skull.name][skull.rig] * arch_size, arch(rig.mesh[skull.name]["points"][skull.rig])
                shut = soften(points, step, arch(rig.mesh[m.name]["points"][m.rig]), own, own_step, own_arch, c)
                bulge = np.linalg.norm(skin.points[part["eyeRight" if name == "blinkR" else "eyeLeft"].ids] - c, axis=1).max()
                if w == "head":
                    base = arch(rig.mesh[m.name]["points"][m.rig])
                    before, after, lids[name] = close(points, shut, base, base + step, c, r, bulge)
                    print(f"  {name}: 두 눈꺼풀의 어긋남 {before:.3f} → {after:.3f}cm, 뜬 눈의 위아래 {[np.round(points[ids, 1] - c[1], 2).tolist() for ids in lids[name]]}")
            stages.append(shut)
        whole[w] = dict(points=points, triangles=triangles, stages=stages, normal=normals(points, triangles, m.same), same=m.same, uv=m.uv)

    # 얼굴 살과 눈구석의 붉은 살을 한 그물로 잇는다
    head, nook = whole["head"], whole["cartilage"]
    for place in (nook["points"], *nook["stages"]):  # 두 살이 거의 같은 자리에 겹쳐 있다. 그대로 두면 번갈아 비쳐 눈구석이 얼룩진다
        place -= 0.06 * nook["normal"]
    points = np.concatenate([head["points"], nook["points"]])
    triangles = np.concatenate([head["triangles"], nook["triangles"] + len(head["points"])])
    same = np.concatenate([head["same"], nook["same"] + head["same"].max() + 1])
    normal = normals(points, triangles, same)
    sky = globe(96)
    skirt = cover(points, triangles)
    facing = lambda n: np.maximum(n @ sky.T, 0)  # noqa: E731
    open_ = (seen(points + normal * 0.05, skirt, sky) * facing(normal)).sum(1) / facing(normal).sum(1)
    lidded = sum((np.concatenate([a, b]) - points for a, b in zip(head["stages"][:2], nook["stages"][:2])), points)  # 두 눈을 감은 얼굴. 접혀 있던 눈꺼풀이 펴지면 그늘도 걷힌다
    over = normals(lidded, triangles, same)
    open_shut = (seen(lidded + over * 0.05, cover(lidded, triangles), sky) * facing(over)).sum(1) / facing(over).sum(1)
    thin = np.where((np.abs(points[:, 0]) > 6.0) & (np.abs(points[:, 1]) < 5) & (points[:, 2] < 3) | (np.abs(points[:, 0]) < 2.4) & (points[:, 1] > -6) & (points[:, 1] < -0.5) & (points[:, 2] > 8.5))[0]
    thick = thickness(points, normal, triangles, thin)
    bone = np.concatenate([follows(rig, part[w].name)[part[w].rig] for w in ("head", "cartilage")])
    store.put("head.p", (points + HEAD_AT) / 100, "<f4")
    store.put("head.n", np.c_[snorm(normal), snorm(open_)], "<i2")
    store.put("head.uv", np.concatenate([head["uv"], nook["uv"]]), "<f4")
    store.put("head.bone", np.round(bone * 255), "u1")
    fold, bare = crease(part["head"].arch, who.get("makeup", {})), np.zeros(len(nook["points"]))
    store.put("head.mark", np.round(np.c_[np.clip(thick / 2.4, 0, 1), np.r_[0 * fold, bare + 1], np.r_[fold, bare], open_shut] * 255), "u1")
    store.put("head.index", triangles, "<u4")

    def morph(name, points, normal, triangles, same, stages):
        reach, rows = [], []
        for shut in stages:
            step, turn = shut - points, normals(shut, triangles, same) - normal
            turn[np.linalg.norm(step, axis=1) < 1e-4] *= 0
            top = max(np.abs(step).max(), 1e-6)
            reach.append(top / 100)
            rows.append(np.c_[snorm(step, top), snorm(turn, 2)])
        store.put(name, np.stack(rows, 1), "<i2")
        return reach

    reach = {"head": morph("head.morph", points, normal, triangles, same, [np.concatenate([a, b]) for a, b in zip(head["stages"], nook["stages"])])}
    t = whole["teeth"]
    store.put("teeth.p", (t["points"] + HEAD_AT) / 100, "<f4")
    store.put("teeth.n", np.c_[snorm(t["normal"]), np.full(len(t["points"]), 32767)], "<i2")
    store.put("teeth.uv", t["uv"], "<f4")
    store.put("teeth.index", t["triangles"], "<u4")
    reach["teeth"] = morph("teeth.morph", t["points"], t["normal"], t["triangles"], t["same"], t["stages"])
    for w in ("eyeLeft", "eyeRight"):
        e = whole[w]
        c = eyes[w == "eyeRight"][0]
        turn_ = ahead(e["points"] - c, e["uv"])
        store.put(f"{w}.p", ((e["points"] - c) @ turn_ + c + HEAD_AT) / 100, "<f4")
        store.put(f"{w}.n", np.c_[snorm(e["normal"] @ turn_), np.full(len(e["points"]), 32767)], "<i2")
        store.put(f"{w}.uv", e["uv"], "<f4")
        store.put(f"{w}.index", e["triangles"], "<u4")
        print(f"  {w}: 가운데 {c.round(3)}, 반지름 {eyes[w == 'eyeRight'][1]:.3f}")

    # 눈길 표정 하나가 눈알을 몇 라디안 돌린 것에 맞는지 잰다
    m, turn = part["eyeLeft"], {}
    ball_points = rig.mesh[m.name]["points"]
    spin = ball_points - ball_points.mean(0)
    for name in ("lookUp", "lookDown", "lookLeft", "lookRight"):
        moved = ball_points + moves[name][m.name]
        left_, _, right_ = np.linalg.svd(spin.T @ (moved - moved.mean(0)))
        turn[name] = float(np.arccos(np.clip((np.trace((left_ @ right_).T) - 1) / 2, -1, 1)))
    print("눈길(도)", {k: round(np.degrees(v), 1) for k, v in turn.items()})

    # 가닥. 눈썹과 속눈썹은 가장 가까운 살의 점을 따라다닌다
    grooms, grown, scalp = {}, {}, None

    def keep(key, places, wide, spare, color, buried):
        grooms[key] = {"strands": len(places), "points": places.shape[1], "spare": spare, "color": color}
        store.put(f"{key}.p", snorm(places, 80), "<i2")
        store.put(f"{key}.info", np.c_[wide / 100, np.clip(buried, 0, 1)], "<f4")

    grown_from = json.loads((source("hair") / "parts.json").read_text(encoding="utf-8"))["grooms"]
    for kind, count, dots in (("Hair", None, CROWD["dots"] if o.crowd else 24), ("Eyebrows", 4000, 6), ("Eyelashes", 4000, 7)):
        print(kind)
        key = {"Hair": "hair", "Eyebrows": "brows", "Eyelashes": "lashes"}[kind]
        info = json.loads((source(key) / "parts.json").read_text(encoding="utf-8"))["grooms"][kind]
        places, wide, spare = groom(source(key), info, skin, part["head"], count, dots, 7)
        if kind == "Eyebrows" and who.get("style", {}).get("pluck"):
            places, wide = pluck(places, wide, who["style"]["pluck"])
        if kind == "Eyebrows" and who.get("style", {}).get("fuller"):
            places, wide = fuller(places, wide, who["style"]["fuller"])
        if kind == "Eyebrows" and who.get("style", {}).get("grain"):
            places = comb(places, points, who["style"]["grain"])
        if kind == "Eyebrows" and who.get("style", {}).get("line"):
            places, wide = trace(places, wide, points, who["style"]["line"], np.radians(who.get("level", 0)))
        if kind == "Eyelashes":
            wide = lower(places, wide, who.get("style", {}).get("lower", 1), who.get("style", {}).get("upper", 1))
        if kind == "Eyelashes" and who.get("style", {}).get("lash"):
            places, wide = fan(places, wide, who["style"]["lash"], who["style"]["under"], who["style"].get("lashes", 0), who["style"].get("hem"))
        if kind != "Hair":
            keep(key, places, wide, spare, info["color"], np.full(len(places), 0.3))
            grown[key] = nearest(points, places[:, 0], 1)[0][:, 0]
            store.put(f"{key}.root", grown[key], "<u4")
            continue
        if who.get("style", {}).get("bun"):
            places, wide, fine = bun.updo(places, wide, points[:len(head["points"])], part["head"].triangles)
            bare = fine  # 넘긴 머리는 이마 선의 잔머리 밑이 비쳐 보인다
        else:
            places, fine, bare = restyle(places, who.get("style", {})), np.ones(len(places)), 0
        # 이마의 잔머리와 가르마, 흘러내린 올은 한 올씩 보이므로 솎지 않고 따로 둔다. 나머지는 솎은 만큼 굵게 한다
        loose = np.zeros(len(places), bool) if o.crowd else crowd(places) < SPARSE * len(places) / 105000
        thick = np.where(~loose)[0][: o.hair]
        spare = (~loose).sum() / len(thick)
        kept = places[thick]
        # 턱수염과 콧수염. 난 살을 따라 움직인다
        bristles = [groom(source("hair"), grown_from[k], skin, part["head"], CROWD["beard"], 8, 11) for k in ("Beard", "Mustache") if k in grown_from]
        whiskers = np.concatenate([np.zeros((0, 8, 3)), *(b[0] for b in bristles)])
        above = np.concatenate([kept.reshape(-1, 3), whiskers.reshape(-1, 3), cover(head["points"], part["head"].triangles)])  # 살을 빼면 이마 선의 올은 얼굴 쪽이 뚫린 것으로 세어 환해진다
        buried = lambda p: np.round(np.clip(1 - seen(p.reshape(-1, 3), above, globe(48), cell=0.35, slack=0.35).mean(1) * 2, 0, 1) * 255)  # noqa: E731  긴 올은 정수리에서는 겉에, 등에서는 속에 있으므로 점마다 잰다
        print(f"  성긴 올 {loose.sum()}개, 빽빽한 올은 {(~loose).sum()}개 가운데 {len(thick)}개")
        keep("hair", kept, wide[thick] * (np.sqrt(spare) if o.crowd else 1), spare, info["color"], np.zeros(len(kept)))
        store.put("hair.shade", buried(kept), "u1")
        if bristles:
            pick = np.random.default_rng(5).permutation(len(whiskers))[: CROWD["beard"]]
            broad = np.concatenate([b[1] * np.sqrt(b[2]) for b in bristles]) * np.sqrt(len(whiskers) / len(pick))
            keep("beard", whiskers[pick], broad[pick], 1, info["color"], np.zeros(len(pick)))
            store.put("beard.shade", buried(whiskers[pick]), "u1")
            store.put("beard.root", nearest(points, whiskers[pick][:, 0], 1)[0][:, 0], "<u4")
        if loose.any():
            keep("wisps", places[loose], wide[loose], 1, info["color"], np.zeros(loose.sum()))
            store.put("wisps.shade", buried(places[loose]), "u1")  # 재지 않으면 이마 선의 잔머리만 환해 흰 띠를 두른 듯하다
        for key, pick in (("hair", thick), ("wisps", loose)):
            if key in grooms:
                store.put(f"{key}.fine", np.round(fine[pick] * 255), "u1")
        scalp = cover_scalp(head["uv"][nearest(head["points"], places[:, 0], 1)[0][:, 0]], np.ones(len(places)) - bare, 0.2 if o.crowd else 0.3 if who.get("style", {}).get("bun") else 0.55)  # 올을 많이 솎은 주민은 두피가 더 비치므로 성긴 데까지 칠한다

    face = lambda what: picture(source("skin") / "maps" / f"Face_head_shader_shader_{what}.png")  # noqa: E731
    color, bump, rough, spec = face("basecolor"), face("normal"), face("roughness"), face("specular")
    hole = unpainted(color)
    color, rough, spec = (np.round(patch(a.astype(np.float32), hole)).astype(np.uint8) for a in (color, rough, spec))
    bump = np.where(hole[..., None], np.uint8(128), bump)
    for name, image in (("요철", bump), ("거칠기", rough)):
        image[:], tiled, left = untile(image)
        print(f"{name}에서 되풀이되는 결 {tiled:.0f}배 → {left:.1f}배")
    color, before, after = match(color)
    flat = np.concatenate([head["uv"], nook["uv"]])
    seen_ = None
    if who.get("sheet"):  # 그림 속 사람의 살빛을 옮긴다. 그림 파일은 저장소의 맨 위에서 찾는다
        n_ = len(head["points"])
        sheet = json.loads((o.person.parent / who["sheet"]).read_text(encoding="utf-8"))
        seen_ = borrow(sheet, Path(__file__).resolve().parents[2], head["points"], normal[:n_], open_[:n_], head["triangles"], head["uv"], color.shape[0])
    color, rough = paint(color, rough, head["uv"], part["head"].arch, who.get("makeup", {}), flat[grown["brows"]], flat[grown["lashes"]], seen_)
    if who.get("style", {}).get("bun"):
        allow, shade = hairline(head["points"], head["uv"], bun.HAIRLINE)
        scalp = scalp * allow
        color = encoded(linear(color) * (1 - shade[..., None] * ROOTS))
    print(f"칠해지지 않아 메운 자리 {hole.mean() * 100:.1f}%, 얼굴과 목의 색 차이 {before:.2f} → {after:.2f}")
    tint, relief = (Image.fromarray(np.dstack(a)) for a in ([color, 255 - np.round(0.84 * scalp * 255).astype(np.uint8)], [bump[..., 0], bump[..., 1], rough[..., 0], np.maximum(spec[..., 0], 1)]))
    if o.crowd:
        tint, relief = (a.resize((CROWD["side"],) * 2, Image.BOX) for a in (tint, relief))
    tint.save(o.out / "skin.webp", quality=94, method=6, exact=True)
    relief.save(o.out / "detail.webp", **(dict(quality=92, alpha_quality=80, method=6) if o.crowd else dict(lossless=True, method=4)), exact=True)
    for name, slot, owner in (("eye", "eyeLeft", "eyes"), ("teeth", "teeth", "skin")):
        image = picture(source(owner) / "maps" / f"Face_{slot}_shader_shader_basecolor.png")
        Image.fromarray(tint_eye(image, who.get("makeup", {})) if name == "eye" else image).save(o.out / f"{name}.webp", quality=94, method=6)
    # 손과 이어질 살색은 볼과 목의 가운데값이다
    cheek = (np.abs(np.abs(points[:len(head["points"]), 0]) - 4.5) < 1.5) & (np.abs(points[:len(head["points"]), 1] + 4) < 1.5) & (points[:len(head["points"]), 2] > 3)
    neck = (points[:len(head["points"]), 1] < -14) & (points[:len(head["points"]), 1] > -20) & (points[:len(head["points"]), 2] > 0)
    tone = {}
    for name, where in (("cheek", cheek), ("neck", neck)):
        at = np.clip(head["uv"][where] * color.shape[0], 0, color.shape[0] - 1).astype(int)
        tone[name] = np.median(linear(color[at[:, 1], at[:, 0]]), 0).round(4).tolist()
    if o.crowd:
        (o.out / "face.gz").write_bytes(gzip.compress(bytes(store.blob), 9, mtime=0))
    else:
        (o.out / "face.bin").write_bytes(store.blob)
    (o.out / "face.json").write_text(json.dumps({**({"packed": len(gzip.compress(bytes(store.blob), 9, mtime=0))} if o.crowd else {}), "expressions": list(EXPRESSIONS), "reach": reach, "eyes": [{"at": ((c + HEAD_AT) / 100).round(6).tolist(), "radius": round(r / 100, 6), "iris": round(IRIS * who.get("iris", 1), 4), "upper": lids[b][0], "lower": lids[b][1]} for (c, r), b in zip(eyes, ("blinkL", "blinkR"))], "gaze": {**turn, "level": round(float(np.radians(who.get("level", 0))), 4)}, "tone": tone, "grooms": grooms, **({"tied": bun.TIED} if who.get("style", {}).get("bun") else {}), "arrays": store.index}, ensure_ascii=False, indent=1), encoding="utf-8")
    print("살색", tone, "크기", {f.name: f"{f.stat().st_size / 1e6:.1f}MB" for f in sorted(o.out.iterdir())})


if __name__ == "__main__":
    main()
