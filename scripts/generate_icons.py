#!/usr/bin/env python3
"""Generate crisp desert-sunset hypercar launcher icons for all Android densities."""
import math
import os
from PIL import Image, ImageDraw, ImageFilter

BASE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "app", "src", "main", "res")
SIZES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}

def render_icon(size: int) -> Image.Image:
    # Draw at 4x resolution for ultra-crisp anti-aliasing
    S = size * 4
    img = Image.new("RGBA", (S, S), (10, 13, 22, 255))
    draw = ImageDraw.Draw(img)

    # Rounded square mask background gradient (deep twilight -> fiery desert sunset)
    for y in range(S):
        t = y / (S - 1)
        if t < 0.56:
            k = t / 0.56
            r = int(14 + (235 - 14) * (k ** 1.55))
            g = int(22 + (108 - 22) * (k ** 1.65))
            b = int(58 + (42 - 58) * k)
        else:
            k = (t - 0.56) / 0.44
            r = int(42 - 22 * k)
            g = int(24 - 12 * k)
            b = int(34 - 14 * k)
        draw.line([(0, y), (S, y)], fill=(r, g, b, 255))

    # Glowing desert sun disk on horizon
    cx, cy = S // 2, int(S * 0.50)
    sun_r = int(S * 0.25)
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for rr, alpha in [(int(sun_r * 1.9), 42), (int(sun_r * 1.45), 75), (int(sun_r * 1.15), 110)]:
        gd.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=(255, 165, 55, alpha))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=S * 0.04))
    img = Image.alpha_composite(img, glow)
    draw = ImageDraw.Draw(img)

    # Solid warm sun disk with horizontal horizon cuts
    sun_layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sun_layer)
    sd.ellipse([cx - sun_r, cy - sun_r, cx + sun_r, cy + sun_r], fill=(255, 214, 92, 255))
    # Subtle gradient slice bottom
    for y in range(int(S * 0.56), S):
        sd.line([(0, y), (S, y)], fill=(0, 0, 0, 0))
    img = Image.alpha_composite(img, sun_layer)
    draw = ImageDraw.Draw(img)

    # Layered desert dunes left & right
    draw.polygon([
        (0, int(S * 0.58)), (int(S * 0.24), int(S * 0.48)),
        (int(S * 0.45), int(S * 0.58)), (0, int(S * 0.66))
    ], fill=(82, 34, 24, 255))
    draw.polygon([
        (S, int(S * 0.58)), (int(S * 0.74), int(S * 0.46)),
        (int(S * 0.54), int(S * 0.58)), (S, int(S * 0.66))
    ], fill=(66, 26, 22, 255))

    # Perspective highway shooting into the sun
    hy = int(S * 0.56)
    draw.polygon([
        (int(S * 0.46), hy), (int(S * 0.54), hy),
        (int(S * 0.92), S), (int(S * 0.08), S)
    ], fill=(24, 26, 34, 255))

    # Glowing amber center highway dashed perspective line
    for i in range(4):
        t0 = 0.08 + i * 0.24
        t1 = t0 + 0.12
        y0 = int(hy + (S - hy) * t0)
        y1 = int(hy + (S - hy) * t1)
        w0 = max(2, int(S * 0.008 * (1 + t0 * 2.2)))
        w1 = max(3, int(S * 0.008 * (1 + t1 * 2.2)))
        draw.polygon([(cx - w0, y0), (cx + w0, y0), (cx + w1, y1), (cx - w1, y1)], fill=(255, 198, 66, 255))

    # Subtle outer white shoulder perspective lines
    draw.line([(int(S * 0.47), hy), (int(S * 0.15), S)], fill=(235, 232, 225, 200), width=max(2, S // 96))
    draw.line([(int(S * 0.53), hy), (int(S * 0.85), S)], fill=(235, 232, 225, 200), width=max(2, S // 96))

    # Sleek stylized hypercar rear silhouette + blazing LED taillight bar!
    car_y = int(S * 0.72)
    car_w = int(S * 0.34)
    draw.polygon([
        (cx - int(car_w * 0.72), car_y - int(S * 0.065)),
        (cx - int(car_w * 0.42), car_y - int(S * 0.12)),
        (cx + int(car_w * 0.42), car_y - int(S * 0.12)),
        (cx + int(car_w * 0.72), car_y - int(S * 0.065)),
        (cx + car_w, car_y + int(S * 0.04)),
        (cx + int(car_w * 0.96), car_y + int(S * 0.13)),
        (cx - int(car_w * 0.96), car_y + int(S * 0.13)),
        (cx - car_w, car_y + int(S * 0.04)),
    ], fill=(12, 14, 20, 255))

    # Red taillight glow bar
    tl = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    td = ImageDraw.Draw(tl)
    td.rounded_rectangle(
        [cx - int(car_w * 0.86), car_y - int(S * 0.012), cx + int(car_w * 0.86), car_y + int(S * 0.018)],
        radius=max(2, S // 90), fill=(255, 42, 28, 255)
    )
    tl_glow = tl.filter(ImageFilter.GaussianBlur(radius=S * 0.025))
    img = Image.alpha_composite(img, tl_glow)
    img = Image.alpha_composite(img, tl)

    # Rounded icon mask
    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=255)
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)

    # Thin champagne gold border sheen
    bd = ImageDraw.Draw(out)
    bd.rounded_rectangle([2, 2, S - 3, S - 3], radius=int(S * 0.22), outline=(255, 202, 92, 110), width=max(2, S // 64))

    return out.resize((size, size), Image.Resampling.LANCZOS)

for folder, sz in SIZES.items():
    os.makedirs(os.path.join(BASE, folder), exist_ok=True)
    ic = render_icon(sz)
    ic.save(os.path.join(BASE, folder, "ic_launcher.png"))
print("Generated all Android launcher icons successfully.")
