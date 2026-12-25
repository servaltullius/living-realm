"""MetaHuman에서 꺼낸 그물(.skin)과 가닥(.strd)을 읽는다. 결과의 자리는 cm이고 +y가 위, +z가 앞, +x가 왼쪽이다."""
from pathlib import Path

import numpy as np
from PIL import Image


class Stream:
    def __init__(self, path, magic):
        self.path, self.data, self.at = path, Path(path).read_bytes(), 8
        if self.data[:4] != magic or int.from_bytes(self.data[4:8], "little") != 1:
            raise ValueError(f"읽을 수 있는 {magic.decode()} 파일이 아니다: {path}")

    def raw(self, size):
        if self.at + size > len(self.data):
            raise ValueError(f"파일이 잘렸다: {self.path}")
        self.at += size
        return self.data[self.at - size:self.at]

    def ints(self, count):
        return np.frombuffer(self.raw(count * 4), "<i4")

    def floats(self, count, width):
        return np.frombuffer(self.raw(count * width * 4), "<f4").reshape(-1, width).astype(float)


def upright(p):
    """Unreal의 좌표(z가 위, y가 앞)를 우리 좌표로 바꾼다."""
    return p[:, [0, 2, 1]]


class Skin:
    """똑바로 선 자세의 그물. sections는 {칸 이름: 삼각형의 점 번호}다."""

    def __init__(self, path):
        s = Stream(path, b"SKIN")
        points, corners, count = s.ints(3)
        spans = []
        for _ in range(count):
            first, triangles, length = s.ints(3)
            spans.append((s.raw(length).decode("utf-8"), first, triangles))
        s.floats(points, 3)  # 고개를 숙인 자세의 자리. 쓰지 않는다
        self.points = upright(s.floats(points, 3))
        s.floats(points, 3)
        self.uv = s.floats(points, 2)
        index = s.ints(corners)
        self.sections = {}
        for name, first, triangles in spans:
            block = index[first:first + triangles * 3].reshape(-1, 3)
            self.sections[name] = np.concatenate([self.sections[name], block]) if name in self.sections else block

    def part(self, word):
        """이름이 word로 시작하는 칸의 (쓰는 점 번호, 그 번호로 고쳐 적은 삼각형)."""
        name = next(n for n in self.sections if n.lower().startswith(word.lower()))
        used, triangles = np.unique(self.sections[name], return_inverse=True)
        return used, triangles.reshape(-1, 3)


def read_strands(path):
    """가닥마다 점의 수, 점의 자리, 점의 반지름(cm)."""
    s, counts, points, radius = Stream(path, b"STRD"), [], [], []
    for _ in range(s.ints(1)[0]):
        curves, total = s.ints(2)
        counts.append(s.ints(curves))
        s.floats(curves, 2)
        points.append(upright(s.floats(total, 3)))
        radius.append(s.floats(total, 1)[:, 0])
    return np.concatenate(counts), np.concatenate(points), np.concatenate(radius)


def nearest(places, queries, count, block=256):
    """queries마다 가장 가까운 places의 번호와 거리를 가까운 차례로 구한다.

    모두 견주면 오래 걸린다. 가까운 queries끼리 상자에 모으고, 상자의 가운데에서 count번째로 가까운 점까지의 거리에 상자의 지름을 더한 곳까지만 견준다. 그보다 먼 점은 답이 될 수 없다."""
    places, queries = places.astype(np.float32), queries.astype(np.float32)
    count = min(count, len(places))
    ids, gaps = np.empty((len(queries), count), np.int64), np.empty((len(queries), count), np.float32)
    boxes = [np.arange(len(queries))] if len(queries) else []
    while boxes:
        mine = boxes.pop()
        q = queries[mine]
        low, high = q.min(0), q.max(0)
        wide = int((high - low).argmax())
        if len(mine) > block and high[wide] > low[wide]:
            half = np.argpartition(q[:, wide], len(mine) // 2)
            boxes += [mine[half[:len(mine) // 2]], mine[half[len(mine) // 2:]]]
            continue
        middle = (low + high) / 2
        far = np.sqrt(((places - middle) ** 2).sum(1))
        size = np.sqrt(((q - middle) ** 2).sum(1).max())
        near = np.where(far <= (np.partition(far, count - 1)[count - 1] + 2 * size) * 1.0001 + 1e-4)[0]
        d = ((q[:, None] - places[near][None]) ** 2).sum(2) if len(near) * len(q) < 4e6 else np.maximum((places[near] ** 2).sum(1) - 2 * q @ places[near].T + (q ** 2).sum(1)[:, None], 0)
        pick = np.argpartition(d, count - 1, axis=1)[:, :count] if count < len(near) else np.broadcast_to(np.arange(len(near)), d.shape)
        away = np.take_along_axis(d, pick, 1)
        order = np.argsort(away, axis=1)
        ids[mine], gaps[mine] = near[np.take_along_axis(pick, order, 1)], np.sqrt(np.take_along_axis(away, order, 1))
    return ids, gaps


def patch(images, hole):
    """그림의 빈 자리를 둘레의 색으로 메운다. 빈 자리를 점점 작은 그림에서 채워 되돌린다."""
    if not hole.any() or hole.all() or min(hole.shape) < 2:
        return images
    keep = (~hole)[..., None].astype(np.float32)
    half = lambda a: a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]  # noqa: E731
    count = half(keep)
    small = patch(half(images * keep) / np.maximum(count, 1), count[..., 0] == 0)
    wide = np.stack([np.asarray(Image.fromarray(small[..., k].astype(np.float32)).resize(hole.shape[::-1], Image.BILINEAR)) for k in range(small.shape[2])], 2)
    return np.where(hole[..., None], wide, images)
