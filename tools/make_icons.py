# -*- coding: utf-8 -*-
"""產生 PWA 圖示。

一次性工具,改了配色再跑一次就好。
圖案沿用 App 的 signature:端子台線號標籤 —— 幾條帶色條的橫列。
maskable 版本要把圖案縮進安全區(內圈 80%),否則 Android 會裁掉邊角。
"""
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "icons"
OUT.mkdir(exist_ok=True)

BG = "#FFFFFF"
INK = "#16181D"
# 家人 / 同事 / 業主 / 其他,跟 App 的分類色一致
BARS = ["#00875A", "#0B5FFF", "#E8590C", "#8A9199"]


def draw_icon(size, scale):
    """scale = 圖案佔畫布的比例。maskable 要小一點才不會被裁到。"""
    # 先用 4 倍大畫再縮,邊緣才不會有鋸齒
    ss = 4
    img = Image.new("RGB", (size * ss, size * ss), BG)
    d = ImageDraw.Draw(img)

    box = size * ss * scale
    left = (size * ss - box) / 2
    top = (size * ss - box) / 2

    rows = len(BARS)
    gap = box * 0.10
    row_h = (box - gap * (rows - 1)) / rows
    bar_w = box * 0.16
    radius = row_h * 0.22

    for i, color in enumerate(BARS):
        y = top + i * (row_h + gap)
        # 左端方角、右端微圓 —— 線號標籤的樣子
        d.rectangle([left, y, left + bar_w, y + row_h], fill=color)
        d.rounded_rectangle(
            [left + bar_w * 0.55, y, left + bar_w, y + row_h],
            radius=radius, fill=color,
        )
        # 右側代表姓名的墨線,長度交錯才不會像條碼
        text_w = box * (0.62 if i % 2 == 0 else 0.48)
        ty = y + row_h * 0.30
        d.rounded_rectangle(
            [left + bar_w + gap * 0.8, ty,
             left + bar_w + gap * 0.8 + text_w, ty + row_h * 0.40],
            radius=row_h * 0.20, fill=INK,
        )

    return img.resize((size, size), Image.LANCZOS)


for name, size, scale in [
    ("icon-192.png", 192, 0.74),
    ("icon-512.png", 512, 0.74),
    ("icon-512-maskable.png", 512, 0.52),   # 縮進安全區
]:
    draw_icon(size, scale).save(OUT / name)
    print("產出", OUT / name)
