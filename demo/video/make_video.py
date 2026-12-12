#!/usr/bin/env python3
"""Build the Sentinel demo video from real CLI memo outputs + TTS narration.

Inputs: memo .md files (real CLI output), narration segment mp3s.
Output: demo/video/sentinel-demo.mp4 (1280x720, <3:00).

The terminal content is the verbatim CLI output (markdown markers stripped
for display only). Nothing is fabricated: commands shown are the commands
that produced the memos.
"""
import re
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent.parent  # sentinel/
VIDEO = Path(__file__).resolve().parent
FRAMES = VIDEO / "frames"
W, H = 1280, 720
FPS = 12
BG = (13, 17, 23)
PANEL = (22, 27, 34)
FG = (230, 237, 243)
GREEN = (63, 185, 80)
BLUE = (88, 166, 255)
AMBER = (210, 153, 34)
RED = (248, 81, 73)
MUTED = (139, 148, 158)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
SANS = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
SANSB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FS = 19
LH = 27
PADX = 36
HEADER = 44
WRAP = 104


def font(path, size):
    return ImageFont.truetype(path, size)


def wrap_line(s, width=WRAP):
    out = []
    while len(s) > width:
        cut = s.rfind(" ", 0, width)
        if cut < width * 0.5:
            cut = width
        out.append(s[:cut])
        s = "  " + s[cut:].lstrip()
    out.append(s)
    return out


def clean_md(s):
    s = s.replace("**", "")
    s = re.sub(r"`([^`]*)`", r"\1", s)
    return s


def line_color(s):
    if s.startswith("## Verdict"):
        if "AVOID" in s:
            return RED
        if "CAUTION" in s:
            return AMBER
        return GREEN
    if s.startswith("# ") or s.startswith("## "):
        return BLUE
    if s.startswith("- **+") or s.startswith("- +"):
        return AMBER
    if s.startswith("[c") or s.startswith("- [c"):
        return MUTED
    return FG


def render_tall(lines):
    """Render terminal lines into a tall image; return (img, line_tops)."""
    f = font(FONT, FS)
    fb = font(BOLD, FS)
    wrapped = []
    for raw in lines:
        s = clean_md(raw.rstrip("\n"))
        wrapped.extend(wrap_line(s) if s else [""])
    img = Image.new("RGB", (W, HEADER + LH * len(wrapped) + 24), BG)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, HEADER], fill=PANEL)
    for i, c in enumerate([(248, 81, 73), (210, 153, 34), (63, 185, 80)]):
        cx = 26 + i * 26
        d.ellipse([cx, HEADER // 2 - 6, cx + 12, HEADER // 2 + 6], fill=c)
    d.text((110, 12), "sentinel — terminal", font=font(FONT, 15), fill=MUTED)
    tops = []
    y = HEADER + 12
    for s in wrapped:
        tops.append(y)
        bold = s.startswith("#") or s.startswith("## Verdict")
        d.text((PADX, y), s, font=fb if bold else f, fill=line_color(s))
        y += LH
    return img, tops, wrapped


def viewport(tall, y_off, highlight=None):
    frame = Image.new("RGB", (W, H), BG)
    y_off = max(0, min(y_off, max(0, tall.height - H)))
    frame.paste(tall.crop((0, y_off, W, y_off + H)), (0, 0))
    if highlight:
        y0, y1 = highlight
        d = ImageDraw.Draw(frame, "RGBA")
        d.rectangle([PADX - 12, y0 - y_off - 4, W - PADX + 12, y1 - y_off + 4],
                    outline=(88, 166, 255, 255), width=2)
        d.rectangle([PADX - 12, y0 - y_off - 4, W - PADX + 12, y1 - y_off + 4],
                    fill=(88, 166, 255, 18))
    return frame


def card(title, lines, accent=GREEN):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.text((W // 2, 210), title, font=font(SANSB, 64), fill=FG, anchor="mm")
    d.rectangle([W // 2 - 60, 262, W // 2 + 60, 268], fill=accent)
    y = 320
    for s in lines:
        d.text((W // 2, y), s, font=font(SANS, 26), fill=MUTED, anchor="mm")
        y += 44
    return img


def risk_card():
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.text((W // 2, 96), "The risk score, explained", font=font(SANSB, 40), fill=FG, anchor="mm")
    rows = [
        ("Mint authority live", "+30"),
        ("Freeze authority live", "+20"),
        ("Top-10 holders > 50% of supply", "+20"),
        ("Top-10 holders > 30% of supply", "+10"),
        ("Top-pool liquidity < $10k", "+15"),
        ("Top-pool liquidity < $50k", "+5"),
        ("GT trust score < 30", "+10"),
        ("24h move beyond ±50%", "+5"),
    ]
    y = 180
    for name, pts in rows:
        d.text((330, y), name, font=font(SANS, 25), fill=FG)
        d.text((950, y), pts, font=font(SANSB, 25), fill=AMBER, anchor="ra")
        y += 46
    d.text((W // 2, y + 26), "WATCH 0–29   ·   CAUTION 30–59   ·   AVOID 60+",
           font=font(SANSB, 26), fill=GREEN, anchor="mm")
    d.text((W // 2, y + 72), "Every point names its reason. Every number cites its API call.",
           font=font(SANS, 22), fill=MUTED, anchor="mm")
    return img


def dur(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                          "format=duration", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True)
    return float(out.stdout.strip())


def main():
    wsol = (ROOT / "demo/diligence-wsol.md").read_text().splitlines()
    usdc = (ROOT / "demo/diligence-usdc.md").read_text().splitlines()
    move = (ROOT / "demo/move-wsol.md").read_text().splitlines()
    narr = {s: dur(VIDEO / f"narration/{s}.mp3") for s in
            ["S1", "S2", "S3", "S4", "S5", "S6", "S7"]}
    GAP = 0.8
    PAD = 1.2

    cmd_w = "$ node src/cli.js diligence So11111111111111111111111111111111111111112 --verify-onchain"
    cmd_u = "$ node src/cli.js diligence EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
    cmd_m = "$ node src/cli.js move So11111111111111111111111111111111111111112"

    tall_w, tops_w, wrapped_w = render_tall([cmd_w, ""] + wsol)
    tall_u, tops_u, wrapped_u = render_tall([cmd_u, ""] + usdc)
    tall_m, tops_m, wrapped_m = render_tall([cmd_m, ""] + move)

    def find_line(wrapped, tops, needle):
        for i, s in enumerate(wrapped):
            if needle in s:
                return tops[i]
        return 0

    verdict_w = find_line(wrapped_w, tops_w, "## Verdict")
    sources_w = find_line(wrapped_w, tops_w, "## Sources")
    verdict_u = find_line(wrapped_u, tops_u, "## Verdict")

    frames = []  # (image, seconds)

    def hold(img, secs):
        frames.append((img, secs))

    def typing(tall_full, cmd, secs_total):
        # type the command char by char over the first 40% of secs_total
        f = font(FONT, FS)
        base_lines = [cmd]
        n = len(cmd)
        type_secs = min(secs_total * 0.4, n * 0.045)
        steps = max(2, int(type_secs * FPS))
        for i in range(steps + 1):
            shown = cmd[: int(n * i / steps)]
            img, _, _ = render_tall([shown])
            frames.append((viewport(img, 0), type_secs / (steps + 1)))
        # output reveals: scroll from top to verdict view
        rest = secs_total - type_secs
        target = max(0, verdict_w - 140)
        scroll_steps = max(2, int(rest * FPS))
        for i in range(scroll_steps + 1):
            t = i / scroll_steps
            ease = t * t * (3 - 2 * t)
            frames.append((viewport(tall_full, int(target * ease)), rest / (scroll_steps + 1)))

    # Scene A: title (S1 first 6s), then terminal with mint pasted
    title = card("Sentinel", ["Solana token due diligence — one command, one grounded memo",
                              "Long Tail · AI Agents track", "Data: CoinGecko API"])
    hold(title, 6.0)
    mint_img, _, _ = render_tall(["$ So11111111111111111111111111111111111111112"])
    hold(viewport(mint_img, 0), narr["S1"] - 6.0 + GAP)

    # Scene B: wSOL run (S2)
    typing(tall_w, cmd_w, narr["S2"] + GAP)

    # Scene C: scroll to Sources + highlight (S3)
    start = max(0, verdict_w - 140)
    end = max(0, sources_w - 120)
    secs = narr["S3"] + GAP
    steps = max(2, int(secs * 0.55 * FPS))
    for i in range(steps + 1):
        t = i / steps
        ease = t * t * (3 - 2 * t)
        frames.append((viewport(tall_w, int(start + (end - start) * ease)), secs * 0.55 / (steps + 1)))
    hl = (sources_w, sources_w + LH * 16)
    hold(viewport(tall_w, end, highlight=hl), secs * 0.45)

    # Scene D: USDC (S4)
    typing(tall_u, cmd_u, narr["S4"] + GAP)

    # Scene E: move (S5)
    typing(tall_m, cmd_m, narr["S5"] + GAP)

    # Scene F: risk card (S6)
    hold(risk_card(), narr["S6"] + GAP)

    # Scene G: close (S7)
    close = card("Sentinel", ["github.com/dcz66614/sentinel",
                              "node src/cli.js diligence <mint> --verify-onchain",
                              "Data: CoinGecko API"])
    hold(close, narr["S7"] + PAD)

    # write frames
    FRAMES.mkdir(parents=True, exist_ok=True)
    for old in FRAMES.glob("f*.png"):
        old.unlink()
    idx = 0
    concat = []
    for img, secs in frames:
        p = FRAMES / f"f{idx:05d}.png"
        img.save(p)
        concat.append(f"file '{p}'\nduration {secs:.3f}")
        idx += 1
    concat.append(f"file '{FRAMES / f'f{idx-1:05d}.png'}'")
    (VIDEO / "frames.txt").write_text("\n".join(concat))

    # narration concat with gaps
    parts = []
    for s in ["S1", "S2", "S3", "S4", "S5", "S6", "S7"]:
        parts.append(f"file '{VIDEO / f'narration/{s}.mp3'}'")
        parts.append(f"file '{VIDEO / 'silence.mp3'}'")
    (VIDEO / "audio.txt").write_text("\n".join(parts))
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi",
                    "-i", "anullsrc=r=44100:cl=mono", "-t", str(GAP),
                    str(VIDEO / "silence.mp3")], check=True)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0",
                    "-i", str(VIDEO / "audio.txt"), "-c:a", "libmp3lame", "-b:a", "128k",
                    str(VIDEO / "narration_full.mp3")], check=True)

    out = VIDEO / "sentinel-demo.mp4"
    subprocess.run(["ffmpeg", "-y", "-v", "error",
                    "-f", "concat", "-safe", "0", "-i", str(VIDEO / "frames.txt"),
                    "-i", str(VIDEO / "narration_full.mp3"),
                    "-vf", f"fps={FPS},format=yuv420p",
                    "-c:v", "libx264", "-preset", "medium", "-crf", "20",
                    "-c:a", "aac", "-b:a", "128k", "-shortest", str(out)], check=True)
    total = dur(out)
    print(f"video: {out} duration={total:.1f}s frames={idx}")
    assert total <= 180, "over 3 minutes"


if __name__ == "__main__":
    main()
