"""찍은 화면 여러 장을 한 장으로 나란히 붙인다.  python tools/sheet.py 결과.jpg 한줄개수 그림1 그림2 ..."""
import sys
from PIL import Image

out, cols, files = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
images = [Image.open(f).convert('RGB') for f in files]
w, h = images[0].size
rows = (len(images) + cols - 1) // cols
sheet = Image.new('RGB', (w * cols, h * rows))
for i, im in enumerate(images):
    sheet.paste(im.resize((w, h)), ((i % cols) * w, (i // cols) * h))
scale = min(1, 2000 / sheet.width)
sheet.resize((round(sheet.width * scale), round(sheet.height * scale)), Image.LANCZOS).save(out, quality=92)
print(out, sheet.size)
