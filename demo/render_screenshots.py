#!/usr/bin/env python3
"""Render Sentinel demo memos as terminal-style PNG screenshots.

Input: real memo .md files produced by `node src/cli.js ... --out`.
Output: PNG files next to them. No fabricated content — the text is the
actual CLI output, rendered verbatim (wrapped only for width).
"""
import sys
import textwrap
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
SIZE = 17
LINE_H = 24
PAD = 28
BG = (13, 17, 23)
FG = (230, 237, 243)
GREEN = (63, 185, 80)
BLUE = (88, 166, 255)
MUTED = (139, 148, 158)
WIDTH_CHARS = 96


def render(src: Path, dst: Path) -> None:
    text = src.read_text().strip("\n")
    lines = []
    for raw in text.split("\n"):
        if raw == "":
            lines.append("")
        else:
            lines.extend(textwrap.wrap(raw, width=WIDTH_CHARS) or [""])
    font = ImageFont.truetype(FONT, SIZE)
    bold = ImageFont.truetype(BOLD, SIZE)
    title_font = ImageFont.truetype(BOLD, 20)
    # measure
    tmp = Image.new("RGB", (10, 10))
    d = ImageDraw.Draw(tmp)
    max_w = 0
    for ln in lines:
        w = d.textlength(ln, font=bold if ln.startswith("# ") else font)
        max_w = max(max_w, w)
    title = f"$ sentinel — {src.stem.replace('-', ' ')}"
    title_w = d.textlength(title, font=title_font)
    w = int(max(720, max_w, title_w) + PAD * 2)
    h = PAD * 2 + 34 + len(lines) * LINE_H
    img = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(img)
    d.text((PAD, PAD), title, font=title_font, fill=GREEN)
    d.line([(PAD, PAD + 34), (w - PAD, PAD + 34)], fill=(48, 54, 61), width=1)
    y = PAD + 48
    for ln in lines:
        if ln.startswith("# "):
            d.text((PAD, y), ln, font=bold, fill=BLUE)
        elif ln.startswith("## "):
            d.text((PAD, y), ln, font=bold, fill=FG)
        elif ln.startswith("- ") or ln.startswith("**Could"):
            d.text((PAD, y), ln, font=font, fill=FG)
        elif ln.startswith("_"):
            d.text((PAD, y), ln, font=font, fill=MUTED)
        else:
            d.text((PAD, y), ln, font=font, fill=FG)
        y += LINE_H
    img.save(dst)
    print(f"{dst}  {w}x{h}  ({len(lines)} lines)")


if __name__ == "__main__":
    demo = Path(__file__).resolve().parent
    for name in ("diligence-wsol", "diligence-usdc", "move-wsol"):
        render(demo / f"{name}.md", demo / f"{name}.png")
