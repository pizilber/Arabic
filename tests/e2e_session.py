"""The first lesson, from the first screen to the last, with nothing but his words."""
from harness import *
serve(); mic_file('/tmp/mic.wav', talk=False); g = Google(); g.speed = 1.8; fails = []
def ok(name, v):
    print(('PASS ' if v else 'FAIL ') + name, flush=True)
    if not v: fails.append(name)
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page); page.wait_for_selector('[data-act=go]'); knows_him(page)
    until(page, "!document.body.innerText.includes('מקליט את יום')", 120000); page.reload(); page.wait_for_selector('[data-act=go]:not([disabled])'); page.wait_for_timeout(500); t = page.inner_text('#app'); ok('the first screen', 'להתחיל להקשיב' in t and '7 מילים עם סיומות' in t and '10 משפטים קצרים' in t and 'להקליט את המילים' not in t)
    n0 = len(g.log); page.click('[data-act=go]'); page.evaluate(TRACE)
    D = WEEK['days'][0]; drill = [x['id'] for x in D['drill']]; short = [x['id'] for x in D['s'][:10]]; miss, half = drill[1], short[4]
    first = lambda i, t: t != 'retry' and ('wrong' if i == miss else 'almost' if i == half else None) or 'right'
    seen = study(page, first, each=lambda i, t: page.screenshot(path='/tmp/s_ask.png') if i == short[3] else None)
    ok('a drill, short sentences, and in the end once more what was not clear', [(i, t) for i, t, _ in seen] == [(i, 'drill') for i in drill] + [(i, 'new') for i in short] + [(miss, 'retry'), (half, 'retry')])
    ok('counted to the end', [n for *_, n in seen] == list(range(1, 20)))
    page.wait_for_selector('[data-leave]'); page.wait_for_timeout(300); page.screenshot(path='/tmp/s_done.png', full_page=True); t = page.inner_text('#app'); P = kv(page)['progress']; h = {k: v['h'] for k, v in P['items'].items()}
    ok('every mark is kept', h == {**{i: [2] for i in drill + short}, miss: [0, 2], half: [1, 2]}); ok('and the lesson as a whole', P['log'][-1]['n'] == 17 and P['log'][-1]['ok'] == 15 and P['log'][-1]['of'] == 17)
    ok('the last screen', 'סיימת להיום' in t and 'הבנת 15 מתוך 17 בשמיעה ראשונה' in t and 'חוזר בפעם הבאה' in t and len(page.query_selector_all('[data-line]')) == 2)
    # the recordings that are made in the meantime are proofread, as always. Nothing else goes out
    other = [b for x, b in g.log[n0:] if 'tts' not in x + (b or {}).get('model', '') and 'proofread recordings' not in str(b) and 'one present-tense verb' not in str(b)]; ok('nobody was asked anything about him', not other); print('  ', [str(b)[:300] for b in other[:3]]) if other else None
    print('  ', *page.evaluate('T')[:14], sep='\n   ') if '-v' in sys.argv else None
    page.click('[data-leave]'); page.wait_for_selector('nav:not([hidden])'); says(page, 'להיום סיימת'); ok('back on the first screen, the day is done', 'יום 2 נפתח מחר' in page.inner_text('#app') and page.evaluate("import('/Arabic/js/mic.js').then(m=>!m.mic.open)"))
    print('errors', [e for e in page.errors if 'Failed to load' not in e]); print('fails', fails); ctx.close()
sys.exit(1 if fails or [e for e in page.errors if 'Failed to load' not in e] else 0)
