"""MetaHuman의 몸을 게임의 쉬는 자세로 세운다. 팔은 45도에서 20도로 내리고, 손바닥은 허벅지를 보게 돌리고, 손가락은 게임의 마디에 맞춘다.

자리는 cm이고, 결과는 게임이 화면에 놓는 크기다. 뼈대 자료는 pose.mjs의 show가 만든다."""
import numpy as np

from anatomy import FINGERS, MAIN


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def turn(a, b):
    """방향 a를 b로 옮기는 가장 작은 회전."""
    a, b = unit(a), unit(b)
    v, c = np.cross(a, b), a @ b
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def about(axis, angle):
    """축 하나를 도는 회전. angle은 여럿이어도 된다."""
    x, y, z = unit(axis)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    s, c = np.sin(angle)[..., None, None], np.cos(angle)[..., None, None]
    return np.eye(3) + s * k + (1 - c) * (k @ k)


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def frame(way, side):
    """way를 y로, side 쪽을 x로 삼는 축. 줄마다 한 축이다."""
    y = unit(way)
    x = unit(side - y * (side @ y))
    return np.stack([x, y, np.cross(x, y)])


def stand(body, game, size, points=None, weights=None):
    """body는 Anatomy, game은 뼈대 자료, size는 이 사람의 키를 게임의 키로 바꾸는 배율. 점마다의 자리를 준다. points와 weights를 주면 몸 대신 그 점들을 옮긴다."""
    J, G = body.joints, {k: np.array(v) for k, v in {**game["joints"], **game["tips"]}.items()}
    P, W = (body.points, body.weights) if points is None else (points, weights)
    for k in list(G):  # 오른쪽 손끝은 왼쪽을 뒤집은 것이다
        if k.endswith("3L"):
            G[k[:-1] + "R"] = G[k] * [-1, 1, 1]
    out = np.zeros_like(P)
    # 몸통. 고관절과 어깨가 게임의 자리에 오도록 앞뒤로만 비스듬히 민다
    low, high = (J["thigh_l"], G["thighL"]), (J["upperarm_l"], G["armL"])
    push = [g[2] - j[2] * size for j, g in (low, high)]
    t = ramp(low[0][1], high[0][1], P[:, 1])
    trunk = P * size + np.c_[np.zeros((len(P), 2)), push[0] + (push[1] - push[0]) * t]
    trunk[:, 1] += G["thighL"][1] - J["thigh_l"][1] * size
    torso = [i for i, n in enumerate(MAIN) if n in ("pelvis", "neck_01", "neck_02", "head") or n.startswith(("spine", "clavicle"))]
    out += trunk * W[:, torso].sum(1, keepdims=True)

    def limb(name, R, start, end, at, to, grow=None, swirl=None):
        """뼈 하나를 따르는 살. start에서 end까지가 at에서 to까지로 옮겨 간다. grow는 굵기의 배율이다."""
        w = W[:, MAIN.index(name)]
        on = w > 0
        way, long = unit(end - start), np.linalg.norm(end - start)
        d = P[on] - start
        s = d @ way
        d = (d - s[:, None] * way) * (grow or size) + (s * np.linalg.norm(to - at) / long)[:, None] * way
        q = d @ R.T
        if swirl is not None:
            q = np.einsum("nij,nj->ni", about(to - at, swirl * ramp(0.05, 0.95, s / long)), q)
        out[on] += (q + at) * w[on, None]

    for s, S in (("l", "L"), ("r", "R")):
        shoulder, elbow, wrist = (J[f"{n}_{s}"] for n in ("upperarm", "lowerarm", "hand"))
        up = turn(elbow - shoulder, G[f"fore{S}"] - G[f"arm{S}"])
        limb(f"upperarm_{s}", up, shoulder, elbow, G[f"arm{S}"], G[f"fore{S}"])
        low = turn(up @ (wrist - elbow), G[f"hand{S}"] - G[f"fore{S}"]) @ up
        # 손의 축. 손목에서 가운뎃손가락 쪽이 y, 새끼에서 검지 쪽이 x다
        ours = frame(J[f"middle_01_{s}"] - wrist, J[f"index_01_{s}"] - J[f"pinky_01_{s}"])
        theirs = frame(G[f"f20{S}"] - G[f"hand{S}"], G[f"f10{S}"] - G[f"f40{S}"])
        palm = theirs.T @ ours
        axis, rest = unit(G[f"hand{S}"] - G[f"fore{S}"]), palm @ low.T
        swirl = 2 * np.arctan2(np.array([rest[2, 1] - rest[1, 2], rest[0, 2] - rest[2, 0], rest[1, 0] - rest[0, 1]]) @ axis, 1 + np.trace(rest))
        limb(f"lowerarm_{s}", low, elbow, wrist, G[f"fore{S}"], G[f"hand{S}"], swirl=swirl)
        reach = np.linalg.norm(G[f"f20{S}"] - G[f"hand{S}"]) / np.linalg.norm(J[f"middle_01_{s}"] - wrist)
        w = W[:, MAIN.index(f"hand_{s}")]
        on = w > 0
        # 손바닥. 다섯 손가락의 뿌리가 게임의 자리에 오게 가까운 뿌리일수록 많이 따른다
        flat = (P[on] - wrist) @ palm.T * reach + G[f"hand{S}"]
        roots = np.array([J[f"{f}_01_{s}"] for f in FINGERS])
        miss = np.array([G[f"f{i}0{S}"] for i in range(5)]) - ((roots - wrist) @ palm.T * reach + G[f"hand{S}"])
        near = np.exp(-(np.linalg.norm(P[on][:, None] - roots[None], axis=2) / 2.2) ** 2)
        out[on] += (flat + (near @ miss) / np.maximum(near.sum(1, keepdims=True), 1.0)) * w[on, None]
        for i, f in enumerate(FINGERS):
            R = palm
            for k in range(3):
                a, b = J[f"{f}_0{k + 1}_{s}"], J[f"{f}_0{k + 2}_{s}"] if k < 2 else J[f"{f}_tip_{s}"]
                at, to = G[f"f{i}{k}{S}"], G[f"f{i}{k + 1}{S}"]
                R = turn(R @ (b - a), to - at) @ R
                limb(f"{f}_0{k + 1}_{s}", R, a, b, at, to, grow=reach)
        hip, knee, ankle, ball = (J[f"{n}_{s}"] for n in ("thigh", "calf", "foot", "ball"))
        R = turn(knee - hip, G[f"shin{S}"] - G[f"thigh{S}"])
        limb(f"thigh_{s}", R, hip, knee, G[f"thigh{S}"], G[f"shin{S}"])
        R = turn(R @ (ankle - knee), G[f"foot{S}"] - G[f"shin{S}"]) @ R
        limb(f"calf_{s}", R, knee, ankle, G[f"shin{S}"], G[f"foot{S}"])
        for name, start in (("foot", ankle), ("ball", ankle)):
            w = W[:, MAIN.index(f"{name}_{s}")]
            out += ((P - ankle) * size + G[f"foot{S}"]) * w[:, None]
    return out


def collar(body, game, size):
    """얼굴 그물의 점들. 턱과 목은 게임에 구운 얼굴의 자리에 두고, 목 밑에서부터 몸과 함께 선 자리로 넘어간다."""
    own = np.array(game["face"]["points"]).reshape(-1, 3)
    n, eye = len(body.face_points), game["eye"][1]
    worn = stand(body, game, size, body.face_points, body.face_weights)
    top, bottom = eye - 13.5 * size, eye - 20 * size  # 턱 바로 밑에서 빗장뼈까지
    out = own.copy()
    t = ramp(top, bottom, own[:n, 1])[:, None]
    out[:n] += (worn - own[:n]) * t
    return out, worn - own[:n]


def hold(body):
    """살이 게임의 어느 뼈를 따르는가. 점마다 (뼈의 이름, 비중)을 큰 것부터 넷까지 준다. 팔뚝은 손목 쪽으로 갈수록 손의 비틀림을 따른다."""
    names, table = [], []
    along = {}
    for s in "lr":
        a, b = body.joints[f"lowerarm_{s}"], body.joints[f"hand_{s}"]
        along[s] = ramp(0.1, 0.95, (body.points - a) @ (b - a) / ((b - a) @ (b - a)))
    for i, name in enumerate(MAIN):
        w, S = body.weights[:, i], name[-1].upper()
        if name.startswith("lowerarm"):
            t = along[name[-1]]
            names += [f"fore{S}", f"turn{S}"]
            table += [w * (1 - t), w * t]
            continue
        if name[:-5] in FINGERS:
            bone = f"f{FINGERS.index(name[:-5])}{int(name[-3]) - 1}{S}"
        else:
            bone = {"pelvis": "hips", "spine_01": "hips", "spine_02": "spine", "spine_03": "spine", "spine_04": "chest", "spine_05": "chest", "neck_01": "neck", "neck_02": "neck", "head": "head",
                    "clavicle": f"clav{S}", "upperarm": f"arm{S}", "hand": f"hand{S}", "thigh": f"thigh{S}", "calf": f"shin{S}", "foot": f"foot{S}", "ball": f"toe{S}"}[name if name in MAIN[:9] else name[:-2]]
        names.append(bone)
        table.append(w)
    table = np.stack(table, 1)
    best = np.argsort(-table, 1)[:, :4]
    kept = np.take_along_axis(table, best, 1)
    kept /= kept.sum(1, keepdims=True)
    return [[(names[b], float(w)) for b, w in zip(row, ws) if w > 1e-3] for row, ws in zip(best, kept)]
