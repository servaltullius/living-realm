"""motion_export.mjs가 만든 JSON을 numpy로 읽는 npz로 바꾼다. 걸음새를 바깥 도구로 견줄 때 쓴다. 발 미끄러짐은 motion.test.mjs가 잰다.
    python tests/motion_npz.py 폴더
"""
import glob
import json
import sys

import numpy as np

for path in glob.glob(sys.argv[1] + '/*.json'):
    with open(path) as f:
        d = json.load(f)
    np.savez(path[:-5] + '.npz', fps=d['fps'], **{k: np.array(v) for k, v in d['frames'].items()})
