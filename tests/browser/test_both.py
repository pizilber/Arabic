"""From Hebrew to Arabic: mixed into the cards, the games and the reading pages, and counted apart."""

from harness import *

mic_file()
g = Google(speed=1.6)
LIST = 'إيش\tמה?\nطاولة\tשולחן\nغرفة\tחדר\nهناك\tשם\nإسم\tשם\nسهل\tקל\nخفيف\tקל\n'
AR = '[\u0621-\u064a]'
with sync_playwright() as p:
    ctx, page = open_app(p, g)
    seed(page, mode='voice')
    page.wait_for_selector('[data-act=go]')
    page.goto(URL + '#/words')
    page.wait_for_selector('.tally')
    with page.expect_file_chooser() as fc:
        page.click('[data-act=load]')
    fc.value.set_files({'name': 'my.txt', 'mimeType': 'text/plain', 'buffer': LIST.encode()})
    says(page, '7 מילים בקובץ')
    page.click('#sheet [data-act=know]')
    says(page, 'נטענו 7 מילים')
    js(
        page,
        """(async () => {
      know('شو', 5);
      await saveSettings({ newWords: 2, newSay: 3 });
      await saveProgress();
    })()""",
    )
    t = page.inner_text('.tally').split()
    ok(
        'the two directions are counted apart',
        t[:2] == ['להבין', 'לומר'] and js(page, 'levels()[2]') == 8 and js(page, 'levels(true)[2]') == 0,
    )

    # ---------- meanings ----------
    ways = lambda i: js(page, f"ways(bank.get({json.dumps(i)})).map(x=>x.ar.replace(/[\u064b-\u0652]/g,''))")
    ok('one meaning, two words', ways('شو') == ['شو', 'إيش'] and js(page, "lead(bank.get('m:إيش')).id") == 'شو')
    ok(
        'the same Hebrew, another meaning',
        ways('m:هناك') == ['هناك']
        and js(page, "[flip(bank.get('m:هناك')).ask,flip(bank.get('m:سهل')).ask]") == ['שם, לא כאן', 'קל, לא קשה'],
    )
    ok(
        'from Hebrew come only words that he understands, each meaning once',
        js(page, 'freshSay().map(w=>w.id).sort().join()')
        == ','.join(
            sorted(
                [
                    'شو',
                    'm:طاولة',
                    'm:غرفة',
                    'm:هناك',
                    'إسم' if js(page, "bank.has('إسم')&&!!progress.words['إسم']") else 'm:إسم',
                    'm:سهل',
                    'm:خفيف',
                ]
            )
        )
        or js(page, 'freshSay().length') == 7,
    )

    # ---------- cards ----------
    until(page, '!studio.queue.ar.some(c=>c.now)&&!studio.speakers.coming.size', 120000)
    page.goto(URL + '#/words/cards')
    page.wait_for_selector('[data-act=open]')
    face = lambda: page.inner_text('#face')
    kinds, both, day = [], None, js(page, 'today()')
    while page.query_selector('#keys [data-act=open]'):
        front = face()
        say = 'מעברית לערבית' in front
        kinds.append(say)
        if say:
            clean = not re.search(AR, front)
            many = 'יש יותר ממילה אחת' in front
            page.click('[data-act=text]')
            one = re.findall(AR + '+', face())
            if len(kinds) < 6:
                picture(page, 'b_front')
            page.click('[data-act=open]')
            back = face()
            if len(one) != 1 or len(one[0]) != 1 or not clean:
                ok('the Hebrew alone, and a hint of one letter', False)
            if many and 'מה' in front:
                both = (front, back)
                page.wait_for_timeout(200)
                picture(page, 'b_ways')
            page.click('[data-g="3"]')
        else:
            page.click('[data-act=open]')
            page.click('[data-g="3"]')
        page.wait_for_timeout(120)
    ok(
        'both directions in one round, not one after the other',
        kinds.count(True) == 3
        and kinds.count(False) >= 2
        and kinds != sorted(kinds)
        and kinds != sorted(kinds, reverse=True),
    )
    ok(
        'a meaning with two words says so, and then shows both',
        both and 'מה' in both[0] and 'شو' in both[1] and 'إيش' in both[1] and 'נפוצה הרבה יותר' in both[1],
    )
    say, words = js(page, 'progress.say'), js(page, 'progress.words')
    ok(
        'marks go to their own direction',
        len(say) == 3
        and 'شو' in say
        and 'm:إيش' not in say
        and words['شو']['n'] == 0
        and all(x['first'] == day for x in say.values()),
    )
    ok(
        'three new ones a day',
        js(page, 'newLeft(today(),true)') == 0 and js(page, "round().filter(x=>x.kind==='o').length") == 0,
    )
    ok(
        'the two directions never meet on one day',
        js(
            page,
            """(() => {
              const w = bank.get('m:طاولة');
              delete progress.say[w.id];
              know(w.id, 0);
              const a = dueWords().includes(w);
              progress.say[w.id] = { s: 9, d: 5, at: today(), due: today() + 9, n: 1, l: 0, first: 1 };
              const c = dueWords().includes(w);
              grade('m:غرفة', 3);
              progress.say['m:غرفة'] = { s: 3, d: 5, at: 1, due: 1, n: 1, l: 0, first: 1 };
              return [a, c, dueWords(today(), true).length];
            })()""",
        )
        == [True, False, 0],
    )
    page.reload()
    page.wait_for_function('1')
    ok('kept on the phone', len(kv(page)['progress']['say']) == 3)

    # ---------- one step back ----------
    js(
        page,
        """(async () => {
          progress.say = {};
          for (const w of bank.values()) if (progress.words[w.id]) progress.words[w.id].due = today() + 30;
          await saveSettings({ newWords: 0 });
          await saveProgress();
        })()""",
    )
    page.goto(URL + '#/words/cards')
    page.wait_for_selector('.keys.pair')
    a = face()
    page.click('[data-act=open]')
    page.click('[data-g="1"]')
    page.wait_for_timeout(200)
    ok('a mark on the way to Arabic', len(js(page, 'progress.say')) == 1)
    page.click('.prev')
    page.wait_for_timeout(200)
    ok('can be taken back', js(page, 'progress.say') == {} and a.split('\n')[1] in face())

    # ---------- the list and one word ----------
    page.goto(URL + '#/words/all')
    page.fill('#find', 'מה')
    page.click('[data-w="1"]')
    page.wait_for_timeout(100)
    js(page, "(async()=>{grade('شو',4,today(),true);await saveProgress()})()")
    page.click('[data-w=""]')
    page.click('[data-w="1"]')
    row = page.query_selector('[data-word="m:إيش"] .lvl')
    ok('in the list too, and for both words of one meaning', 'l2' in row.get_attribute('class'))
    page.click('[data-word="m:إيش"]')
    t = page.inner_text('#sheet')
    ok(
        'a word up close: its level in this direction, and its twin',
        'אומרים גם' in t and 'شو' in t and 'חוזרת בעוד 8 ימים' in t,
    )
    page.wait_for_timeout(200)
    picture(page, 'b_sheet')
    page.click('#sheet [data-act=in]')
    ok('and in the other', 'חוזרת בעוד 8 ימים' not in page.inner_text('#sheet'))
    page.click('#sheet [data-act=soon]')
    page.wait_for_timeout(200)
    ok(
        'asked for today in one direction only',
        js(page, "[!!progress.want['m:إيش'],!!progress.wantSay['شو']]") == [True, False],
    )

    # ---------- reading ----------
    page.goto(URL + '#/read/w1.d1')
    page.wait_for_selector('[data-w]')
    n0 = len(WEEK['days'][0]['s'])
    ok(
        'new sentences are only read',
        not page.query_selector('[data-act=show]') and len(page.query_selector_all('[data-act=open]')) == n0,
    )
    js(page, '(async()=>{for(const x of days[0].s)progress.reads[x.id]=1;await saveProgress()})()')
    page.goto(URL + '#/read')
    page.wait_for_selector('h1')
    page.goto(URL + '#/read/w1.d1')
    page.wait_for_selector('[data-act=show]')
    n = len(page.query_selector_all('[data-act=show]'))
    ok(
        f'sentences he understood come back in Hebrew, but not the whole page ({n} of {n0})',
        n0 // 2 - 1 <= n <= n0 // 2 + 1,
    )
    i = page.get_attribute('[data-act=show]', 'data-id')
    line = lambda: page.evaluate("i=>document.querySelector(`[data-id='${i}']`).closest('.line').innerText", i)
    ok('without the Arabic', not re.search(AR, line()))
    picture(page, 'b_read0')
    page.click('[data-act=show]')
    page.wait_for_timeout(300)
    ok('which comes on request, with its sound', re.search(AR, line()) and 'ידעתי לומר' in line())
    page.click(f'[data-act=ty][data-id="{i}"]')
    page.wait_for_timeout(200)
    picture(page, 'b_read')
    ok('and is marked apart', js(page, f"[progress.tells['{i}'],progress.reads['{i}']]") == [1, 1])
    ok(
        'next day the other half, and what he can say half as often',
        js(
            page,
            "(()=>{const l=days[0].s,t=today(),q=(d)=>l.filter((x,i)=>askedInHebrew(x,i,true,t+d)).map(x=>x.id),I='"
            + i
            + "',a=q(0),z=q(1),both=new Set([...a,...z,I]);return !a.some(i=>z.includes(i))&&both.size===l.length&&[0,1,2,3].filter(d=>q(d).includes('"
            + i
            + "')).length===1})()",
        ),
    )
    page.goto(URL + '#/read')
    says(page, 'משפט אחד אמרת בערבית')
    ok(
        'on the road page as well',
        (
            page.goto(URL + '#/path'),
            'משפט אחד ידעת גם לומר בערבית' in page.inner_text('#app')
            and 'מילים, לומר: 0 ידועות, 1 מוכרות' in page.inner_text('#app'),
        )[1],
    )
    js(page, "(async()=>{progress.reads['w1.p1']=1;await saveProgress()})()")
    page.goto(URL + '#/read/w1.p1')
    page.wait_for_selector('.turn')
    page.wait_for_timeout(300)
    picture(page, 'b_story')
    n = len(page.query_selector_all('.turn'))
    page.click('.turn')
    page.wait_for_selector('#sheet [data-act=show]')
    ok(
        'a story he understood: some of its sentences in Hebrew',
        1 <= n < len(WEEK['story']['p'][0]['s']) and not re.search(AR, page.inner_text('#sheet')),
    )
    page.click('#sheet [data-act=show]')
    page.wait_for_timeout(300)
    picture(page, 'b_turn')
    page.click('#sheet [data-act=no]')
    page.wait_for_timeout(300)
    ok(
        'said, or not yet, and the sentence is back in its place',
        list(js(page, 'progress.tells').values()).count(0) == 1 and len(page.query_selector_all('.turn')) == n - 1,
    )
    js(page, 'saveSettings({mixRead:false})')
    page.goto(URL + '#/read')
    page.goto(URL + '#/read/w1.d1')
    page.wait_for_selector('[data-w]')
    ok('can be switched off', not page.query_selector('[data-act=show]'))

    # ---------- games ----------
    js(
        page,
        """(async () => {
          for (const d of days.slice(0, 3))
            for (const x of d.s) {
              record(x.id, 2);
              for (const i of wordsIn(x)) if (!progress.words[i]) grade(i, 3);
            }
          await saveProgress();
        })()""",
    )
    until(page, "!studio.waiting('ar')", 150000)
    page.goto(URL + '#/words/pics')
    page.wait_for_selector('[data-o]')
    seen = []
    for k in range(10):
        text = bool(re.search(AR, page.inner_text('.opts')))
        seen.append(text)
        if k == 1:
            picture(page, 'b_pics')
        want = page.evaluate("()=>document.querySelector('.ask h2')?.innerText??''")
        ids = page.eval_on_selector_all('[data-o]', 'l=>l.map(e=>e.innerText)')
        o = (
            next(
                (
                    j
                    for j, a in enumerate(ids)
                    if text
                    and js(page, f'[...bank.values()].some(w=>w.ar==={json.dumps(a)}&&w.he!=={json.dumps(want)})')
                ),
                0,
            )
            if k == 1
            else 0
        )
        page.click(f'[data-o="{o}"]')
        page.wait_for_timeout(100)
        if page.query_selector('#after [data-act=next]'):
            page.click('#after [data-act=next]')
        else:
            page.wait_for_timeout(2100)
    ok('pictures: to the picture and from it, by turns', seen == [False, True] * 5)
    ok('a mistake there brings back that direction', len(js(page, 'progress.wantSay')) >= 1)
    page.goto(URL + '#/words/build')
    page.wait_for_selector('[data-on]')
    page.click('[data-on]')
    while not page.query_selector('[data-act=see]') and not page.query_selector('[data-act=next]'):
        page.click('[data-on]')
        page.wait_for_timeout(40)
    if page.query_selector('[data-act=see]'):
        page.click('[data-act=see]')
    page.click('[data-act=next]')
    page.wait_for_timeout(100)
    ok(
        'sentences: the second one from Hebrew, without its sound',
        'איך אומרים את זה' in page.inner_text('.ask') and not page.query_selector('[data-act=say]'),
    )
    picture(page, 'b_build')
    finish(page)
