"""얼굴을 다듬는 데 두루 쓰는 셈."""
import numpy as np

from parts import nearest


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def even(points, arch, mirror_points, mirror_arch, share):
    """원형과의 차이를 좌우에서 평균 내어 share만큼 맞춘다. 차이는 매끈해서 짝이 조금 어긋나도 주름이 생기지 않는다."""
    flip = np.array([-1.0, 1, 1])
    twin = nearest(mirror_arch * flip, arch, 1)[0][:, 0]
    return points + share / 2 * ((mirror_points - mirror_arch)[twin] * flip - (points - arch))


def ease_bags(points, arch, share):
    """아래 눈꺼풀 밑의 도톰한 주름을 편다. 속눈썹이 난 가장자리는 두고 그 밑의 살만 둘레와 고르게 한다."""
    x, y = np.abs(arch[:, 0]), arch[:, 1]
    much = share * smooth(1.6, 2.3, x) * smooth(5.2, 4.5, x) * smooth(-0.62, -0.95, y) * smooth(-2.1, -1.6, y) * (arch[:, 2] > 3)
    part, near = np.where(much > 0)[0], np.where((x > 1.0) & (x < 5.8) & (y < -0.45) & (y > -3.0) & (arch[:, 2] > 3))[0]
    apart = np.linalg.norm(arch[part][:, None] - arch[near][None], axis=2)
    pull = np.exp(-0.5 * (apart / 0.42) ** 2)
    offset = arch[near][None] - arch[part][:, None]  # 이웃이 한쪽에만 있으면 가운데가 쏠리므로, 치우친 만큼을 기울기로 되돌린다
    out = points.copy()
    for k in range(len(part)):
        w, a = pull[k], np.c_[np.ones(len(near)), offset[k][:, :2]]
        flat = np.linalg.solve(a.T @ (a * w[:, None]) + 1e-6 * np.eye(3), a.T @ (points[near] * w[:, None]))
        out[part[k]] += much[part[k]] * (flat[0] - points[part[k]])
    return out
