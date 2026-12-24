from harness import *
import sys
serve(); mic_file('/tmp/mic.wav'); g = Google()
def ready(page): until(page, "!!document.querySelector('[data-act=go]:not([disabled])')", 60000); until(page, "!document.body.innerText.includes('מקליט את יום')", 90000)
ok = lambda name, v: print(('PASS ' if v else 'FAIL ') + name)
view = "import('/Arabic/js/play.js').then(m=>{const v=m.session?.view;return v?[v.phase,v.item?.id,v.paused,v.shown,v.rate,v.trouble]:null})"
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='quiet'); ready(page)
    page.click('[data-act=how]'); page.wait_for_timeout(300); page.screenshot(path='/tmp/w_how.png'); page.click('#sheet [data-act=close]')
    # quiet mode and buttons
    page.click('[data-act=go]'); page.evaluate(TRACE)
    until(page, "T.some(x=>x.includes('play | w1.d1.w1'))"); until(page, "T.some(x=>x.includes('tell | w1.d1.w1'))"); page.wait_for_timeout(300); page.screenshot(path='/tmp/w_quiet.png')
    until(page, "T.some(x=>x.includes('play | w1.d1.w2'))"); page.click('[data-k=got]'); until(page, "T.some(x=>x.includes('play | w1.d1.w3'))", 3000); ok('"got" moves on at once', True)
    page.click('[data-k=miss]'); until(page, "T.at(-1).includes('tell | w1.d1.w3')", 3000); ok('"not yet" shows the meaning', True)
    page.click('[data-k=toggle]'); page.wait_for_timeout(1500); a = page.evaluate(view); page.wait_for_timeout(1500); b = page.evaluate(view); ok('pause holds', a == b and a[2] is True); page.screenshot(path='/tmp/w_pause.png')
    page.click('[data-k=toggle]'); until(page, "T.some(x=>x.includes('play | w1.d1.w4'))", 15000); ok('resume continues', True)
    page.click('[data-k=slow]'); page.wait_for_timeout(200); ok('slow', page.evaluate(view)[4] == 0.75)
    page.click('[data-k=translate]'); until(page, "T.at(-1).includes('tell | w1.d1.w4')", 3000); ok('translate', True)
    page.go_back(); page.wait_for_selector('#sheet:not([hidden])'); ok('back button asks before leaving', 'לסיים עכשיו' in page.inner_text('#sheet')); page.click('#sheet [data-act=go]'); page.wait_for_timeout(300); ok('keeps going', page.evaluate(view)[2] is False)
    page.click('[data-k=stop]'); page.click('#sheet [data-act=end]'); says(page, 'עצרת באמצע'); ok('stop early', True)
    page.click('[data-leave]'); page.wait_for_selector('[data-act=go]'); ok('back home', page.evaluate('location.hash') in ('#/', ''))
    items = kv(page)['progress']['items']; print('  items', {k: (v['n'], v['h']) for k, v in items.items()})
    txt = page.inner_text('#app'); ok('home shows what is left', '4 מילים עם סיומות' in txt and '8 משפטים חדשים' in txt); print('  ', [l for l in txt.split(chr(10)) if 'דקות' in l])
    # reading
    page.goto(URL + '#/read'); page.wait_for_timeout(300); page.screenshot(path='/tmp/w_read.png')
    page.goto(URL + '#/read/w1.p1'); page.wait_for_selector('[data-w]'); page.screenshot(path='/tmp/w_p1.png')
    n0 = len(g.log); page.locator('[data-w]').nth(3).click(); page.wait_for_timeout(300); page.screenshot(path='/tmp/w_word.png'); page.click('#sheet [data-act=w]'); page.wait_for_timeout(6000)
    new = [b for _, b in g.log[n0:] if 'tts' in b['model']]; ok('one request records the word with its neighbours', len(new) == 1 and new[0]['input'][0]['content'][0]['text'].count('<long pause>') == 9); print('  ', new and new[0]['input'][0]['content'][0]['text'].replace('\n', ' ')[:120])
    page.click('#sheet [data-act=he]'); page.wait_for_timeout(100); page.mouse.click(196, 40); page.wait_for_timeout(200)
    page.click('[data-act=all]'); page.click('[data-act=answer]'); page.click('[data-act=y]'); page.wait_for_timeout(200); page.screenshot(path='/tmp/w_all.png', full_page=True); ok('reading mark saved', kv(page)['progress']['reads'] == {'w1.p1': 1})
    page.goto(URL + '#/read/w1.d2'); page.wait_for_selector('[data-act=open]'); page.locator('[data-act=open]').nth(1).click(); page.wait_for_timeout(100); page.screenshot(path='/tmp/w_d2.png')
    # understood from the text alone, or with the help of the sound: the app notices by itself, and he can correct it
    reads = lambda: {k: v for k, v in kv(page)['progress']['reads'].items() if k.startswith('w1.d2')}
    page.click('[data-act=y][data-id="w1.d2.s2"]'); page.wait_for_timeout(200); a = reads(); page.locator('[data-act=open]').nth(0).click(); page.click('[data-act=one][data-id="w1.d2.s1"]'); page.wait_for_timeout(400); page.click('[data-act=y][data-id="w1.d2.s1"]'); page.wait_for_timeout(200); b = reads()
    ok('from the text alone is told apart from after listening', a == {'w1.d2.s2': 1} and b == {'w1.d2.s2': 1, 'w1.d2.s1': 0.5} and 'מהכתוב' in page.inner_text('#app') and 'בעזרת השמיעה' in page.inner_text('#app')); page.screenshot(path='/tmp/w_marks.png')
    page.click('[data-act=by][data-id="w1.d2.s1"]'); page.wait_for_timeout(200); c = reads(); page.click('[data-act=by][data-id="w1.d2.s1"]'); page.wait_for_timeout(200); page.goto(URL + '#/read'); page.wait_for_timeout(300); t = page.inner_text('#app'); ok('he can correct it, and the list counts both', c['w1.d2.s1'] == 1 and '2 מתוך 8 מובנים בקריאה, 1 מהם בעזרת השמיעה' in t)
    page.goto(URL + '#/path'); page.wait_for_timeout(300); ok('the road counts reading apart from listening', 'בקריאה: הבנת משפט אחד מהכתוב, ועוד 1 בעזרת השמיעה' in page.inner_text('#app'))
    # the source above every piece
    page.goto(URL + '#/read/w2.d1'); page.wait_for_selector('.src'); s = page.locator('.src').all_inner_texts(); page.goto(URL + '#/read/t2.p1'); page.wait_for_timeout(300); s2 = page.locator('.src').all_inner_texts(); page.screenshot(path='/tmp/w_src.png'); page.goto(URL + '#/read/w1.p1'); page.wait_for_timeout(300); s3 = page.locator('.src').all_inner_texts()
    ok('above every piece: where the text comes from and who speaks', len(s) == 8 and s[0] == 'משפט שנכתב לאפליקציה. הקול: Google, Kira' and s[1].startswith('משפט מהמילון הפלסטיני Maknuune') and s2 == ['שיחה אמיתית: אישה פלסטינית שעובדת בחינוך, השם שלה לא פורסם. מתוך ריאיון של LangMedia'] and s3 == ['סיפור שנכתב לאפליקציה. הקול: Google, Kira']); print('  ', s[:2], s2, s3)
    # question page
    page.goto(URL + '#/ask'); page.fill('#q', 'מה ההבדל?'); page.click('#qf button'); says(page, 'ואחר כך עומד לבד'); page.screenshot(path='/tmp/w_ask.png'); page.wait_for_timeout(9000)
    page.click('[data-act=mic]'); says(page, 'מקשיב'); says(page, 'עונה', 15000); ok('spoken question answered', len(kv(page)['progress']['asks']) == 2); page.wait_for_timeout(500)
    # path, settings
    page.goto(URL + '#/path'); page.wait_for_timeout(300); page.screenshot(path='/tmp/w_path.png', full_page=True)
    page.goto(URL + '#/settings'); page.wait_for_timeout(900); page.screenshot(path='/tmp/w_set.png', full_page=True)
    page.click('[data-sw=clean]'); page.wait_for_timeout(100); ok('switch saved', kv(page)['settings']['clean'] is True)
    page.click('[data-act=log]'); page.wait_for_timeout(300); t = page.evaluate('navigator.clipboard.readText()'); ok('log copied without the key', 'test-key-123' not in t and len(t) > 200); print('  ', t[:260].replace('\n', ' '))
    for h in ('#/', '#/read', '#/read/w1.p4', '#/read/w1.d5', '#/ask', '#/path', '#/settings', '#/setup'):
        page.goto(URL + h); page.wait_for_timeout(250)
        if page.evaluate('document.documentElement.scrollWidth>innerWidth'): print('FAIL overflow', h)
    tts = [b['model'] for _, b in g.log if b and 'tts' in b.get('model', '')]; print('requests', {m: tts.count(m) for m in set(tts)}, 'clips', len(kv(page, 'clips')))
    print('errors', page.errors); ctx.close()
