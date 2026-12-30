"""Room on the phone: what the settings show, what is thrown away, and one word that comes from two places."""

from harness import *

mic_file()
g = Google(speed=1.6)
# a recording of so many days and bytes
ADD = """window.add = async (key, days, bytes) => {
  const { clips } = await app;
  const wav = new Blob([new Uint8Array(bytes)]);
  const lang = key.startsWith('he') ? 'he' : 'ar';
  await clips.set(key, { key, lang, text: key, size: 'long', at: Date.now() - days * 864e5, wav });
};"""
OLD_RECORDINGS = """(async () => {
  const needed = await clips.get(given);
  await clips.set(given, { ...needed, at: Date.now() - 90 * 864e5 });
  await add('he:תיקון ישן', 20, 3e6);
  await add('he:תיקון מהשבוע', 3, 3e6);
  await add('ar:جملة قديمة', 20, 3e6);
  await add('cmp:مرحبا', 20, 1e6);
})()"""
OWN_WORDS = """(async () => {
  const own = { عشان: 'כי, כדי ש', دخل: 'נכנס', سير: 'חגורה' };
  await kv.set('bank', Object.entries(own).map(([ar, he]) => ({ id: `m:${ar}`, ar, he })));
  for (const ar of Object.keys(own)) progress.words[`m:${ar}`] = { ...given };
  await saveProgress();
  await kv.del('tidy');
})()"""
with sync_playwright() as p:
    ctx, page = open_app(p, g)
    ctx.add_init_script(ADD)
    seed(page, mode='voice')
    page.wait_for_selector('[data-act=go]')
    until(page, 'studio.have.size>60', 90000)
    line = WEEK['days'][0]['s'][0]
    mine = 'ar:' + (line.get('t') or re.sub('[\u064b-\u0652\u0670]', '', line['ar']))
    js(page, OLD_RECORDINGS, mine)
    # his own words: two that the lessons teach too, one of them with a namesake, and one that is only spelled like a word of the lessons
    w = {'s': 20, 'd': 5, 'at': 1, 'due': 99999, 'n': 3, 'l': 0, 'first': 0}
    js(page, OWN_WORDS, w)
    before = js(page, 'room()')
    ok(
        'nothing is thrown away unless he asks for it',
        js(page, '[settings.tidy,settings.tidyDays]') == [False, 60],
    )
    page.reload()
    page.wait_for_selector('[data-act=go]')
    ok(
        'his word and the word of the lessons are one',
        js(
            page,
            "bank.get('عشان').mine && !bank.has('m:عشان') && progress.words['عشان'].n === 3 && !progress.words['m:عشان']",
        ),
    )
    ok('and that is saved', kv(page)['bank'][0]['id'] == 'عشان')
    ok(
        'of two words with the same spelling, the one that means the same',
        js(
            page,
            """[...bank.values()]
              .filter((w) => w.ar.replace(/[ً-ْ]/g, '') === 'دخل')
              .map((w) => [w.he, !!w.mine, !!progress.words[w.id]])
              .sort()""",
        )
        == [['הכנסה', False, False], ['נכנס', True, True]],
    )
    ok(
        'and with another meaning it stays another word',
        js(
            page,
            "bank.get('m:سير').own && !!progress.words['m:سير'] && !progress.words['سير'] && !bank.get('سير').mine",
        ),
    )

    # ---------- settings ----------
    page.goto(URL + '#/settings')
    says(page, 'האפליקציה תופסת')
    sec = page.locator('section', has=page.locator('h2', has_text='מקום בטלפון'))
    t = sec.inner_text()
    n = [int(x) for x in re.findall(r'^\s*(\d+) מגה', t, re.M)]
    total = int(re.search(r'תופסת (\d+) מגה', t)[1])
    ok(
        'the parts add up',
        abs(sum(n) - total) <= 3 and total >= before['by']['ar'] / 1e6 and not re.search('NaN|undefined|null', t),
    )
    full = int(re.search(r'בערך (\d+) מגה', t)[1])
    ok(f'and what is still to come ({total} MB now, {full} MB with everything)', full > total)
    # while Google records, the page is drawn again every few seconds
    js(page, '(studio.queue={ar:[],he:[]},0)')
    until(page, '!studio.busy.ar&&!studio.busy.he')
    page.wait_for_timeout(600)
    page.evaluate(
        """[...document.querySelectorAll('h2')]
          .find((h) => h.textContent === 'מקום בטלפון')
          .scrollIntoView({ block: 'center' })"""
    )
    page.wait_for_timeout(200)
    picture(page, 'room')
    page.wait_for_timeout(16000)
    ok(
        'so old leftovers are still there',
        js(page, "(async()=>[await kv.get('tidy')??null,(await clips.keys()).includes('he:תיקון ישן')])()")
        == [None, True],
    )
    page.click('[data-sw=tidy]')
    page.wait_for_selector('[data-set=tidyDays]')
    ok('two months, or as long as he likes', page.input_value('[data-set=tidyDays]') == '60')
    page.wait_for_timeout(200)
    picture(page, 'room_on')
    js(
        page,
        "(async()=>{await tidy(k=>k.startsWith('cmp:'));await kv.del('tidy')})()",
    )
    ok('nothing before its time', js(page, "clips.get('he:תיקון ישן')"))
    page.select_option('[data-set=tidyDays]', '14')
    page.wait_for_timeout(200)
    page.reload()
    page.wait_for_selector('nav a')
    until(page, "clips.keys()).then(k=>!k.includes('he:תיקון ישן')", 40000)
    k = js(page, 'clips.keys()')
    ok('old leftovers are gone', 'he:תיקון ישן' not in k and 'ar:جملة قديمة' not in k)
    ok('what is in use, or recent, stays', all(x in k for x in (mine, 'he:תיקון מהשבוע', 'cmp:مرحبا')))
    ok(
        'only once a day',
        js(
            page,
            """(async () => {
              await add('he:עוד ישן', 20, 10);
              await tidy(() => false);
              return clips.get('he:עוד ישן');
            })()""",
        ),
    )

    # ---------- a literary word ----------
    page.goto(URL + '#/words/all')
    page.fill('#find', 'הכנה')
    page.click('[data-word]')
    t = page.inner_text('#sheet')
    ok('a literary word says what is said every day', 'מילה ספרותית' in t and 'تَحْضير' in t)
    page.wait_for_timeout(300)
    picture(page, 'lit')
    page.keyboard.press('Escape')
    page.fill('#find', 'שולחן')
    page.wait_for_timeout(100)
    page.fill('#find', 'תאומים')
    page.click('[data-word]')
    t = page.inner_text('#sheet')
    ok('a spoken word does not', 'ספרותית' not in t and 'تَوم' in t and 'הקול: Google' in t)
    page.wait_for_timeout(300)
    picture(page, 'tom')
    finish(page)
