"""motion_export.mjs가 만든 JSON을 motion_check.py가 읽는 npz로 바꾼다.  python tests/motion_npz.py 폴더"""
import glob
import json
import sys

import numpy as np

for path in glob.glob(sys.argv[1] + '/*.json'):
    with open(path) as f:
        d = json.load(f)
    np.savez(path[:-5] + '.npz', fps=d['fps'], **{k: np.array(v) for k, v in d['frames'].items()})
