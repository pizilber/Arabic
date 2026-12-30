"""What is not needed yet is recorded out of what the daily quota can spare, down to its last request, and never in the way of what he needs now."""

from harness import *

mic_file()
g = Google(speed=2)
AR, HE = 'gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'
OVER = lambda n: (
    429,
    {
        'error': {
            'code': 429,
            'message': f'Rate limit exceeded for model {AR} (limit: {n} requests per day on Free Tier). Please retry in 9h28m19s or upgrade your tier.',
            'status': 'RESOURCE_EXHAUSTED',
        }
    },
)
# texts that nobody needs yet: n of them, made of one word
FAR = """window.far = (lang, n, word, size = 'word') =>
  Array.from({ length: n }, (_, i) => ({ key: `${lang}:${word}${i}`, lang, text: word.repeat(1 + (i % 2)), size }));"""
with sync_playwright() as p:
    ctx, page = open_app(p, g)
    ctx.add_init_script(FAR)
    seed(page, mode='voice')
    page.wait_for_selector('[data-act=go]')
    page.goto(URL + '#/ask')
    quiet(page)  # a page that asks for nothing by itself
    sent = lambda m: sum((b or {}).get('model') == m for _, b in g.log)
    sizes = lambda n, m=AR: [
        len(b['input'][0]['content'][0]['text'].split(' <long pause>\n'))
        for b in [b for _, b in g.log if (b or {}).get('model') == m][-n:]
    ]
    idle = lambda: (
        page.wait_for_timeout(500),
        until(
            page,
            '!studio.busy.ar&&!studio.busy.he&&!studio.afloat.ar&&!studio.afloat.he',
            90000,
        ),
        page.wait_for_timeout(300),
    )
    left = lambda: js(page, 'studio.far.ar.length')
    new_day = lambda: js(
        page,
        """(async () => {
          await kv.del('usage');
          for (const c of Object.values(studio.quota.cap)) delete c.over;
          studio.hold = { ar: 0, he: 0 };
          studio.drift('ar');
          studio.drift('he');
        })()""",
    )

    def limit(n):
        """Google stops at n requests a day, and says so."""
        k = {'n': 0}

        def stop(path, b):
            if (b or {}).get('model') != AR:
                return None
            k['n'] += 1
            return OVER(n) if k['n'] > n else None

        g.fail = stop
        return k

    # requests grow as long as the recordings can be cut: 10, 14, 19, and 20 from then on
    js(
        page,
        """(async () => {
          await kv.del('usage');
          await kv.del('cap');
          await kv.del('reach');
          studio.quota.cap = {};
          studio.quota.reach = {};
          studio.plan([], [...far('ar', 200, 'بيت'), ...far('he', 40, 'בית')]);
        })()""",
    )
    a, h = sent(AR), sent(HE)
    idle()
    ok(
        'as long as the quota is not known: seven requests, three are kept',
        sent(AR) - a == 7 and sent(HE) - h == 3 and js(page, 'studio.far.he.length') == 0,
    )
    print('  ', sizes(7), left(), js(page, 'studio.quota.reach'))
    ok('requests grow while all goes well', sizes(7) == [10, 14, 19, 20, 20, 20, 20] and left() == 77)
    a = sent(AR)
    js(page, "(studio.want([{key:'ar:هلأ حالا',lang:'ar',text:'هلأ حالا',size:'long'}],{front:true}),0)")
    idle()
    ok(
        'what he waits for is recorded all the same',
        sent(AR) == a + 1 and js(page, "studio.have.has('ar:هلأ حالا')") and left() == 77,
    )

    # a recording that cannot be cut: half and half, and smaller requests from then on
    say = g.tts
    k = {'n': 0}

    def blur(text, lang):
        k['n'] += lang == 'ar'
        return say(text.replace(' <long pause>\n', ' ', 1) if k['n'] == 1 and lang == 'ar' else text, lang)

    g.tts = blur
    a = sent(AR)
    js(
        page,
        """studio
          .make(studio.far.ar.slice(0, 20))
          .then(() => studio.done('ar', new Set(studio.far.ar.slice(0, 20).map((c) => c.key))))""",
    )
    g.tts = say
    print('  ', sizes(3), js(page, 'studio.quota.reach'))
    ok('an unclear one is made again in two halves', sizes(3) == [20, 10, 10] and left() == 57)
    ok('and requests become smaller', js(page, "studio.quota.reach['ar word']") == {'n': 14, 'slow': True})
    new_day()
    idle()
    print('  ', sizes(4), left())
    ok('and then grow slowly', sizes(4) == [14, 15, 16, 12] and left() == 0 and js(page, 'studio.quota.cap') == {})

    # Google stops at five, and says so
    js(page, "studio.plan([],far('ar',200,'كتاب'))")
    idle()
    n = limit(5)
    new_day()
    idle()
    ok('the quota is learned from the answer', js(page, 'studio.quota.cap.ar.n') == 5 and n['n'] == 6)
    page.wait_for_timeout(1500)
    js(page, "studio.drift('ar')")
    idle()
    ok('no hammering', n['n'] == 6)
    g.fail = None
    a = sent(AR)
    new_day()
    idle()
    ok('from then on two a day, and three are kept', sent(AR) - a == 2)

    # after he has left the app in the evening nothing is kept, because it would be lost in the morning
    away = lambda on, hour: js(
        page,
        """(([on, h]) => {
          const real = (window.clock ??= Date.now);
          const d = new Date(real());
          d.setHours(h, 10, 0, 0);
          const by = d - real();
          Date.now = () => real() + by;
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => on });
        })(given)""",
        [on, hour],
    )
    refill = lambda: js(
        page,
        """studio.plan(
          [],
          far(
            'ar',
            200,
            'مدينة' +
              Math.random()
                .toString(36)
                .slice(2, 4)
                .replace(/./g, (c) => 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'[c.charCodeAt(0) % 28]),
          ),
        )""",
    )
    js(page, '(studio.plan([],[]),studio.quota.cap={ar:{n:5}},0)')
    n = limit(5)
    away(False, 22)
    new_day()
    refill()
    idle()
    ok('in the evening, with the app open, some are still kept', n['n'] == 2)
    away(True, 15)
    js(page, "studio.drift('ar')")
    idle()
    ok('and in the middle of the day also when he has left it', n['n'] == 2)
    away(True, 22)
    ok('there is more to do', js(page, 'studio.more()') is True)
    js(page, "studio.drift('ar')")
    idle()
    ok('after he has left it in the evening all of them go', n['n'] == 6 and js(page, 'studio.quota.cap.ar.n') == 5)
    ok('and that is it for the day', js(page, 'studio.more()') is False)
    # Google has become more generous, for example because he pays: found out by itself
    n = limit(9)
    new_day()
    refill()
    idle()
    ok('a larger quota is found', n['n'] == 10 and js(page, 'studio.quota.cap.ar.n') == 9)
    away(False, 12)
    # he asks for everything now
    n = limit(9)
    new_day()
    refill()
    idle()
    a = n['n']
    js(page, '(studio.retry(true),0)')
    idle()
    ok('on his wish everything goes at once', a == 6 and n['n'] == 10)
    ok(
        'the message says so when the quota is over',
        js(page, "(studio.hold.ar=Date.now()+5*36e5,[studio.over()>0,studio.stuck('ar:x')])") == [True, 'quota'],
    )
    ok(
        'a short hold is not the end of the quota',
        js(
            page,
            "((studio.hold.ar = Date.now() + 4e4), [studio.over(), studio.stuck('ar:x'), studio.heldUntil('ar') > 0])",
        )
        == [0, '', True],
    )

    # lessons come first, and are filled up with what is needed later
    g.fail = None
    js(
        page,
        """(async () => {
          studio.hold = { ar: 0, he: 0 };
          studio.quota.eager = 0;
          studio.quota.cap = {};
          studio.quota.reach = {};
          studio.plan([], []);
          await kv.del('usage');
          studio.plan(far('ar', 4, 'شارع'), [...far('ar', 5, 'مدرستنا قريبة', 'long'), ...far('ar', 30, 'مكتب')]);
        })()""",
    )
    idle()
    texts = [
        b['input'][0]['content'][0]['text'].split(' <long pause>\n')
        for b in [b for _, b in g.log if (b or {}).get('model') == AR][-4:]
    ]
    print('  ', [(len(t), t[0], t[-1]) for t in texts])
    ok(
        'a lesson first, filled up with words of later, also from behind the sentences',
        any(len(t) == 10 and t[0].startswith('شارع') and t[-1].startswith('مكتب') for t in texts),
    )
    ok(
        'a lesson goes on also when nothing is left to spare',
        js(
            page,
            """(async () => {
              await kv.set('usage', {
                day: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(Date.now()),
                n: { 'gemini-3.8-flash-tts': 9 },
              });
              studio.plan(far('ar', 3, 'سوق'), far('ar', 60, 'كتاب جديد'));
              return true;
            })()""",
        )
        and (idle() or True)
        and js(page, "studio.have.has('ar:سوق0')&&studio.far.ar.length>40"),
    )

    # what he waits for: a small request, which also brings what he may tap next. It is quicker alone when there are requests enough, and for an answer to his question
    ask = lambda t, opt='': (
        js(page, f"(studio.want([{{key:'ar:{t}',lang:'ar',text:'{t}',size:'long'}}],{{front:true{opt}}}),0)"),
        idle(),
        sizes(1)[0],
        js(page, f"studio.have.has('ar:{t}')"),
    )[2:]
    spent = lambda n: js(
        page,
        "(studio.quota.cap={ar:{n:%d,over:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles'}).format(Date.now())}},1)"
        % n,
    )  # nothing goes out by itself today
    rest = lambda: js(page, "studio.far.ar.filter(c=>c.size==='long').length")
    spent(10)
    js(page, "(studio.plan([], [...far('ar', 9, 'سوق كبير'), ...far('ar', 30, 'المدرسة قريبة من البيت', 'long')]), 0)")
    idle()
    n = [rest()]
    r = [ask('وين المفتاح')]
    n.append(rest())
    r.append(ask('وين الشنطة', ',quick:true'))
    spent(100)
    r.append(ask('وين الباص'))
    print('  ', r, n)
    ok('what he waits for brings four others along', r[0] == (5, True) and n == [30, 26])
    ok('and none when it is urgent, or when there are requests enough', r[1:] == [(1, True), (1, True)])
    js(page, '(studio.quota.cap={},0)')

    # what can wait leaves room in the minute, and what he asks for does not wait
    a = sent(AR)
    js(
        page,
        """(async () => {
          studio.plan([], []);
          studio.gap = 6000;
          studio.sent.ar = Date.now();
          studio.plan([...far('ar', 3, 'شباك'), ...far('ar', 3, 'الشباك كبير', 'long')], []);
        })()""",
    )
    page.wait_for_timeout(2500)
    ok('what can wait does wait', sent(AR) == a)
    t = time.time()
    js(page, "(studio.want([{key:'ar:ستارة',lang:'ar',text:'ستارة',size:'word'}],{front:true}),0)")
    until(page, "studio.have.has('ar:ستارة')", 5000)
    ok(f'he does not ({time.time() - t:.1f} s)', sizes(1) == [4])
    idle()
    ok(
        'the others follow',
        js(page, "studio.have.has('ar:شباك2')&&studio.have.has('ar:الشباك كبير2')") and sent(AR) == a + 2,
    )
    finish(page)
