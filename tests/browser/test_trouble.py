"""Google refuses, is over its quota, or cannot be reached, and a recording is wrong."""

from harness import *

mic_file()
g = Google()


R = lambda c, m, s='': (c, {'error': {'code': c, 'message': m, 'status': s}})
is_tts = lambda b: 'tts' in (b or {}).get('model', '') or 'speechConfig' in (b or {}).get('generationConfig', {})
with sync_playwright() as p:
    # 1. the documented request is refused in every new form: fall back to simpler shapes
    def shape(path, body):
        if body and 'store' in body:
            return R(400, 'Unknown name "store": Cannot find field.', 'INVALID_ARGUMENT')

    g.fail = shape
    ctx, page = open_app(p, g)
    seed(page, mode='voice')
    until(page, "!!document.querySelector('[data-act=go]:not([disabled])')", 60000)
    ok('falls back to a simpler request', True)
    print('  ladder', kv(page).get('ladder'))
    # 1b. the whole new endpoint is refused: use the older one
    g.fail = lambda path, b: R(400, 'Invalid request', 'INVALID_ARGUMENT') if path == 'interactions' else None
    n = len(kv(page, 'clips'))
    page.wait_for_timeout(7000)
    ok(
        'falls back to the older endpoint',
        len(kv(page, 'clips')) > n and any(':generateContent' in x for x, _ in g.log),
    )
    print('  ladder', kv(page).get('ladder'))
    close(page)
    # 2. daily quota in the middle
    g = Google()
    seen = dict(n=0)

    def quota(path, b):
        if not is_tts(b):
            return None
        seen['n'] += 1
        return (
            R(
                429,
                'Rate limit exceeded for model gemini-3.8-flash-tts (limit: 10 requests per day on Free Tier). Please retry in 1h28m19s or upgrade your tier.',
                'RESOURCE_EXHAUSTED',
            )
            if seen['n'] > 3
            else None
        )

    g.fail = quota
    ctx, page = open_app(p, g)
    seed(page, mode='voice')
    says(page, 'מכסת ההקלטות להיום נגמרה', 30000)
    ok('daily quota message', True)
    print('  ', [l for l in page.inner_text('#app').split('\n') if 'מכסת' in l])
    picture(page, 'x_quota')
    n = len(g.log)
    page.wait_for_timeout(3000)
    ok('no hammering while blocked', len(g.log) == n)
    page.reload()
    page.wait_for_selector('[data-act=go]')
    page.wait_for_timeout(1500)
    ok('still blocked after reload', len([1 for _, b in g.log[n:] if is_tts(b)]) == 0)
    # 3. no free tier for this voice
    g.fail = lambda path, b: (
        R(
            429,
            'You exceeded your current quota. Quota exceeded for metric generate_content_free_tier_requests, limit: 0',
            'RESOURCE_EXHAUSTED',
        )
        if is_tts(b) or 'tts' in path
        else None
    )
    page.goto(URL + '#/settings')
    page.click('[data-act=retry]')
    says(page, 'המסלול החינמי של Google לא כולל', 8000)
    ok('no-free-tier message', True)
    page.goto(URL + '#/')
    page.wait_for_timeout(300)
    picture(page, 'x_trouble')
    # 4. recovery
    g.fail = None
    page.click('[data-act=retry]')
    until(page, "!document.body.innerText.includes('מקליט את יום')&&!document.querySelector('.note:not(.calm)')", 90000)
    ok('recovers when it works again', True)
    # 5. connection drops during a lesson, which needs none. Only a question does
    knows_him(page)
    page.reload()
    page.wait_for_selector('[data-act=go]:not([disabled])')
    g.fail = lambda path, b: 'net'
    page.click('[data-act=go]')
    follow(page)
    for i in ('w1.d1.w1', 'w1.d1.w2'):
        at(page, 'wait', i)
        heard(page, 'okay')
        at(page, 'mark', i)
        heard(page, 'right')
    at(page, 'wait', 'w1.d1.w3')
    ok('a lesson needs no connection', kv(page)['progress']['items']['w1.d1.w2']['h'] == [2])
    heard(page, 'okay')
    at(page, 'mark')
    page.click('[data-k=ask]')
    until(page, IN_LESSON % "v.trouble==='net'", 40000)
    page.wait_for_timeout(200)
    picture(page, 'x_net')
    at(page, 'mark', 'w1.d1.w3')
    ok(
        'a question without one: he is told, and is back where he was',
        'אין חיבור לאינטרנט' in page.inner_text('#status'),
    )
    g.fail = None
    page.click('[data-k=ask]')
    until(page, "T.some(x=>x.includes('reply'))", 40000)
    ok('answers return with the connection', True)
    at(page, 'mark', None, 40000)
    ok('and the message is gone', 'אין חיבור' not in page.inner_text('#status'))
    # 6. one of the two listeners is over its quota: the other is enough
    g.fail = lambda path, b: (
        R(429, 'limit: 500 requests per day', 'RESOURCE_EXHAUSTED')
        if 'gemini-3.5-flash-lite' in path + (b or {}).get('model', '')
        else None
    )
    n = len(kv(page)['progress']['asks'])
    page.click('[data-k=ask]')
    until(page, f'progress.asks.length>{n}', 40000)
    ok('one listener is enough', True)
    at(page, 'mark', None, 40000)
    g.fail = None
    # 7. sounds wrong
    until(page, "!!document.querySelector('.flag:not([hidden])')", 20000)
    page.click('.flag')
    page.wait_for_selector('#say')
    page.click('[data-act=vowels]')
    page.wait_for_timeout(100)
    v = page.input_value('#say')
    page.click('#sheet [data-act=rec]')
    page.wait_for_selector('#sheet [data-act=keep]', timeout=15000)
    page.wait_for_timeout(300)
    picture(page, 'x_retake')
    page.click('#sheet [data-act=keep]')
    page.wait_for_timeout(300)
    rec = [c for c in kv(page, 'clips').values() if c.get('chosen')]
    ok('new take kept', len(rec) == 1 and rec[0]['say'] == v)
    print('  ', rec and (rec[0]['key'], rec[0]['say']))
    ok('session waits meanwhile', js(page, 'session.view.paused'))
    leave(page)
    # 8. automatic check finds a wrong word: recorded again once
    quiet(page)  # only this clip from here on
    g.bad_check = ['كلام تاني', 'كلام تالت']
    n = len(g.log)
    js(page, "studio.want([{key:'ar:بدي قهوة',lang:'ar',text:'بدي قهوة',size:'long'}])")
    page.wait_for_timeout(5000)
    c = kv(page, 'clips')['ar:بدي قهوة']
    ok(
        'doubtful clip redone once, then flagged',
        c.get('redo') == 1 and c.get('doubt') == 'كلام تالت' and len([1 for _, b in g.log[n:] if is_tts(b)]) == 2,
    )
    page.goto(URL + '#/settings')
    page.wait_for_timeout(500)
    page.click('[data-act=doubts]')
    page.wait_for_timeout(300)
    picture(page, 'x_doubt')
    page.click('#sheet [data-act=ok0]')
    page.wait_for_timeout(200)
    ok('approve', kv(page, 'clips')['ar:بدي قهوة'].get('chosen') is True)
    # 9. backup
    with page.expect_download() as d:
        page.mouse.click(196, 20)
        page.click('[data-act=export]')
    b = json.loads(pathlib.Path(d.value.path()).read_text())
    ok('backup file', b['app'] == 'arabic' and 'w1.d1.w2' in b['progress']['items'] and 'test-key' not in json.dumps(b))
    print('  ', d.value.suggested_filename)
    print(
        'usage',
        kv(page)['usage'],
        'sent',
        {
            m: sum(m in x + (b or {}).get('model', '') + '"' for x, b in g.log if is_tts(b))
            for m in ('gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts')
        },
    )
    finish(page)
