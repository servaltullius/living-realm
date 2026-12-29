"""주민의 실제 인체와 늘어뜨린 옷을 게임이 읽을 자료로 굽는다.

    python tools/body/bake.py <사람> [...]            대기열 안에서 돌린다. Blender 5.3이 있어야 한다
    python tools/body/bake.py <사람> --keep           옷을 다시 늘어뜨리지 않고 묶기만 한다

재료는 MetaHuman의 몸(.face/folk/Village<사람>/parts), 옷본은 이 폴더의 wear.json이다. 결과는 assets/folk/<사람>/wear.json과 wear.gz다."""
import argparse
import gzip
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
from anatomy import FINGERS, MAIN, Anatomy  # noqa: E402
from stand import collar, hold, ramp, stand, unit  # noqa: E402

BLENDER = os.environ.get("BLENDER", r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
PART = {"shirt": 2, "trousers": 3, "cowl": 2, "vest": 2, "lace": 2, "button": 2}  # skeleton.js의 skinWeights가 보는 부위
CLOTH = {"shirt": 0, "trousers": 2, "cowl": 6, "vest": 3, "lace": 4, "button": 5}  # garment.wgsl의 재질 번호
NAILS = json.loads((Path(__file__).parent / "nails.json").read_text(encoding="utf-8"))  # MetaHuman 몸은 그물의 짜임이 모두 같아 손톱을 이루는 면의 번호도 같다


def node(*args):
    subprocess.run(["node", str(HERE / "pose.mjs"), *map(str, args)], check=True, cwd=ROOT)


def normals(p, faces):
    """점마다의 방향. 같은 자리의 점은 무늬의 이음매가 있어도 한 방향이다."""
    _, first, same = np.unique(np.round(p, 4), axis=0, return_index=True, return_inverse=True)
    same = same.ravel()
    a, b, c = (p[faces[:, k]] for k in range(3))
    n = np.zeros((len(first), 3))
    for k in range(3):
        np.add.at(n, same[faces[:, k]], np.cross(b - a, c - a))
    return unit(n)[same]


def pick(faces, keep):
    """keep인 점만 남긴 그물. (남은 점의 번호, 다시 매긴 면)"""
    faces = faces[keep[faces].all(1)]
    ids = np.unique(faces)
    back = np.zeros(len(keep), int)
    back[ids] = np.arange(len(ids))
    return ids, back[faces]


def rim(points, faces, ids):
    """손톱 테까지의 거리(cm). 손톱 안쪽은 음수다. ids는 손톱을 이루는 면의 번호다."""
    plate = faces[ids]
    pair = np.sort(np.concatenate([plate[:, [0, 1]], plate[:, [1, 2]], plate[:, [2, 0]]]), 1)
    pair, count = np.unique(pair, axis=0, return_counts=True)
    a, b = points[pair[count == 1, 0]], points[pair[count == 1, 1]]
    inner = np.setdiff1d(plate, pair[count == 1])
    out = np.full(len(points), 9.0)
    near = np.where(np.linalg.norm(points - points[plate].mean((0, 1)), axis=1) < 2.5)[0]
    q = points[near, None]
    t = np.clip(((q - a) * (b - a)).sum(-1) / ((b - a) ** 2).sum(-1), 0, 1)
    out[near] = np.linalg.norm(q - a - (b - a) * t[..., None], axis=-1).min(1)
    out[inner] *= -1
    return out


def hands(body, placed, bare):
    """소매 밖으로 나오는 손과 팔뚝. bare는 손목에서 팔뚝 쪽으로 몇 cm까지 살을 남기는가다."""
    J, keep = body.joints, np.zeros(len(placed), bool)
    for s in "lr":
        palm = sum(body.weights[:, MAIN.index(n)] for n in (f"hand_{s}", *(f"{f}_0{k}_{s}" for f in FINGERS for k in (1, 2, 3))))
        a, b = J[f"lowerarm_{s}"], J[f"hand_{s}"]
        far = (body.points - b) @ unit(a - b)
        keep |= (palm > 0.5) | ((body.weights[:, MAIN.index(f"lowerarm_{s}")] + palm > 0.5) & (far < bare))
    ids, faces = pick(body.faces, keep)
    p = placed[ids]
    n = normals(p, faces)
    q, mark = body.points[ids], np.zeros((len(ids), 4))
    knuckle, tip = np.zeros(len(ids)), np.full(len(body.points), 9.0)
    for plate in NAILS.values():  # 여러 손톱 가운데 가까운 것
        far = rim(body.points, body.faces, plate)
        tip = np.where(np.abs(far) < np.abs(tip), far, tip)
    for s in "lr":
        for f in FINGERS:
            chain = [J[f"{f}_0{k}_{s}"] for k in (1, 2, 3)] + [J[f"{f}_tip_{s}"]]
            for at in chain[:3]:
                knuckle = np.maximum(knuckle, np.exp(-(np.linalg.norm(q - at, axis=1) / 0.95) ** 2))
            knuckle = np.maximum(knuckle, 0.8 * np.exp(-(np.linalg.norm(q - chain[3], axis=1) / 0.9) ** 2))
    mark[:, 0], mark[:, 1] = 0.25 + 0.5 * knuckle, np.clip(0.5 - 2 * tip[ids], 0, 1)
    more = np.zeros((len(ids), 4))
    more[:, 2:] = 0.12, 0.5
    grip = hold(body)
    return dict(p=p, n=n, f=faces, a=mark, b=more, bones=[grip[i] for i in ids])


def paunch(body, placed, game, much):
    """허리띠 위의 앞배를 much(cm)만큼 내민다. 띠가 조이는 높이와 옆구리, 등, 팔은 그대로 둔다."""
    trunk = body.weights[:, [i for i, n in enumerate(MAIN) if n == "pelvis" or n.startswith("spine")]].sum(1)
    up, n = placed[:, 1] - np.mean([q[1] for q in game["belt"][2]]), normals(placed, body.faces)
    return placed + unit(n * [1, 0, 1]) * (much * trunk * ramp(1.5, 11, up) * ramp(27, 11, up) * ramp(-0.1, 0.8, n[:, 2]))[:, None]


class Store:
    """값들을 한 덩어리로 잇는다. 4바이트씩 맞춘다."""

    def __init__(self):
        self.blob, self.index = bytearray(), {}

    def add(self, name, values, kind):
        data = np.ascontiguousarray(values, dtype=kind)
        self.index[name] = {"at": len(self.blob), "type": kind.lstrip("|"), "count": int(data.size)}
        self.blob += data.tobytes()
        self.blob += bytes(-len(self.blob) % 4)


def tidy(p, *more, faces):
    """가까운 점끼리 모이게 차례를 바꾼다. 자료가 잘 줄고 그릴 때도 빠르다."""
    cell = np.floor((p - p.min(0)) / 4).astype(int)
    order = np.lexsort((p[:, 0], cell[:, 2], cell[:, 0], cell[:, 1]))
    back = np.empty(len(p), int)
    back[order] = np.arange(len(p))
    faces = back[faces]
    faces = np.stack([np.take_along_axis(faces, (faces.argmin(1)[:, None] + k) % 3, 1)[:, 0] for k in range(3)], 1)
    return [p[order], *(m[order] for m in more)], faces[np.lexsort((faces[:, 1], faces[:, 0]))]


def halves(cloth):
    """윗옷과 바지는 서로 닿지 않으므로 Blender 둘이 나눠 짓는다. [(이름, 지을 옷)]"""
    both = ("upper", {k: v for k, v in cloth.items() if k != "trousers"}), ("lower", {k: v for k, v in cloth.items() if k == "trousers"})
    return [(part, plan) for part, plan in both if plan]


def sew(who, work, cloth):
    runs = []
    for part, plan in halves(cloth):
        (work / f"{part}.npz").unlink(missing_ok=True)
        (work / f"{part}.json").write_text(json.dumps(plan), encoding="utf-8")
        log = open(work / f"{part}.log", "w", encoding="utf-8")
        runs.append((part, log, subprocess.Popen([BLENDER, "-b", "-t", "1", "--factory-startup", "--python-exit-code", "1", "-P", str(HERE / "dress.py"), "--", str(work / "body.npz"), str(work / f"{part}.json"), str(work / f"{part}.npz")], stdout=log, stderr=subprocess.STDOUT)))
    for part, log, run in runs:
        run.wait()
        log.close()
    for part, _, run in runs:
        if run.returncode:
            sys.exit(f"{who}의 옷을 짓다가 멈췄다({part})\n" + "\n".join((work / f"{part}.log").read_text(encoding="utf-8", errors="replace").splitlines()[-25:]))


def sewn(who, work, cloth):
    """지어 둔 옷을 모아 읽는다. 짓다 만 옷이나 예전 옷본으로 지은 옷이면 멈춘다."""
    worn = {}
    for part, plan in halves(cloth):
        made, pattern = work / f"{part}.npz", work / f"{part}.json"
        if not made.exists() or json.loads(pattern.read_text(encoding="utf-8")) != plan:
            sys.exit(f"{who}의 옷({part})이 없거나 wear.json과 다르다. --keep을 빼고 다시 짓는다")
        worn.update(np.load(made).items())
        if lost := [k for k in plan if f"{k}.p" not in worn]:
            sys.exit(f"{who}의 옷에서 {lost}이(가) 빠졌다")
    return worn


def prepare(who, plan):
    """실제 인체를 게임의 자세로 세워 Blender가 읽을 자리에 둔다."""
    folder = ROOT / f".face/folk/Village{who.capitalize()}"
    work = folder / "wear"
    work.mkdir(exist_ok=True)
    node("show", who, work / "pose.json")
    game = json.loads((work / "pose.json").read_text(encoding="utf-8"))
    body = Anatomy(folder / "parts")
    size = game["joints"]["thighL"][1] / body.joints["thigh_l"][1]
    placed = paunch(body, stand(body, game, size), game, plan.get("belly", 0))
    face, _ = collar(body, game, size)
    hand = hands(body, placed, plan["bare"])
    np.savez(work / "body.npz", p=placed, f=body.faces, eye=game["eye"][1], arm=body.weights[:, [i for i, n in enumerate(MAIN) if n.startswith(("upperarm", "lowerarm", "hand", *FINGERS))]].sum(1), face=face, fi=np.array(game["face"]["index"]).reshape(-1, 3), belt=np.array(game["belt"]), boot=np.array(game["boot"]), bracer=np.array(game["bracer"] or []), joints=json.dumps(game["joints"]), hand=hand["p"], hand_n=hand["n"], hand_f=hand["f"])
    return work, game, body, face, hand


def bake(who, keep):
    plan = json.loads((HERE / "wear.json").read_text(encoding="utf-8"))[who]
    work, game, body, face, hand = prepare(who, plan)
    if not keep:
        sew(who, work, plan["cloth"])
    worn = sewn(who, work, plan["cloth"])
    names = [k[:-2] for k in worn if k.endswith(".p") and k != "hands.p"]
    skin = len(body.face_points)
    jobs = {n: dict(part=PART[n], points=worn[f"{n}.p"].ravel().tolist(), under=n == "trousers") for n in names}
    jobs["hands"] = dict(points=hand["p"].ravel().tolist(), bones=hand["bones"])
    jobs["neck"] = dict(points=face[:skin].ravel().tolist(), bones=game["face"]["bones"][:skin])
    (work / "jobs.json").write_text(json.dumps(jobs), encoding="utf-8")
    node("rest", who, work / "jobs.json", work / "rest.json")
    rest, store, meshes = json.loads((work / "rest.json").read_text(encoding="utf-8")), Store(), {}
    for n in [*names, "hands"]:
        r = rest[n]
        p, ids, w = np.array(r["rest"]).reshape(-1, 3) * 100, np.array(r["ids"]).reshape(-1, 4), np.array(r["weights"]).reshape(-1, 4)
        if n == "hands":
            f, a, b, ao = hand["f"], hand["a"], hand["b"], worn["hands.ao"]
            b[:, 0] = worn["hands.thick"] / 2.4
        else:
            f, ao, bend = worn[f"{n}.f"], worn[f"{n}.ao"], worn[f"{n}.bend"]
            a = np.c_[np.full(len(p), CLOTH[n] / 255), np.clip(0.5 - bend * plan.get("wear", 0.5), 0, 1), np.clip(0.5 + bend * plan.get("wear", 0.5), 0, 1), np.zeros(len(p))]
            b = np.zeros((len(p), 4))
        w8 = np.round(w / np.maximum(w.sum(1, keepdims=True), 1e-9) * 255).astype(int)
        w8[:, 0] += 255 - w8.sum(1)
        normal = normals(p, f)  # 게임은 쉬는 자세의 방향을 뼈로 돌린다
        (p, normal, ids, w8, a, b, ao), f = tidy(p, normal, ids, w8, a, b, ao, faces=f)
        low, high = p.min(0), p.max(0)
        store.add(f"{n}.p", np.round((p - low) / (high - low) * 65535), "<u2")
        store.add(f"{n}.n", np.round(np.c_[normal, np.clip(ao, 0, 1)] * 127), "|i1")
        store.add(f"{n}.bone", ids, "|u1")
        store.add(f"{n}.weight", w8, "|u1")
        store.add(f"{n}.a", np.round(np.clip(a, 0, 1) * 255), "|u1")
        if n == "hands":
            store.add(f"{n}.b", np.round(np.clip(b, 0, 1) * 255), "|u1")
        store.add(f"{n}.index", f, "<u4")
        meshes[n] = {"low": (low / 100).round(6).tolist(), "size": ((high - low) / 100).round(6).tolist(), "points": len(p)}
        print(f"  {n}: 점 {len(p)}, 면 {len(f)}, 쉬는 자세로 되돌린 어긋남 {r['worst']:.3f}cm" + (f", 치마의 몸통 밖에 남은 점 {r['out']}개(많아야 {r['far']:.2f}cm)" if r["out"] else ""))
    # 목 아래의 살. 얼굴 자료의 점 번호와 새 자리만 둔다
    neck, was = np.array(rest["neck"]["rest"]).reshape(-1, 3) * 100, np.array(game["face"]["rest"]).reshape(-1, 3)[:skin]
    moved = np.where(np.linalg.norm(neck - was, axis=1) > 0.002)[0]
    store.add("neck.id", moved, "<u4")
    store.add("neck.p", neck[moved] / 100, "<f4")
    out = ROOT / f"assets/folk/{who}"
    data = gzip.compress(bytes(store.blob), 9, mtime=0)
    (out / "wear.gz").write_bytes(data)
    (out / "wear.json").write_text(json.dumps({"packed": len(data), "meshes": meshes, "arrays": store.index}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{who}: {len(data) / 1e6:.2f}MB")


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("who", nargs="+")
    a.add_argument("--keep", action="store_true")
    o = a.parse_args()
    for who in o.who:
        bake(who, o.keep)
