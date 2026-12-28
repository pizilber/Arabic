"""From Hebrew to Arabic: mixed into the cards, the games and the reading pages, and counted apart."""
from harness import *
serve(); mic_file('/tmp/mic.wav'); g = Google(); g.speed = 1.6
ok = lambda name, v: print(('PASS ' if v else 'FAIL ') + name)
get = lambda page, js: page.evaluate("async()=>{const b=await import('/Arabic/js/bank.js'),m=await import('/Arabic/js/store.js'),{progress,settings}=m,c=await import('/Arabic/js/content.js'),r=await import('/Arabic/js/srs.js'),rd=await import('/Arabic/js/reader.js'),s=(await import('/Arabic/js/studio.js')).studio;return " + js + '}')
LIST = 'إيش\tמה?\nطاولة\tשולחן\nغرفة\tחדר\nهناك\tשם\nإسم\tשם\nسهل\tקל\nخفيف\tקל\n'
AR = '[\u0621-\u064A]'
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='voice', knows=True); page.wait_for_selector('[data-act=go]')
    page.goto(URL + '#/words'); page.wait_for_selector('.tally')
    with page.expect_file_chooser() as fc: page.click('[data-act=load]')
    fc.value.set_files({'name': 'my.txt', 'mimeType': 'text/plain', 'buffer': LIST.encode()}); says(page, '7 מילים בקובץ'); page.click('#sheet [data-act=know]'); says(page, 'נטענו 7 מילים')
    get(page, "(async()=>{b.know('شو',5);await m.saveSettings({newWords:2,newSay:3});await m.saveProgress()})()")
    t = page.inner_text('.tally').split(); ok('the two directions are counted apart', t[:2] == ['להבין', 'לומר'] and get(page, 'b.levels()[2]') == 8 and get(page, 'b.levels(true)[2]') == 0)

    # ---------- meanings ----------
    ways = lambda i: get(page, f"b.ways(b.bank.get({json.dumps(i)})).map(x=>x.ar.replace(/[\u064B-\u0652]/g,''))")
    ok('one meaning, two words', ways('شو') == ['شو', 'إيش'] and get(page, "b.lead(b.bank.get('m:إيش')).id") == 'شو')
    ok('the same Hebrew, another meaning', ways('m:هناك') == ['هناك'] and get(page, "[b.flip(b.bank.get('m:هناك')).ask,b.flip(b.bank.get('m:سهل')).ask]") == ['שם, לא כאן', 'קל, לא קשה'])
    ok('from Hebrew come only words that he understands, each meaning once', get(page, "b.freshSay().map(w=>w.id).sort().join()") == ','.join(sorted(['شو', 'm:طاولة', 'm:غرفة', 'm:هناك', 'إسم' if get(page, "b.bank.has('إسم')&&!!progress.words['إسم']") else 'm:إسم', 'm:سهل', 'm:خفيف'])) or get(page, 'b.freshSay().length') == 7)

    # ---------- cards ----------
    until(page, "import('/Arabic/js/studio.js').then(m=>!m.studio.queue.ar.some(c=>c.now)&&!m.studio.coming.size)", 120000)
    page.goto(URL + '#/words/cards'); page.wait_for_selector('[data-act=open]'); face = lambda: page.inner_text('#face')
    kinds, both, day = [], None, get(page, 'r.today()')
    while page.query_selector('#keys [data-act=open]'):
        front = face(); say = 'מעברית לערבית' in front; kinds.append(say)
        if say:
            clean = not re.search(AR, front); many = 'יש יותר ממילה אחת' in front; page.click('[data-act=text]'); one = re.findall(AR + '+', face())
            if len(kinds) < 6: page.screenshot(path='/tmp/b_front.png')
            page.click('[data-act=open]'); back = face()
            if len(one) != 1 or len(one[0]) != 1 or not clean: ok('the Hebrew alone, and a hint of one letter', False)
            if many and 'מה' in front: both = (front, back); page.wait_for_timeout(200); page.screenshot(path='/tmp/b_ways.png')
            page.click('[data-g="3"]')
        else: page.click('[data-act=open]'); page.click('[data-g="3"]')
        page.wait_for_timeout(120)
    ok('both directions in one round, not one after the other', kinds.count(True) == 3 and kinds.count(False) >= 2 and kinds != sorted(kinds) and kinds != sorted(kinds, reverse=True))
    ok('a meaning with two words says so, and then shows both', both and 'מה' in both[0] and 'شو' in both[1] and 'إيش' in both[1] and 'נפוצה הרבה יותר' in both[1])
    say, words = get(page, 'progress.say'), get(page, 'progress.words')
    ok('marks go to their own direction', len(say) == 3 and 'شو' in say and 'm:إيش' not in say and words['شو']['n'] == 0 and all(x['first'] == day for x in say.values()))
    ok('three new ones a day', get(page, 'b.newLeft(r.today(),true)') == 0 and get(page, "b.round().filter(x=>x.kind==='o').length") == 0)
    ok('the two directions never meet on one day', get(page, "(()=>{const w=b.bank.get('m:طاولة');delete progress.say[w.id];b.know(w.id,0);const a=b.dueWords().includes(w);progress.say[w.id]={s:9,d:5,at:r.today(),due:r.today()+9,n:1,l:0,first:1};const c=b.dueWords().includes(w);b.grade('m:غرفة',3);progress.say['m:غرفة']={s:3,d:5,at:1,due:1,n:1,l:0,first:1};return [a,c,b.dueWords(r.today(),true).length]})()") == [True, False, 0])
    page.reload(); page.wait_for_function('1'); ok('kept on the phone', len(kv(page)['progress']['say']) == 3)

    # ---------- one step back ----------
    get(page, "(async()=>{progress.say={};for(const w of b.bank.values())if(progress.words[w.id])progress.words[w.id].due=r.today()+30;await m.saveSettings({newWords:0});await m.saveProgress()})()")
    page.goto(URL + '#/words/cards'); page.wait_for_selector('.keys.pair'); a = face(); page.click('[data-act=open]'); page.click('[data-g="1"]'); page.wait_for_timeout(200)
    ok('a mark on the way to Arabic', len(get(page, 'progress.say')) == 1); page.click('.prev'); page.wait_for_timeout(200); ok('can be taken back', get(page, 'progress.say') == {} and a.split('\n')[1] in face())

    # ---------- the list and one word ----------
    page.goto(URL + '#/words/all'); page.fill('#find', 'מה'); page.click('[data-w="1"]'); page.wait_for_timeout(100)
    get(page, "(async()=>{b.grade('شو',4,r.today(),true);await m.saveProgress()})()"); page.click('[data-w=""]'); page.click('[data-w="1"]')
    row = page.query_selector('[data-word="m:إيش"] .lvl'); ok('in the list too, and for both words of one meaning', 'l2' in row.get_attribute('class'))
    page.click('[data-word="m:إيش"]'); t = page.inner_text('#sheet'); ok('a word up close: its level in this direction, and its twin', 'אומרים גם' in t and 'شو' in t and 'חוזרת בעוד 8 ימים' in t); page.wait_for_timeout(200); page.screenshot(path='/tmp/b_sheet.png')
    page.click('#sheet [data-act=in]'); ok('and in the other', 'חוזרת בעוד 8 ימים' not in page.inner_text('#sheet')); page.click('#sheet [data-act=soon]'); page.wait_for_timeout(200); ok('asked for today in one direction only', get(page, "[!!progress.want['m:إيش'],!!progress.wantSay['شو']]") == [True, False])

    # ---------- reading ----------
    page.goto(URL + '#/read/w1.d1'); page.wait_for_selector('[data-w]'); n0 = len(WEEK['days'][0]['s']); ok('new sentences are only read', not page.query_selector('[data-act=show]') and len(page.query_selector_all('[data-act=open]')) == n0)
    get(page, "(async()=>{for(const x of c.days[0].s)progress.reads[x.id]=1;await m.saveProgress()})()"); page.goto(URL + '#/read'); page.wait_for_selector('h1'); page.goto(URL + '#/read/w1.d1'); page.wait_for_selector('[data-act=show]')
    n = len(page.query_selector_all('[data-act=show]')); ok(f'sentences he understood come back in Hebrew, but not the whole page ({n} of {n0})', n0 // 2 - 1 <= n <= n0 // 2 + 1)
    i = page.get_attribute('[data-act=show]', 'data-id'); line = lambda: page.evaluate("i=>document.querySelector(`[data-id='${i}']`).closest('.line').innerText", i)
    ok('without the Arabic', not re.search(AR, line())); page.screenshot(path='/tmp/b_read0.png'); page.click('[data-act=show]'); page.wait_for_timeout(300); ok('which comes on request, with its sound', re.search(AR, line()) and 'ידעתי לומר' in line())
    page.click(f'[data-act=ty][data-id="{i}"]'); page.wait_for_timeout(200); page.screenshot(path='/tmp/b_read.png'); ok('and is marked apart', get(page, f"[progress.tells['{i}'],progress.reads['{i}']]") == [1, 1])
    ok('next day the other half, and what he can say half as often', get(page, "(()=>{const l=c.days[0].s,t=r.today(),q=(d)=>l.filter((x,i)=>rd.asked(x,i,true,t+d)).map(x=>x.id),I='" + i + "',a=q(0),z=q(1),both=new Set([...a,...z,I]);return !a.some(i=>z.includes(i))&&both.size===l.length&&[0,1,2,3].filter(d=>q(d).includes('" + i + "')).length===1})()"))
    page.goto(URL + '#/read'); says(page, 'משפט אחד אמרת בערבית')
    ok('on the road page as well', (page.goto(URL + '#/path'), 'משפט אחד ידעת גם לומר בערבית' in page.inner_text('#app') and 'מילים, לומר: 0 ידועות, 1 מוכרות' in page.inner_text('#app'))[1])
    get(page, "(async()=>{progress.reads['w1.p1']=1;await m.saveProgress()})()"); page.goto(URL + '#/read/w1.p1'); page.wait_for_selector('.turn'); page.wait_for_timeout(300); page.screenshot(path='/tmp/b_story.png')
    n = len(page.query_selector_all('.turn')); page.click('.turn'); page.wait_for_selector('#sheet [data-act=show]'); ok('a story he understood: some of its sentences in Hebrew', 1 <= n < len(WEEK['story']['p'][0]['s']) and not re.search(AR, page.inner_text('#sheet')))
    page.click('#sheet [data-act=show]'); page.wait_for_timeout(300); page.screenshot(path='/tmp/b_turn.png'); page.click('#sheet [data-act=no]'); page.wait_for_timeout(300)
    ok('said, or not yet, and the sentence is back in its place', list(get(page, 'progress.tells').values()).count(0) == 1 and len(page.query_selector_all('.turn')) == n - 1)
    get(page, 'm.saveSettings({mixRead:false})'); page.goto(URL + '#/read'); page.goto(URL + '#/read/w1.d1'); page.wait_for_selector('[data-w]'); ok('can be switched off', not page.query_selector('[data-act=show]'))

    # ---------- games ----------
    get(page, "(async()=>{for(const d of c.days.slice(0,3))for(const x of d.s){r.record(x.id,2);for(const i of b.wordsIn(x))if(!progress.words[i])b.grade(i,3)}await m.saveProgress()})()"); until(page, "import('/Arabic/js/studio.js').then(m=>!m.studio.waiting('ar'))", 150000)
    page.goto(URL + '#/words/pics'); page.wait_for_selector('[data-o]'); seen = []
    for k in range(10):
        text = bool(re.search(AR, page.inner_text('.opts'))); seen.append(text)
        if k == 1: page.screenshot(path='/tmp/b_pics.png')
        want = page.evaluate("()=>document.querySelector('.ask h2')?.innerText??''"); ids = page.eval_on_selector_all('[data-o]', 'l=>l.map(e=>e.innerText)')
        o = next((j for j, a in enumerate(ids) if text and get(page, f"[...b.bank.values()].some(w=>w.ar==={json.dumps(a)}&&w.he!=={json.dumps(want)})")), 0) if k == 1 else 0
        page.click(f'[data-o="{o}"]'); page.wait_for_timeout(100)
        if page.query_selector('#after [data-act=next]'): page.click('#after [data-act=next]')
        else: page.wait_for_timeout(2100)
    ok('pictures: to the picture and from it, by turns', seen == [False, True] * 5); ok('a mistake there brings back that direction', len(get(page, 'progress.wantSay')) >= 1)
    page.goto(URL + '#/words/build'); page.wait_for_selector('[data-on]'); page.click('[data-on]')
    while not page.query_selector('[data-act=see]') and not page.query_selector('[data-act=next]'): page.click('[data-on]'); page.wait_for_timeout(40)
    if page.query_selector('[data-act=see]'): page.click('[data-act=see]')
    page.click('[data-act=next]'); page.wait_for_timeout(100); ok('sentences: the second one from Hebrew, without its sound', 'איך אומרים את זה' in page.inner_text('.ask') and not page.query_selector('[data-act=say]')); page.screenshot(path='/tmp/b_build.png')
    ok('no errors', not [e for e in page.errors if 'Failed to load' not in e]); print(page.errors[:3]); ctx.close()
