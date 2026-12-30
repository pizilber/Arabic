"""How the screens look in the dark and on a small phone. Leaves pictures of all of them in /tmp."""

from harness import *

mic_file()
g = Google(speed=1.6)


pages = (
    '#/words',
    '#/words/all',
    '#/words/cards',
    '#/words/minute',
    '#/words/pairs',
    '#/words/catch',
    '#/roots',
    '#/roots/shu',
    '#/',
    '#/read',
    '#/read/w1.p4',
    '#/read/w1.d3',
    '#/ask',
    '#/path',
    '#/settings',
    '#/setup',
    '#/voice',
)
# the buttons are all on the screen, nothing covers anything, and nothing sticks out at the side
FITS = """(() => {
  const r = (s) => document.querySelector(s).getBoundingClientRect(),
    k = r('#keys'),
    s = r('.sign'),
    t = r('#status'),
    b = [...document.querySelectorAll('#keys button')].map((e) => [
      e.scrollWidth - e.clientWidth,
      e.getBoundingClientRect().height,
    ]);
  return (
    k.bottom <= innerHeight &&
    s.bottom <= t.top + 1 &&
    t.bottom <= k.top + 1 &&
    document.documentElement.scrollWidth <= innerWidth &&
    b.every(([w, h]) => w <= 0 && h >= 48)
  );
})()"""
with sync_playwright() as p:
    for tag, size, dark in (('dark', (393, 800), True), ('small', (320, 568), False)):
        ctx, page = open_app(p, g, dark=dark, size=size)
        seed(page, mode='voice')
        page.wait_for_selector('[data-act=go]')
        page.goto(URL + '#/voice')
        page.wait_for_selector('[data-act=go]')
        picture(page, f'l_{tag}v0', full_page=True)
        page.goto(URL + '#/')
        page.wait_for_selector('[data-act=go]')
        picture(page, f'l_{tag}h0', full_page=True)
        knows_him(page)
        until(
            page,
            "!document.body.innerText.includes('מקליט את יום')&&!!document.querySelector('[data-act=go]:not([disabled])')",
            90000,
        )
        wide = []
        for i, h in enumerate(pages):
            page.goto(URL + h)
            page.wait_for_timeout(350)
            picture(page, f'l_{tag}{i}')
            if page.evaluate('document.documentElement.scrollWidth>innerWidth'):
                wide.append(h)
        ok(f'{tag}: no page sticks out at the side {wide}', not wide)
        # the longest sentences on the tile, and an answer to a question
        record(page, 'w1.d5.s2', 'w1.d3.s7')
        lesson(page, [['new', ['w1.d5.s2', 'w1.d3.s7']]], '#/')
        at(page, 'wait')
        page.wait_for_timeout(300)
        picture(page, f'l_{tag}s0')
        fit = [page.evaluate(FITS)]
        heard(page, 'okay')
        at(page, 'mark')
        page.wait_for_timeout(300)
        picture(page, f'l_{tag}s')
        fit.append(page.evaluate(FITS))
        ok(
            f'{tag}: the flag stands at the edge, beside the status',
            page.evaluate("document.querySelector('.flag').getBoundingClientRect().left<40"),
        )
        page.click('[data-k=ask]')
        at(page, 'listen')
        page.wait_for_timeout(200)
        picture(page, f'l_{tag}q')
        fit.append(page.evaluate(FITS))
        until(page, "T.some(x=>x.includes('reply'))", 40000)
        page.wait_for_timeout(300)
        picture(page, f'l_{tag}a')
        fit.append(page.evaluate(FITS))
        at(page, 'mark', None, 40000)
        heard(page, 'stop')
        page.wait_for_timeout(900)
        picture(page, f'l_{tag}p')
        fit.append(page.evaluate(FITS))
        ok(f'{tag}: a long sentence, a question, its answer and a pause all fit {fit}', all(fit))
        page.click('[data-k=go]')
        leave(page)
        # the same without his voice, which has more buttons and a longer text
        js(page, "saveSettings({mode:'quiet'})")
        lesson(page, [['new', ['w1.d5.s2', 'w1.d3.s7']]], '#/')
        at(page, 'play')
        page.wait_for_timeout(200)
        picture(page, f'l_{tag}o')
        ok(f'{tag}: and when he only listens', page.evaluate(FITS))
        leave(page)
        js(page, "saveSettings({mode:'voice'})")
        if tag == 'dark':
            page.goto(URL + '#/')
            page.reload()
            page.wait_for_timeout(1500)
            ctx.set_offline(True)
            page.reload()
            page.wait_for_timeout(1500)
            ok(
                'opens without a connection',
                'ערבית' in page.inner_text('body') and page.evaluate("!!document.querySelector('.sign')"),
            )
            picture(page, 'l_offline')
            page.click('[data-act=go]')
            follow(page)
            at(page, 'wait')
            ok('and listens to him without one', view(page, 'v.voice'))
            heard(page, 'okay')
            until(page, "T.some(x=>x.includes('shown'))", 20000)
            ok('the lesson goes on', True)
            leave(page)
            ctx.set_offline(False)
        close(page)
finish()
