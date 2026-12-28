from harness import *
serve(); mic_file('/tmp/mic.wav'); g = Google(); g.speed = 1.6
ok = lambda name, v: print(('PASS ' if v else 'FAIL ') + name)
pages = ('#/words', '#/words/all', '#/words/cards', '#/words/minute', '#/words/pairs', '#/words/catch', '#/roots', '#/roots/shu', '#/', '#/read', '#/read/w1.p4', '#/read/w1.d3', '#/ask', '#/path', '#/settings', '#/setup')
with sync_playwright() as p:
    for tag, size, dark in (('dark', (393, 800), True), ('small', (320, 568), False)):
        ctx, page = open_app(p, g, dark=dark, size=size, user_dir=f'/tmp/prof-{tag}'); seed(page, mode='voice', knows=True)
        until(page, "!document.body.innerText.includes('מקליט את יום')&&!!document.querySelector('[data-act=go]:not([disabled])')", 90000)
        for i, h in enumerate(pages):
            page.goto(URL + h); page.wait_for_timeout(350); page.screenshot(path=f'/tmp/l_{tag}{i}.png')
            if page.evaluate('document.documentElement.scrollWidth>innerWidth'): print('FAIL overflow', tag, h)
        page.goto(URL + '#/'); page.wait_for_selector('[data-act=go]')
        # longest sentence on the tile
        record(page, 'w1.d5.s2', 'w1.d3.s7')
        page.evaluate("""async()=>{const b=await import('/Arabic/js/play.js'),c=await import('/Arabic/js/content.js');history.pushState({},'','#/play');document.getElementById('nav').hidden=true;b.begin({steps:[{type:'new',day:null,items:[c.byId.get('w1.d5.s2'),c.byId.get('w1.d3.s7')]}]},()=>{location.hash='#/'})}""")
        page.evaluate(TRACE); g.judge = lambda b: dict(heard='חבר שלי אמר לי שאני צריך לעבוד בטלוויזיה כי יש לי קול טוב', kind='answer', score=1, say='זה רדיו ולא טלוויזיה, והוא שמע את הקול שלך.')
        until(page, "T.at(-1).includes('shown')", 30000); page.wait_for_timeout(400); page.screenshot(path=f'/tmp/l_{tag}s.png')
        ok(f'{tag}: keys visible, tile text scrolls inside', page.evaluate("(()=>{const k=document.querySelector('#keys').getBoundingClientRect(),s=document.querySelector('.sign').getBoundingClientRect(),t=document.querySelector('#status').getBoundingClientRect();return k.bottom<=innerHeight&&s.bottom<=t.top+1&&t.bottom<=k.top+1})()"))
        ok(f'{tag}: the flag stands at the edge, beside the status', page.evaluate("document.querySelector('.flag').getBoundingClientRect().left<40"))
        leave(page)
        if tag == 'dark':
            page.goto(URL + '#/'); page.reload(); page.wait_for_timeout(1500)
            ctx.set_offline(True); page.reload(); page.wait_for_timeout(1500); ok('opens without a connection', 'ערבית' in page.inner_text('body') and page.evaluate("!!document.querySelector('.sign')")); page.screenshot(path='/tmp/l_offline.png')
            page.click('[data-act=quiet]'); page.click('[data-act=go]'); page.evaluate(TRACE); until(page, "T.some(x=>x.includes('shown'))", 20000); ok('listens without a connection', True); ctx.set_offline(False)
        print(tag, 'errors', [e for e in page.errors if 'Failed to load' not in e]); ctx.close()
