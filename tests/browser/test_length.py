"""From short sentences to long ones: a phone that comes from version 15, the first days on it, and a length that he chooses himself."""

from harness import *

mic_file()
g = Google(speed=2)


words = lambda s: len(re.findall('[\u0621-\u064a\u064b-\u0652\u0670]+', s))
LEN = {x['id']: words(x['ar']) for d in WEEK['days'] for x in d['s']}
SHORT = [[x['id'] for x in d['s'] if LEN[x['id']] <= 3] for d in WEEK['days']]
IDLE = '!studio.queue.ar.length&&!studio.queue.he.length&&!studio.busy.ar&&!studio.busy.he'
# Three days with the eight sentences that a day had then, long ones from the first day on, and all of them due again. The first passage of the story was heard too
OLD = """async () => {
  const t = today(),
    p = progress;
  days.slice(0, 3).forEach((d, i) => {
    const at = Date.now() - (4 - i) * 864e5;
    p.days[d.id] = { start: t - 4 + i };
    for (const x of d.drill) p.items[x.id] = { b: 4, due: t + 9, n: 2, ok: 2, h: [2, 2], last: at };
    for (const x of d.s)
      if (+x.id.split('.s')[1] <= 8) p.items[x.id] = { b: 0, due: t, n: 1, ok: 0, h: [0], last: at };
  });
  p.parts[days[0].part.id] = { at: Date.now() - 4 * 864e5, score: 2 };
  delete p.span;
  delete p.since;
  await saveProgress();
}"""
YESTERDAY = """(async () => {
  const p = progress;
  for (const x of Object.values(p.items)) {
    x.due--;
    x.last -= 864e5;
    if (x.from) x.from--;
  }
  for (const x of Object.values(p.days)) x.start--;
  for (const x of Object.values(p.parts)) x.at -= 864e5;
  if (p.since) p.since -= 864e5;
  await saveProgress();
})()"""


def listen(page, answer='right'):
    """Listens to the whole lesson and presses the same button after every piece. Returns the pieces that came by ear, and what was announced"""
    page.wait_for_selector('[data-act=go]:not([disabled])')
    page.click('[data-act=go]')
    follow(page)
    done = -1
    while True:
        v = view(page, "v ? [v.phase, v.item?.id ?? '', v.at] : null")
        if not v or v[0] == 'done':
            break
        if v[1] and v[2] != done and v[0] in ('play', 'wait'):
            page.wait_for_timeout(380)
            page.click(f'[data-k={answer}]')
            done = v[2]
        page.wait_for_timeout(40)
    T = [t.split(' ', 1)[1].split(' | ') for t in page.evaluate('T')]
    seen = []
    for t in T:
        if t[0] == 'play' and t[-1] != 'say' and t[1] not in seen:
            seen.append(t[1])
    return seen, [t[1] for t in T if t[0] == 'intro']


with sync_playwright() as p:
    ctx, page = open_app(p, g)
    seed(page, mode='quiet')
    page.wait_for_selector('.sign')
    js(page, f'({OLD})()')
    page.reload()
    says(page, 'יום 1 מתוך 5, שבוע 1')
    t = page.inner_text('.gap p')
    ok('the course begins again with the short sentences of its first day', t.startswith('10 משפטים קצרים. בערך'))
    picture(page, 'n_home')
    ok(
        'what he has heard is kept, and the long ones wait',
        js(page, '[progress.span,Object.keys(progress.items).length,stats().weak.length]') == [3, 45, 0],
    )
    ok(
        'but it does not say how long they may be now',
        js(page, 'SPANS.map(n=>rung(n).met).join()') == '0,0,0,0,0,0',
    )
    until(page, IDLE, 240000)
    seen, intro = listen(page)
    ok('ten sentences, from two words to three', seen == SHORT[0] and [LEN[i] for i in seen] == [2] * 5 + [3] * 5)
    page.wait_for_timeout(200)
    ok(
        'one lesson says too little to go on',
        'מהפעם הבאה' not in page.inner_text('#app') and js(page, 'progress.span') == 3,
    )
    page.click('[data-leave]')
    # he had begun the second day too, so he may go on at once
    says(page, 'יום 2 מתוך 5, שבוע 1')
    until(page, IDLE, 240000)
    seen, intro = listen(page)
    page.wait_for_timeout(200)
    picture(page, 'n_longer')
    ok(
        'when they are clear, the next ones may be longer',
        seen == SHORT[1]
        and 'מהפעם הבאה יבואו גם משפטים של 4 מילים.' in page.inner_text('#app')
        and js(page, 'progress.span') == 4
        and any('רוב המשפטים כבר ברורים' in t for t in intro),
    )
    page.click('[data-leave]')
    says(page, 'יום 3 מתוך 5, שבוע 1')
    t = page.inner_text('.gap p')
    ok('but not on the same day, also not those from before', re.match(r'10 משפטים קצרים, \d+ שאלות מעברית לערבית\. בערך', t))
    # the next day
    js(page, YESTERDAY)
    page.reload()
    says(page, 'ארוכים יותר')
    t = page.inner_text('.gap p')
    ok('a few longer ones after the short ones', '10 משפטים קצרים, 4 משפטים ארוכים יותר' in t)
    picture(page, 'n_next')
    until(page, IDLE, 240000)
    grow = js(page, "plan().steps.find(s=>s.type==='grow').items.filter(x=>!x.say).map(x=>x.id)")
    seen, intro = listen(page)
    ok(
        'they come at the end, with four words, from the days before, and those he once heard among them',
        seen[-4:] == grow
        and {'w1.d1.s3', 'w1.d1.s5'} <= set(grow)
        and all(LEN[i] == 4 and i.split('.')[1] in ('d1', 'd2') for i in grow)
        and any('קצת יותר ארוכים' in t for t in intro)
        and seen[-14:-4] == SHORT[2],
    )
    print('  ', intro)
    ok('nothing that he hears is longer than that', max(LEN.get(i, 0) for i in seen) == 4)
    page.click('[data-leave]')
    page.wait_for_selector('.sign')
    # the road says where he is, and lets him choose
    page.goto(URL + '#/path')
    page.wait_for_selector('[data-span]')
    t = page.inner_text('#app')
    ok(
        'the road tells how far he is',
        page.get_attribute('[data-span="4"]', 'aria-pressed') == 'true'
        and re.search(r'עד 4 מילים\. מתוך \d+ משפטים באורך הזה ששמעת, \d+ ברורים לך', t)
        and 'יתווספו משפטים של 5 מילים' in t,
    )
    picture(page, 'n_path', full_page=True)
    js(page, YESTERDAY)
    page.click('[data-span="3"]')
    page.wait_for_timeout(300)
    t = page.inner_text('#app')
    ok(
        'he can go back to shorter ones',
        'עד 3 מילים.' in t and 'ששמעת' not in t.split('כמה מילים במשפט')[1].split('שבוע 1')[0],
    )
    page.goto(URL + '#/')
    page.wait_for_selector('[data-act=go]')
    ok(
        'and then no longer ones come',
        'ארוכים' not in page.inner_text('.gap p')
        and js(page, 'plan().steps.every(s=>s.items.every(x=>!x.len||x.len<=3))'),
    )
    page.goto(URL + '#/path')
    page.wait_for_selector('[data-span]')
    page.click('[data-span="99"]')
    page.wait_for_timeout(300)
    t = page.inner_text('#app')
    ok('or to all of them, with the story', 'משפטים בכל אורך, וגם קטעים מהסיפור' in t and 'אפשר גם לבחור' not in t)
    picture(page, 'n_all')
    page.goto(URL + '#/')
    page.wait_for_selector('[data-act=go]')
    t = page.inner_text('.gap p')
    ok('the passage that comes next is the first he has not heard', 'קטע 2 מהסיפור' in t)
    print('  ', t)
    page.reload()
    page.wait_for_selector('[data-act=go]')
    ok('his choice is kept', js(page, 'progress.span') == 99)
    # the games hold to it as well
    js(page, 'setSpan(3)')
    until(page, IDLE, 240000)
    page.goto(URL + '#/words/build')
    page.wait_for_selector('[data-on]')
    n = []
    for _ in range(4):
        page.click('[data-on]')
        while not page.query_selector('[data-act=see]') and not page.query_selector('[data-act=next]'):
            page.click('[data-on]')
            page.wait_for_timeout(40)
        if page.query_selector('[data-act=see]'):
            page.click('[data-act=see]')
        n.append(len(page.query_selector_all('.built button')))
        page.click('[data-act=next]')
        page.wait_for_timeout(80)
    ok(f'a sentence to build has three words too {n}', n == [3] * 4)
    finish(page)
