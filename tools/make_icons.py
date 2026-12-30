#!/usr/bin/env python3
"""Draw the app icons: a struck bowl seen from above, ringing."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ICONS = Path(__file__).resolve().parent.parent / "icons"
# (radius, line width, colour) as fractions of the icon; no width means a filled dot.
RINGS = [(0.40, 0.025, "#6e5424"), (0.29, 0.035, "#a37c32"), (0.15, None, "#d9a441")]


def draw(size, scale=1.0):
    big = size * 4  # Drawn large and shrunk, for smooth edges.
    image = Image.new("RGB", (big, big), "#000000")
    pen = ImageDraw.Draw(image)
    for radius, width, colour in RINGS:
        r = radius * scale * big
        box = [big / 2 - r, big / 2 - r, big / 2 + r, big / 2 + r]
        if width is None:
            pen.ellipse(box, fill=colour)
        else:
            pen.ellipse(box, outline=colour, width=round(width * scale * big))
    return image.resize((size, size), Image.LANCZOS)


ICONS.mkdir(exist_ok=True)
draw(192).save(ICONS / "icon-192.png")
draw(512).save(ICONS / "icon-512.png")
# Android may crop a maskable icon to a circle, so keep clear of the edges.
draw(512, 0.8).save(ICONS / "icon-maskable-512.png")
draw(180, 0.9).save(ICONS / "apple-touch-icon.png")


def share_image():
    """The picture shown when the site is shared. Kept inside the middle square,
    because some apps crop the sides off."""
    image = Image.new("RGB", (1200, 630), "#000000")
    image.paste(draw(360), (420, 50))
    pen = ImageDraw.Draw(image)
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-ExtraLight.ttf", 64)
    pen.text((600, 500), "Meditation Timer", font=font, fill="#cfcac2", anchor="mm")
    return image


share_image().save(ICONS / "share.png")
