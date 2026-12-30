"""Real interviews: only for reading, sentence by sentence, in the voice of the speaker. Nothing of them is studied by ear."""

from harness import *

mic_file(lead=1.2, tail=1.4)
g = Google(speed=1.8)


TALKS = [json.loads((APP / f'data/talk{n}.json').read_text('utf-8')) for n in (1, 2)]
REAL = data('voices')['clips']
bare = lambda s: re.sub(r'[\u064B-\u0652\u0670]', '', s)
said = lambda: [
    t.strip()
    for path, b in g.log
    if b and 'tts' in b.get('model', '')
    for t in b['input'][0]['content'][0]['text'].split('<long pause>')
]
P1 = TALKS[0]['p'][0]
lines = lambda p: ['real:' + bare(x['ar']) for x in p['s']]
ok('every sentence has a recording', all(k in REAL for t in TALKS for p in t['p'] for k in lines(p)))
with sync_playwright() as p:
    ctx, page = open_app(p, g)
    seed(page, mode='voice')
    page.wait_for_selector('.sign')
    # a phone from before version 16, where parts of the interview were a step of the daily lesson: one was heard, and its sentences are due
    js(
        page,
        """(async () => {
          const p = talks[0].p[0];
          progress.parts[p.id] = { at: Date.now() - 864e5, score: 2 };
          for (const x of p.s)
            progress.items[x.id] = { b: 0, due: today(), n: 1, ok: 0, h: [0], last: Date.now() - 864e5 };
          await saveProgress();
        })()""",
    )
    page.reload()
    page.wait_for_selector('[data-act=go]')
    t = page.inner_text('#app')
    steps = js(page, 'plan().steps.map(s=>s.type).join()')
    ok(
        'the lesson has neither a new part of it nor a review',
        'ריאיון' not in t and 'חזר' not in t and steps == 'drill,new',
    )
    picture(page, 't_home')
    page.goto(URL + '#/path')
    page.wait_for_selector('.seg')
    t = page.inner_text('#app')
    ok('nor does the road', 'ריאיון' not in t and 'צריך עוד חזרה' not in t)
    page.goto(URL + '#/')
    until(
        page,
        '!studio.queue.ar.length&&!studio.queue.he.length&&!studio.speakers.coming.size',
        240000,
    )
    ok(
        'Google is not asked for its sentences',
        not any(bare(x['ar']) in said() for t in TALKS for q in t['p'] for x in q['s']),
    )
    C = kv(page, 'clips')
    ok(
        'they are on the phone, in the voice of the speaker',
        all(C[k].get('real') for t in TALKS for q in t['p'] for k in lines(q)),
    )
    ok('whole parts and pieces of sentences stay out of it', not any(k.startswith(('talk:', 'cut:')) for k in C))
    # reading
    page.goto(URL + '#/read')
    says(page, 'ריאיון אמיתי: איך גדלנו')
    picture(page, 't_read', full_page=True)
    n = len(g.log)
    page.goto(URL + '#/read/t1.p1')
    page.wait_for_selector('[data-w]')
    page.evaluate('writeSounds()')
    ok(
        'a part, and whose voice it is',
        'ריאיון, חלק 1' in page.inner_text('h1') and page.inner_text('.src').startswith('שיחה אמיתית: אישה פלסטינית'),
    )
    page.click('[data-act=play]')
    page.wait_for_timeout(700)
    picture(page, 't_part')
    ok('the sentence that is heard is marked', bool(page.query_selector('.text span.on')))
    until(page, f'K.length==={len(P1["s"])}', 60000)
    page.wait_for_timeout(300)
    ok('it is heard from beginning to end, as it was spoken', page.evaluate('K') == lines(P1))
    page.click('[data-act=play]')
    page.wait_for_timeout(200)
    page.locator('[data-w]').filter(has_text=re.compile('^أنفار$')).first.click()
    says(page, 'נפשות')
    page.evaluate('K.length=0')
    page.click('#sheet [data-act=s]')
    until(page, 'K.length>0')
    ok('from a word to its sentence', page.evaluate('K[0]') == lines(P1)[0])
    picture(page, 't_word')
    page.keyboard.press('Escape')
    page.mouse.click(196, 30)
    page.wait_for_timeout(300)
    page.click('[data-act=all]')
    says(page, P1['s'][0]['he'])
    t = page.inner_text('#app')
    ok('meaning and notes', 'רבים של' in t and 'לחלק 2' in t)
    picture(page, 't_all', full_page=True)
    # what he has read counts apart, and never comes back by ear
    page.click('[data-act=answer]')
    page.click('[data-act=y]')
    page.wait_for_timeout(300)
    pr = kv(page)['progress']
    ok(
        'a part that he understood is marked as read',
        pr['reads'] == {'t1.p1': 0.5} and js(page, 'plan().steps.map(s=>s.type).join()') == 'drill,new',
    )
    js(
        page,
        """(async () => {
      for (const i of [1, 2, 3, 4, 5]) progress.reads['t1.p' + i] = 1;
      await saveProgress();
    })()""",
    )
    page.goto(URL + '#/read')
    page.reload()
    says(page, 'ריאיון אמיתי: בית ספר לכולם')
    t = page.inner_text('#app')
    ok(
        'after the last part the next interview opens',
        t.index('בית ספר לכולם') < t.index('המשפטים של שבוע') < t.index('איך גדלנו'),
    )
    finish(page)
