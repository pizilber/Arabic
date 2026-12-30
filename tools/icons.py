"""Draws the icons of the app (docs/icons) with Chrome: the letter ع on a street sign."""

import base64
import pathlib

from playwright.sync_api import sync_playwright

DOCS = pathlib.Path(__file__).parent.parent / 'docs'
FONT = base64.b64encode((DOCS / 'fonts/noto-naskh-arabic-arabic-700-normal.woff2').read_bytes()).decode()


def tile(edge, r):
    """A square with notched corners, so far from the edge of the picture."""
    a, z = edge, 100 - edge
    return (
        f'M{a + r} {a}H{z - r}A{r} {r} 0 0 0 {z} {a + r}V{z - r}A{r} {r} 0 0 0 {z - r} {z}'
        f'H{a + r}A{r} {r} 0 0 0 {a} {z - r}V{a + r}A{r} {r} 0 0 0 {a + r} {a}Z'
    )


def page(size, edge, corner):
    y, letter = (58, 52) if edge < 15 else (57, 42)
    return f'''<style>
      @font-face {{ font-family: N; src: url(data:font/woff2;base64,{FONT}) }}
      body {{ margin: 0; background: transparent }}
    </style>
    <svg width="{size}" height="{size}" viewBox="0 0 100 100">
      <rect width="100" height="100" rx="{corner}" fill="#17419A"/>
      <path d="{tile(edge, 9)}" fill="#fff"/>
      <path d="{tile(edge + 4.5, 7.5)}" fill="none" stroke="#17419A" stroke-width="1.7"/>
      <text x="50" y="{y}" font-family="N" font-weight="700" font-size="{letter}" fill="#17419A" text-anchor="middle">ع</text>
    </svg>'''


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for name, size, edge, corner in [
        ('icon-192', 192, 10, 20),
        ('icon-512', 512, 10, 20),
        ('icon-maskable-512', 512, 20, 0),
    ]:
        tab = browser.new_page(viewport={'width': size, 'height': size})
        tab.set_content(page(size, edge, corner))
        tab.evaluate('document.fonts.ready')
        tab.wait_for_timeout(200)
        tab.screenshot(path=str(DOCS / f'icons/{name}.png'), omit_background=True)
    browser.close()
