"""Real speakers are heard where he reads, and in the comparison with Google. Whatever he learns by ear is said by Google, also on a phone that comes from version 15."""

from harness import *

mic_file(lead=1.2, tail=1.4)
g = Google(speed=1.8)


VOICES = data('voices')
REAL = VOICES['clips']
COMP = data('compare')
bare = lambda s: re.sub(r'[\u064B-\u0652\u0670]', '', s)
said = lambda: [
    t.strip()
    for path, b in g.log
    if b and 'tts' in b.get('model', '')
    for t in b['input'][0]['content'][0]['text'].split('<long pause>')
]
B = WEEK['days'][0]['drill'][0]['b']
BASE = B.get('t') or bare(B['ar'])  # the word behind the forms of the first drill, as Google gets it
IDLE = (
    '!studio.queue.ar.length&&!studio.queue.he.length&&!studio.speakers.coming.size&&!studio.busy.ar&&!studio.busy.he'
)
# what version 15 left behind: recordings of speakers under ar:, next to one by Google, and one word for which he had already chosen Google
OLD = """async () => {
  const put = (t, f) =>
    clips.set('ar:' + t, {
      key: 'ar:' + t,
      lang: 'ar',
      text: t,
      say: t,
      size: 'word',
      at: 1,
      ...(f ? { real: f } : {}),
      wav: new Blob(['x']),
    });
  await put('حابب', 's-1.mp3?1');
  await put('شغل', 's-2.mp3?1');
  await put('جامعة', 's-3.mp3?1');
  await put('شغلي');
  await clips.set('talk:t1.p1', {
    key: 'talk:t1.p1',
    lang: 'ar',
    text: 't1.p1',
    size: 'long',
    at: 1,
    real: 't1-1.mp3?1',
    wav: new Blob(['x']),
  });
  await kv.set('real', {
    'ar:حابب': 's-1.mp3?1',
    'ar:شغل': 's-2.mp3?1',
    'ar:جامعة': 's-3.mp3?1',
    'talk:t1.p1': 't1-1.mp3?1',
  });
  await saveSettings({ skipReal: ['ar:تمام'] });
}"""
with sync_playwright() as p:
    ctx, page = open_app(p, g)
    seed(page, mode='voice')
    page.wait_for_selector('.sign')
    quiet(page)
    js(page, "Promise.all([clips.clear(),kv.del('real')])")
    n0 = len(said())
    js(page, f'({OLD})()')
    page.reload()
    until(page, "!!document.querySelector('[data-act=go]:not([disabled])')", 120000)
    until(page, IDLE, 240000)
    C = kv(page, 'clips')
    got = kv(page)['real']
    ok(
        'no speaker is left among the recordings of the lessons',
        not any(v.get('real') for k, v in C.items() if k.startswith('ar:'))
        and all(k.startswith('real:') for k in got)
        and 'talk:t1.p1' not in C,
    )
    ok(
        'Google has recorded those words instead, and not once more what it had',
        C['ar:' + BASE]['wav'] > 1000 and BASE in said()[n0:] and C['ar:شغلي']['at'] == 1,
    )
    ok(
        f'the speakers are kept apart, for reading ({len(got)})',
        len(got) > 100 and all(C[k].get('real') for k in got) and got['real:أنا'] == REAL['real:أنا']['f'],
    )
    ok('a word for which he had chosen Google stays with Google', 'real:تمام' in REAL and 'real:تمام' not in got)
    # the drill opens with the bare word. It comes again before the form when he asks for it twice after the answer
    page.evaluate('writeSounds()')
    page.click('[data-act=go]')
    follow(page)
    at(page, 'wait')
    a = [k for k in page.evaluate('K') if not k.startswith('he:')]
    ok('the drill opens with the word itself', a == ['ar:' + BASE, 'ar:شغلي'])
    page.wait_for_timeout(400)
    page.click('[data-k=okay]')
    at(page, 'mark')
    page.evaluate('K.length=0')
    for _ in range(2):
        n = len(page.evaluate('T'))
        page.click('[data-k=again]')
        until(page, f'T.length>{n}', 2000, 20)
        at(page, 'mark', None, 30000)
    a = [k for k in page.evaluate('K') if not k.startswith('he:')]
    ok(
        'and in the detailed answer it stands before the form', a == ['ar:شغلي', 'ar:شغلي', 'ar:' + BASE, 'ar:شغلي']
    ) or print('  ', a)
    leave(page)
    # learning a word: the sheet of the bank, and the games
    page.goto(URL + '#/words/all')
    page.fill('#find', 'אוניברסיטה')
    page.click('[data-word="جامعة"]')
    ok('a word of the bank is said by Google', 'הקול: Google' in page.inner_text('#sheet .src'))
    page.evaluate('K.length=0')
    page.click('#sheet [data-act=say]')
    until(page, 'K.length>0')
    ok(
        'also when it is played',
        js(page, "(async ()=>K[0]===arKey(bank.get('جامعة'))&&!K[0].startsWith('real:'))()"),
    )
    page.keyboard.press('Escape')
    # reading: a word that is tapped among the sentences of the lessons, and in a passage
    n = len(g.log)
    page.goto(URL + '#/read/w1.d3')
    page.wait_for_selector('[data-w]')
    page.locator('[data-w]').filter(has_text=re.compile('^حابب$')).first.click()
    ok('among the sentences of the lessons a word is said by Google', 'הקול: Google' in page.inner_text('#sheet .src'))
    page.keyboard.press('Escape')
    page.mouse.click(196, 30)
    page.wait_for_timeout(300)
    page.goto(URL + '#/read/w1.p1')
    page.wait_for_selector('.text [data-w]')
    page.locator('[data-w]').filter(has_text=re.compile('^أنا$')).first.click()
    says(page, f'הקול: {VOICES["people"][REAL["real:أنا"]["p"]]["he"]}')
    page.evaluate('K.length=0')
    page.click('#sheet [data-act=w]')
    until(page, "K.includes('real:أنا')")
    page.wait_for_timeout(700)
    ok('in a passage by a speaker, with his town, and without a request', len(g.log) == n)
    picture(page, 'r_word')
    page.evaluate('K.length=0')
    page.click('#sheet [data-act=s]')
    until(page, 'K.length>0')
    ok('its sentence by Google', page.evaluate('K[0]').startswith('ar:'))
    page.keyboard.press('Escape')
    page.mouse.click(196, 30)
    page.wait_for_timeout(300)
    # one that is not on the phone yet plays even when Google's daily quota is used up
    js(page, '(studio.hold.ar = Date.now() + 36e5)')
    page.goto(URL + '#/read/w1.p1')
    page.wait_for_selector('.text [data-w]')
    page.wait_for_timeout(300)
    js(
        page,
        """(async () => {
          const k = [...document.querySelectorAll('[data-w]')]
            .map((e) => wordClip(e.dataset.w, { kind: 'l' }).key)
            .find((k) => real.has(k));
          studio.have.delete(k);
          await clips.del(k);
        })()""",
    )
    k = js(
        page,
        """(() =>
          [...document.querySelectorAll('[data-w]')].findIndex((e) => {
            const k = wordClip(e.dataset.w, { kind: 'l' }).key;
            return real.has(k) && !studio.have.has(k);
          }))()""",
    )
    n = len(g.log)
    page.evaluate('K.length=0')
    key = js(page, f"wordClip(document.querySelectorAll('[data-w]')[{k}].dataset.w, {{ kind: 'l' }}).key")
    page.locator('[data-w]').nth(k).click()
    page.wait_for_selector('#sheet [data-act=w]')
    page.click('#sheet [data-act=w]')
    until(page, f'K.includes({json.dumps(key, ensure_ascii=False)})', 5000)
    ok(f'a word that is not on the phone yet plays without Google ({key})', k >= 0 and len(g.log) == n)
    page.keyboard.press('Escape')
    js(page, '(studio.hold.ar = 0)')
    # a file that is missing on the site: Google records the word, and no speaker is promised for it
    page.goto(URL + '#/words')
    ctx.route('**/voices/*', lambda r: r.fulfill(status=404))
    js(
        page,
        """(async () => {
          for (const k of ['real:حابب', 'ar:حابب']) {
            studio.have.delete(k);
            delete studio.speakers.got[k];
            await clips.del(k);
          }
          studio.want([wordClip('حابب', { kind: 'l' })], { front: true });
        })()""",
    )
    until(page, "studio.have.has('ar:حابب')", 30000)
    ok(
        'without the file of the speaker it is a word like any other',
        js(page, "(()=>wordClip('حابب',{kind:'l'}).key==='ar:حابب'&&!real.has('real:حابب'))()"),
    )
    ctx.unroute('**/voices/*')
    # the comparison
    page.goto(URL + '#/')
    page.wait_for_selector('a[href="#/compare"]')
    page.click('a[href="#/compare"]')
    page.wait_for_selector('[data-v=real]')
    until(
        page,
        f'{json.dumps(["cmp:" + x["t"] for x in COMP], ensure_ascii=False)}.every(k=>studio.have.has(k))',
        90000,
    )
    ok(
        'Google records the same texts, without a stop in the middle',
        all(re.sub(r'\.+ ', '، ', x['t']) in said() for x in COMP)
        and not any(re.search(r'\.+ ', t) for t in said() if t.startswith(('حكى مع', 'خليها'))),
    )
    page.evaluate('K.length=0')
    page.click('[data-v=real]')
    until(page, "document.querySelector('#cs').textContent.startsWith('דובר')", 5000, 40)
    picture(page, 'r_cmp')
    until(page, "document.querySelector('#cs').textContent===''", 8000, 40)
    page.click('[data-v=google]')
    until(page, "K.length===2&&document.querySelector('#cs').textContent===''", 9000, 40)
    ok('each voice on its own', page.evaluate('K') == ['real:' + COMP[0]['t'], 'cmp:' + COMP[0]['t']])
    page.evaluate('K.length=0')
    page.click('[data-m="2"]')
    until(page, 'K.length===2', 9000)
    ok(
        'the next one plays both, the real one first',
        page.evaluate('K') == ['real:' + COMP[1]['t'], 'cmp:' + COMP[1]['t']],
    )
    page.click('[data-act=prev]')
    page.wait_for_timeout(100)
    ok(
        'back to the previous one, with its mark',
        '1 מתוך' in page.inner_text('#app') and page.get_attribute('[data-m="2"]', 'aria-pressed') == 'true',
    )
    # his own words: kept while typing, also when the sound is switched to slow or the mark comes at once
    page.fill('#vn', 'בסוף נשמע "מראו"')
    page.click('[data-act=slow]')
    page.wait_for_timeout(150)
    a = page.input_value('#vn')
    page.click('[data-act=slow]')
    page.click('[data-m="1"]')
    page.wait_for_timeout(150)
    ok(
        'a note is kept',
        a == 'בסוף נשמע "מראו"'
        and page.input_value('#vn') == ''
        and kv(page)['progress']['voiceNotes'] == {COMP[0]['t']: a},
    )
    page.click('[data-act=prev]')
    page.wait_for_timeout(150)
    picture(page, 'r_note', full_page=True)
    page.click('[data-m="1"]')
    page.wait_for_timeout(150)
    page.click('[data-act=prev]')
    page.wait_for_timeout(100)
    page.click('[data-m="1"]')
    page.wait_for_timeout(100)
    page.fill('#vn', 'טיוטה')
    page.goto(URL + '#/')
    page.wait_for_selector('a[href="#/compare"]')
    page.click('a[href="#/compare"]')
    page.wait_for_selector('#vn')
    ok('also when he leaves in the middle', page.input_value('#vn') == 'טיוטה' and '2 מתוך' in page.inner_text('#app'))
    page.fill('#vn', '')
    page.click('[data-act=list]')
    says(page, 'להמשיך בהשוואה')
    picture(page, 'r_list', full_page=True)
    t = page.inner_text('#app')
    ok('the list of what was marked', 'בסוף נשמע' in t and 'קצת אחר' in t)
    page.click('.rows [data-t]')
    page.wait_for_selector('#vn')
    ok('opens one of them again', page.input_value('#vn') == a)
    page.fill('#vn', a + '!')
    page.click('[data-m="1"]')
    says(page, 'להמשיך בהשוואה')
    ok('and returns to the list', a + '!' in page.inner_text('#app'))
    page.click('[data-act=go]')
    page.wait_for_selector('#vn')
    ok('then goes on from where he stopped', '2 מתוך' in page.inner_text('#app'))
    for k in range(1, len(COMP)):
        page.wait_for_timeout(120)
        page.click(f'[data-m="{0 if k == 3 else 2}"]')
    says(page, 'להעתיק את התוצאות')
    picture(page, 'r_end')
    t = page.inner_text('#app')
    num = {g: sum(x['g'] == g for x in COMP) for g in 'sew'}
    same = {g: sum(x['g'] == g and k not in (0, 3) for k, x in enumerate(COMP)) for g in 'sew'}
    ok(
        'the summary',
        f'במשפטים, Google נשמע אותו דבר ב-{same["s"]} מתוך {num["s"]}' in t
        and f'בביטויים, ב-{same["e"]} מתוך {num["e"]}' in t
        and f'במילים בודדות, ב-{num["w"]} מתוך {num["w"]}' in t
        and 'לא נשמע נכון' in t,
    )
    page.click('[data-act=copy]')
    page.wait_for_timeout(300)
    clip = page.evaluate('navigator.clipboard.readText()')
    ok(
        'results can be copied',
        COMP[3]['t'] in clip.split('\n')[3]
        and 'Kira' in clip
        and clip.endswith(f'הערות:\n- {COMP[0]["t"]} (קצת אחר): {a}!'),
    )
    print(clip)
    page.click('a[href="#/"]')
    page.wait_for_selector('[data-act=go]')
    ok('once done, the home screen no longer offers it', not page.query_selector('#app a[href="#/compare"]'))
    finish(page)
