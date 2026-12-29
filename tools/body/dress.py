"""선 몸에 옷을 지어 입힌다. Blender 안에서 돈다.

    blender -b --factory-startup -P tools/body/dress.py -- <몸.npz> <옷본.json> <둘 파일.npz>

옷마다 몸보다 넉넉한 껍질을 뜨고, 목선과 소맷부리와 밑단에서 자른 뒤, 띠를 두를 자리를 조이면서 천을 늘어뜨린다. 주름은 손으로 그리지 않고 남는 천이 접히며 생긴다.
자리는 cm이고 +y가 위, +z가 앞이다. Blender 안에서는 m이고 z가 위, -y가 앞이다."""
import json
import math
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

FALL = 26  # 띠를 다 조일 때까지의 장 수
COWL = 0.3  # 두건 단의 두께(cm)


def to_blender(p):
    return np.asarray(p)[:, [0, 2, 1]] * [0.01, -0.01, 0.01]


def to_game(p):
    return np.asarray(p)[:, [0, 2, 1]] * [100, 100, -100]


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def new(name, points, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(to_blender(points).tolist(), [], [list(map(int, f)) for f in faces])
    mesh.validate()
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(thing)
    return thing


def read(thing, live=False):
    """물건의 점, 면, 방향. live면 천 계산을 마친 모습이다."""
    source = thing.evaluated_get(bpy.context.evaluated_depsgraph_get()) if live else thing
    mesh = source.data
    p, n = np.empty(len(mesh.vertices) * 3), np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", p)
    mesh.vertices.foreach_get("normal", n)
    return to_game(p.reshape(-1, 3)), [tuple(f.vertices) for f in mesh.polygons], to_game(n.reshape(-1, 3)) / 100


def bake(thing, *kinds):
    """모디파이어를 차례로 걸어 그물에 굳힌다. kinds는 (종류, 값들)이다."""
    for kind, values in kinds:
        m = thing.modifiers.new(kind, kind)
        for k, v in values.items():
            setattr(m, k, v)
    mesh = bpy.data.meshes.new_from_object(thing.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    thing.modifiers.clear()
    thing.data = mesh
    return thing


def edges_of(faces):
    e = np.array([(f[i], f[(i + 1) % len(f)]) for f in faces for i in range(len(f))])
    return np.unique(np.sort(e, 1), axis=0)


def loops_of(faces):
    """열린 가장자리를 한 바퀴씩 이은 점의 차례."""
    way = {}
    pairs = {(f[i], f[(i + 1) % len(f)]) for f in faces for i in range(len(f))}
    for a, b in pairs:
        if (b, a) not in pairs:
            way.setdefault(a, []).append(b)
    loops = []
    while way:
        start = at = next(iter(way))
        loop = []
        while at in way:
            loop.append(at)
            after = way[at].pop()
            if not way[at]:
                del way[at]
            at = after
        if at == start and len(loop) > 2:
            loops.append(np.array(loop))
    return loops


def even(q, times):
    """고리의 차례로 놓인 값을 이웃과 고르게 한다."""
    for _ in range(times):
        q = 0.5 * q + 0.25 * (np.roll(q, 1, 0) + np.roll(q, -1, 0))
    return q


class Tailor:
    def __init__(self, body):
        self.b = body
        self.J = {k: np.array(v) for k, v in json.loads(str(body["joints"])).items()}
        self.skin = new("skin", np.r_[body["p"], body["face"]], [*body["f"], *(body["fi"] + len(body["p"]))])
        # 몸과 목을 한 겹으로 잇고 눈과 입의 구멍을 메운다
        bm = bmesh.new()
        bm.from_mesh(self.skin.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0012)
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(self.skin.data)
        bm.free()
        self.fold = {}  # 옷마다 안으로 접어 넣은 단의 점인가
        rings = body["belt"]
        self.belt_y = rings[2][:, 1].mean()
        self.rings = rings
        # 천이 부딪히는 살은 닫힌 한 겹으로 다시 뜬다. 몸과 얼굴 그물을 이은 어깨에는 뒤집힌 면과 세 겹으로 만나는 변이 있어, 그대로 부딪히면 그 위의 어깨끈이 구겨진다
        self.wall = bake(new("wall", *read(self.skin)[:2]), ("REMESH", dict(mode="VOXEL", voxel_size=0.005)), ("SMOOTH", dict(factor=0.5, iterations=2)))
        self.wall.modifiers.new("hit", "COLLISION")
        self.wall.collision.thickness_inner = 0.02
        self.wall.collision.cloth_friction = 12
        self.girdle()
        self.limb = np.r_[body["arm"][body["f"]].mean(1), np.zeros(len(body["fi"]))]
        self.tree = BVHTree.FromPolygons(to_blender(np.r_[body["p"], body["face"]]).tolist(), [list(map(int, f)) for f in np.r_[body["f"], body["fi"] + len(body["p"])]])

    # ── 몸의 치수 ──
    def arm(self, p, side):
        """팔을 따라 어깨에서 잰 길이, 팔의 축에서 벌어진 거리, 축의 자리"""
        S, E, W = (self.J[f"{n}{side}"] for n in ("arm", "fore", "hand"))
        L1, L2 = np.linalg.norm(E - S), np.linalg.norm(W - E)
        a, b = unit(E - S), unit(W - E)
        s, t = np.clip((p - S) @ a, 0, L1), np.clip((p - E) @ b, 0, L2 * 1.15)
        c1, c2 = S + s[:, None] * a, E + t[:, None] * b
        d1, d2 = np.linalg.norm(p - c1, axis=1), np.linalg.norm(p - c2, axis=1)
        low = d2 < d1
        return np.where(low, L1 + t, s), np.where(low, d2, d1), np.where(low[:, None], c2, c1), L1 + L2

    def armful(self, p):
        """그 자리의 옷이 팔을 따르는 정도(0..1). 가장 가까운 살의 뼈 비중이다"""
        out = np.zeros(len(p))
        for i, q in enumerate(to_blender(p)):
            face = self.tree.find_nearest(Vector(q))[2]
            out[i] = self.limb[face]
        return out

    def apart(self, p, w, e, gap=1.3):
        """소매와 몸통이 맞닿아 한 천으로 붙지 않게, 겨드랑이 아래에서는 맞은편 살과의 사이를 둘이 나눠 쓴다."""
        points, faces = to_blender(np.r_[self.b["p"], self.b["face"]]).tolist(), np.r_[self.b["f"], self.b["fi"] + len(self.b["p"])]
        limb, body = (BVHTree.FromPolygons(points, [list(map(int, f)) for f in faces[pick]]) for pick in (self.limb > 0.5, self.limb < 0.5))
        s = np.minimum(self.arm(p, "L")[0], self.arm(p, "R")[0])
        loose = np.where(w > 0.5, ramp(10, 16, s), ramp(self.J["armL"][1] - 12, self.J["armL"][1] - 18, p[:, 1]))
        for i in np.where(loose > 0)[0]:
            far = (body if w[i] > 0.5 else limb).find_nearest(Vector(to_blender(p[i:i + 1])[0]))[3] * 100
            e[i] += (min(e[i], max(0.3, (far - gap) / 2)) - e[i]) * loose[i]
        return e

    def girdle(self):
        """늘어진 천이 얹히는 허리띠. 앞은 버클과 띠 끝이 있어 더 두껍다."""
        rings, around = self.rings, self.rings.shape[1]
        out = unit((rings - rings.mean(1, keepdims=True)) * [1, 0, 1])
        front = ramp(0.2, 0.6, out[..., 2:])
        outer = rings + out * (0.6 + 0.45 * front)
        p = np.r_[rings, outer[::-1]]
        rows = len(p)
        faces = [(i * around + k, i * around + (k + 1) % around, (i + 1) % rows * around + (k + 1) % around, (i + 1) % rows * around + k) for i in range(rows) for k in range(around)]
        band = new("belt", p.reshape(-1, 3), faces)
        bm = bmesh.new()
        bm.from_mesh(band.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(band.data)
        bm.free()
        band.modifiers.new("hit", "COLLISION")
        band.collision.thickness_outer, band.collision.thickness_inner = 0.002, 0.02
        band.collision.cloth_friction = 12

    def belt(self, p, slack):
        """허리띠 안쪽 면으로 조인 자리와, 앞이 들린 띠의 한가운데에서 잰 높이. slack만큼 띠보다 안쪽이다"""
        rings, middle = self.rings, (self.rings[2][:, 2].max() + self.rings[2][:, 2].min()) / 2
        a = np.arctan2(p[:, 0], p[:, 2] - middle) % (2 * np.pi)
        rad, up = np.zeros((len(rings), len(p))), np.zeros((len(rings), len(p)))
        for i, r in enumerate(rings):
            ra = np.arctan2(r[:, 0], r[:, 2] - middle) % (2 * np.pi)
            order = np.argsort(ra)
            rad[i] = np.interp(a, ra[order], np.hypot(r[:, 0], r[:, 2] - middle)[order], period=2 * np.pi)
            up[i] = np.interp(a, ra[order], r[:, 1][order], period=2 * np.pi)
        # 허리는 위로 갈수록 가늘다. 고리 사이는 높이에 따라 잇는다
        i = np.clip((up < p[:, 1]).sum(0) - 1, 0, len(rings) - 2)
        n = np.arange(len(p))
        t = np.clip((p[:, 1] - up[i, n]) / (up[i + 1, n] - up[i, n]), 0, 1)
        wide = rad[i, n] * (1 - t) + rad[i + 1, n] * t - slack
        return np.c_[np.sin(a) * wide, p[:, 1], np.cos(a) * wide + middle], p[:, 1] - up[2]

    def cinch(self, p, slack, flare):
        """허리띠에 조인 자리와 붙드는 세기. 띠 위로 나오면서 flare만큼 벌어지고 차츰 놓여, 천이 띠 위에서 톱니로 접히지 않는다"""
        high = self.belt(p, 0)[1]
        return self.belt(p, slack - flare * ramp(2.2, 4.0, high))[0], np.round(ramp(4.0, 2.2, high), 1)

    def inside(self, p, rings, side, slack):
        """장화 목이나 팔토시 안쪽 면으로 조인 자리. rings는 왼쪽에서 잰 고리들이고, slack만큼 안쪽이다"""
        flip = np.array([1 if side == "L" else -1, 1, 1])
        mid = rings.mean(1) * flip
        way = unit(mid[-1] - mid[0])
        at, t = (mid - mid[0]) @ way, (p - mid[0]) @ way
        order = np.argsort(at)
        axis = np.stack([np.interp(t, at[order], mid[order, k]) for k in range(3)], 1)
        rad = np.interp(t, at[order], np.linalg.norm(rings * flip - mid[:, None], axis=2).mean(1)[order]) - slack
        out = p - axis
        return axis + unit(out - (out @ way)[:, None] * way) * rad[:, None]

    # ── 재단 ──
    def shell(self, name, ease, keep, cell=0.65, calm=14, limbs=True):
        """몸에서 ease(점, 방향)만큼 뜬 껍질. keep(점)이 양수인 곳만 남긴다. limbs가 거짓이면 팔을 떼고 어깨를 메운 몸통에서 뜬다."""
        base = bpy.data.objects.new(name, self.skin.data.copy())
        bpy.context.scene.collection.objects.link(base)
        if not limbs:
            arms = self.armful(read(base)[0]) > 0.5
            bm = bmesh.new()
            bm.from_mesh(base.data)
            bm.verts.ensure_lookup_table()
            was = {e for e in bm.edges if e.is_boundary}
            bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(arms)[0]], context="VERTS")
            # 잘린 둘레의 변마다 가운데 점과 잇는 세모를 놓아 덮는다. holes_fill은 둘레가 한 점에서 맞닿으면 메우지 않고, 틈이 남으면 REMESH가 몸통을 통째로 버린다
            rim = [e for e in bm.edges if e.is_boundary and e not in was]
            for side in (1, -1):
                ring = [e for e in rim if e.verts[0].co.x * side > 0]
                spots = {v for e in ring for v in e.verts}
                mid = bm.verts.new(sum((v.co for v in spots), Vector()) / len(spots))
                for e in ring:
                    bm.faces.new((*e.verts, mid))
                if any(e.is_boundary for e in mid.link_edges):
                    raise RuntimeError("어깨를 메우지 못했다")
            bm.to_mesh(base.data)
            bm.free()
        bake(base, ("REMESH", dict(mode="VOXEL", voxel_size=0.009)), ("SMOOTH", dict(factor=0.5, iterations=10)))
        p, faces, n = read(base)
        w = self.armful(p)
        far = keep(p, w) > -14
        q = p + n * self.apart(p, w, ease(p, n, w))[:, None]
        base.data.vertices.foreach_set("co", to_blender(q).ravel())
        bm = bmesh.new()
        bm.from_mesh(base.data)
        bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(~far)[0]], context="VERTS")
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
        bm.to_mesh(base.data)
        bm.free()
        bake(base, ("REMESH", dict(mode="VOXEL", voxel_size=cell / 100)), ("SMOOTH", dict(factor=0.5, iterations=calm)))
        self.cut(base, keep)
        base.name = name
        return base

    def cut(self, thing, keep):
        """keep이 0인 선을 따라 깨끗하게 자른다. 선에 걸친 변에서 가까운 쪽 점을 선 위로 옮기고 바깥을 버린다."""
        p, faces, _ = read(thing)
        f, e = keep(p, self.armful(p)), edges_of(faces)
        a, b = e[:, 0], e[:, 1]
        cross = np.sign(f[a]) != np.sign(f[b])
        a, b = a[cross], b[cross]
        t = f[a] / (f[a] - f[b])
        spot = p[a] + (p[b] - p[a]) * t[:, None]
        near = np.where(t < 0.5, a, b)
        total, count = np.zeros_like(p), np.zeros(len(p))
        np.add.at(total, near, spot)
        np.add.at(count, near, 1)
        hit = count > 0
        p[hit] = total[hit] / count[hit, None]
        value = np.where(hit, 0, f)
        thing.data.vertices.foreach_set("co", to_blender(p).ravel())
        bm = bmesh.new()
        bm.from_mesh(thing.data)
        bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(value < 0)[0]], context="VERTS")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        self.largest(bm)
        # 뾰족하게 남은 자투리를 떼고 자른 선을 고르게 편다
        for _ in range(3):
            loose = [f for f in bm.faces if sum(e.is_boundary for e in f.edges) >= len(f.edges) - 1]
            if not loose:
                break
            bmesh.ops.delete(bm, geom=loose, context="FACES")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        bmesh.ops.remove_doubles(bm, verts=[v for v in bm.verts if v.is_boundary], dist=0.0018)
        bm.to_mesh(thing.data)
        bm.free()
        p, faces, _ = read(thing)
        for loop in loops_of(faces):
            p[loop] = even(p[loop], 8)
        thing.data.vertices.foreach_set("co", to_blender(p).ravel())
        thing.data.update()

    @staticmethod
    def largest(bm):
        """가장 큰 조각만 남긴다."""
        left, best = set(bm.verts), set()
        while left:
            pile, seen = [left.pop()], set()
            while pile:
                v = pile.pop()
                seen.add(v)
                for e in v.link_edges:
                    o = e.other_vert(v)
                    if o in left:
                        left.discard(o)
                        pile.append(o)
            if len(seen) > len(best):
                best = seen
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in best], context="VERTS")

    # ── 천 ──
    def drape(self, thing, pins, goal, cloth, frames):
        """pins(0..1)로 붙든 점을 goal로 옮기며 나머지를 늘어뜨린다. cloth의 over는 살에서 띄울 거리(cm)다."""
        p, _, _ = read(thing)
        thing.shape_key_add(name="cut")
        tight = thing.shape_key_add(name="tight")
        tight.data.foreach_set("co", to_blender(np.where(pins[:, None] > 0, goal, p)).ravel())
        for frame, value in ((1, 0.0), (FALL, 1.0)):
            tight.value = value
            tight.keyframe_insert("value", frame=frame)
        group = thing.vertex_groups.new(name="pin")
        for w in np.unique(pins[pins > 0]):
            group.add(np.where(pins == w)[0].tolist(), float(w), "REPLACE")
        self.wall.collision.thickness_outer = cloth.get("over", 0.2) / 100
        m = thing.modifiers.new("cloth", "CLOTH")
        s, c = m.settings, m.collision_settings
        s.quality, s.mass, s.air_damping = 7, cloth.get("mass", 0.18), 2.0
        s.tension_stiffness = s.compression_stiffness = cloth.get("stretch", 18)
        s.shear_stiffness, s.bending_stiffness = cloth.get("shear", 5), cloth.get("bend", 2.5)
        s.tension_damping = s.compression_damping = s.shear_damping = 8
        s.bending_damping = 0.5
        s.shrink_min = -cloth.get("full", 0.05)
        s.vertex_group_mass, s.pin_stiffness = "pin", 1.0
        c.collision_quality, c.distance_min = 3, 0.0015
        c.use_self_collision, c.self_distance_min, c.self_friction = True, 0.0015, 5
        m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
        scene = bpy.context.scene
        scene.frame_start, scene.frame_end = 1, frames
        for frame in range(1, frames + 1):
            scene.frame_set(frame)
        q, faces, _ = read(thing, live=True)
        thing.modifiers.clear()
        thing.shape_key_clear()
        thing.data.vertices.foreach_set("co", to_blender(q).ravel())
        thing.data.update()
        return thing

    def finish_cloth(self, thing, calm=4):
        """그물의 눈 크기만 한 잔 요철을 펴고, 몸을 파고든 곳을 밖으로 민다."""
        p, faces, _ = read(thing)
        e, rim = edges_of(faces), loops_of(faces)
        edge = np.zeros(len(p), bool)
        for loop in rim:
            edge[loop] = True
        count = np.maximum(np.bincount(e.ravel(), minlength=len(p)), 1)[:, None]
        for push in (0.55, -0.57) * calm:
            near = np.zeros_like(p)
            np.add.at(near, e[:, 0], p[e[:, 1]])
            np.add.at(near, e[:, 1], p[e[:, 0]])
            p = np.where(edge[:, None], p, p + push * (near / count - p))
        for loop in rim:
            p[loop] = even(p[loop], 4)
        q = to_blender(p)
        for i in range(len(q)):
            v = Vector(q[i])
            at, normal, _, _ = self.tree.find_nearest(v, 0.03)
            if at is not None and (v - at) @ normal < 0.0025:
                q[i] = at + normal * 0.0025
        thing.data.vertices.foreach_set("co", q.ravel())
        thing.data.update()

    def hem(self, thing, deep=1.0, thick=0.18):
        """가장자리를 안으로 접어 넣어 천의 두께가 보이게 한다. 접힌 자리마다 고리 셋을 잇는다."""
        p, faces, n = read(thing)
        p, faces, e = list(p), list(faces), edges_of(faces)
        base = np.array(p)
        near, count = np.zeros_like(base), np.zeros(len(base))
        for a, b in ((0, 1), (1, 0)):
            np.add.at(near, e[:, a], base[e[:, b]])
            np.add.at(count, e[:, a], 1)
        for loop in loops_of(faces):
            along = np.roll(base[loop], -1, 0) - np.roll(base[loop], 1, 0)
            up = unit(even(n[loop], 6))
            if sum(up[k] @ to_game(np.array([self.tree.find_nearest(Vector(q))[1]]))[0] for k, q in enumerate(to_blender(base[loop]))) < 0:  # 밖으로 접은 두건의 앞자락은 천의 뒷면이 밖이다
                up = -up
            into = np.cross(up, along)
            into *= np.sign((into * (near[loop] / count[loop][:, None] - base[loop])).sum())
            into = unit(even(into, 6))
            last = loop
            for drop, inward in ((0.35, -0.10), (1.0, 0.05), (1.15, deep)):
                ring = np.arange(len(p), len(p) + len(loop))
                p += list(base[loop] - up * thick * drop + into * inward)
                for k in range(len(loop)):
                    m = (k + 1) % len(loop)
                    faces.append((last[m], last[k], ring[k], ring[m]))
                last = ring
        mesh = bpy.data.meshes.new(thing.name)
        mesh.from_pydata(to_blender(np.array(p)).tolist(), [], [list(map(int, f)) for f in faces])
        mesh.validate()
        thing.data = mesh
        self.fold[thing.name] = np.arange(len(p)) >= len(base)

    # ── 옷본 ──
    def shirt(self, o):
        """머리부터 꿰어 입는 웃옷. 목이 둥글고 앞이 조금 트였다."""
        neck, top = self.J["neck"], self.J["armL"][1]
        wrist = o.get("cuff", 3.0)
        wide, dip, slit = o.get("neck", 1.6), o.get("dip", 0.0), o.get("slit", 7.0)
        f = self.b["face"]
        rings = [f[(f[:, 1] < self.b["eye"] - 13) & (np.abs(f[:, 1] - neck[1] - up) < 0.8) & (np.hypot(f[:, 0], f[:, 2] - neck[2]) > 4)] for up in np.arange(2, 8, 0.5)]
        rings = [q for q in rings if len(q) > 30]
        ring = min(rings, key=lambda q: np.ptp(q[:, 0]))  # 목의 가장 가는 자리
        # 목선은 앞이 빗장뼈 사이, 뒤가 목덜미 뼈의 높이인 기운 면이다
        flesh = np.r_[self.b["p"], f]
        spine = flesh[np.abs(flesh[:, 0]) < 1]
        bare = f[(np.abs(f[:, 0]) < 4) & (f[:, 2] > neck[2] + 3)][:, 1].min() + 1.4  # 얼굴에 달린 살은 여기까지다
        low, high = max(neck[1] - 4.5 - dip, bare), neck[1] + 0.8
        slit = min(slit, low - bare + 0.8)
        fore, back = spine[np.abs(spine[:, 1] - low) < 1][:, 2].max(), spine[np.abs(spine[:, 1] - high) < 1][:, 2].min()
        mid, ra, rb = np.array([0, neck[1] + 2, (fore + back) / 2]), np.ptp(ring[:, 0]) / 2 + wide, (fore - back) / 2 + wide
        lean = (high - low) / (fore - back)
        self.neck = (mid, ra, rb)

        def keep(p, w):
            above, aside = (low + lean * (fore - p[:, 2]) - p[:, 1]) / math.hypot(1, lean), np.abs(p[:, 0]) - ra
            blend = np.maximum(5 - np.abs(above - aside), 0) / 5
            hole = np.maximum(above, aside) + blend ** 2 * 1.25  # 모서리를 둥글린다
            hole = np.where((p[:, 1] > mid[1] + 3) & (w < 0.5), -9.0, hole)
            v = np.abs(p[:, 0]) - 0.35 - 0.13 * np.maximum(p[:, 1] - (low - slit), 0)
            v = np.where((p[:, 2] > 0) & (p[:, 1] > low - slit) & (slit > 0), v, 9.0)
            hem = self.belt(p, 0)[1] + 1.8
            end = np.full(len(p), 9.0)
            for side in "LR":
                s, d, _, long = self.arm(p, side)
                on = (w > 0.5) & (np.sign(p[:, 0]) == (1 if side == "L" else -1)) & (s > 12)
                end = np.where(on, np.minimum(end, long - wrist - s), end)
            hem = np.where(w > 0.5, 9.0, hem)
            return np.minimum.reduce([hole, v, hem, end])

        def ease(p, n, w):
            low = ramp(top - 4, self.belt_y + 12, p[:, 1])
            e = o.get("ease", 2.2) * (0.55 + 0.45 * low)
            sleeve = 0.9 + (o.get("sleeve", 2.4) - 0.9) * ramp(2, 22, np.minimum(self.arm(p, "L")[0], self.arm(p, "R")[0]))  # 어깨는 붙고 팔꿈치로 가며 넉넉해진다
            e += (sleeve - e) * ramp(0.1, 0.9, w)
            return np.where(n[:, 1] > 0.25, 0.5 + (e - 0.5) * ramp(0.85, 0.25, n[:, 1]), e)

        thing = self.shell("shirt", ease, keep, o.get("cell", 0.65))
        p, faces, _ = read(thing)
        edge = np.zeros(len(p), bool)
        pair = np.sort(np.array([(f[i], f[(i + 1) % len(f)]) for f in faces for i in range(len(f))]), 1)
        rows, count = np.unique(pair, axis=0, return_counts=True)
        edge[rows[count == 1].ravel()] = True
        pins, goal = np.zeros(len(p)), p.copy()
        # 허리띠
        w = self.armful(p)
        held, hold = self.cinch(p, o.get("slack", 0.25), 1.0)
        waist = (hold > 0) & (w < 0.5)
        goal[waist], pins[waist] = held[waist], hold[waist]
        # 목선은 살 위에 얹는다
        for i in np.where(edge & (p[:, 1] > top - 16) & (np.abs(p[:, 0]) < 16))[0]:
            at, normal, _, _ = self.tree.find_nearest(Vector(to_blender(p[i:i + 1])[0]))
            goal[i] = to_game(np.array([at + normal * 0.0045]))[0]
            pins[i] = 1
        # 소맷부리
        for side in "LR":
            s, d, axis, long = self.arm(p, side)
            start = long - wrist - o.get("band", 1.4)
            on = (w > 0.5) & (np.sign(p[:, 0]) == (1 if side == "L" else -1)) & (s > start - 1.6)
            loose = ramp(start, start - 1.6, s[on])  # 조인 데서 부푼 데로 차츰 넘어간다
            if len(self.b["bracer"]):  # 팔토시 안으로 들어간다
                goal[on] = self.inside(p[on], self.b["bracer"], side, 0.1 - 0.8 * loose)
            else:
                goal[on] = axis[on] + unit(p[on] - axis[on]) * (self.wrist(side, s[on]) + 0.8 * loose)[:, None]
            pins[on] = np.round(1 - loose, 1)
        self.drape(thing, pins, goal, o, o.get("frames", 70))
        self.finish_cloth(thing)
        self.pit = self.parting(thing)
        self.hem(thing)
        return thing

    def parting(self, thing):
        """소매가 몸통에서 갈라지는 가장 낮은 높이. 어깨 위에서 겨드랑이까지 한 바퀴 이어진 솔기를 따라간다. 팔꿈치가 허리에 가까운 데의 솔기는 따로 떨어져 있어 세지 않는다"""
        p, faces, _ = read(thing)
        e, w = edges_of(faces), self.armful(p) > 0.5
        seam = np.zeros(len(p), bool)
        seam[e[w[e[:, 0]] != w[e[:, 1]]].ravel()] = True
        a, b = e[seam[e].all(1)].T
        group, last = np.arange(len(p)), None
        while last is None or (group != last).any():
            last, low = group.copy(), np.minimum(group[a], group[b])
            np.minimum.at(group, a, low)
            np.minimum.at(group, b, low)
            group = group[group]
        rings = [seam & (group == group[on[p[on, 1].argmax()]]) for on in (np.where(seam & (p[:, 0] * side > 0))[0] for side in (1, -1))]
        return min(p[ring, 1].min() for ring in rings)

    def wrist(self, side, s):
        """소맷부리를 조인 반지름. 그 자리의 팔뚝보다 조금 크다"""
        p = self.b["p"]
        t, d, _, long = self.arm(p, side)
        on = (d < 7) & (np.sign(p[:, 0]) == (1 if side == "L" else -1))
        marks = np.linspace(long * 0.6, long, 24)
        rad = [np.percentile(d[on & (np.abs(t - m) < 0.8)], 92) for m in marks]
        return np.interp(s, marks, rad) + 0.55

    def trousers(self, o):
        """바지. 장화 목 안으로 들어간다."""
        boot = self.b["boot"]
        top, low = self.belt_y - 3.0, boot[1][:, 1].mean()
        thing = self.shell("trousers", lambda p, n, w: np.full(len(p), o.get("ease", 1.8)) * (0.6 + 0.4 * ramp(top, top - 14, p[:, 1])),
                           lambda p, w: np.where(w > 0.5, -9.0, np.minimum(top - p[:, 1], p[:, 1] - low)), o.get("cell", 0.7))
        p, _, _ = read(thing)
        pins, goal = np.zeros(len(p)), p.copy()
        waist = p[:, 1] > top - 1.2
        held, _ = self.belt(p, 0.9)
        goal[waist], pins[waist] = held[waist], 1
        for side in "LR":
            on = (np.sign(p[:, 0]) == (1 if side == "L" else -1)) & (p[:, 1] < boot[:, :, 1].mean(1)[3] + 0.8)
            goal[on] = self.inside(p[on], boot, side, 0.15)
            pins[on] = 1
        self.drape(thing, pins, goal, o, o.get("frames", 70))
        self.finish_cloth(thing)
        return thing

    def vest(self, o):
        """셔츠 위에 입는 조끼나 보디스. 앞을 끈으로 엮거나 단추로 여민다."""
        top, low = self.J["armL"][1], self.belt_y - 2.0
        mid, gap = self.neck[0], o.get("gap", 0.9)
        # 어깨끈의 바깥쪽과 안쪽, 그 안쪽 가장자리가 어깨를 넘는 높이
        hold = self.J["armL"][0] - o.get("strap", 2.6)
        inner = hold - o.get("wide", 4.0)
        flesh = np.r_[self.b["p"], self.b["face"]]  # 어깨 위쪽의 살은 얼굴 그물에 있다
        crest = flesh[(np.abs(np.abs(flesh[:, 0]) - inner) < 0.6) & (flesh[:, 1] < mid[1] + 3)][:, 1].max() + 1.8
        fore, back = mid[1] - o.get("deep", 12.0) - 6.5, mid[1] - 4.5
        under = min(top - 12, self.pit - 1.5)  # 진동은 소매가 갈라지는 데보다 낮아야 소매가 조끼를 뚫지 않는다

        def keep(p, w):
            x = np.abs(p[:, 0])
            front = p[:, 2] > mid[2]
            side = x / inner
            brim = np.where(front, fore + (crest - fore) * side ** 1.4, back + (crest - back) * side ** 2) - p[:, 1]
            brim = np.where((p[:, 1] > mid[1] + 3) & (w < 0.5), -9.0, brim)
            above, aside = under - p[:, 1], hold - x
            hole = np.maximum(above, aside) + np.maximum(6 - np.abs(above - aside), 0) ** 2 / 24  # 진동의 아래쪽을 둥글린다
            open_ = np.where(front & (gap > 0), x - gap / 2 - 0.05 * np.maximum(p[:, 1] - low - 12, 0) * (gap > 0.3), 9.0)
            return np.minimum.reduce([brim * 0.7, hole, open_, self.belt(p, 0)[1] + 1.7])

        # 어깨에서는 셔츠와 조끼의 두께만큼만 살에서 뜬다. 더 뜨면 어깨끈 밑으로 뒤가 비친다
        ease, thick = o.get("ease", 1.5), o.get("thick", 0.34)
        lift = 1.15 * thick + 0.3
        thing = self.shell("vest", lambda p, n, w: ease - (ease - lift) * ramp(0.25, 0.8, n[:, 1]), keep, o.get("cell", 0.65), limbs=False)
        p, faces, _ = read(thing)
        pins, goal = np.zeros(len(p)), p.copy()
        held, hold = self.cinch(p, 0.05, 0.6)
        waist = hold > 0
        goal[waist], pins[waist] = held[waist], hold[waist]
        for loop in loops_of(faces):  # 앞섶과 진동은 모양을 지킨다
            loop = loop[~waist[loop]]
            pins[loop] = np.maximum(pins[loop], 0.6)
        self.drape(thing, pins, goal, dict(over=lift, full=0.015, bend=12, stretch=40, shear=20, mass=0.4) | o, o.get("frames", 50))
        self.finish_cloth(thing)
        more = self.fasten(thing, o, gap)
        self.hem(thing, 0.8, thick)
        return {"vest": thing} | more

    def fasten(self, vest, o, gap):
        """앞섶을 여미는 끈이나 단추."""
        p = read(vest)[0]
        front = p[:, 2] > self.neck[0][2]
        p = p[front]
        top = p[np.abs(p[:, 0]) < gap / 2 + 1.5][:, 1].max() - 1.2
        rows = np.arange(top, self.belt_y + 3.5, -o.get("step", 3.0))
        tree = self.surface(vest)

        def spot(x, y, lift):
            at, normal, _, _ = tree.ray_cast(Vector((x / 100, -0.6, y / 100)), Vector((0, 1, 0)))
            if at is None or -at.y * 100 < self.neck[0][2]:
                raise RuntimeError(f"앞섶의 구멍이 옷 밖에 놓였다: {x:.1f}, {y:.1f}")
            q, m = to_game(np.array([at]))[0], to_game(np.array([normal]))[0] / 100
            return q + (m if m[2] > 0 else -m) * lift
        points, faces = [], []

        def tube(line, r):
            line = np.array(line)
            way = unit(np.gradient(line, axis=0))
            side = unit(np.cross(way, [0, 0, 1.0]))
            up = np.cross(side, way)
            a = np.arange(6) / 6 * 2 * np.pi
            start = len(points)
            for c, u, v in zip(line, side, up):
                points.extend(c + r * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * v))
            for i in range(len(line) - 1):
                for k in range(6):
                    q = start + i * 6
                    faces.append((q + k, q + (k + 1) % 6, q + 6 + (k + 1) % 6, q + 6 + k))
            for q, order in ((start, range(5, -1, -1)), (start + (len(line) - 1) * 6, range(6))):
                faces.append(tuple(q + k for k in order))

        if o.get("front", "lace") == "lace":
            # 줄마다 두 앞섶의 가장자리. 구멍은 거기서 0.9cm 들어간 데 있다. 늘 같은 너비로 두면 위쪽의 벌어진 데서 구멍이 옷 밖에 놓인다
            edge = {s: [(p[(p[:, 0] * s > 0) & (np.abs(p[:, 1] - y) < 0.8), 0] * s).min() for y in rows] for s in (1, -1)}
            shut = [min(edge[1][i], edge[-1][i]) < 0.25 for i in range(len(rows))]
            rows = rows[: shut.index(True) + 1] if True in shut else rows  # 앞섶이 맞닿은 데부터는 엮지 않는다
            for i, y in enumerate(rows[:-1]):
                for s in (1, -1):
                    a, b = spot(s * (edge[s][i] + 0.9), y, 0.16), spot(-s * (edge[-s][i + 1] + 0.9), rows[i + 1], 0.16)
                    t = np.linspace(0, 1, 9)[:, None]
                    line = a + (b - a) * t
                    line[:, 2] += (0.10 + 0.16 * (s > 0)) * np.sin(np.pi * t[:, 0]) + 0.05
                    line = np.r_[[a - [0, 0, 0.5]], line, [b - [0, 0, 0.5]]]
                    tube(line, 0.17)
            return {"lace": new("lace", np.array(points), faces)}
        for y in rows[rows > self.belt_y + 4.8]:  # 버클과 겹치지 않는 데까지
            c = spot(0.75, y, -0.05)
            for r, z in ((0.75, 0.0), (0.80, 0.14), (0.62, 0.26), (0.25, 0.28)):
                a = np.arange(14) / 14 * 2 * np.pi
                points.extend(c + np.c_[np.cos(a) * r, np.sin(a) * r, np.full(14, z)])
            q = len(points) - 56
            for i in range(3):
                faces.extend((q + i * 14 + k, q + i * 14 + (k + 1) % 14, q + i * 14 + 14 + (k + 1) % 14, q + i * 14 + 14 + k) for k in range(14))
            faces.append(tuple(q + 42 + k for k in range(14)))
        return {"button": new("button", np.array(points), faces)}

    @staticmethod
    def surface(thing):
        p, faces, _ = read(thing)
        return BVHTree.FromPolygons(to_blender(p).tolist(), faces)

    def cowl(self, o):
        """벗어서 어깨에 늘어뜨린 두건. 어깨를 덮은 자락이 목을 감싸고 올라가 밖으로 접혀 내려오고, 등에는 두건 자루가 처진다."""
        mid, ra, rb = self.neck
        around, cell = 150, 0.75
        a = np.arange(around) / around * 2 * np.pi
        back = ramp(0.35, -0.75, np.cos(a))  # 0 앞, 1 등
        way = unit(np.c_[np.sin(a) * ra, np.zeros(around), np.cos(a) * rb])

        def lay(start, clear, long, reach):
            """start의 고리에서 바깥으로 cell씩 나아가며, 살에서 clear만큼 뜬 채 가장 가파르게 내려앉는다. reach보다 멀리 간 줄은 제자리에 쌓인다."""
            rows = [start]
            for i in range(long):
                last, now = rows[-1], rows[-1].copy()
                for k in np.where(i * cell < reach)[0]:
                    for t in np.radians(np.arange(88, -61, -8)):
                        q = last[k] + cell * (way[k] * math.cos(t) - np.array([0, math.sin(t), 0]))
                        v = Vector(to_blender(q[None])[0])
                        at, normal, _, _ = self.tree.find_nearest(v)
                        if (v - at) @ normal * 100 >= clear:
                            break
                    now[k] = q
                rows.append(now)
            return rows

        def ring(out, up):
            return np.array([0, mid[1], mid[2]]) + np.c_[np.sin(a) * (ra + out), up, np.cos(a) * (rb + out)]
        cape = lay(ring(0.4, 1.5 * back - 1.0), 1.3, 18, np.full(around, 99.0))
        lift = 3.6 + 3.2 * back
        neckband = [ring(0.4 + 0.8 * math.sin(math.pi * t / 2), 1.5 * back - 1.0 + lift * t) for t in np.linspace(0, 1, 8)[1:]]
        over = lay(neckband[-1] + way * cell, 3.0, 20, 6.5 + 8.5 * back)
        rings = [*cape[::-1], *neckband, *over]
        p = np.concatenate(rings)
        faces = [(i * around + k, (i + 1) * around + k, (i + 1) * around + (k + 1) % around, i * around + (k + 1) % around) for i in range(len(rings) - 1) for k in range(around)]
        thing = new("cowl", p, faces)
        bm = bmesh.new()
        bm.from_mesh(thing.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)  # 앞에서 일찍 멈춘 줄을 합친다
        bm.to_mesh(thing.data)
        bm.free()
        p, _, _ = read(thing)
        self.drape(thing, np.zeros(len(p)), p, dict(over=0.9, full=0.03, bend=1.6, mass=0.35, stretch=22) | o, o.get("frames", 75))
        self.finish_cloth(thing)
        self.hem(thing, 1.0, COWL)
        return {"cowl": thing}

    def tuck(self, under, over, thick):
        """겉에 입은 것(over) 밖으로 나온 속의 천(under)을 그 안으로 누른다. 겉옷의 단은 thick만큼 안으로 접혀 있으므로 그보다 깊이 누른다."""
        gap = 1.15 * thick + 0.12
        tree = self.surface(over)
        p, faces, _ = read(under)
        was, fold = p.copy(), self.fold[under.name]
        bare = self.b["face"][:, 1].min() - 1  # 이보다 낮은 몸통의 살은 게임에서 그리지 않으므로 천이 살 속으로 들어가도 된다
        floor = np.where(p[:, 1] > bare, 0.15, -0.6)
        move, spare = np.zeros(len(p)), np.zeros(len(p))
        way = np.zeros_like(p)
        sleeve = np.zeros(len(p), bool)
        body = self.tree
        q = to_blender(p)
        for i in range(len(p)):
            v = Vector(q[i])
            at, normal, face, _ = body.find_nearest(v)
            sleeve[i] = self.limb[face] > 0.5 and p[i, 1] < self.J["armL"][1] - 6
            if sleeve[i]:  # 겨드랑이 아래의 소매를 제 팔 쪽으로 누르면 몸통 쪽 천과 갈라져 찢어지듯 늘어난다
                continue
            way[i], spare[i] = to_game(np.array([normal]))[0] / 100, max((v - at) @ normal * 100 - 0.25, 0)
            # 살에서 밖으로 나가며 겉옷을 만나는 자리
            hit, _, _, far = tree.ray_cast(at + normal * 0.0005, normal, 0.09)
            if hit is None:
                continue
            have, most = (v - at) @ normal * 100, far * 100 + 0.05 - gap
            if have > most:
                move[i] = have - max(most, floor[i])
        # 겉옷의 가장자리에서 갑자기 꺾이면 단을 뚫는다. 눌린 만큼을 둘레로 차츰 줄이며 넘긴다. 소매는 이웃한 몸통의 천이 가는 쪽으로 따라간다
        e = edges_of(faces)
        a, b = np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]]

        def spread(pull):
            for _ in range(9):
                size = np.linalg.norm(pull, axis=1)
                order, pick = np.argsort(size[a]), np.arange(len(p))
                pick[b[order]] = a[order]  # 가장 멀리 눌린 이웃
                near = pull[pick] * 0.8
                more = np.linalg.norm(near, axis=1) > size
                pull[more] = near[more]
            return pull
        pull = spread(-way * move[:, None])
        lead = np.linalg.norm(pull, axis=1)
        p += np.where(sleeve[:, None], pull, -way * np.maximum(move, np.minimum(lead, spare))[:, None])
        # 살의 방향이 모이는 골에서는 위의 줄이 겉옷을 비껴간다. 가장 가까운 겉옷의 면에서 한 번 더 누른다
        q, limb, pull = to_blender(p), self.armful(p) > 0.5, np.zeros_like(p)
        for i in np.where(~limb)[0]:
            v = Vector(q[i])
            at, normal, _, _ = tree.find_nearest(v, 0.012)
            if at is None:
                continue
            flesh = body.find_nearest(at)
            normal = normal if normal @ flesh[1] > 0 else -normal
            out = (v - at) @ normal
            if out * 100 > -gap and ((v - at) - normal * out).length < 0.0035:
                pull[i] = to_game(np.array([at - normal * gap / 100]))[0] - p[i]
        pull = spread(pull)
        for i in np.where(pull.any(1))[0]:
            v = Vector(to_blender([p[i] + pull[i]])[0])
            skin, way_out, _, _ = body.find_nearest(v)
            v += way_out * max(floor[i] / 100 - (v - skin) @ way_out, 0)
            p[i] = to_game(np.array([v]))[0]
        # 안으로 접힌 단은 바로 위의 겉천을 따라간다. 따로 누르면 겉천보다 밖으로 나와 검은 안쪽이 비친다
        face = np.where(~fold)[0]
        near = KDTree(len(face))
        for k, i in enumerate(face):
            near.insert(was[i], k)
        near.balance()
        for i in np.where(fold)[0]:
            k = face[near.find(was[i])[1]]
            p[i] = was[i] + p[k] - was[k]
        under.data.vertices.foreach_set("co", to_blender(p).ravel())
        under.data.update()


def finish(meshes, still):
    """점마다 겉의 방향, 모서리와 골의 정도, 틈의 어둠을 잰다. meshes는 이름마다 (점, 면, 방향)이고 still은 빛만 가리는 몸이다."""
    all_p, all_f, start = [], [], 0
    for p, f, *_ in (still, *(m for n, m in meshes.items() if n != "hands")):
        all_f += [[int(i) + start for i in face] for face in f]
        all_p.append(to_blender(p))
        start += len(p)
    tree = BVHTree.FromPolygons(np.concatenate(all_p).tolist(), all_f)
    k = np.arange(24) + 0.5
    tilt, spin = np.arccos(1 - k / 24 * 0.95), np.pi * (1 + 5 ** 0.5) * k
    rays = np.c_[np.sin(tilt) * np.cos(spin), np.sin(tilt) * np.sin(spin), np.cos(tilt)]
    out = {}
    for name, (p, faces, n) in meshes.items():
        n = unit(n)
        e = edges_of(faces)
        near, count = np.zeros_like(p), np.zeros(len(p))
        for a, b in ((0, 1), (1, 0)):
            np.add.at(near, e[:, a], p[e[:, b]])
            np.add.at(count, e[:, a], 1)
        count = np.maximum(count, 1)
        bend = ((near / count[:, None] - p) * n).sum(1) / np.linalg.norm(p[e[:, 0]] - p[e[:, 1]], axis=1).mean()
        for _ in range(3):
            soft = np.zeros(len(p))
            for a, b in ((0, 1), (1, 0)):
                np.add.at(soft, e[:, a], bend[e[:, b]])
            bend = 0.5 * bend + 0.5 * soft / count
        side = unit(np.cross(n, np.where(np.abs(n[:, :1]) < 0.8, [[1.0, 0, 0]], [[0, 1.0, 0]])))
        up = np.cross(n, side)
        both = []
        for face_out in (n, -n) if name == "cowl" else (n,):  # 두건은 한 장을 밖으로 접은 천이라 앞자락은 뒷면이 보인다. 두 면에서 재고 더 트인 쪽을 쓴다
            at, seen = to_blender(p + face_out * 0.12), np.zeros(len(p))
            for r in rays:
                way = (side * r[0] + up * r[1] + face_out * r[2])[:, [0, 2, 1]] * [1, -1, 1]
                for i in range(len(p)):
                    hit = tree.ray_cast(Vector(at[i]), Vector(way[i]), 0.12)[3]
                    seen[i] += 1 if hit is None else min(1, hit / 0.12) ** 0.7
            both.append(seen)
        seen, bend = np.max(both, axis=0), np.where(both[-1] > both[0], -bend, bend)
        tri = [(f[0], f[i], f[i + 1]) for f in faces for i in range(1, len(f) - 1)]
        if name == "hands":  # 맞은편 살갗까지의 두께(cm). 얇은 데로는 빛이 비친다
            inside = to_blender(p - n * 0.03)
            out["hands.thick"] = np.array([(tree.ray_cast(Vector(q), Vector(w), 0.03)[3] or 0.03) * 100 for q, w in zip(inside, to_blender(-n * 100))])
        out |= {f"{name}.p": p, f"{name}.n": n, f"{name}.f": np.array(tri), f"{name}.bend": bend, f"{name}.ao": seen / len(rays)}
    return out


def main():
    source, plan, target = sys.argv[sys.argv.index("--") + 1:]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    body, plan = np.load(source), json.load(open(plan, encoding="utf-8"))
    t = Tailor(body)
    if "vest" in plan:  # 조끼가 띠와 셔츠 사이에 들어간다
        plan["shirt"].setdefault("slack", 0.8)
    things = {}
    for name, o in plan.items():
        made = getattr(t, name)(o)
        things |= made if isinstance(made, dict) else {name: made}
        if name in ("vest", "cowl"):
            thick = o.get("thick", 0.34) if name == "vest" else COWL
            t.tuck(things["shirt"], things[name], thick)
            if name == "cowl" and "vest" in things:
                t.tuck(things["vest"], things[name], thick)
    meshes = {name: read(x) for name, x in things.items()} | {"hands": (body["hand"], body["hand_f"].tolist(), body["hand_n"])}
    np.savez(target, **finish(meshes, (np.r_[body["p"], body["face"]], np.r_[body["f"], body["fi"] + len(body["p"])])))
    print("옷", {n: len(x.data.vertices) for n, x in things.items()})


main()
