"""He says one thing, the app must act on that thing: commands, right and wrong answers, going back."""
from harness import *
serve(); mic_file('/tmp/mic.wav'); g = Google(); g.speed = 1.5
ok = lambda name, v: print(('PASS ' if v else 'FAIL ') + name)
A = lambda heard, kind='answer', score=0, say='': dict(heard=heard, kind=kind, score=score, say=say)
def hist(page, i): return (kv(page)['progress']['items'].get(i) or {}).get('h')
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='voice', knows=True)
    until(page, "!document.body.innerText.includes('מקליט את יום')&&!!document.querySelector('[data-act=go]:not([disabled])')", 90000)
    script = [A('שוב פעם', 'answer', 2), A('העבודה שלי', 'answer', 0)]   # the judge, if asked, would get both wrong
    script += [A('השירות שלו', 'answer', 0, 'זו העבודה, ושלך.'), A('צדקתי')]                  # overruled by voice
    script += [A('העבודה שלו'), A('טעיתי'), A(''), A('העבודה שלה')]                           # w3 marked right; during w4 he takes it back
    script += [dict(A('העבודה שלנו'), heard2='העבודה שלו'), A('העבודה שלנו')]                 # w5: the listeners disagree on whose, so it asks again
    seq = iter(script); g.judge = lambda b: next(seq, A('כן כן', 'answer', 2))
    page.click('[data-act=go]'); page.evaluate(TRACE)
    until(page, "T.some(x=>x.startsWith('')&&x.includes('play | w1.d1.w1')&&T.filter(y=>y.includes('play | w1.d1.w1')).length>1)", 20000); ok('"שוב פעם" plays it again', g.judged == 0)
    until(page, "document.body.innerText.includes('שמעתי: העבודה שלי')||T.some(x=>x.includes('tell | w1.d1.w1'))", 15000)
    until(page, "T.some(x=>x.includes('w1.d1.w2'))", 15000); ok('the exact meaning is accepted without asking the judge', g.judged == 0 and hist(page, 'w1.d1.w1') == [1.5])
    until(page, "T.some(x=>x.includes('tell | w1.d1.w2'))", 15000); page.wait_for_timeout(300); page.screenshot(path='/tmp/h_wrong.png'); until(page, "T.some(x=>x.includes('play | w1.d1.w3'))", 25000)
    for _ in range(80):
        if hist(page, 'w1.d1.w2') == [2]: break
        page.wait_for_timeout(250)
    ok('"צדקתי" overrules the judge', hist(page, 'w1.d1.w2') == [2] and g.judged == 1)
    until(page, "T.some(x=>x.includes('listen | w1.d1.w4'))", 40000); before = hist(page, 'w1.d1.w3'); until(page, "T.some(x=>x.includes('tell | w1.d1.w3')&&x.includes('[0,'))", 20000); page.wait_for_timeout(300); page.screenshot(path='/tmp/h_admit.png'); ok('"טעיתי" takes back the last mark and explains that item', before == [2] and hist(page, 'w1.d1.w3') is None)
    until(page, "T.filter(x=>x.includes('play | w1.d1.w4')).length>1", 20000); until(page, "T.some(x=>x.includes('w1.d1.w5'))", 25000); ok('then the current item starts over, without a penalty', hist(page, 'w1.d1.w3') == [0] and hist(page, 'w1.d1.w4') == [2])
    until(page, "document.body.innerText.includes('או: ')", 15000); page.screenshot(path='/tmp/h_two.png'); until(page, "T.some(x=>x.includes('w1.d1.w6'))", 30000); ok('disagreement on whose it is: asks again, then decides', hist(page, 'w1.d1.w5') == [2] and g.judged == 1)
    # nothing about the item leaks into the hearing step
    words = [x['he'] for x in WEEK['days'][0]['drill']] + [x['he'] for x in WEEK['days'][0]['s']]
    ok(f'the hearing step never sees the answer ({len(g.blind)} requests)', len(g.blind) >= 16 and not any(w in b for b in g.blind for w in words) and all('he-IL' in b or 'word for word' in b for b in g.blind))
    # a right mark that is wrong can be corrected by hand
    until(page, "T.at(-1).includes('shown')&&T.at(-1).includes('[2,')", 20000); page.click('[data-k=miss]'); page.wait_for_timeout(300); it = page.evaluate("import('/Arabic/js/play.js').then(m=>m.session.view.item.id)"); page.screenshot(path='/tmp/h_miss.png'); page.click('[data-k=next]'); page.wait_for_timeout(400); ok('the button "טעיתי" corrects a wrong "נכון"', hist(page, it) == [0])
    page.click('[data-k=back]'); page.wait_for_timeout(400); ok('the button for the previous item', page.evaluate("import('/Arabic/js/play.js').then(m=>m.session.view.item.id)") == it and hist(page, it) is None)
    # spoken question: the transcript is what gets answered
    g.judge = lambda b: A('מה זה אומר האות כאן בסוף', 'question'); n = len(g.log); until(page, "T.at(-1).includes('reply')", 30000); q = [b for _, b in g.log[n:] if b.get('model') == 'gemini-3.8-flash'][0]; ok('a spoken question travels as text', 'מה זה אומר האות כאן בסוף' in json.dumps(q, ensure_ascii=False) and not any(c['type'] == 'audio' for c in q['input']))
    # the two listeners disagree
    g.judge = lambda b: dict(A('שופם', 'answer', 0), heard2='שוב פעם'); j = g.judged; n = len(page.evaluate('T')); until(page, f"T.slice({n}).some(x=>x.includes('| play')||x.includes(' play |'))", 30000); page.wait_for_timeout(300); ok('one listener is enough to catch a command', g.judged == j)
    g.judge = lambda b: dict(A('מה זה היה פה', 'answer', 2), heard2='היינו עשרה בבית', best=2); until(page, "T.at(-1).includes('[2,')||T.at(-1).includes('[1.5,')", 40000); ok('the judge gets both versions, and he sees the better one', 'Transcript 1' in g.last and 'Transcript 2' in g.last and 'אמרת: היינו עשרה בבית' in page.inner_text('#app'))
    page.click('[data-k=stop]'); page.click('#sheet [data-act=end]'); page.wait_for_selector('[data-leave]'); page.click('[data-leave]')
    log = [l for l in kv(page)['log'] if ' judge ' in l]; ok('the log shows what was heard', any('שוב פעם' in l and '"again"' in l for l in log)); print('  ', log[0])
    # microphone check
    g.judge = lambda b: A('אחת שתיים שלוש'); page.goto(URL + '#/settings'); page.wait_for_selector('[data-act=miccheck]'); page.click('[data-act=miccheck]'); says(page, 'דבר עכשיו'); says(page, 'אחת שתיים שלוש', 15000); page.wait_for_timeout(200); page.screenshot(path='/tmp/h_mic.png'); ok('microphone check shows the words', True); page.wait_for_timeout(2500); page.click('#sheet [data-act=close]'); ok('version shown', f"גרסה {re.search(r'VERSION = (\d+)', (APP / 'js/version.js').read_text())[1]}" in page.inner_text('#app'))
    # the transcription models are not available: a general model listens, still blind
    g.fail = lambda path, b: (404, {'error': {'code': 404, 'message': 'model not found', 'status': 'NOT_FOUND'}}) if 'transcribe' in path + (b or {}).get('model', '') else None
    k = len(g.blind); page.click('[data-act=miccheck]'); says(page, 'אחת שתיים שלוש', 20000); ok('works with only one listener', len(g.blind) == k + 1 and 'word for word' in g.blind[-1]); page.click('#sheet [data-act=close]')
    print('errors', [e for e in page.errors if 'Failed to load' not in e]); ctx.close()
