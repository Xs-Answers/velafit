# 从素材里提取「有彩色」的主色：按色相分桶，给每个桶最有代表性的颜色
from PIL import Image
from collections import Counter
import colorsys

def load(p):
    return Image.open(p).convert("RGB")

def saturated_palette(img, min_sat=0.35, min_val=0.25, max_val=0.98, step=3, top_buckets=14):
    buckets = Counter()
    repr_color = {}
    w, h = img.size
    for y in range(0, h, step):
        for x in range(0, w, step):
            r, g, b = img.getpixel((x, y))
            hh, ss, vv = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            if ss < min_sat or vv < min_val or vv > max_val:
                continue
            key = int(hh * 36)  # 10 度一桶
            buckets[key] += 1
            repr_color.setdefault(key, Counter())[(r // 8 * 8, g // 8 * 8, b // 8 * 8)] += 1
    out = []
    for key, cnt in buckets.most_common(top_buckets):
        best = repr_color[key].most_common(1)[0][0]
        out.append((cnt, "#%02X%02X%02X" % best, round(key * 10)))
    return out

for path, label in [
    (r"C:\Users\Answers\Desktop\Orea\素材库\94c267f3ffd94550a395fee273efc3c0\000.jpg", "首页"),
    (r"C:\Users\Answers\Desktop\Orea\素材库\133c2525645b40f8b95324b3a3c41f62\000.jpg", "饮食"),
    (r"C:\Users\Answers\Desktop\Orea\素材库\f2be59ba7c384e34bc916dd9fdf6dbdf\000.jpg", "Liquid glass"),
]:
    img = load(path)
    print(f"\n===== {label} =====")
    for cnt, hexv, hue in saturated_palette(img):
        print(f"  {hexv}  hue≈{hue:3d}°  px={cnt}")

# 彩虹进度条：逐列取最饱和像素
img = load(r"C:\Users\Answers\Desktop\Orea\素材库\94c267f3ffd94550a395fee273efc3c0\000.jpg")
w, h = img.size
best_row, best_score = 0, 0
for y in range(int(h * 0.42), int(h * 0.56), 2):
    score = 0
    for x in range(int(w * 0.28), int(w * 0.72), 4):
        r, g, b = img.getpixel((x, y))
        hh, ss, vv = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
        if ss > 0.45 and vv > 0.5:
            score += 1
    if score > best_score:
        best_row, best_score = y, score
print(f"\n===== 彩虹条 (y={best_row}, 命中 {best_score}) =====")
stops = []
for x in range(int(w * 0.28), int(w * 0.72), 8):
    r, g, b = img.getpixel((x, best_row))
    hh, ss, vv = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    if ss > 0.4 and vv > 0.45:
        stops.append("#%02X%02X%02X" % (r, g, b))
print("从左到右:", stops)
