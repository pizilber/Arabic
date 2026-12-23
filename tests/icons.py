from playwright.sync_api import sync_playwright
import base64,pathlib
R=pathlib.Path(__file__).parent.parent/'docs'
font=base64.b64encode((R/'fonts/noto-naskh-arabic-arabic-700-normal.woff2').read_bytes()).decode()
def html(size,pad,round_):
    def box(o,r,z0=0,z1=100):
        a=z0+o; z=z1-o
        return f'M{a+r} {a}H{z-r}A{r} {r} 0 0 0 {z} {a+r}V{z-r}A{r} {r} 0 0 0 {z-r} {z}H{a+r}A{r} {r} 0 0 0 {a} {z-r}V{a+r}A{r} {r} 0 0 0 {a+r} {a}Z'
    return f'''<style>@font-face{{font-family:N;src:url(data:font/woff2;base64,{font})}}body{{margin:0;background:transparent}}</style>
<svg width="{size}" height="{size}" viewBox="0 0 100 100"><rect width="100" height="100" rx="{round_}" fill="#17419A"/>
<path d="{box(pad,9)}" fill="#fff"/><path d="{box(pad+4.5,7.5)}" fill="none" stroke="#17419A" stroke-width="1.7"/>
<text x="50" y="{58 if pad<15 else 57}" font-family="N" font-weight="700" font-size="{52 if pad<15 else 42}" fill="#17419A" text-anchor="middle">ع</text></svg>'''
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for name,size,pad,rd in [('icon-192',192,10,20),('icon-512',512,10,20),('icon-maskable-512',512,20,0)]:
        pg=b.new_page(viewport={'width':size,'height':size}); pg.set_content(html(size,pad,rd)); pg.evaluate('document.fonts.ready'); pg.wait_for_timeout(200)
        pg.screenshot(path=str(R/f'icons/{name}.png'),omit_background=True)
    b.close()
