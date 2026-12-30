"""Where he really learns: next to a running tap, and with the loudspeaker of the phone instead of earphones."""

from harness import *

g = Google(speed=1.5)


ALL = ('okay', 'again', 'stop', 'go', 'right', 'almost', 'wrong')
HE_ = {
    'okay': 'אוקיי',
    'again': 'שוב',
    'stop': 'עצור',
    'go': 'המשך',
    'right': 'צדקתי',
    'almost': 'בערך',
    'wrong': 'טעיתי',
}
words = lambda page: [l.split(' word ')[1] for l in kv(page)['log'] if ' word ' in l]


def lights(page, times):
    """How many of his words light up on the page where he tries them, and how many light up as another one"""
    right = other = 0
    for w in ALL * times:
        page.wait_for_timeout(500)
        tell(page, w)
        for _ in range(40):
            page.wait_for_timeout(30)
            r = page.query_selector('.row.lit b')
            if r:
                got = r.inner_text()
                right += got == WRITTEN[w]
                other += got != WRITTEN[w]
                break
        until(page, "!document.querySelector('.row.lit')", 5000)
    return right, other


def through(page, items, shy=1500):
    """A lesson by voice alone. When nothing happens he says it again, as anyone would. Returns how often he had to"""
    more = 0
    for i, mark in items:
        for phase, w, gone in (
            ('wait', 'okay', "v.stage==='tell'"),
            ('mark', mark, f'!v||v.item?.id!=={json.dumps(i)}||v.score!==null'),
        ):
            at(page, phase, i, 30000)
            page.wait_for_timeout(350)
            for k in range(6):
                tell(page, w)
                try:
                    until(page, IN_LESSON % gone, shy, 25)
                    break
                except TimeoutError:
                    more += 1
            else:
                raise TimeoutError(f'{w} is not understood\n' + '\n'.join(words(page)[-12:]))
    return more


W = lambda n: f'w1.d1.w{n}'
LESSON = [(W(1), 'right'), (W(2), 'almost'), (W(3), 'wrong'), (W(4), 'right')]
MARKS = {W(1): [2], W(2): [1, 2], W(3): [0, 2], W(4): [2]}
with sync_playwright() as p:
    ctx, page = open_app(p, g, voice=0)
    seed(page, mode='voice')
    page.wait_for_selector('[data-act=go]')
    until(page, "!document.body.innerText.includes('מקליט את יום')", 120000)
    js(page, 'saveSettings({knowsWords:true})')
    enroll(page, begin=True)
    page.wait_for_selector('[data-act=hush]')
    page.evaluate('TAP(.08)')
    page.wait_for_timeout(4000)
    a = lights(page, 3)
    ok(
        f'the tap runs, his recordings are from a quiet room: {a[0]} of 21, {a[1]} taken for another',
        a[0] >= 18 and a[1] <= 1,
    )
    page.click('[data-act=hush]')
    page.click('[data-act=add]')
    n = enroll(page)
    page.wait_for_selector('[data-act=hush]')
    ok(f'more recordings next to the tap, {n} for 14', n <= 22 and {len(v) for v in kv(page)['ear'].values()} == {5})
    page.wait_for_timeout(3000)
    b = lights(page, 3)
    ok(f'and then {b[0]} of 21, {b[1]} taken for another', b[0] >= max(19, a[0] - 1) and b[1] <= 1)
    picture(page, 'k_lit')
    page.click('[data-act=hush]')
    lesson(page, [['drill', [W(1), W(2), W(3), W(4)]]])
    n = through(page, LESSON + [(W(2), 'right'), (W(3), 'right')])
    page.wait_for_selector('[data-leave]', timeout=30000)
    ok(
        f'a lesson next to the tap, {n} of 12 words said again',
        n <= 3 and {k: v['h'] for k, v in kv(page)['progress']['items'].items()} == MARKS,
    )
    page.click('[data-leave]')

    # the phone stands on the table and speaks aloud, so it also hears itself
    page.evaluate('TAP(0);ECHO(.3)')
    lesson(page, [['drill', [W(1), W(2), W(3), W(4)]]])
    n0 = len(words(page))
    n = through(page, LESSON + [(W(2), 'right'), (W(3), 'right')])
    page.wait_for_selector('[data-leave]', timeout=30000)
    l = words(page)[n0:]
    ok(
        f'a lesson with the loudspeaker, {n} of 12 words said again',
        n <= 1 and {k: v['h'] for k, v in kv(page)['progress']['items'].items()} == MARKS,
    )
    ok('it notices that it hears itself', all(x.endswith('aloud') for x in l))
    print('  ', *l, sep='\n   ') if '-v' in sys.argv else None
    page.click('[data-leave]')
    # and says all of his words itself, in the explanation at the beginning
    js(page, 'saveSettings({knowsWords:false})')
    lesson(page, [['drill', [W(1)]]])
    at(page, 'intro')
    n0 = len(words(page))
    at(page, 'wait', W(1), 60000)
    l = words(page)[n0:]
    ok(f'its own words are not his {l}', not l and any('אני משמיע משהו' in x for x in page.evaluate('T')))
    leave(page)
    # both together
    page.evaluate('TAP(.05)')
    lesson(page, [['drill', [W(1), W(2), W(3), W(4)]]])
    n = through(page, LESSON + [(W(2), 'right'), (W(3), 'right')])
    page.wait_for_selector('[data-leave]', timeout=30000)
    ok(
        f'the loudspeaker next to the tap, {n} of 12 words said again',
        n <= 4 and {k: v['h'] for k, v in kv(page)['progress']['items'].items()} == MARKS,
    )
    finish(page)
