"""From Hebrew to Arabic in a lesson: he hears a Hebrew word or sentence, says it to himself, hears it in Arabic, and marks himself. And leaving a lesson."""

from harness import *

mic_file(talk=False)
g = Google(speed=1.6)


WORDS = ['بيت', 'يوم', 'شو', 'شغل', 'أخ', 'باص', 'صوت', 'مدير', 'مكتب']
with sync_playwright() as p:
    ctx, page = open_app(p, g)
    seed(page, mode='voice')
    page.wait_for_selector('[data-act=go]')
    knows_him(page)
    js(
        page,
        '(async()=>{await saveSettings({newWords:0,newSay:2});for(const i of '
        + json.dumps(WORDS, ensure_ascii=False)
        + ")if(bank.has(i))know(i,30);setOwn([{id:'m:إيش',ar:'إيش',he:'מה?'}]);await saveOwn();know('شو',0);"
        "for(const i of ['بيت','باص','مكتب'])know(i,0,undefined,true);know('بيت',0);know('صوت',0);await saveProgress()})()",
    )
    page.goto(URL + '#/words')
    page.wait_for_selector('.games')
    until(
        page,
        "!studio.waiting('ar')&&!studio.waiting('he')&&!studio.speakers.coming.size",
        150000,
    )
    ok('the lesson of the day has both directions too', js(page, 'forSession().filter((x) => x.say).length') == 3)
    page.goto(URL + '#/')
    page.goto(URL + '#/words')
    page.wait_for_selector('[data-act=ear]')
    quiet(page)
    page.click('[data-act=ear]')
    follow(page)
    plan = js(page, 'session.plan.steps[0].items.map(x=>[x.kind,x.id,x.ask??x.he])')
    print('    ', plan)
    kinds = ''.join(x[0] for x in plan)
    ok(
        'both directions, mixed, and no word twice',
        'v' in kinds
        and kinds.count('o') >= 3
        and 'ooo' not in kinds
        and len({x[1] for x in plan}) == len(plan)
        and not any(x[0] == 'o' and x[1] == 'بيت' for x in plan),
    )
    outs = [x[1] for x in plan if x[0] == 'o']
    right, wrong, mute = outs[0], outs[1], outs[2]
    he = {x[1]: x[2].split(',')[0].strip('?') for x in plan}
    count = {}
    looks = {}
    end = time.time() + 260
    while time.time() < end:  # he lets one of them go by without a mark, with the button of the earphone
        v = view(page, 'v?[v.phase,v.item?.kind,v.item?.id]:null')
        if v is None:
            break
        if v[0] == 'wait' and v[1] == 'o':
            count[v[2]] = count.get(v[2], 0) + 1
            if v[2] == right:
                page.wait_for_timeout(120)
                looks['try'] = page.inner_text('#face'), page.inner_text('#status')
                picture(page, 's_try')
        if v == ['mark', 'o', right] and 'mark' not in looks:
            page.wait_for_timeout(120)
            looks['mark'] = page.inner_text('#face'), page.inner_text('#status')
            picture(page, 's_mark')
        if v[0] == 'wait':
            view(page, "s.do('next')") if v[2] == mute else heard(page, 'okay')
        if v[0] == 'mark':
            view(page, "s.do('next')") if v[2] == mute else heard(
                page, 'wrong' if v[1:] == ['o', wrong] and count[wrong] == 1 else 'right'
            )
        page.wait_for_timeout(30)
    says(page, 'סיימת סיבוב')
    T = page.evaluate('T')
    say, words, day = js(page, 'progress.say'), js(page, 'progress.words'), js(page, 'today()')
    front = looks['try'][0]
    ok(
        'he hears and sees the Hebrew only',
        not re.search('[\u0621-\u064a]', front) and he[right] in front and 'איך אומרים' in looks['try'][1],
    )
    ok('and then the Arabic', re.search('[\u0621-\u064a]', looks['mark'][0]) and 'צדקת' in looks['mark'][1])
    ok('"צדקתי" is a right answer', say[right]['due'] > day + 1 and say[right]['at'] == day)
    ok(
        '"טעיתי" is not, and it comes again at the end',
        (say[wrong]['l'] == 1 if wrong in ('بيت', 'باص', 'مكتب') else say[wrong]['n'] == 2) and count[wrong] == 2,
    )
    ok(
        'what he let go by is not marked, only heard',
        mute not in say or say[mute].get('ear') == day or say[mute]['at'] != day,
    )
    ok(
        'understanding is marked apart',
        words['صوت']['at'] == day and all(words[i]['at'] != day for i in outs if i in words),
    )
    picture(page, 's_end')
    print('    ', [x for x in T if f' {right} ' in x][:8])
    page.click('[data-leave]')

    # ---------- a sentence ----------
    S = {x['id']: x for x in WEEK['days'][0]['s']}
    one, other = 'w1.d1.s5', 'w1.d1.s14'
    record(page, one, other)
    page.evaluate('writeSounds()')
    lesson(page, [['review', [f'say {one}', other]]])
    at(page, 'wait', one)
    question = page.evaluate('K').pop()
    ok(
        'a sentence too: first the Hebrew alone',
        page.inner_text('#face').strip() == S[one]['he'] and question == f'he:{S[one]["he"]}',
    )
    picture(page, 's_sentence')
    heard(page, 'okay')
    at(page, 'mark', one)
    ok('and then the Arabic', S[one]['ar'] in page.inner_text('#face'))
    heard(page, 'right')
    study(page)
    says(page, 'סיימת להיום')
    t = page.inner_text('#app')
    ok(
        'the summary counts the two directions apart',
        'הבנת 1 מתוך 1 בשמיעה ראשונה' in t and 'מעברית לערבית: ידעת לומר 1 מתוך 1' in t,
    )
    picture(page, 's_sentence_end')
    kept = kv(page)['progress']
    ok('and so does the progress', list(kept['sayItems']) == [one] and list(kept['items']) == [other])
    page.click('[data-leave]')

    # ---------- leaving ----------
    page.goto(URL + '#/')
    page.wait_for_selector('[data-act=go]:not([disabled])')
    page.click('[data-act=go]')
    at(page, 'wait')
    heard(page, 'okay')
    at(page, 'mark')
    heard(page, 'right')
    until(page, 'session.scores.size>0', 60000)
    n = js(page, 'session.scores.size')
    page.click('[data-k=quit]')
    page.wait_for_selector('.home', timeout=4000)
    ok(
        'the X goes straight home, and what he did is saved',
        page.is_hidden('#sheet')
        and page.is_visible('nav')
        and 'נשמר' in page.inner_text('#toast')
        and js(
            page,
            'Object.keys(progress.items).length + Object.values(progress.words).filter((w) => w.at === today()).length',
        )
        >= n,
    )
    page.click('[data-act=go]')
    page.wait_for_selector('[data-k=quit]')
    page.wait_for_timeout(800)
    page.go_back()
    page.wait_for_selector('.home', timeout=4000)
    ok('so does the back button', page.is_hidden('#sheet') and page.is_visible('nav') and page.url.endswith('#/'))
    ok('and the lesson can be started again', page.query_selector('[data-act=go]:not([disabled])'))
    ok('the microphone is closed', js(page, '!mic.open'))
    finish(page)
