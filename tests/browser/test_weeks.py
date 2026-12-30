"""From the first week into the second: its first day, verbs checked for who is meant, and every screen with two weeks and two interviews."""

from harness import *

mic_file(lead=1.2, tail=1.4)
g = Google(speed=1.8)


W2 = data('week2')
REAL = data('voices')['clips']
bare = lambda s: re.sub(r'[\u064B-\u0652\u0670]', '', s)
asked = lambda: [
    t.strip()
    for path, b in g.log
    if b and 'tts' in b.get('model', '')
    for t in b['input'][0]['content'][0]['text'].split('<long pause>')
]
# the first n days of the course are behind him, the last of them so many days ago
BEHIND = """async ([n, back]) => {
  progress.items = {};
  progress.parts = {};
  progress.days = {};
  days.slice(0, n).forEach((d, i) => {
    const ago = back + n - 1 - i,
      at = Date.now() - ago * 864e5;
    for (const x of [...d.s, ...d.drill])
      progress.items[x.id] = { b: 4, due: today() + 9, n: 1, ok: 1, h: [2], last: at, from: today() - ago };
    progress.days[d.id] = { start: today() - ago };
  });
  progress.log = [{ d: today() - back, at: Date.now(), min: 14, n: 20, ok: 15, of: 20 }];
  await saveProgress();
}"""
IDLE = (
    '!studio.queue.ar.length&&!studio.queue.he.length&&!studio.speakers.coming.size&&!studio.busy.ar&&!studio.busy.he'
)
ok(
    'the man who spoke too fast is gone',
    not any(v['p'] == 'tm' for v in REAL.values()) and len(data('compare')) == 13,
)
with sync_playwright() as p:
    ctx, page = open_app(p, g)
    seed(page, mode='voice')
    page.wait_for_selector('.sign')
    # the evening on which week 1 ends
    js(page, f'({BEHIND})(given)', [5, 0])
    page.reload()
    says(page, 'שבוע 2 נפתח מחר')
    t = page.inner_text('#app')
    ok('the evening before', 'להתחיל את שבוע 2 כבר עכשיו' in t and 'להיום סיימת' in t)
    picture(page, 'w_eve')
    # the next day
    js(page, f'({BEHIND})(given)', [5, 1])
    page.reload()
    says(page, 'יום 1 מתוך 5, שבוע 2')
    t = page.inner_text('#app')
    ok('the new day', all(x in t for x in ('ה-ק שנעלמת', '7 מילים בלי ה-ק, 10 משפטים קצרים. בערך', 'לקרוא את קטע 1')))
    picture(page, 'w_home')
    until(
        page,
        '(async ()=>{return !studio.missing(dayClips(days[5])).length})()',
        200000,
    )
    text = lambda x: x.get('t') or bare(x['ar'])
    C = kv(page, 'clips')
    ok(
        'its seven words are said by Google, also those that a speaker has recorded',
        any('real:' + bare(x['ar']) in REAL for x in W2['days'][0]['drill'])
        and all(text(x) in asked() and not C['ar:' + text(x)].get('real') for x in W2['days'][0]['drill']),
    )
    page.goto(URL + '#/path')
    page.wait_for_selector('.fold')
    picture(page, 'w_path', full_page=True)
    t = page.inner_text('#app')
    ok(
        'the road: week 2 is open, week 1 is one line, and no interviews',
        'ריאיון' not in t
        and 'יום 1: ה-ק שנעלמת' in t
        and 'שבוע 1: סיומות' in t
        and 'יום 1: המשפחה שלי' not in t
        and 'שבוע 3: עבר' in t
        and 'שבוע 2: ' in t,
    )
    page.locator('.fold summary').first.click()
    says(page, 'יום 1: המשפחה שלי')
    picture(page, 'w_path_open', full_page=True)
    page.goto(URL + '#/read')
    says(page, 'הסיפור: מי מתקשר?')
    picture(page, 'w_read', full_page=True)
    t = page.inner_text('#app')
    ok(
        'reading: the new story, the new interview and the new sentences',
        'בית ספר לכולם' in t and 'המשפטים של שבוע 2' in t and 'עוד לקריאה' in t,
    )
    page.locator('.fold summary').first.click()
    says(page, 'הסיפור: ההתחלה' if 'ההתחלה' in page.content() else 'המשפטים')
    page.locator('.fold[open] a').first.click()
    page.wait_for_selector('[data-w]')
    ok('the first story can still be read', '#/read/w1.p1' in page.url)
    page.goto(URL + '#/read/w1.d5')
    page.wait_for_selector('[data-w]')
    ok('the days go on into the next week', 'לשבוע 2, יום 1' in page.inner_text('#app'))
    page.goto(URL + '#/read/w2.d1')
    page.wait_for_selector('[data-w]')
    picture(page, 'w_day')
    page.locator('[data-act=open]').first.click()
    page.wait_for_timeout(200)
    picture(page, 'w_day_open')
    page.locator('[data-w]').first.click()
    page.wait_for_selector('#sheet .word')
    ok('the first word of the new week', 'הבית' in page.inner_text('#sheet'))
    page.keyboard.press('Escape')
    page.goto(URL + '#/read/w2.p1')
    page.wait_for_selector('[data-w]')
    page.click('[data-act=all]')
    page.wait_for_timeout(200)
    picture(page, 'w_story', full_page=True)
    page.goto(URL + '#/settings')
    says(page, 'של שבוע 2')
    ok('the credit of the dictionary', 'Maknuune' in page.inner_text('#app'))
    picture(page, 'w_settings', full_page=True)

    # verbs whose first sound is that of someone else are recorded once more, with all their vowels
    until(page, IDLE, 400000)
    W = [
        b
        for path, b in g.log
        if b
        and 'who'
        in ((((b.get('response_format') or {}).get('schema') or {}).get('items') or {}).get('properties') or {})
    ]
    ok(
        'verbs were checked, without a hint of what they should be',
        len(W) >= 1
        and not any(
            re.search(
                '[\u0600-\u06ff]',
                json.dumps(b['input'][0] if b['input'][0]['type'] == 'text' else '', ensure_ascii=False),
            )
            for b in W
        ),
    )
    KEYS = ['ar:' + (x.get('t') or bare(x['ar'])) for x in W2['days'][1]['drill']]
    quiet(page)  # nothing else is recorded in the meantime
    js(
        page,
        """(async (keys) => {
          for (const k of keys) {
            await clips.del(k);
            studio.have.delete(k);
          }
          await kv.del('redo');
        })(given)""",
        KEYS,
    )
    n0, calls = len(g.log), []

    def who(n):
        calls.append(n)
        return ['he', 'you', 'he', 'we', 'you', 'he', 'you'][:n] if len(calls) == 1 else ['I'] * n

    g.who = who
    js(page, '(async ()=>{studio.want(dayClips(days[6]).filter(x=>x.who).slice(0,7),{front:true})})()')
    until(page, IDLE, 60000)
    page.wait_for_timeout(1500)
    until(page, IDLE, 60000)
    page.wait_for_timeout(800)
    new = [
        t.strip()
        for path, b in g.log[n0:]
        if b and 'tts' in b.get('model', '')
        for t in b['input'][0]['content'][0]['text'].split('<long pause>')
    ]
    print('  ', new, calls)
    C = kv(page, 'clips')
    ok(
        'the wrong one is recorded again, fully vowelled, and passes',
        new.count('بَشْرَب') == 1
        and len(new) == 8
        and calls == [7, 1]
        and not C[KEYS[0]].get('doubt')
        and C[KEYS[0]]['say'] == 'بَشْرَب',
    )
    js(
        page,
        "(async (k)=>{await clips.set(k,{...await clips.get(k),doubt:'נשמע כמו הוא או הם'})})(given)",
        KEYS[0],
    )
    page.goto(URL + '#/settings')
    page.wait_for_selector('[data-act=doubts]')
    page.click('[data-act=doubts]')
    says(page, 'נשמע כמו הוא או הם')
    picture(page, 'w_doubt')
    page.keyboard.press('Escape')

    # the drill on who is doing it, by voice
    D = [x['id'] for x in W2['days'][1]['drill']]
    page.goto(URL)
    page.wait_for_selector('.sign')
    knows_him(page)
    lesson(page, [['drill', D[:3]]], day='w2.d2')
    says(page, 'ההתחלה של הפועל אומרת מי עושה')
    picture(page, 'w_intro')
    seen = study(
        page,
        lambda i, t: 'wrong' if i == D[1] and t == 'drill' else 'right',
        each=lambda i, t: heard(page, 'again') if i == D[2] else None,
    )
    page.wait_for_selector('[data-leave]')
    h = {k: v['h'] for k, v in kv(page)['progress']['items'].items()}
    ok(
        'who is doing it: he marks himself',
        [i for i, *_ in seen] == D[:3] + [D[1]] and h == {D[0]: [2], D[1]: [0, 2], D[2]: [1.5]},
    ) or print('  ', seen, h)
    page.click('[data-leave]')

    # a speaker who was taken out of the app
    js(
        page,
        """(async () => {
          const r = await kv.get('real');
          r['ar:قدماء'] = 's-174.mp3?1';
          await kv.set('real', r);
          await clips.set('ar:قدماء', {
            key: 'ar:قدماء',
            lang: 'ar',
            text: 'قدماء',
            say: 'قدماء',
            real: 's-174.mp3?1',
            wav: new Blob(['x']),
          });
        })()""",
    )
    page.goto(URL)
    page.reload()
    page.wait_for_selector('.sign')
    page.wait_for_timeout(500)
    ok('his recordings leave the phone too', 'ar:قدماء' not in kv(page, 'clips') and 'ar:قدماء' not in kv(page)['real'])
    # everything done
    js(page, f'({BEHIND})(given)', [10, 1])
    page.reload()
    says(page, 'שבוע 2 הושלם')
    picture(page, 'w_done')
    for u in ('#/path', '#/read', '#/settings'):
        page.goto(URL + u)
        page.wait_for_selector('h1')
        page.wait_for_timeout(300)
    page.goto(URL + '#/path')
    page.wait_for_selector('.fold')
    picture(page, 'w_path_done', full_page=True)
    finish(page)
