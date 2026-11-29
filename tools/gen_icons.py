#!/usr/bin/env python3
"""Genera los iconos y pantallas de inicio (splash) de la PWA Bonsole.

Reproducible y sin dependencias externas salvo Pillow:

    python3 -m venv .venv-imgen && .venv-imgen/bin/pip install Pillow
    .venv-imgen/bin/python tools/gen_icons.py

Salida (todas versionadas en el repositorio):
    frontend/icons/*.png
    frontend/favicon.ico
    frontend/icons/splash/*.png
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "frontend" / "icons"
SPLASH = ICONS / "splash"

# Paleta de marca (coincide con css/styles.css)
BRAND = (123, 35, 56)        # --brand  #7b2338
BRAND_DARK = (92, 23, 40)    # --brand-dark #5c1728
CREAM = (250, 246, 241)      # --cream  #faf6f1
GOLD = (191, 143, 60)        # --gold   #bf8f3c

FONT_SERIF = "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"


def _font(size: int) -> ImageFont.FreeTypeFont:
    try:
        return ImageFont.truetype(FONT_SERIF, size)
    except OSError:
        return ImageFont.load_default()


def draw_mark(d: ImageDraw.ImageDraw, size: int, box: tuple[float, float, float, float]) -> None:
    """Dibuja un bolso (cuerpo + asa + broche) dentro de `box` (en px)."""
    x0, y0, x1, y1 = box
    w = x1 - x0
    h = y1 - y0

    def X(u: float) -> float:  # noqa: N802
        return x0 + u * w

    def Y(v: float) -> float:  # noqa: N802
        return y0 + v * h

    stroke = max(2, int(w * 0.052))

    # Asa (aro); su mitad inferior queda tapada por el cuerpo
    d.ellipse([X(0.30), Y(0.10), X(0.70), Y(0.56)], outline=CREAM, width=stroke)

    # Cuerpo del bolso
    radius = int(w * 0.10)
    d.rounded_rectangle([X(0.16), Y(0.42), X(0.84), Y(0.92)], radius=radius, fill=CREAM)

    # Broche dorado
    cw = w * 0.10
    ch = h * 0.07
    cxc, cyc = X(0.5), Y(0.60)
    d.rounded_rectangle(
        [cxc - cw / 2, cyc - ch / 2, cxc + cw / 2, cyc + ch / 2],
        radius=int(ch / 2),
        fill=GOLD,
    )


def rounded_bg(img: Image.Image, radius_ratio: float, color) -> None:
    d = ImageDraw.Draw(img)
    s = img.size[0]
    r = int(s * radius_ratio)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=r, fill=color)


def make_icon(size: int, *, full_bleed: bool, pad_ratio: float, bg) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    if full_bleed:
        ImageDraw.Draw(img).rectangle([0, 0, size - 1, size - 1], fill=bg)
    else:
        rounded_bg(img, 0.22, bg)
    d = ImageDraw.Draw(img)
    pad = size * pad_ratio
    draw_mark(d, size, (pad, pad, size - pad, size - pad))
    return img


def make_splash(w: int, h: int) -> Image.Image:
    img = Image.new("RGB", (w, h), BRAND)
    d = ImageDraw.Draw(img)
    # marca centrada (algo por encima del centro) + wordmark
    mark = int(min(w, h) * 0.32)
    mx, my = (w - mark) // 2, int(h * 0.36)
    draw_mark(d, mark, (mx, my, mx + mark, my + mark))
    # wordmark
    fs = int(min(w, h) * 0.075)
    font = _font(fs)
    text = "BONSOLE"
    try:
        tb = d.textbbox((0, 0), text, font=font)
        tw, th = tb[2] - tb[0], tb[3] - tb[1]
    except Exception:
        tw, th = (fs * len(text) // 2, fs)
    d.text(((w - tw) / 2 - (tb[0] if 'tb' in dir() else 0), my + mark + fs * 0.9),
           text, font=font, fill=CREAM)
    # línea dorada
    lw = int(w * 0.12)
    ly = my + mark + fs * 0.9 + th + fs * 0.7
    d.rectangle([(w - lw) / 2, ly, (w + lw) / 2, ly + max(2, int(min(w, h) * 0.006))], fill=GOLD)
    return img


SPLASH_SIZES = [
    (640, 1136), (750, 1334), (828, 1792), (1125, 2436), (1170, 2532),
    (1242, 2688), (1284, 2778), (1290, 2796), (1179, 2556),
    (1536, 2048), (1668, 2388), (2048, 2732),
]


def main() -> None:
    ICONS.mkdir(parents=True, exist_ok=True)
    SPLASH.mkdir(parents=True, exist_ok=True)

    # Iconos "any" (con esquinas redondeadas, look de app)
    for s in (192, 512):
        make_icon(s, full_bleed=False, pad_ratio=0.14, bg=BRAND).save(ICONS / f"icon-{s}.png")
    # Maskable (fondo a sangre + contenido en zona segura)
    for s in (192, 512):
        make_icon(s, full_bleed=True, pad_ratio=0.20, bg=BRAND).save(ICONS / f"maskable-{s}.png")
    # Apple touch icon (opaco, cuadrado)
    make_icon(180, full_bleed=True, pad_ratio=0.14, bg=BRAND).convert("RGB").save(ICONS / "apple-touch-icon.png")
    # Favicons
    ico32 = make_icon(32, full_bleed=False, pad_ratio=0.12, bg=BRAND)
    ico32.save(ICONS / "favicon-32.png")
    make_icon(16, full_bleed=False, pad_ratio=0.10, bg=BRAND).save(ICONS / "favicon-16.png")
    ico32.save(ROOT / "frontend" / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])

    # Splash iOS
    for w, h in SPLASH_SIZES:
        make_splash(w, h).save(SPLASH / f"apple-splash-{w}x{h}.png", optimize=True)

    print("Iconos generados en", ICONS)


if __name__ == "__main__":
    main()
