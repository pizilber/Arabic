from harness import *
srv = serve(); mic_file('/tmp/mic.wav'); g = Google()
script = iter([
    dict(heard='העבודה שלי', kind='answer', score=2, say=''),
    dict(heard='העבודה', kind='answer', score=1, say='פספסת של מי העבודה'),
    dict(heard='מה זאת אומרת הסיומת', kind='question', score=0, say=''),           # in the "more" window
    dict(heard='', kind='noise', score=0, say=''),                                  # second "more" window
    dict(heard='עוד פעם', kind='again', score=0, say=''), dict(heard='העבודה שלו', kind='answer', score=2, say=''),
    dict(heard='לא יודע', kind='dont_know', score=0, say=''), dict(heard='לא יודע', kind='dont_know', score=0, say=''), dict(heard='', kind='noise', score=0, say=''),
    dict(heard='תעבור הלאה', kind='next', score=0, say=''),
    dict(heard='תרגם', kind='translate', score=0, say=''), dict(heard='', kind='noise', score=0, say=''),
])
g.judge = lambda body: next(script, dict(heard='הבנתי', kind='answer', score=2, say=''))
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page)
    until(page, "!!document.querySelector('[data-act=go]:not([disabled])')", 60000)
    until(page, "!document.body.innerText.includes('מקליט את יום')", 90000)
    page.click('[data-act=go]'); page.evaluate(TRACE)
    t0 = time.time(); shots = {}
    while time.time() - t0 < 520:
        page.wait_for_timeout(250)
        tr = page.evaluate('T'); last = tr[-1] if tr else ''
        for name, pat in dict(play='play | w1.d1.w1 ', listen='listen | w1.d1.w1 ', wrong='פספסת', reply='reply', sent='tell | w1.d1.s4', story='listen | w1.p1', line='line').items():
            if name not in shots and pat in last: page.wait_for_timeout(350); page.screenshot(path=f'/tmp/v_{name}.png'); shots[name] = 1
        if 'done' in last: break
    print('\n'.join(tr)); page.wait_for_timeout(300); page.screenshot(path='/tmp/v_done.png', full_page=True)
    d = kv(page); print(json.dumps(d['progress'], ensure_ascii=False)[:1800]); print('errors', page.errors); print('fails', [l for l in d['log'] if 'fail' in l or 'skip' in l or 'error' in l][:10])
    ctx.close()
