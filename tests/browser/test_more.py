"""Listening without a microphone, reading, questions, the road and the settings."""

from harness import *

mic_file()
g = Google()


def ready(page):
    until(page, "!!document.querySelector('[data-act=go]:not([disabled])')", 60000)
    until(page, "!document.body.innerText.includes('מקליט את יום')", 90000)


W2 = data('week2')
NOW = 'v ? [v.phase, v.item?.id, v.paused, v.shown, v.rate, v.trouble] : null'
with sync_playwright() as p:
    ctx, page = open_app(p, g)
    seed(page, mode='quiet')
    ready(page)
    page.click('[data-act=how]')
    page.wait_for_timeout(300)
    picture(page, 'w_how')
    page.click('#sheet [data-act=close]')
    # quiet mode and buttons
    page.click('[data-act=go]')
    follow(page)
    until(page, "T.some(x=>x.includes('play | w1.d1.w1'))")
    until(page, "T.some(x=>x.includes('tell | w1.d1.w1'))")
    page.wait_for_timeout(300)
    picture(page, 'w_quiet')
    at(page, 'wait', 'w1.d1.w2')
    page.click('[data-k=right]')
    until(page, "T.some(x=>x.includes('play | w1.d1.w3'))", 3000)
    ok('"צדקתי" moves on at once', True)
    at(page, 'wait', 'w1.d1.w3')
    page.click('[data-k=wrong]')
    until(page, "T.at(-1).includes('tell | w1.d1.w3')", 3000)
    ok('"טעיתי" shows the meaning', True)
    page.click('[data-k=stop]')
    page.wait_for_timeout(1500)
    a = view(page, NOW)
    page.wait_for_timeout(1500)
    b = view(page, NOW)
    ok('pause holds', a == b and a[2] is True)
    picture(page, 'w_pause')
    page.click('[data-k=go]')
    until(page, "T.some(x=>x.includes('play | w1.d1.w4'))", 15000)
    ok('resume continues', True)
    page.click('[data-k=slow]')
    page.wait_for_timeout(200)
    ok('slow', view(page, NOW)[4] == 0.75)
    page.wait_for_timeout(300)
    page.click('[data-k=okay]')
    until(page, "T.at(-1).includes('tell | w1.d1.w4')", 3000)
    ok('"אוקיי" brings the meaning at once', True)
    ok('all without a microphone', not js(page, 'mic.open'))
    leave(page)
    page.wait_for_selector('[data-act=go]')
    ok(
        'the X goes back home at once',
        page.evaluate('location.hash') in ('#/', '')
        and page.is_hidden('#sheet')
        and 'נשמר' in page.inner_text('#toast'),
    )
    items = kv(page)['progress']['items']
    print('  items', {k: (v['n'], v['h']) for k, v in items.items()})
    txt = page.inner_text('#app')
    ok('home shows what is left', '4 מילים עם סיומות' in txt and '10 משפטים קצרים' in txt)
    print('  ', [l for l in txt.split(chr(10)) if 'דקות' in l])
    # reading
    page.goto(URL + '#/read')
    page.wait_for_timeout(300)
    picture(page, 'w_read')
    page.goto(URL + '#/read/w1.p1')
    page.wait_for_selector('[data-w]')
    picture(page, 'w_p1')
    quiet(page)
    js(
        page,
        """(async () => {
          for (const e of document.querySelectorAll('[data-w]')) {
            const k = wordClip(e.dataset.w, { kind: 'l' }).key;
            studio.have.delete(k);
            await clips.del(k);
          }
        })()""",
    )  # as on the first days
    n0 = len(g.log)
    page.locator('[data-w]').nth(3).click()
    page.wait_for_timeout(300)
    picture(page, 'w_word')
    page.click('#sheet [data-act=w]')
    page.wait_for_timeout(6000)
    new = [b for _, b in g.log[n0:] if 'tts' in b['model']]
    ok(
        'one request records the word with its neighbours',
        len(new) == 1 and new[0]['input'][0]['content'][0]['text'].count('<long pause>') == 9,
    )
    print('  ', new and new[0]['input'][0]['content'][0]['text'].replace('\n', ' ')[:120])
    page.click('#sheet [data-act=he]')
    page.wait_for_timeout(100)
    page.mouse.click(196, 40)
    page.wait_for_timeout(200)
    page.click('[data-act=all]')
    page.click('[data-act=answer]')
    page.click('[data-act=y]')
    page.wait_for_timeout(200)
    picture(page, 'w_all', full_page=True)
    ok('reading mark saved', kv(page)['progress']['reads'] == {'w1.p1': 1})
    page.goto(URL + '#/read/w1.d2')
    page.wait_for_selector('[data-act=open]')
    page.click('[data-act=open][data-id="w1.d2.s2"]')
    page.wait_for_timeout(100)
    picture(page, 'w_d2')
    d2 = [x['id'] for x in WEEK['days'][1]['s']]
    at = page.evaluate("[...document.querySelectorAll('[data-line]')].map(e=>e.dataset.line)")
    t = page.inner_text('#app')
    ok(
        'a day begins with its short sentences',
        at == d2
        and t.index('המשפטים הקצרים') < t.index('משפטים ארוכים יותר')
        and all(len(x['ar'].split()) <= 3 for x in WEEK['days'][1]['s'][:10])
        and all(len(x['ar'].split()) > 3 for x in WEEK['days'][1]['s'][10:]),
    )
    # understood from the text alone, or with the help of the sound: the app notices by itself, and he can correct it
    reads = lambda: {k: v for k, v in kv(page)['progress']['reads'].items() if k.startswith('w1.d2')}
    page.click('[data-act=y][data-id="w1.d2.s2"]')
    page.wait_for_timeout(200)
    a = reads()
    page.click('[data-act=open][data-id="w1.d2.s1"]')
    page.click('[data-act=one][data-id="w1.d2.s1"]')
    page.wait_for_timeout(400)
    page.click('[data-act=y][data-id="w1.d2.s1"]')
    page.wait_for_timeout(200)
    b = reads()
    ok(
        'from the text alone is told apart from after listening',
        a == {'w1.d2.s2': 1}
        and b == {'w1.d2.s2': 1, 'w1.d2.s1': 0.5}
        and 'מהכתוב' in page.inner_text('#app')
        and 'בעזרת השמיעה' in page.inner_text('#app'),
    )
    picture(page, 'w_marks')
    page.click('[data-act=by][data-id="w1.d2.s1"]')
    page.wait_for_timeout(200)
    c = reads()
    page.click('[data-act=by][data-id="w1.d2.s1"]')
    page.wait_for_timeout(200)
    page.goto(URL + '#/read')
    page.wait_for_timeout(300)
    t = page.inner_text('#app')
    ok(
        'he can correct it, and the list counts both',
        c['w1.d2.s1'] == 1 and f'2 מתוך {len(d2)} מובנים בקריאה, 1 מהם בעזרת השמיעה' in t,
    )
    page.goto(URL + '#/path')
    page.wait_for_timeout(300)
    ok(
        'the road counts reading apart from listening',
        'בקריאה: הבנת משפט אחד מהכתוב, ועוד 1 בעזרת השמיעה' in page.inner_text('#app'),
    )
    # the source above every piece
    page.goto(URL + '#/read/w2.d1')
    page.wait_for_selector('.src')
    s = page.locator('.src').all_inner_texts()
    page.goto(URL + '#/read/t2.p1')
    page.wait_for_timeout(300)
    s2 = page.locator('.src').all_inner_texts()
    picture(page, 'w_src')
    page.goto(URL + '#/read/w1.p1')
    page.wait_for_timeout(300)
    s3 = page.locator('.src').all_inner_texts()
    ok(
        'above every piece: where the text comes from and who speaks',
        s
        == [
            ('משפט מהמילון הפלסטיני Maknuune' if x.get('src') == 'lex' else 'משפט שנכתב לאפליקציה')
            + '. הקול: Google, Kira'
            for x in W2['days'][0]['s']
        ]
        and any('Maknuune' in x for x in s)
        and s2 == ['שיחה אמיתית: אישה פלסטינית שעובדת בחינוך, השם שלה לא פורסם. מתוך ריאיון של LangMedia']
        and s3 == ['סיפור שנכתב לאפליקציה. הקול: Google, Kira'],
    )
    print('  ', s[:2], s2, s3)
    # question page
    page.goto(URL + '#/ask')
    page.fill('#q', 'מה ההבדל?')
    page.click('#qf button')
    says(page, 'ואחר כך עומד לבד')
    picture(page, 'w_ask')
    page.wait_for_timeout(9000)
    page.click('[data-act=mic]')
    says(page, 'מקשיב')
    says(page, 'עונה', 15000)
    ok('spoken question answered', len(kv(page)['progress']['asks']) == 2)
    page.wait_for_timeout(500)
    # path, settings
    page.goto(URL + '#/path')
    page.wait_for_timeout(300)
    picture(page, 'w_path', full_page=True)
    page.goto(URL + '#/settings')
    page.wait_for_timeout(900)
    picture(page, 'w_set', full_page=True)
    page.click('[data-sw=clean]')
    page.wait_for_timeout(100)
    ok('switch saved', kv(page)['settings']['clean'] is True)
    page.click('[data-act=log]')
    page.wait_for_timeout(300)
    t = page.evaluate('navigator.clipboard.readText()')
    ok('log copied without the key', 'test-key-123' not in t and len(t) > 200)
    print('  ', t[:260].replace('\n', ' '))
    for h in ('#/', '#/read', '#/read/w1.p4', '#/read/w1.d5', '#/ask', '#/path', '#/settings', '#/setup'):
        page.goto(URL + h)
        page.wait_for_timeout(250)
        if page.evaluate('document.documentElement.scrollWidth>innerWidth'):
            ok(f'{h} sticks out at the side', False)
    tts = [b['model'] for _, b in g.log if b and 'tts' in b.get('model', '')]
    print('requests', {m: tts.count(m) for m in set(tts)}, 'clips', len(kv(page, 'clips')))
    finish(page)
