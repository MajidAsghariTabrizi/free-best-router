#!/usr/bin/env python3
"""Render captured demo output into an animated terminal GIF (dev-only; needs Pillow)."""
import pathlib, sys
from PIL import Image, ImageDraw, ImageFont

W, H, BG, BAR = 980, 620, (13, 16, 22), (26, 32, 43)
FG, DIM, GREEN, RED, YELLOW, BLUE = (215, 222, 234), (139, 151, 171), (126, 231, 135), (255, 143, 143), (245, 194, 107), (127, 209, 255)

def font(size):
    for p in (r"C:\Windows\Fonts\consola.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"):
        if pathlib.Path(p).exists():
            try: return ImageFont.truetype(p, size)
            except Exception: pass
    return ImageFont.load_default()

def color(i, s):
    if i == 0: return BLUE
    if "SIMULATED" in s or "simulated" in s or "not a live" in s: return YELLOW
    if s.startswith("3.") or "x-free-router-model:" in s: return GREEN
    if "cooldown, cooldown" in s: return YELLOW
    if "HTTP 429" in s: return RED
    if "HTTP 200" in s: return GREEN
    if s.startswith(("1.", "2.", "4.")): return BLUE
    return FG
def frame(lines, n, f13, f12):
    im = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W, 38], fill=BAR)
    for cx, col in ((24, (255, 95, 87)), (46, (254, 188, 46)), (68, (40, 200, 64))):
        d.ellipse([cx - 6, 13, cx + 6, 25], fill=col)
    title = "node scripts/demo.mjs  -  SIMULATED providers (offline; no API keys)"
    d.text(((W - d.textlength(title, font=f12)) / 2, 12), title, font=f12, fill=DIM)
    y = 58
    for i, raw in enumerate(lines[:n]):
        d.text((22, y), raw[:118], font=f13, fill=color(i, raw)); y += 23
    if n < len(lines):
        d.rectangle([22, y + 2, 32, y + 17], fill=FG)
    cap = "Simulated demo: real router engine + HTTP server, fake providers. Not a live benchmark."
    d.text((22, H - 30), cap, font=f12, fill=YELLOW)
    return im

def main():
    src = pathlib.Path(sys.argv[1]); out = pathlib.Path(sys.argv[2])
    lines = src.read_text(encoding="utf-8", errors="replace").replace("\r\n", "\n").rstrip("\n").split("\n")
    f13, f12 = font(15), font(13)
    frames, delays = [], []
    steps = list(range(2, len(lines) + 1, 2))
    if steps[-1] != len(lines): steps.append(len(lines))
    for n in steps:
        frames.append(frame(lines, n, f13, f12)); delays.append(700)
    frames.append(frame(lines, len(lines), f13, f12)); delays.append(3200)
    out.parent.mkdir(parents=True, exist_ok=True)
    frames[0].save(out, save_all=True, append_images=frames[1:], duration=delays, loop=0, optimize=True)
    print(f"wrote {out} ({out.stat().st_size} bytes, {len(frames)} frames)")

if __name__ == "__main__":
    main()

