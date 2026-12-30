"""Words of the bank inside a lesson, and words that were missed inside a sentence."""

from harness import *

mic_file(talk=False)
g = Google(speed=1.6)


with sync_playwright() as p:
    ctx, page = open_app(p, g)
    seed(page, mode='voice', newSay=0)
    page.wait_for_selector('[data-act=go]')
    knows_him(page)
    page.goto(URL + '#/words')
    page.wait_for_selector('.games')
    # two words he knew long ago, now due
    js(
        page,
        "(async()=>{for(const i of ['بيت','يوم']){know(i,0)}await saveProgress();prepare()})()",
    )
    until(
        page,
        "!studio.waiting('ar')&&!studio.waiting('he')&&!studio.speakers.coming.size",
        150000,
    )
    page.goto(URL + '#/')
    page.wait_for_selector('[data-act=go]:not([disabled])')
    line = page.inner_text('.gap p')
    ok('the lesson has words now', 'מילים' in line or 'מילה' in line)
    print('    ', line)
    steps = js(page, 'plan().steps.map(s=>s.type+":"+s.items.length)')
    ok('just before the sentences that need them', [s.split(':')[0] for s in steps] == ['words', 'drill', 'new'])
    quiet(page)

    # ---------- only words ----------
    js(
        page,
        """(async () => {
          const x = usesOf('يوم').find((x) => x.kind === 's');
          progress.span = 99;
          record(x.id, 2);
          progress.items[x.id].due += 9;
          await saveProgress();
          prepare();
        })()""",
    )
    until(
        page,
        "!studio.waiting('ar')&&!studio.waiting('he')&&!studio.speakers.coming.size",
        150000,
    )  # one sentence with one of the words he has heard before
    page.goto(URL + '#/words')
    page.click('[data-act=ear]')
    follow(page)
    plan = js(page, 'session.plan.steps[0].items.map(w=>[w.id,w.he,!!progress.words[w.id]])')
    print('    ', plan)
    old = [x[0] for x in plan if x[2]]
    new = [x[0] for x in plan if not x[2]]
    ok('two to repeat and some new ones', old == ['بيت', 'يوم'] and len(new) >= 1)
    one, ex = 'يوم', js(page, "arKey(example(bank.get('يوم')))")

    # what he forgot, and the new ones, come once more at the end. There he asks for one of them again, and then in detail
    def each(i, t):
        if i == one and t == 'retry':
            heard(page, 'okay')
            at(page, 'mark', i)
            picture(page, 'ws_tile')
            for _ in range(2):
                n = len(page.evaluate('T'))
                heard(page, 'again')
                until(page, f'T.length>{n}', 2000, 20)
                at(page, 'mark', i, 30000)

    page.evaluate('writeSounds()')
    seen = study(page, lambda i, t: 'right' if t == 'retry' or i == 'بيت' else 'wrong', each=each)
    says(page, 'סיימת סיבוב')
    w = js(page, 'progress.words')
    day = js(page, 'today()')
    K = page.evaluate('K')
    ok('a right answer puts it off for long', w['بيت']['due'] > day + 20)
    ok(
        'a wrong one is lost, and asked again at the end',
        [i for i, *_ in seen].count('يوم') == 2 and w['يوم']['l'] == 1 and day < w['يوم']['due'] <= day + 3,
    )
    ok('"שוב" twice after the answer: also in a sentence', K.count(ex) == 1)
    print('    ', ex, K[-9:])
    t = page.inner_text('#app')
    ok(
        'the summary counts words apart, and new ones are not forgotten ones',
        'זכרת 1 מתוך 2 מילים' in t and (f'{len(new)} מילים חדשות' in t or len(new) == 1) and 'בשמיעה ראשונה' not in t,
    )
    picture(page, 'ws_end')
    page.click('[data-leave]')
    page.wait_for_timeout(500)
    ok('back to the words', page.url.endswith('#/words'))
    ok('sentences are untouched', js(page, 'Object.values(progress.items).map(x=>x.h)') == [[2]])

    # ---------- a word missed inside a sentence ----------
    s = js(
        page,
        """(() => {
          const x = byId.get('w1.d1.s14');
          return { ar: x.ar, ids: wordsIn(x), tok: x.ar.match(WORD).filter((t) => idOf(t) && !bank.get(idOf(t)).l) };
        })()""",
    )
    miss = s['tok'][-1]
    mid = js(page, f'idOf({json.dumps(miss)})')
    record(page, 'w1.d1.s14')
    lesson(page, [['review', ['w1.d1.s14']]])
    study(page, lambda i, t: 'almost')
    says(page, 'סיימת להיום')
    page.wait_for_timeout(200)
    t = page.inner_text('#app')
    picture(page, 'ws_miss')
    ok(
        'every word of the sentence can be tapped at the end',
        'פספסת מילה מסוימת' in t
        and page.locator('[data-line="w1.d1.s14"] [data-w]').count() == len(re.findall(r'[\u0621-\u0670]+', s['ar'])),
    )
    page.locator(f'[data-line="w1.d1.s14"] [data-w="{miss}"]').first.click()
    page.click('#sheet [data-act=learn]')
    page.wait_for_timeout(300)
    q = js(page, '[freshWords(1)[0]?.id,dueWords()[0]?.id]')
    ok('and is then the next card', mid in q)
    finish(page)
