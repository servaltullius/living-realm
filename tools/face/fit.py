"""얼굴이 그림 속 사람과 같아지도록 통계 얼굴 모델의 계수를 푼다.

    python tools/face/fit.py tools/face/hero.json tools/face/hero_sheet.json .face/people

그림에서 잰 눈꺼풀, 쌍꺼풀, 콧구멍, 입술, 귀의 선과 바깥선을 앞, 비스듬히, 옆의 세 그림에서 함께 맞춘다. 점마다 따로 당기면 선은 맞아도 살이 접히고 패인다.
그래서 실제 사람 얼굴이 서로 다른 방향으로만 옮긴다(model.py). 답은 사람 파일의 "form"에, 찾은 카메라("found")와 이름마다의 점 번호("vertices", 구운 그물의 차례)는 그림 파일에 적는다. 시험이 그 둘로 구운 얼굴을 그림에 견준다.
그림 파일의 자리는 두 눈동자의 가운데가 0인 cm이다. x는 화면 오른쪽, y는 위다.
  nod, distance  그림 속 사람이 고개를 숙인 각(도), 카메라까지의 거리(cm). 무대의 카메라와 같다
  skull   스캔한 머리통의 위와 뒤를 줄이는 비
  picture 그림 파일, 자리를 잰 때의 너비(화소), 1cm의 화소 수
  views   그림마다 얼굴이 돌아간 각(도)과 얼굴이 놓인 자리의 어림, 자리 0이 놓인 화소(origin)
  lines   그림마다 이름과 선. jaw는 바깥선이 아니라 목 앞에 보이는 턱뼈의 가장자리다. 끝의 L은 그 사람의 왼쪽(앞에서 볼 때 화면 오른쪽), R은 오른쪽이다
  at      그림마다 이름과 점
  brows   앞 그림에서 잰 눈썹의 아랫선(low)과 윗선(high). 얼굴 위의 자리로 옮겨 사람 파일의 style.line에 적는다"""
import argparse
import json
from pathlib import Path

import numpy as np

from build import EYE, RIG, Rig, blend, read_person
from model import FACE, FaceModel, bent, rows
from parts import Skin
from sheet import Camera, written

# 그림에서 잰 선과 점을 얼마나 믿는지(cm). 작을수록 꼭 맞춘다
TRUST = {
    "upper": 0.02, "lower": 0.02, "rim": 0.03, "crease": 0.035, "brow": 0.15, "nostril": 0.04, "seam": 0.025, "lipTop": 0.025, "lipLow": 0.03, "fold": 0.06,
    "outline": 0.05, "chin": 0.05, "jaw": 0.08, "noseEdge": 0.04, "profile": 0.02, "under": 0.04, "helix": 0.06, "helixIn": 0.10, "tragus": 0.12, "antitragus": 0.12,
    "eye": 0.03, "corner": 0.03, "nook": 0.03, "tail": 0.03, "ala": 0.05, "alaTop": 0.15, "alaLow": 0.05, "column": 0.05, "tip": 0.12, "cupid": 0.03, "peak": 0.03, "lipLowM": 0.05, "lobe": 0.10, "notch": 0.12,
}
LOOSE = {"front": 1.0, "quarter": 1.6, "side": 1.8}  # 세 그림은 서로 꼭 맞지 않는다. 앞모습을 가장 믿는다
OUTER = {"outline", "chin", "jaw", "noseEdge", "profile", "under"}  # 살의 끝에서 생기는 선. 볼 때마다 다른 살이 놓인다
GUESS = np.r_[np.radians([4, 4, 3]), 0.04, 4, 4]  # 카메라의 어림(돌아간 각, 올려본 각, 기운 각, 배율, 자리)이 틀려도 되는 크기
AGREE, BEND = 0.6, 0.002  # 이웃한 구역이 어긋나도 되는 크기(cm)와, 실제 얼굴끼리의 차이보다 심하게 휘는 것을 막는 세기. 풀면 경계에 금이 간다
EVEN, FIRM = 0.06, 0.10  # 좌우가 달라도 되는 크기와 목이 움직여도 되는 크기(cm)
NAPE = (4.5, -0.3), (7, 1.0), (10.5, 7.6)  # 눈에서 이만큼 아래(cm)에서는 z가 이보다 작으면 턱이 아니라 목이다
FLIP = np.array([-1.0, 1, 1])
SPILL = 0.10, 0.05  # 눈썹 가장자리의 올은 성겨 살에 묻힌다. 윤곽을 아래위로 그만큼(cm) 넓혀야 그림의 굵기로 보인다


def side_of(name):
    return name[:-1] if name[-1] in "LR" else name


class Face:
    """릭의 그물 차례로 편 얼굴과, 이름마다 그 선에 놓인 점."""

    def __init__(self, who, people, model):
        rig = Rig(RIG)
        plain = {key: value for key, value in who.items() if key not in ("form", "rest")}
        skin, part, _, self.size, canon = blend(plain, people, rig, ("head", "cartilage", "teeth", "eyeLeft", "eyeRight"))
        head = part["head"]
        self.arch = (rig.mesh[head.name]["points"] - canon) * self.size + [0, 0, EYE[2]]
        self.calm = rig.pose(who.get("rest", {}))[head.name] * self.size
        self.basis = model.basis("head") * np.float32(self.size)
        self.points, self.empty = self.unfold(skin.points[head.ids], head.rig)
        triangles = self.triangles = head.rig[head.triangles]
        self.edges = np.unique(np.sort(np.concatenate([triangles[:, [0, 1]], triangles[:, [1, 2]], triangles[:, [0, 2]]]), axis=1), axis=0)
        # 그물에 없는 릭의 점은 스캔에 가장 가까운 모델의 얼굴에서 채운다
        pick = np.where((self.arch[:, 1] > -14) & ~self.empty)[0][::5]
        a = np.c_[self.basis[rows(pick)], np.tile(np.eye(3), (len(pick), 1))]
        x = np.linalg.solve(a.T @ a + np.diag(np.r_[np.full(model.size, 0.02), 0, 0, 0]), a.T @ (self.points - self.arch)[pick].ravel())[:model.size]
        self.points[self.empty] = (self.arch + (self.basis @ x).reshape(-1, 3))[self.empty]
        self.eyes = [(skin.points[part[w].ids].mean(0), model.basis(w).reshape(-1, 3, model.size).mean(0) * self.size) for w in ("eyeLeft", "eyeRight")]
        self.head, self.rig = head, rig
        self.name_lines()

    def unfold(self, points, owner):
        out, count = np.zeros_like(self.arch), np.bincount(owner, minlength=len(self.arch))
        np.add.at(out, owner, points)
        return out / np.maximum(count, 1)[:, None], count == 0

    def name_lines(self):
        marks = json.loads((FACE / "face_landmarks.json").read_text(encoding="utf-8"))
        self.twin = np.array(json.loads((FACE / "symmetry.json").read_text(encoding="utf-8"))["symmetry"])
        arch = self.arch
        line = lambda name: np.array(marks[name]["vIDs"])  # noqa: E731
        point = lambda name: marks[name]["vID"]  # noqa: E731
        across = lambda ids: np.array(ids)[np.argsort(arch[ids, 0])]  # noqa: E731
        near = lambda *at: int(np.linalg.norm(arch - at, axis=1).argmin())  # noqa: E731

        def chain(ids, closed=False):  # 차례 없이 적힌 점들을 가까운 것끼리 잇는다
            left, out = list(ids[1:]), [ids[0]]
            while left:
                out.append(left.pop(int(np.linalg.norm(arch[left] - arch[out[-1]], axis=1).argmin())))
            return np.array(out + out[:1] if closed else out)

        self.lines = {}
        for s, word in (("l", "left"), ("r", "right")):
            self.lines |= {f"upper{s.upper()}": across(line(f"crv_eyelid_upper_{s}")), f"lower{s.upper()}": across(line(f"crv_eyelid_lower_{s}")), f"rim{s.upper()}": across(line(f"crv_outer_eyelid_edge_{word}_lower")),
                           f"crease{s.upper()}": across(line(f"crv_eyefold_{s}")), f"brow{s.upper()}": line(f"brow_middle_line_{s}"), f"nostril{s.upper()}": chain(line(f"crv_nostril_{s}"), True), f"helix{s.upper()}": line(f"crv_ear_outer_helix_{s}")}
        lips = lambda left, right: np.concatenate([line(right)[::-1], line(left)[1:]])  # noqa: E731
        self.lines |= {"lipTop": np.concatenate([line("crv_lip_upper_outer_r")[::-1], lips("crv_lip_philtrum_l", "crv_lip_philtrum_r")[1:], line("crv_lip_upper_outer_l")[1:]]), "lipLow": lips("crv_lip_lower_outer_l", "crv_lip_lower_outer_r"),
                       "seam": across(marks["inner_lips"]["upperlip_zipper"]), "seamLow": across(marks["inner_lips"]["lowerlip_zipper"]), "fold": line("crv_mentolabial_fold"),
                       "helixInL": line("crv_ear_inner_helix_l"), "tragusL": chain(line("ear_tragus_l")), "antitragusL": chain(line("ear_antitragus_l"))}
        self.spots = {"cupid": point("pt_lip_upper_outer_m"), "lipLowM": point("pt_lip_lower_outer_m"), "tip": near(0, -3.55, 11.6), "column": near(0, -4.84, 10.2), "lobeL": point("pt_ear_lobule_connection_l"), "notchL": near(7.12, -3.6, -0.12)}
        for s in "lr":
            self.spots |= {f"corner{s.upper()}": point(f"pt_mouth_corner_{s}"), f"nook{s.upper()}": point(f"pt_eye_corner_inner_{s}"), f"tail{s.upper()}": point(f"pt_eye_corner_outer_{s}"), f"peak{s.upper()}": point(f"pt_lip_philtrum_{s}")}
        for name, at in (("ala", (1.93, -4.03, 9.5)), ("alaTop", (1.73, -3.41, 9.23)), ("alaLow", (1.44, -4.83, 9.33))):
            self.spots |= {f"{name}L": near(*at), f"{name}R": int(self.twin[near(*at)])}
        # 바깥선을 이룰 수 있는 살. 귀와 목은 뺀다. 코의 선은 코에서만 찾는다
        x, y, z = np.abs(arch[:, 0]), arch[:, 1], arch[:, 2]
        face = ~((x > 6.7) & (z < 1.5)) & ~((z < -1.6 * (y + 8)) & (y < -8))
        nose = (x < np.interp(-y, [0, 2.4, 3.3], [1.15, 1.35, 2.15])) & (y < 0.6) & (y > -4.9) & (z > 7.6)
        # 턱뼈의 가장자리. 턱 밑의 살과 귀 뒤의 목은 비스듬히 보면 턱뼈보다 바깥에 놓이므로 뺀다
        jaw = face & (outward(arch, self.triangles)[:, 1] > -0.7) & ~((y < -4.5) & (z < np.interp(-y, *np.array(NAPE).T)))
        self.outer, self.nose, self.jaw = (self.edges[which[self.edges].all(1)] for which in (face, nose, jaw))


def outward(points, triangles):
    """점마다 살이 바깥을 보는 방향."""
    a, b, c = (points[triangles[:, k]] for k in range(3))
    face, out = np.cross(b - a, c - a), np.zeros_like(points)
    for k in range(3):
        np.add.at(out, triangles[:, k], face)
    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)
    return out * np.sign((out * points).sum(1).mean())


def farthest(flat, edges, spot, out):
    """spot을 지나 out으로 뻗은 선에서 가장 멀리 나간 살. (두 점, 두 점의 몫)"""
    along = np.array([-out[1], out[0]])
    a, b = flat[edges[:, 0]], flat[edges[:, 1]]
    before, after = (a - spot) @ along, (b - spot) @ along
    on = np.where(before * after < 0)[0]
    share = before[on] / (before[on] - after[on])
    reach = (a[on] + (b[on] - a[on]) * share[:, None] - spot) @ out
    on, share, reach = (v[np.abs(reach) < 2.5] for v in (on, share, reach))
    if not len(on):
        return None
    k = reach.argmax()
    return edges[on[k]], np.array([1 - share[k], share[k]])


def outward_of(line, inside):
    """선의 점마다 얼굴 바깥을 보는 방향."""
    step = np.gradient(line, axis=0)
    out = np.c_[step[:, 1], -step[:, 0]] / np.linalg.norm(step, axis=1, keepdims=True)
    return out * np.sign(((line - inside) * out).sum(1).mean())


def rough(face, people, names, model):
    """표면이 휘는 정도를 실제 얼굴끼리의 차이에 견주는 행렬. 계수 x의 x·A·x가 (휨 ÷ 그 자리의 보통 차이)²의 합이다."""
    fields = []
    for name in names:
        skin = Skin(people / name / "parts" / "Face.skin")
        whole, _ = face.unfold(skin.points[face.head.ids], face.head.rig)
        eyes = [skin.points[skin.part(w)[0]].mean(0) for w in ("eyeLeft", "eyeRight")]
        fields.append(bent(whole * (EYE[0] * 2 / (eyes[0] - eyes[1])[0]), face.edges))
    usual = np.sqrt(np.mean([((a - b) ** 2).mean(1) for i, a in enumerate(fields) for b in fields[:i]], axis=0))
    known = np.ones(len(usual), bool)
    known[face.edges[face.empty[face.edges].any(1)].ravel()] = False
    for _ in range(3):
        usual += 0.5 * bent(usual, face.edges)
    use = known & (face.arch[:, 1] > -15)
    usual = np.maximum(usual, np.percentile(usual[known], 10))
    steps = (bent(face.basis.reshape(-1, 3, model.size), face.edges)[use] / usual[use].astype(np.float32)[:, None, None]).reshape(-1, model.size)
    return (steps.T @ steps).astype(float)


def solve(face, sheet, model, stiff, rounds=14):
    cameras = {name: Camera(sheet, view) for name, view in sheet["views"].items()}
    inside = {"front": (0, -3), "quarter": (-1, -3.5), "side": (-4, -4)}
    arch, basis, size, count = face.arch, face.basis, model.size, 6 * len(cameras)
    pairs = np.where((arch[:, 0] > 0.05) & (arch[:, 1] > -13))[0][::9]
    neck = np.where(arch[:, 1] < -14)[0][::6]
    skull = np.where((arch[:, 1] > 5.5) | (arch[:, 2] < -3.5) & (arch[:, 1] > -6) & (np.abs(arch[:, 0]) < 7))[0][::8]
    small = face.points[skull].copy()
    small[:, 1] -= (arch[skull, 1] - 3) * sheet["skull"] * np.clip((arch[skull, 1] - 3) / 5, 0, 1)
    small[:, 2] -= (arch[skull, 2] + 3) * sheet["skull"] * np.clip((-3 - arch[skull, 2]) / 6, 0, 1)
    mirror = np.tile(FLIP, len(pairs))[:, None].astype(np.float32)
    still = [basis[rows(pairs)] / EVEN - mirror * basis[rows(face.twin[pairs])] / EVEN, basis[rows(neck)] / FIRM, basis[rows(skull)] / 0.35] + [b / 0.02 for _, b in face.eyes]
    still = np.concatenate([part.astype(np.float32) for part in still])
    prior = np.zeros((size + count, size + count))
    prior[:size, :size] = np.eye(size) + stiff + still.T @ still
    prior[size:, size:] = np.diag(np.tile(1 / GUESS ** 2, len(cameras)))
    x = np.zeros(size)
    for turn in range(rounds):
        base = face.points + face.calm
        points = base + (basis @ x).reshape(-1, 3)
        eyes = [centre + b @ x for centre, b in face.eyes]
        line, want, miss = [], [], {}

        def ask(view, order, name, ids, share, goal, ways):
            """살 한 곳이 그림의 goal에 놓이기를 바란다. ways는 (방향, 믿는 크기)들이다."""
            camera = cameras[view]
            spot, b = (eyes[ids], face.eyes[ids][1]) if share is None else (share @ points[ids], np.tensordot(share, basis.reshape(-1, 3, size)[ids], 1))
            here, slope = camera.see(spot[None])
            by_camera = np.stack([(camera.see(spot[None], camera.q + e)[0][0] - here[0]) / 1e-4 for e in np.eye(6) * 1e-4], 1)
            for k, (way, trust) in enumerate(ways):
                gap = float(np.dot(way, goal - here[0]))
                firm = 1 / (trust * LOOSE[view]) / np.sqrt(1 + (gap / (4 * trust * LOOSE[view])) ** 2)  # 크게 어긋난 것은 잘못 짚은 것이기 쉬우니 덜 믿는다
                row = np.zeros(size + count)
                row[:size], row[size + order * 6:size + order * 6 + 6] = way @ slope[0] @ b, way @ by_camera
                line.append(row * firm)
                want.append(gap * firm)
                if k == 0:
                    miss.setdefault(view, {}).setdefault(name, []).append(abs(gap))

        for order, (view, camera) in enumerate(cameras.items()):
            flat = camera.see(points)[0]
            for name, goals in sheet["lines"].get(view, {}).items():
                goals, kind, trust = np.array(goals), side_of(name), TRUST[side_of(name)]
                if kind in OUTER:
                    ways = outward_of(goals, (-2, -2.5) if kind == "noseEdge" else inside[view])
                    for goal, way in zip(goals, ways):
                        hit = farthest(flat, {"noseEdge": face.nose, "jaw": face.jaw}.get(kind, face.outer), goal, way)
                        if hit:
                            ask(view, order, name, *hit, goal, [(way, trust)])
                    continue
                for key in ("seam", "seamLow") if name == "seam" else (name,):  # 맞닿은 두 입술은 한 선에 놓인다
                    ids = face.lines[key]
                    a, step = flat[ids[:-1]], flat[ids[1:]] - flat[ids[:-1]]
                    for goal in goals:
                        t = np.clip(((goal - a) * step).sum(1) / np.maximum((step ** 2).sum(1), 1e-9), 0, 1)
                        k = np.linalg.norm(a + step * t[:, None] - goal, axis=1).argmin()
                        way = np.array([-step[k, 1], step[k, 0]]) / max(np.linalg.norm(step[k]), 1e-9)
                        ask(view, order, name, ids[[k, k + 1]], np.array([1 - t[k], t[k]]), goal, [(way, trust), (np.array([way[1], -way[0]]), trust * 5)])
            for name, goal in sheet["at"].get(view, {}).items():
                kind, trust = side_of(name), TRUST[side_of(name)] if name != "lipLowM" else TRUST["lipLowM"]
                ids, share = (int(name == "eyeR"), None) if kind == "eye" else (np.array([face.spots[name]]), np.ones(1))
                ask(view, order, name, ids, share, np.array(goal), [(np.array([1.0, 0]), trust), (np.array([0, 1.0]), trust)])
        # 좌우, 목, 머리통, 두 눈알의 자리는 그림과 상관없이 지킨다
        hold = np.r_[(points[face.twin[pairs]] * FLIP - points[pairs]).ravel() / EVEN, (base - points)[neck].ravel() / FIRM, (small - points[skull]).ravel() / 0.35, np.concatenate([(EYE * way - eye) / 0.02 for eye, way in zip(eyes, (1, FLIP))])]
        line, want = np.array(line), np.array(want)
        now = np.r_[x, np.concatenate([camera.q for camera in cameras.values()])]
        pull = line.T @ want - prior @ now
        pull[:size] += still.T @ (hold + still @ x)
        step = np.linalg.solve(line.T @ line + prior, pull) * (0.7 if turn < 3 else 1)
        x = x + step[:size]
        for order, camera in enumerate(cameras.values()):
            camera.q = camera.q + step[size + order * 6:size + order * 6 + 6]
    for view, camera in cameras.items():
        print(f"{view}: {camera.found()}\n  " + ", ".join(f"{name} {np.mean(v):.3f}" for name, v in miss[view].items()) + f"\n  모두 {np.mean(np.concatenate(list(miss[view].values()))):.3f}cm")
    print(f"계수의 크기 {np.sqrt((x ** 2).mean()):.2f}, 가장 큰 것 {np.abs(x).max():.2f}")
    return x, cameras


def brow_line(points, sheet, camera):
    """그림에서 잰 눈썹의 윤곽을 style.py의 trace가 읽는 [가운데에서 잰 거리, 아랫선, 윗선]으로 옮긴다. 두 눈썹의 평균이다."""
    skin = points[points[:, 2] > 3]
    flat = camera.see(skin)[0]
    nod = camera.nod
    edges = {}
    for name in ("low", "high"):
        places = np.array(sheet["brows"][name], float)
        ids = np.argsort(np.linalg.norm(flat[None] - places[:, None], axis=2), axis=1)[:, :4]
        share = 1 / (np.linalg.norm(flat[ids] - places[:, None], axis=2) + 0.02)
        at = (skin[ids] * (share / share.sum(1, keepdims=True))[..., None]).sum(1)
        height = at[:, 1] * np.cos(nod) - (at[:, 2] - EYE[2]) * np.sin(nod)
        edges[name] = [(np.abs(at[side, 0]), height[side]) for side in (at[:, 0] > 0, at[:, 0] < 0)]
    first, last = (pick([np.sort(x)[k] for sides in edges.values() for x, _ in sides]) for pick, k in ((np.min, 0), (np.max, -1)))
    line = []
    for x in np.linspace(first, last, 12):
        heights = [np.mean([np.interp(x, np.sort(a), h[np.argsort(a)]) for a, h in edges[name]]) for name in ("low", "high")]
        line.append([round(float(v), 2) for v in (x, heights[0] - SPILL[0], heights[1] + SPILL[1])])
    return line


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("person", type=Path)
    ask.add_argument("sheet", type=Path)
    ask.add_argument("people", type=Path)
    o = ask.parse_args()
    who, sheet, model = read_person(o.person), json.loads(o.sheet.read_text(encoding="utf-8")), FaceModel()
    who.pop("form", None)
    face = Face(who, o.people, model)
    names = sorted(folder.name for folder in o.people.iterdir() if (folder / "parts" / "Face.skin").exists())
    stiff = model.agree() * (face.size / AGREE) ** 2 + rough(face, o.people, names, model) * BEND
    x, cameras = solve(face, sheet, model, stiff)
    if "brows" in sheet:
        who.setdefault("style", {})["line"] = brow_line(face.points + face.calm + (face.basis @ x).reshape(-1, 3), sheet, cameras["front"])
    text = json.dumps(who, ensure_ascii=False, indent=1)
    form = ",\n".join(f'  "{name}": {json.dumps(x[span].round(3).tolist())}' for name, span in model.columns.items())
    o.person.write_text(f'{text[:-2]},\n "form": {{\n{form}\n }}\n}}\n', encoding="utf-8", newline="\n")
    first = np.full(len(face.arch), -1)
    first[face.head.rig[::-1]] = np.arange(len(face.head.rig))[::-1]
    places = {**face.lines, **{name: [spot] for name, spot in face.spots.items()}}
    sheet["vertices"] = {name: [int(v) for v in first[ids] if v >= 0] for name, ids in places.items()}
    sheet["found"] = {name: camera.found() for name, camera in cameras.items()}
    o.sheet.write_text(written(sheet), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
