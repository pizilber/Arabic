"""Marks he takes back by voice, also where one part of the lesson ends and the next begins, and the way back with the button."""
from harness import *
serve(); mic_file('/tmp/mic.wav', talk=False); g = Google(); g.speed = 1.8; fails = []
def ok(name, v):
    print(('PASS ' if v else 'FAIL ') + name, flush=True)
    if not v: fails.append(name)
def play(page, steps, script):
    """script: what he says, in order. "אוקיי" after a piece, a mark after its answer, and with < in front a mark while the next piece is waiting"""
    lesson(page, steps); said = []
    for w in script:
        phase = 'wait' if w == 'okay' or w[0] == '<' else 'mark'; at(page, phase, None, 30000); page.wait_for_timeout(120); n = len(page.evaluate('T')); said.append((w, heard(page, w.strip('<'))))
        if said[-1][1]: until(page, f"T.length>{n}", 3000, 25)
    until(page, "!!document.querySelector('[data-leave]')", 60000); T = page.evaluate('T'); p = kv(page)['progress']; marks = {k: v['h'] for k, v in p['items'].items() if v['h']}
    order = [];
    for x in (t.split(' ', 1)[1].split(' | ') for t in T):
        if x[0] in ('play', 'tell') and len(x) > 2 and (x[0], x[1], x[2]) != (order[-1] if order else None): order.append((x[0], x[1], x[2]))
    page.click('[data-leave]'); return marks, order, [s for s in said if not s[1]], T, p['parts']
W = lambda n: f'w1.d1.w{n}'
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='voice'); page.wait_for_selector('[data-act=go]'); knows_him(page)
    until(page, "!document.body.innerText.includes('מקליט את יום')&&!!document.querySelector('[data-act=go]:not([disabled])')", 90000)
    record(page, 'w1.d1.s1', 'w1.d1.s3', 'w1.d1.s4', 'w1.p1'); quiet(page); g.log.clear()

    m, o, no, T, _ = play(page, [['drill', [W(1), W(2)]]], ['okay', 'right', 'okay', 'almost', 'okay', 'right'])
    ok('three marks, and what was not clear comes once more', m == {W(1): [2], W(2): [1, 2]} and not no and o[-2:] == [('play', W(2), 'retry'), ('tell', W(2), 'retry')])

    # the last word of the drill, taken back while the first sentence is being asked
    m, o, no, T, _ = play(page, [['drill', [W(1)]], ['new', ['w1.d1.s1']]], ['okay', 'right', '<wrong', 'okay', 'right', 'okay', 'right'])
    ok('"טעיתי" reaches back into the part before', m == {W(1): [0, 2], 'w1.d1.s1': [2]} and not no); ok('the sentence starts over, and the word returns at the end', o == [('play', W(1), 'drill'), ('tell', W(1), 'drill'), ('play', 'w1.d1.s1', 'new'), ('tell', 'w1.d1.s1', 'new'), ('play', W(1), 'retry'), ('tell', W(1), 'retry')] and sum('play | w1.d1.s1' in x for x in T) == 2)

    # taken back only when the last round has begun: it joins that round
    m, o, no, T, _ = play(page, [['drill', [W(1), W(2)]]], ['okay', 'wrong', 'okay', 'right', '<wrong', 'okay', 'right', 'okay', 'right'])
    ok('taken back during the last round, it still returns', m == {W(1): [0, 2], W(2): [0, 2]} and not no and o[-2:] == [('play', W(2), 'retry'), ('tell', W(2), 'retry')])

    # "I was right", after the app has moved on: no second round for the corrected one
    m, o, no, T, _ = play(page, [['drill', [W(1), W(2)]]], ['okay', 'wrong', '<right', 'okay', 'right'])
    ok('"צדקתי" about the one before', m == {W(1): [2], W(2): [2]} and not no and not any(x[2] == 'retry' for x in o)); ok('and the current one is heard again without a penalty', sum(f'play | {W(2)}' in x for x in T) == 2)
    m, o, no, T, _ = play(page, [['drill', [W(1), W(2), W(3)]]], ['okay', 'wrong', 'okay', 'wrong', 'okay', 'wrong', '<right', 'okay', 'right', 'okay', 'right'])
    ok('a corrected one is dropped from the last round', m == {W(1): [0, 2], W(2): [0, 2], W(3): [2]} and not no and not any(x[1:] == (W(3), 'retry') for x in o))

    # the same mark once more, because the app was a moment slower than he
    n = play(page, [['drill', [W(1)]]], ['<right', 'okay', 'right']); ok('nothing to take back on the first one', n[2] == [('<right', False)] and n[0] == {W(1): [2]})
    lesson(page, [['drill', [W(1), W(2)]]]); at(page, 'wait', W(1)); heard(page, 'okay'); at(page, 'mark'); heard(page, 'okay'); page.wait_for_timeout(200); ok('"אוקיי" said twice does nothing more', page.evaluate(SESSION % 'v.phase') == 'mark'); heard(page, 'right'); at(page, 'play', W(2)); n = len(page.evaluate('T')); heard(page, 'right'); page.wait_for_timeout(150); ok('nor does "צדקתי"', len(page.evaluate('T')) == n)
    # slowly, and in detail
    at(page, 'wait', W(2)); [(heard(page, 'again'), page.wait_for_timeout(80), at(page, 'wait')) for _ in range(3)]; ok('"שוב": as before, slowly, as before', [x.split(' | ')[3] for x in page.evaluate('T') if f'play | {W(2)}' in x] == ['1', '1', '0.75', '1']); heard(page, 'okay'); at(page, 'mark'); heard(page, 'right'); page.wait_for_timeout(500); ok('right after asking again is not quite right at once', kv(page)['progress']['items'][W(2)]['h'] == [1.5]); leave(page) if page.query_selector('[data-k=quit]') else page.click('[data-leave]')

    # a finger that touches the screen twice: one mark, and the next piece is still asked
    lesson(page, [['drill', [W(1), W(2)]]]); at(page, 'wait', W(1)); b = page.locator('[data-k=okay]').bounding_box(); two = lambda b: (page.mouse.click(b['x'] + b['width'] / 2, b['y'] + b['height'] / 2), page.wait_for_timeout(90), page.mouse.click(b['x'] + b['width'] / 2, b['y'] + b['height'] / 2)); two(b); at(page, 'mark', W(1)); b = page.locator('[data-k=right]').bounding_box(); two(b); page.mouse.click(b['x'] + b['width'] / 2, b['y'] + b['height'] / 2)
    at(page, 'wait', W(2)); page.wait_for_timeout(300); ok('touching twice is touching once', sum(f'play | {W(2)}' in x for x in page.evaluate('T')) == 1 and page.evaluate(SESSION % 'v.phase') == 'wait' and kv(page)['progress']['items'][W(1)]['h'] == [2] and W(2) not in kv(page)['progress']['items']); leave(page)

    # the story
    m, o, no, T, parts = play(page, [['new', ['w1.d1.s1']], ['story', ['w1.p1']]], ['okay', 'right', '<wrong', 'okay', 'almost']); ok('a mark at the question about the story is about the sentence before', m == {'w1.d1.s1': [0]} and parts['w1.p1']['score'] == 1 and not no)

    # with the button: one back, and its mark is gone
    lesson(page, [['new', ['w1.d1.s3', 'w1.d1.s4']]]); at(page, 'wait'); page.click('[data-k=okay]'); at(page, 'mark'); page.click('[data-k=right]'); at(page, 'wait', 'w1.d1.s4'); h = lambda i: kv(page)['progress']['items'].get(i, {}).get('h'); a = h('w1.d1.s3'); page.click('[data-k=back]'); at(page, 'wait', 'w1.d1.s3'); ok('the button for the one before', a == [2] and h('w1.d1.s3') is None)
    page.click('[data-k=slow]'); page.wait_for_timeout(100); ok('and the one for slowly', page.evaluate(SESSION % 'v.rate') == 0.75); at(page, 'wait'); page.click('[data-k=okay]'); at(page, 'mark'); page.click('[data-k=wrong]'); at(page, 'wait', 'w1.d1.s4'); page.click('[data-k=okay]'); at(page, 'mark'); page.click('[data-k=right]'); at(page, 'wait', 'w1.d1.s3'); page.click('[data-k=okay]'); at(page, 'mark'); page.click('[data-k=almost]'); says(page, 'סיימת להיום'); page.wait_for_timeout(200); page.screenshot(path='/tmp/c_end.png')
    ok('what was missed can be tapped, word by word', 'פספסת מילה מסוימת' in page.inner_text('#app') and len(page.query_selector_all('[data-line="w1.d1.s3"] [data-w]')) >= 2); page.click('[data-line="w1.d1.s3"] [data-w]'); page.wait_for_selector('#sheet [data-act=learn]'); page.click('#sheet [data-act=learn]'); page.wait_for_timeout(300); ok('and goes to the cards', len(kv(page)['progress']['want']) == 1)
    ok('all this without asking anyone', not [1 for x, b in g.log if 'tts' not in x + (b or {}).get('model', '')]); print('errors', [e for e in page.errors if 'Failed to load' not in e]); print('fails', fails); ctx.close()
sys.exit(1 if fails or [e for e in page.errors if 'Failed to load' not in e] else 0)
