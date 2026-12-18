#!/usr/bin/env python3
"""
Draws Tapestry's wordmark (design system spec 4.1, Brand logo): the word "Tapestry" from Inter SemiBold's own outlines, set
tight and spaced pair by pair by eye, written as two SVG files in apps/app/public/brand, magenta for light mode and
white for dark. The outlines come from the Inter bundled with the app (@fontsource/inter, SIL Open Font License), so
nothing is downloaded. Run it again only to change the wordmark:

    pip install fonttools
    python3 scripts/tapestry-wordmark.py
"""
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / 'node_modules/@fontsource/inter/files/inter-latin-600-normal.woff'
OUT = ROOT / 'apps/app/public/brand'

WORD = 'Tapestry'
# How much closer every letter sits than in the text face, in font units (2048 to the em): set tight, as a wordmark.
TRACKING = -70
# Each pair's own adjustment, on top of the tracking, so the gaps read even (optical spacing, judged by eye at
# masthead size and at 220px): the a tucks under the T's bar; the t's bar and the r's arm keep a clear gap.
PAIRS = {'Ta': -290, 'ap': 10, 'es': -10, 'st': 5, 'tr': 5, 'ry': 15}
COLORS = {'tapestry-wordmark.svg': '#D6006F', 'tapestry-wordmark-dark.svg': '#FFFFFF'}


def draw() -> tuple[str, tuple[int, int, int, int]]:
    font = TTFont(FONT)
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    names = [cmap[ord(c)] for c in WORD]
    pen = SVGPathPen(glyphs, ntos=lambda v: f'{round(v)}')
    bounds = BoundsPen(glyphs)
    x = 0
    for i, name in enumerate(names):
        # Font outlines run y-up; SVG runs y-down, so each glyph is flipped about the baseline as it is moved into place.
        glyphs[name].draw(TransformPen(pen, (1, 0, 0, -1, x, 0)))
        glyphs[name].draw(TransformPen(bounds, (1, 0, 0, -1, x, 0)))
        if i < len(names) - 1:
            x += glyphs[name].width + TRACKING + PAIRS.get(WORD[i] + WORD[i + 1], 0)
    x0, y0, x1, y1 = (round(v) for v in bounds.bounds)
    return pen.getCommands(), (x0, y0, x1 - x0, y1 - y0)


def main() -> None:
    path, (x, y, w, h) = draw()
    for file, color in COLORS.items():
        svg = (
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<!-- Tapestry wordmark: Inter SemiBold (SIL Open Font License), drawn by scripts/tapestry-wordmark.py. -->\n'
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {w} {h}"><path fill="{color}" d="{path}"/></svg>\n'
        )
        (OUT / file).write_text(svg)
        print(f'{file}: {w} x {h}')


if __name__ == '__main__':
    main()
