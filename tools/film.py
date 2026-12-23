"""tools/stage/record.js가 남긴 그림과 소리를 영상 하나로 묶는다.
    python tools/film.py street [--crf 20] [--start 0] [--end 30]   →  .shots/street.mp4
"""
import argparse, pathlib, subprocess

SHOTS = pathlib.Path(__file__).resolve().parent.parent / '.shots'
p = argparse.ArgumentParser(); p.add_argument('name'); p.add_argument('--crf', default='20'); p.add_argument('--start', type=float, default=0); p.add_argument('--end', type=float); p.add_argument('--out'); a = p.parse_args()
cut = ['-ss', str(a.start)] + (['-to', str(a.end)] if a.end else []); out = SHOTS / f'{a.out or a.name}.mp4'
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-framerate', '30', '-i', str(SHOTS / f'{a.name}_%04d.jpg'), '-i', str(SHOTS / f'{a.name}.wav'), *cut, '-c:v', 'libx264', '-preset', 'medium', '-crf', a.crf, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', str(out)], check=True)
print(out, f'{out.stat().st_size / 1e6:.1f}MB')
