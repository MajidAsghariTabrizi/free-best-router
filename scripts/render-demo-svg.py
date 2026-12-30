#!/usr/bin/env python3
"""Render captured `node scripts/demo.mjs` output into docs/assets/demo.svg.

Usage: python scripts/render-demo-svg.py <demo-output.txt> [docs/assets/demo.svg]
Stdlib only; keeps the SVG deterministic and small.
"""
import html
import pathlib
import sys


def main() -> int:
    src = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "demo-output.txt")
    out = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else "docs/assets/demo.svg")
    lines = src.read_text(encoding="utf-8", errors="replace").replace("\r\n", "\n").rstrip("\n").split("\n")
    max_len = max((len(l) for l in lines), default=0)
    width = max(900, 34 + max_len * 8 + 28)
    line_h = 22
    top = 64
    height = top + len(lines) * line_h + 26
    out.parent.mkdir(parents=True, exist_ok=True)

    def esc(s):
        return html.escape(s, quote=True)

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}" role="img" aria-label="Free Best Router simulated fallback demo">',
        "<defs><linearGradient id=\"bg\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#141821\"/><stop offset=\"1\" stop-color=\"#0d1016\"/></linearGradient></defs>",
        f'<rect x="1" y="1" width="{width - 2}" height="{height - 2}" rx="12" fill="url(#bg)" stroke="#2b3342"/>',
        f'<rect x="1" y="1" width="{width - 2}" height="38" rx="12" fill="#1a202b"/>',
        '<rect x="1" y="27" width="%d" height="13" fill="#1a202b"/>' % (width - 2),
        '<circle cx="22" cy="20" r="6" fill="#ff5f57"/><circle cx="42" cy="20" r="6" fill="#febc2e"/><circle cx="62" cy="20" r="6" fill="#28c840"/>',
        f'<text x="{width // 2}" y="25" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Consolas, \'Courier New\', monospace" font-size="12" fill="#8b97ab">node scripts/demo.mjs — SIMULATED providers (offline, no API keys)</text>',
    ]
    y = top
    for i, raw in enumerate(lines):
        fill = "#d7deea"
        if i == 0:
            fill = "#7fd1ff"
        elif "SIMULATED" in raw or "simulated" in raw or "not a live" in raw:
            fill = "#f5c26b"
        elif raw.startswith("3."):
            fill = "#7ee787"
        elif "x-free-router-model:" in raw:
            fill = "#7ee787"
        elif "cooldown" in raw and "cooldown, cooldown" in raw:
            fill = "#f5c26b"
        elif "HTTP 429" in raw:
            fill = "#ff8f8f"
        elif "HTTP 200" in raw:
            fill = "#7ee787"
        elif raw.startswith("1.") or raw.startswith("2.") or raw.startswith("4."):
            fill = "#a5d6ff"
        parts.append(
            f'<text x="24" y="{y}" font-family="ui-monospace, SFMono-Regular, Consolas, \'Courier New\', monospace" font-size="13.5" fill="{fill}" xml:space="preserve">{esc(raw)}</text>'
        )
        y += line_h
    parts.append("</svg>")
    out.write_text("\n".join(parts) + "\n", encoding="utf-8")
    print(f"wrote {out} ({out.stat().st_size} bytes, {len(lines)} lines)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
