"""머리칼을 길게 늘이고 물결을 넣는다. 가닥은 (가닥, 점, 3)이고 자리는 cm, 두 눈의 가운데가 (0, 0, 7)이다."""
import numpy as np

from parts import nearest
from sculpt import smooth

EYE = np.array([3.15, 0.0, 7.0])  # 눈알의 가운데(왼쪽). build.py와 같다

# 이름: (뜻, 기본값)
STYLE = {
    "longer": ("긴 가닥을 늘이는 비", 0.0), "volume": ("뿌리를 세워 정수리를 띄우는 높이(cm)", 0.0),
    "wave": ("물결의 크기(cm)", 0.0), "period": ("물결 하나의 길이(cm)", 12.0), "start": ("뿌리보다 이만큼 내려온 곳부터 물결친다(cm)", 7.0),
    "bun": ("1이면 머리를 빗어 올려 뒤통수 위쪽에서 튼다(bun.py)", 0.0),
    "pluck": ("눈썹의 두께에서 솎아 내는 비", 0.0),
    "fuller": ("눈썹의 올 사이에 더 심는 올의 비", 0.0),
    "line": ("눈썹의 [가운데에서 잰 거리, 아랫선, 윗선] 목록. 앞에서 본 그림에서 두 눈의 가운데로부터 잰다(cm)", None),
    "grain": ("눈썹 털의 [가운데에서 잰 거리, 바깥쪽 수평에서 위로 선 각(도), 길이(cm)] 목록", None),
    "lower": ("아래 속눈썹을 굵게 하는 배율", 1.0), "upper": ("위 속눈썹을 굵게 하는 배율", 1.0),
    "lash": ("위 속눈썹의 [가운데에서 잰 거리, 바깥쪽 수평에서 위로 선 각(도), 앞에서 본 길이, 앞으로 뻗은 길이(cm)] 목록", None),
    "under": ("아래 속눈썹의 같은 목록", None), "lashes": ("한쪽 눈의 위 속눈썹 수. 0이면 모두 쓴다", 0),
    "hem": ("위 속눈썹의 뿌리를 눈꺼풀 끝으로 내리는 [가운데에서 잰 거리, 내리는 거리(cm)] 목록", None),
    "frame": ("얼굴 옆으로 내려온 머리를 볼 쪽으로 당겨 귀를 덮는다(cm)", 0.0),
}


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def pluck(strands, wide, share, seed=3):
    """눈썹을 다듬는다. 안쪽은 위를, 바깥쪽은 아래를 솎아 가늘고 휜 눈썹으로 만들고, 안쪽 끝의 올은 짧고 가늘게 해 살로 옅어지게 한다."""
    rng, height, keep = np.random.default_rng(seed), strands[:, 1:4, 1].mean(1), np.zeros(len(strands), bool)
    side, x = strands[:, 0, 0] > 0, np.abs(strands[:, 0, 0])
    inner, outer = np.percentile(x, [0.5, 99.5])
    t = (x - inner) / (outer - inner)
    for s in (side, ~side):
        steps = np.linspace(0.03, 0.97, 12)
        edges = np.array([np.percentile(height[s & (np.abs(t - a) < 0.09)], [4, 96]) for a in steps])
        low, high = (np.polyval(np.polyfit(steps, e, 3), t) for e in edges.T)
        at, middle = (height - low) / (high - low), 0.5 + share * (smooth(0.10, 0.62, t) - 0.5)
        keep |= s & (np.abs(at - middle) < (1 - share) / 2 * (0.85 + 0.3 * rng.random(len(t))))
    fade = smooth(-0.02, 0.24, t)[keep]
    left, root = strands[keep], strands[keep, :1]
    return root + (left - root) * (0.85 + 0.15 * fade)[:, None, None], wide[keep] * (0.7 + 0.3 * fade)


def fuller(strands, wide, share, seed=9):
    """눈썹의 올을 늘린다. 이웃한 두 올 사이에 둘을 섞은 올을 심으므로 눈썹의 모양과 결은 그대로다."""
    rng, root = np.random.default_rng(seed), strands[:, 0]
    pick = rng.integers(0, len(strands), int(len(strands) * share))
    beside = nearest(root, root[pick], 7)[0][np.arange(len(pick)), rng.integers(1, 7, len(pick))]
    mix = rng.uniform(0.2, 0.8, len(pick))
    grown = strands[pick] * (1 - mix[:, None, None]) + strands[beside] * mix[:, None, None]
    return np.concatenate([strands, grown]), np.r_[wide, wide[pick] * (1 - mix) + wide[beside] * mix]


def depth(skin, at):
    """앞에서 본 자리 at에서 살이 놓인 깊이. skin은 (점, 3)이다."""
    flat = at.reshape(-1, at.shape[-1])[:, :2]
    ids, gap = nearest(skin[:, :2], flat, 4)
    w = 1 / (gap + 1e-3)
    return ((skin[ids, 2] * w).sum(1) / w.sum(1)).reshape(at.shape[:-1])


def comb(strands, points, grain, keep=0.45, bend=22, seed=13):
    """눈썹 털을 살 위에서 돌리고 늘여 grain의 결로 빗는다. keep은 털마다 달랐던 각을 남기는 비, bend는 뿌리에서 끝까지 바깥으로 눕는 각(도)이다. 살에서 뜬 높이는 그대로다."""
    grain, skin, rng = np.array(grain, float), points[points[:, 2] > 3], np.random.default_rng(seed)
    out, side = strands.copy(), np.sign(strands[:, 0, 0])
    float_ = strands[..., 2] - depth(skin, strands)
    step = np.diff(strands[..., :2], axis=1) * np.stack([side, np.ones(len(side))], 1)[:, None]
    x, whole = np.abs(strands[:, 0, 0]), step.sum(1)
    want, long = (np.interp(x, grain[:, 0], grain[:, k]) for k in (1, 2))
    was = np.degrees(np.arctan2(whole[:, 1], whole[:, 0]))
    usual = np.array([np.median(was[np.abs(x - a) < 0.3]) for a in x])
    off = np.clip((was - usual + 180) % 360 - 180, -35, 35)
    angle = np.radians((want + keep * off)[:, None] + bend * np.linspace(0.5, -0.5, step.shape[1]))
    size = long * rng.uniform(0.75, 1.15, len(x)) / step.shape[1]
    out[:, 1:, 0] = out[:, :1, 0] + np.cumsum(np.cos(angle) * size[:, None], 1) * side[:, None]
    out[:, 1:, 1] = out[:, :1, 1] + np.cumsum(np.sin(angle) * size[:, None], 1)
    out[..., 2] = depth(skin, out) + float_
    return out


def trace(strands, wide, points, line, nod, seed=21):
    """눈썹을 그림에서 잰 윤곽에 맞춰 살 위에서 옮긴다. nod는 그림 속 사람이 고개를 숙인 각(라디안)이다. 올의 결과 길이는 그대로다."""
    line, rng, skin = np.array(line, float), np.random.default_rng(seed), points[points[:, 2] > 3]
    x = np.abs(strands[:, 0, 0])
    first, turn = np.percentile(x, 2), 2.8
    inward = np.maximum(turn - x, 0) * max((turn - line[0, 0]) / (turn - first) - 1, 0)  # 안쪽 털을 윤곽의 끝까지 편다. 털이 난 끝에서 뚝 끊기면 붙인 듯하다
    moved = strands[:, 0] - np.c_[np.sign(strands[:, 0, 0]) * inward, np.zeros((len(x), 2))]
    strands = strands + (moved - strands[:, 0] + np.c_[np.zeros((len(x), 2)), depth(skin, moved) - depth(skin, strands[:, 0])])[:, None]
    inner = smooth(line[0, 0] - 0.1, line[0, 0] + 1.9, np.abs(strands[:, 0, 0]))
    keep = (np.abs(strands[..., 0]).max(1) < line[-1, 0]) & (rng.random(len(strands)) < 0.15 + 0.85 * inner)  # 안쪽 끝은 성기게 해 살로 옅어지게 한다
    strands, wide = strands[keep], wide[keep]
    seen = lambda p: p[..., 1] * np.cos(nod) - (p[..., 2] - 7) * np.sin(nod)  # noqa: E731  앞에서 본 그림의 높이
    tall = seen(strands)
    x, height = np.abs(strands[:, 0, 0]), (tall.max(1) + tall.min(1)) / 2
    steps = np.linspace(x.min(), x.max(), 14)
    edges = np.array([np.percentile(height[np.abs(x - a) < 0.35], [4, 96]) for a in steps])
    low, high = (np.polyval(np.polyfit(steps, e, 4), x) for e in edges.T)
    at = np.clip((height - low) / np.maximum(high - low, 0.1), 0, 1)
    under, over = (np.interp(np.abs(strands[..., 0]), line[:, 0], line[:, k]) - tall for k in (1, 2))  # 윤곽은 털끝이 닿는 자리에서도 재야 한다. 뿌리에서만 재면 꼬리의 털이 처지는 윗선을 넘는다
    under, room = under.max(1), over.min(1) - under.max(1)
    rise = under + np.minimum(at * np.maximum(room, 0) + np.abs(rng.normal(0, 0.07, len(x))), np.maximum(room, 0.1))  # 윤곽보다 긴 올은 뿌리가 아랫선에 모인다. 나란하면 자른 듯해 조금씩 올린다

    root, step = strands[:, 0], np.zeros((len(strands), 3))
    for _ in range(3):  # 살이 앞뒤로 휘어 있으므로 옮긴 자리의 깊이를 다시 재며 높이를 맞춘다
        step[:, 2] = depth(skin, root + step) - depth(skin, root)
        step[:, 1] = (rise + step[:, 2] * np.sin(nod)) / np.cos(nod)
    return strands + step[:, None], wide


def fan(strands, wide, upper, under, count=0, hem=None, seed=17):
    """속눈썹을 눈꺼풀에서 부채처럼 편다. 처음에는 앞으로 나가다가 끝으로 갈수록 휘어 서고, 이웃한 두세 올은 끝이 모인다.
    hem은 위 속눈썹의 뿌리를 눈꺼풀 끝으로 내리는 거리다. 스캔한 뿌리는 눈꺼풀의 두께만큼 위에 있어, 눈과 속눈썹 사이에 살이 띠처럼 드러난다."""
    rng, root, thick, made = np.random.default_rng(seed), strands[:, 0], [], []
    t, side, top = np.linspace(0, 1, strands.shape[1]), np.sign(root[:, 0]), root[:, 1] > (root[:, 1].min() + root[:, 1].max()) / 2
    for s in (1, -1):
        for high, table in ((True, np.array(upper, float)), (False, np.array(under, float))):
            ids = np.where((side == s) & (top == high))[0]
            ids = ids[np.argsort(root[ids, 0] * s)]
            if high and 0 < count < len(ids):
                ids = ids[np.linspace(0, len(ids) - 1, count).round().astype(int)]
            r = root[ids] * [s, 1, 1]
            if high and hem:
                drop = np.interp(r[:, 0], *np.array(hem, float).T)
                far = np.linalg.norm(r - EYE, axis=1) - 0.5 * drop
                r[:, 1] -= drop
                r[:, 2] = EYE[2] + np.sqrt(np.maximum(far ** 2 - ((r - EYE)[:, :2] ** 2).sum(1), 0))
            tuft = np.cumsum(rng.random(len(ids)) < 0.4)
            tuft -= tuft.min()
            many, some = np.bincount(tuft), rng.normal(0, 1, (3, tuft.max() + 1))[:, tuft]
            heart = np.stack([np.bincount(tuft, r[:, k]) / many for k in range(3)], 1)[tuft]
            lean, long, ahead = (np.interp(r[:, 0], table[:, 0], table[:, k]) for k in (1, 2, 3))
            lean = np.radians(lean + 9 * some[0] + rng.normal(0, 4, len(ids)))
            long, ahead = long * np.clip(1 + 0.2 * some[1], 0.55, 1.45) * rng.uniform(0.75, 1.1, len(ids)), ahead * (1 + 0.1 * some[2])
            out = unit(np.c_[(r[:, 0] - 3.15) * 0.35, np.zeros(len(ids)), np.ones(len(ids))])
            curve = r[:, None] + (np.c_[np.cos(lean), np.sin(lean), 0 * lean] * long[:, None])[:, None] * t[:, None] ** 1.6 + (out * ahead[:, None])[:, None] * np.sin(t * np.pi / 2)[:, None]
            gather = (heart - r) * 0.5
            if not high:
                gather[:, 1] = np.minimum(gather[:, 1], 0)  # 눈구석의 짧은 올은 옆 올 쪽으로 끌리면 위로 선다
            curve += gather[:, None] * t[:, None]
            thick.append(wide[ids] * (1 if high else 0.6))  # 아래 속눈썹은 위보다 가늘다
            made.append(curve * [s, 1, 1])
    return np.concatenate(made), np.concatenate(thick)


def lower(strands, wide, much, upper=1.0):
    """아래 속눈썹을 much배, 위 속눈썹을 upper배 굵게 한다. 화소보다 가늘면 살빛에 섞여 사라진다."""
    y = strands[:, 0, 1]
    return np.where(y < (y.min() + y.max()) / 2, much, upper) * wide


def restyle(strands, look, seed=5):
    v = {name: look.get(name, default) for name, (_, default) in STYLE.items()}
    out, rng = strands.copy(), np.random.default_rng(seed)
    count, points = out.shape[:2]
    along = lambda p: np.c_[np.zeros(count), np.cumsum(np.linalg.norm(np.diff(p, axis=1), axis=2), 1)]  # noqa: E731

    if v["longer"]:  # 아래쪽 절반을 늘이며 차츰 곧게 떨어뜨린다. 앞머리와 잔머리는 그대로 둔다
        way = along(out)
        t = smooth(0.35, 1, way / way[:, -1:])[:, 1:] * (way[:, -1:] > 16)
        step = np.diff(out, axis=1) * (1 + 2.2 * v["longer"] * smooth(16, 26, way[:, -1:]) * t)[..., None]
        fall = np.zeros_like(step)
        fall[..., 1] = -np.linalg.norm(step, axis=2)
        step += (fall - step) * (0.55 * t)[..., None]
        out[:, 1:] = out[:, :1] + np.cumsum(step, 1)

    if v["wave"]:  # 이웃한 올이 한 다발로 같이 휘어야 부스스하지 않다
        mid = out[:, int(points * 0.6)]
        turn, far = np.arctan2(mid[:, 0], mid[:, 2] + 1), np.hypot(mid[:, 0], mid[:, 2] + 1)
        lock = np.unique(np.floor(np.c_[turn * 4.2, far / 1.6]).astype(int), axis=0, return_inverse=True)[1].ravel()
        phase = np.where(mid[:, 0] > 0, 0.7, -0.7) + rng.normal(0, 0.55, lock.max() + 1)[lock] + rng.normal(0, 0.07, count)
        period = v["period"] * (1 + rng.normal(0, 0.05, lock.max() + 1)[lock])
        tangent = unit(np.gradient(out, axis=1))
        away = (out - [0, 0, -1.5]) * [1, 0, 1]
        away = unit(away - (away * tangent).sum(2, keepdims=True) * tangent)
        size = v["wave"] * smooth(v["start"], v["start"] + 9, np.maximum(0, out[:, :1, 1] - out[..., 1])) * smooth(12, 20, along(out)[:, -1:])
        angle = 2 * np.pi * -out[..., 1] / period[:, None] + phase[:, None]
        out += away * (size * (np.cos(angle) * 0.75 + 0.55))[..., None] + np.cross(tangent, away) * (size * np.sin(angle))[..., None]

    if v["frame"]:  # 볼에 가까운 올은 조금만 당긴다. 똑같이 당기면 볼 속으로 든다
        side, down, ahead = np.abs(out[..., 0]), out[..., 1], out[..., 2]
        reach = smooth(3, -1, down) * smooth(-22, -9, down) * smooth(-1.5, 1.0, ahead) * (0.3 + 0.7 * smooth(7.0, 8.6, side)) * smooth(5.0, 7.0, side)
        out[..., 0] -= np.sign(out[..., 0]) * v["frame"] * reach

    if v["volume"]:
        lift = v["volume"] * smooth(0, 5, along(out)) * smooth(-6, 4, out[..., 1])
        out += unit(out - [0, 1.0, -1.5]) * lift[..., None]
    return out
