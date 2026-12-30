"""His own voice: he records seven words once, and then runs a lesson with them, without touching the phone and without Google."""

from harness import *

g = Google(speed=1.6)


words = lambda page: [l.split(' word ')[1] for l in kv(page)['log'] if ' word ' in l]
heard_by_google = lambda: [
    b
    for _, b in g.log
    if b
    and any(c.get('type') == 'audio' for c in (b.get('input') or []) if isinstance(c, dict))
    and 'tts' not in b.get('model', '')
    and 'transcribe' in b.get('model', '')
]
ALL = ('okay', 'again', 'stop', 'go', 'right', 'almost', 'wrong')
HE_ = {
    'okay': 'אוקיי',
    'again': 'שוב',
    'stop': 'עצור',
    'go': 'המשך',
    'right': 'צדקתי',
    'almost': 'בערך',
    'wrong': 'טעיתי',
    'ask': 'שאלה',
}
with sync_playwright() as p:
    ctx, page = open_app(p, g, voice=0)
    seed(page, mode='voice')
    page.wait_for_selector('[data-act=go]')
    t = page.inner_text('#app')
    ok('the first screen offers to record the words', 'להקליט את המילים' in t)
    until(page, "!document.body.innerText.includes('מקליט את יום')", 120000)
    ok('and the lesson can also begin with buttons', 'להתחיל, רק עם כפתורים' in page.inner_text('#app'))

    # ---------- recording ----------
    page.click('a[href="#/voice"]')
    page.wait_for_selector('[data-act=go]')
    page.click('[data-act=go]')
    page.wait_for_selector('.asked')
    page.wait_for_timeout(300)
    picture(page, 'v_record')
    names = {v: k for k, v in HE_.items()}
    now = lambda: page.inner_text('.asked').strip()
    pos = lambda: page.inner_text('.prog span')
    page.evaluate('TAP(.08)')
    page.wait_for_timeout(700)
    tell(page, names[now()])
    page.wait_for_timeout(900)
    ok('a noisy place is noticed', 'רעש ברקע' in page.inner_text('#line') and pos().startswith('1 '))
    page.evaluate('TAP(0)')
    page.wait_for_timeout(900)
    first = names[now()]
    tell(page, first)
    until(page, "document.querySelector('.prog span').innerText.startsWith('2 ')", 4000)
    second = names[now()]
    page.wait_for_timeout(300)
    tell(page, first)
    page.wait_for_timeout(700)
    ok(
        'the word before, once more, is noticed',
        f'זה נשמע כמו "{WRITTEN[first]}"' in page.inner_text('#line') and pos().startswith('2 '),
    )
    picture(page, 'v_other')
    tell(page, 'אני לא יודע מה זה הדבר הזה בכלל')
    page.wait_for_timeout(700)
    ok('and so is a whole sentence', 'יותר ממילה אחת' in page.inner_text('#line') and pos().startswith('2 '))
    n = enroll(page)
    page.wait_for_timeout(600)
    T = kv(page)['ear']
    ok(f'three of each word, {n + 1} in all', {k: len(v) for k, v in T.items()} == {w: 3 for w in ALL} and n <= 22)
    ok(
        'the network runs in machine code',
        js(page, 'loadNet()).then(n=>!!n.core'),
    )
    ok('nothing of it goes to Google', not heard_by_google())
    picture(page, 'v_try', full_page=True)

    # ---------- is he understood? ----------
    right = 0
    for w in ALL * 2:
        page.wait_for_timeout(350)
        tell(page, w)
        until(page, "!!document.querySelector('.row.lit')||document.body.innerText.includes('לא זיהיתי')", 3000, 30)
        lit = page.query_selector('.row.lit b')
        right += bool(lit and lit.inner_text() == WRITTEN[w])
        until(page, "!document.querySelector('.row.lit')", 4000)
    ok(f'each word lights up when he says it, {right} of 14', right == 14)
    lit = []
    for w in ('בית', 'العربية', 'קוראים לי ראמי', 'מה זה', 'شغلي', 'תודה', 'לא יודע'):
        page.wait_for_timeout(300)
        tell(page, w)
        page.wait_for_timeout(900)
        r = page.query_selector('.row.lit b')
        lit += [(w, r.inner_text())] if r else []
        page.wait_for_timeout(1500 if r else 200)
    ok(f'other words do not {lit}', not lit)
    page.click('[data-act=hush]')
    ok('and the microphone is closed', js(page, '!mic.open'))
    old = kv(page)['ear']['again'][0]['at']
    page.click('[data-act=one][data-id=again]')
    enroll(page)
    page.wait_for_timeout(400)
    T = kv(page)['ear']
    ok(
        'one word can be recorded again',
        len(T['again']) == 3 and T['again'][0]['at'] > old and T['okay'][0]['at'] < T['again'][0]['at'],
    )
    page.click('[data-act=extra]')
    enroll(page)
    page.wait_for_timeout(400)
    ok('and "שאלה" added', len(kv(page)['ear']['ask']) == 3 and 'להוסיף את המילה' not in page.inner_text('#app'))
    page.click('[data-act=add]')
    enroll(page)
    page.wait_for_timeout(400)
    ok('more recordings stand next to the old ones', {len(v) for v in kv(page)['ear'].values()} == {5})
    # from here on his "טעיתי" is a sound that is also somewhat like his "אוקיי"
    HE['wrong'] = "[[ot'eiti]]"
    page.click('[data-act=one][data-id=wrong]')
    enroll(page)
    page.wait_for_timeout(400)
    page.click('[data-act=done]')
    page.wait_for_selector('.home')

    # ---------- a lesson with nothing but his voice ----------
    page.wait_for_selector('[data-act=go]:not([disabled])')
    page.click('[data-act=go]')
    follow(page)
    lag, sound = [], []
    js(
        page, "(()=>{window.P=[];player.el.addEventListener('playing',()=>P.push(performance.now()))})()"
    )  # when a voice begins to speak

    def says_(w, js, pause=250):
        page.wait_for_timeout(pause)
        t0 = tell(page, w)
        until(page, js, 4000, 12)
        lag.append(round(page.evaluate('performance.now()') - t0))
        if w in ('okay', 'again', 'almost', 'right', 'wrong') and 'length>' not in js:
            until(page, f'P.some(x=>x>{t0})', 4000, 12)
            sound.append(round(page.evaluate(f'P.find(x=>x>{t0})') - t0))

    LAST = 'T.at(-1)'
    until(page, "T.some(x=>x.includes('intro')&&x.includes('אני משמיע משהו'))", 9000)
    ok('the first time it is explained', True)
    says_('okay', f"!{LAST}.includes('אני משמיע משהו')", 1900)
    ok('"אוקיי" cuts the explanation short', True)
    at(page, 'wait', 'w1.d1.w1')
    page.wait_for_timeout(5000)
    ok('it waits for him', view(page, 'v.phase') == 'wait')
    picture(page, 'v_wait')
    plays = "T.filter(x=>x.includes('play | w1.d1.w1')).length"
    says_('again', plays + '===2')
    at(page, 'wait')
    ok('"שוב" plays it again', view(page, 'v.rate') == 1)
    says_('again', plays + '===3')
    ok('and the second time slowly', view(page, 'v.rate') == 0.75)
    at(page, 'wait')
    says_('okay', f"{LAST}.includes('shown')")
    at(page, 'mark')
    picture(page, 'v_mark')
    says_('almost', f"{LAST}.includes('w1.d1.w2')")
    page.wait_for_timeout(200)
    ok('"בערך" is a mark, and the next one comes', kv(page)['progress']['items']['w1.d1.w1']['h'] == [1])
    at(page, 'wait')
    says_('stop', f"{LAST}.includes('PAUSED')")
    page.wait_for_timeout(300)
    picture(page, 'v_stop')
    n = len(page.evaluate('T'))
    for w in ('okay', 'again', 'right'):
        tell(page, w)
        page.wait_for_timeout(700)
    ok('after "עצור" nothing else counts', len(page.evaluate('T')) == n and view(page, 'v.paused'))
    says_('go', f"!{LAST}.includes('PAUSED')")
    ok('until "המשך"', True)
    at(page, 'wait', 'w1.d1.w2')
    n = len(page.evaluate('T'))
    tell(page, 'העבודה שלך')
    page.wait_for_timeout(900)
    page.evaluate('b=>SAY(b)', spoken('شغلك', 'ar'))
    page.wait_for_timeout(900)
    ok(
        'he can repeat what he hears, and think aloud',
        len(page.evaluate('T')) == n and view(page, 's.ears.ear.others.length') >= 1,
    )
    says_('okay', f"{LAST}.includes('shown')")
    at(page, 'mark')
    says_('right', f"{LAST}.includes('w1.d1.w3')")
    page.wait_for_timeout(200)
    h = lambda i: kv(page)['progress']['items'].get(i, {}).get('h')
    ok('"צדקתי" at first hearing', h('w1.d1.w2') == [2])
    at(page, 'wait', 'w1.d1.w3')
    # an "אוקיי" that comes out nearly like his "טעיתי"
    says_('wrong', f"{LAST}.includes('shown')")
    at(page, 'mark', 'w1.d1.w3')
    page.wait_for_timeout(1500)
    w = words(page)[-1]
    ok(
        f'as long as a piece waits it is "אוקיי" ({w})',
        w.startswith('okay!') and ' by wrong,' in w and h('w1.d1.w2') == [2],
    )
    says_('wrong', f"{LAST}.includes('w1.d1.w4')")
    page.wait_for_timeout(200)
    ok('and after the answer it is a mark', h('w1.d1.w3') == [0])
    at(page, 'wait', 'w1.d1.w4')
    page.wait_for_timeout(300)
    tell(page, 'right')
    page.wait_for_timeout(900)
    ok(
        'which stays, whatever he says while the next one waits',
        h('w1.d1.w3') == [0] and view(page, 'v.item.id') == 'w1.d1.w4',
    )
    # he cuts in while it is still speaking, which works with earphones
    if view(page, 'v.stage') == 'ask':
        says_('okay', f"{LAST}.includes('shown')")  # his "צדקתי" may also have been near enough
    at(page, 'mark')
    says_('again', "T.filter(x=>x.includes('tell | w1.d1.w4')).length>1")
    page.wait_for_timeout(50)
    says_('stop', f"{LAST}.includes('PAUSED')", 0)
    ok('he can cut in with earphones', True)
    says_('go', f"!{LAST}.includes('PAUSED')")
    at(page, 'mark')
    says_('wrong', f"{LAST}.includes('w1.d1.w5')")
    at(page, 'wait')
    says_('okay', f"{LAST}.includes('shown')")
    at(page, 'mark')
    says_('right', f"{LAST}.includes('play | w1.d1.w6')")
    says_('okay', f"{LAST}.includes('shown')", 0)
    ok('or answer before the piece is over', page.evaluate("T.some(x=>x.includes('play | w1.d1.w6'))"))
    at(page, 'mark')
    says_('right', f"{LAST}.includes('w1.d1.w7')")
    # a question, with his hands in the water
    at(page, 'wait')
    asked = len(heard_by_google())
    g.asked = 'מה זה אומר הסיומת הזאת'
    says_('ask', f"{LAST}.includes('listen')")
    page.wait_for_timeout(500)
    tell(page, 'מה זה אומר הסיומת הזאת')
    until(page, f"{LAST}.includes('reply')", 15000)
    page.wait_for_timeout(200)
    picture(page, 'v_reply')
    ok(
        '"שאלה" and then any question',
        'אחרי בא לפני שם עצם' in page.inner_text('#face') and asked == 0 and len(heard_by_google()) >= 1,
    )
    at(page, 'wait', 'w1.d1.w7', 30000)
    ok(f'from the end of a word until it is understood {sorted(lag)}', sorted(lag)[len(lag) // 2] < 700)
    ok(f'and until the next voice is heard {sorted(sound)}', sorted(sound)[len(sound) // 2] < 1000)
    log = words(page)
    ok('it notices that he wears earphones', log[-1].endswith('earphone'))
    print('  ', *log, sep='\n   ') if '-v' in sys.argv else None
    leave(page)
    ok('the microphone is closed at the end', js(page, '!mic.open'))
    finish(page)
