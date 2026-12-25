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
