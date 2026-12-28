"""The roots tab: stories to read, words to hear, a relative to add, and the reminder to ask for more.
Holds for any set of stories, also after new ones have come: the clock stands on the day after the last ones."""
import datetime
from harness import *
serve(); mic_file('/tmp/mic.wav'); g = Google(); g.speed = 1.6
ok = lambda name, v: print(('PASS ' if v else 'FAIL ') + name)
DATA = json.loads((APP / 'data/roots.json').read_text('utf-8')); S = {s['id']: s for s in DATA['s']}
ORDER = sorted(DATA['s'], key=lambda s: s['at'], reverse=True); FIRST = ORDER[0]   # the newest first, and those of one day as in the file
SHIFT = int((datetime.datetime.fromisoformat(DATA['at'] + 'T12:00:00+00:00').timestamp() + 86400 - time.time()) * 1000)
get = lambda page, js: page.evaluate("async()=>{const b=await import('/Arabic/js/bank.js'),{progress,settings,saveProgress}=await import('/Arabic/js/store.js'),c=await import('/Arabic/js/content.js'),r=await import('/Arabic/js/srs.js'),o=await import('/Arabic/js/roots.js'),{studio}=await import('/Arabic/js/studio.js');return " + js + '}')
DONE = """async()=>{const [m,c,{today}]=await Promise.all(['store','content','srs'].map(x=>import('/Arabic/js/'+x+'.js'))),d=c.days[0],at=Date.now();
 for(const x of [...d.s,...d.drill])m.progress.items[x.id]={b:4,due:today()+90,n:1,ok:1,h:[2],last:at};m.progress.parts[d.part.id]={at,score:2};m.progress.days[d.id]={start:today()};await m.saveProgress()}"""
NEW = 32 + len(json.loads((APP / 'data/words.json').read_text('utf-8'))['w']) - DATA['words']   # those he adds here, and words that have come to the app since the last stories
LATER = "()=>{const n=window.now??=Date.now;Date.now=()=>n()+25*864e5}"
with sync_playwright() as p:
    ctx, page = open_app(p, g); ctx.add_init_script(f'{{const n=Date.now;Date.now=()=>n()+({SHIFT})}}'); seed(page, mode='voice', knows=True)
    page.wait_for_selector('[data-act=go]')
    dot = lambda: page.query_selector('nav a.new') is not None

    # ---------- the way there ----------
    ok('five tabs, and the settings moved to a corner of the first screen', page.inner_text('nav').split() == ['היום', 'מילים', 'קריאה', 'מסלול', 'שורשים'])
    page.click('a[href="#/settings"]'); says(page, 'הגדרות'); ok('the first tab stays marked, with a way back', page.inner_text('nav [aria-current]') == 'היום'); page.click('.top a[href="#/"]'); page.wait_for_selector('.home .sign')
    ok('a dot says that there are new stories', dot())
    page.click('nav a[href="#/roots"]'); page.wait_for_selector('a.sign'); page.wait_for_timeout(150)
    ok('the first story', FIRST['h'] in page.inner_text('a.sign') and page.get_attribute('a.sign', 'href') == '#/roots/' + FIRST['id']); ok('no dot after a visit', not dot())
    ok('every story is in the list', page.evaluate("document.querySelectorAll('.fold a.row').length") == len(S) and page.evaluate("new Set([...document.querySelectorAll('.fold a.row')].map(a=>a.hash)).size") == len(S))
    page.click('.fold summary'); page.wait_for_timeout(100); ok('a kind opens', page.is_visible('.fold[open] a[href="#/roots/shita"]')); page.screenshot(path='/tmp/rt_tab.png')

    # ---------- a story ----------
    before = get(page, "JSON.stringify([progress.words,progress.say,progress.want,progress.items])")
    page.click('a.btn.main'); page.wait_for_selector('.tale')
    ok('the text, with words of the bank inside', len(page.query_selector_all('.tale p')) >= len(FIRST['p']) and len(page.query_selector_all('.tale button')) == sum(t.count('{') for t in FIRST['p']))
    ok('and the next one', page.get_attribute('section.gap a.btn', 'href') == '#/roots/' + ORDER[1]['id'])
    ok('it counts as read', get(page, 'Object.keys(progress.roots.read)') == [FIRST['id']])
    page.goto(URL + '#/roots/nasi'); says(page, S['nasi']['h']); t = page.inner_text('.tale'); ok('the pointing of a verse, and of a word', 'נַשַּׁני אלהים' in t and 'عِمِل' in t and len(page.query_selector_all('.tale button')) == 3); ok('and changes nothing in the reviews', get(page, "JSON.stringify([progress.words,progress.say,progress.want,progress.items])") == before)
    page.evaluate("import('/Arabic/js/player.js').then(({player:p})=>{window.P=[];const o=p.clip.bind(p);p.clip=(k,...a)=>{P.push(k);return o(k,...a)}})")
    page.click('.tale button >> nth=0'); until(page, "Promise.all(['bank','content'].map(x=>import('/Arabic/js/'+x+'.js'))).then(([b,c])=>!!window.P?.includes(c.arKey(b.bank.get('نسي'))))", 60000); ok('a tap plays the word', True)
    page.wait_for_timeout(300); page.screenshot(path='/tmp/rt_story.png')

    # ---------- a relative that is not in the bank ----------
    page.click('[data-act=add]'); says(page, 'ראשונה בתור'); page.wait_for_timeout(200)
    ok('it joins the bank as a word of his own, first in line', get(page, 'b.freshWords()[0].id') == 'm:نسيان' and get(page, "b.bank.get('m:نسيان').he") == 'שכחה')
    ok('and is a word like the others here', not page.query_selector('[data-act=add]') and page.query_selector('[data-word="m:نسيان"]'))

    # ---------- from a word to its story ----------
    page.click('[data-word="نسي"]'); page.wait_for_selector('#sheet [data-act=say]'); ok('no link to the story he is in', not page.query_selector('#sheet .tell')); page.keyboard.press('Escape')
    page.goto(URL + '#/words/all'); page.fill('#find', 'מכונית'); page.click('[data-word="سيارة"]'); page.wait_for_selector('#sheet .tell'); page.screenshot(path='/tmp/rt_word.png')
    page.click('#sheet .tell'); page.wait_for_selector('.tale'); ok('a word leads to its story', page.evaluate('location.hash') == '#/roots/sayyara' and page.is_hidden('#sheet'))
    page.goto(URL + '#/words/all'); page.fill('#find', 'סבא'); page.click('[data-word="سيد"]'); ok('no line on a word without a story', not page.query_selector('#sheet .tell')); page.keyboard.press('Escape')

    # ---------- known words first ----------
    get(page, "(b.grade('مدينة',3),b.grade('شو',3),saveProgress())"); page.goto(URL + '#/roots'); page.reload(); page.wait_for_selector('a.sign')
    rest = [s for s in ORDER if s['id'] not in (FIRST['id'], 'nasi', 'sayyara')]; met = [s for s in rest if {'مدينة', 'شو'} & set(s['w'])]; after = [s for s in rest if s not in met]
    ok('stories on words he has met come first', len(met) > 1 and [a.get_attribute('href') for a in page.query_selector_all('a.sign,section:first-of-type a.row')] == ['#/roots/' + s['id'] for s in met + after][:5])
    page.goto(URL + '#/words/cards'); page.wait_for_selector('[data-act=open]'); page.click('[data-act=open]'); ok('nothing of this on the cards', 'סיפור' not in page.inner_text('#app') and not page.query_selector('.tell'))

    # ---------- asking for more ----------
    page.goto(URL + '#/roots'); page.wait_for_selector('a.sign'); ok('no reminder in the beginning', not page.query_selector('.note'))
    words = [('كلمة' + a + z, f'מילה {i}') for i, (a, z) in enumerate((a, z) for z in 'بت' for a in 'بتجحخدرزسشصضطعف')] + [('كلمتي', 'מילה 30')]
    page.evaluate("async l=>{const b=await import('/Arabic/js/bank.js');await b.addOwn(l.map(([a,h])=>b.card(a,h)),'learn')}", [list(w) for w in words])
    ok(f'{NEW} new words are counted', get(page, 'o.newWords()') == NEW); ok('but not so soon after the last stories', get(page, 'o.timeToAsk()') == 0)
    page.evaluate(DONE); page.reload(); page.wait_for_selector('nav'); ok('the count survives a restart', get(page, 'o.newWords()') == NEW)
    page.evaluate(LATER); page.goto(URL + '#/'); page.wait_for_selector('.home .sign'); page.wait_for_timeout(200)
    ok('not before the lesson of the day', get(page, 'o.timeToAsk()') == NEW and page.query_selector('[data-act=go]') and 'שורשים' not in page.inner_text('#app'))
    page.goto(URL + '#/roots'); page.wait_for_selector('.note'); ok('the tab says so', f'{NEW} מילים' in page.inner_text('.note')); page.screenshot(path='/tmp/rt_ask.png')
    page.click('.note [data-act=ask]'); page.wait_for_selector('#sheet [data-act=copy]'); page.screenshot(path='/tmp/rt_req.png'); page.click('#sheet [data-act=copy]'); says(page, 'הבקשה הועתקה')
    text = page.evaluate('navigator.clipboard.readText()')
    ok('the request carries his own words only', text.count(' = מילה') == 31 and 'content/roots.txt' in text and 'نسيان' not in text and 'قهوة' not in text); ok('and the reminder rests', not page.query_selector('.note'))
    get(page, "(progress.roots.asked=0,saveProgress())"); page.goto(URL + '#/path'); page.goto(URL + '#/roots'); page.click('.note [data-act=later]'); page.wait_for_timeout(200); ok('not now', not page.query_selector('.note') and get(page, 'o.timeToAsk()') == 0)

    # ---------- after the lesson ----------
    get(page, "(progress.roots.asked=0,progress.words={},progress.say={},saveProgress())")
    ctx.add_init_script('{const n=Date.now;Date.now=()=>n()+25*864e5}'); page.goto(URL + '#/'); page.reload(); page.wait_for_selector('nav a'); page.evaluate(DONE); page.reload(); says(page, 'להיום סיימת'); page.wait_for_timeout(300)
    ok('one line on the first screen, when the day is done', f'נוספו {NEW} מילים' in page.inner_text('#app')); page.screenshot(path='/tmp/rt_done.png', full_page=True)

    # ---------- everything read, and no connection ----------
    page.goto(URL + '#/roots'); page.reload(); page.wait_for_selector('nav'); get(page, f"(progress.roots.read={json.dumps({i: 1 for i in S})},saveProgress())"); page.goto(URL + '#/path'); page.goto(URL + '#/roots'); says(page, 'קראת את כל הסיפורים'); ok('all of them read', page.query_selector('.btn.main[data-act=ask]')); page.screenshot(path='/tmp/rt_all.png')
    page.goto(URL + '#/'); page.reload(); page.wait_for_timeout(1500); ctx.set_offline(True); page.goto(URL + '#/roots/hilu'); page.reload(); page.wait_for_selector('.tale'); ok('a story opens without a connection', 'משוער' in page.inner_text('.tale')); ctx.set_offline(False)
    page.goto(URL + '#/roots/nothing'); page.wait_for_selector('.sign'); page.wait_for_timeout(200); ok('an unknown story leads to the tab', page.evaluate('location.hash') == '#/roots')
    ok('no errors', not [e for e in page.errors if 'Failed to load' not in e]); print(page.errors[:3]); ctx.close()

    # ---------- the smallest screen, and dark ----------
    for tag, size, dark in (('small', (320, 568), False), ('dark', (393, 800), True)):
        ctx, page = open_app(p, g, dark=dark, size=size, user_dir=f'/tmp/prof-rt-{tag}'); seed(page, mode='voice', knows=True); page.wait_for_selector('nav a'); wide = []
        for h in ['#/', '#/roots', *(f'#/roots/{i}' for i in S)]:
            page.goto(URL + h); page.wait_for_timeout(60)
            if page.evaluate('document.documentElement.scrollWidth>innerWidth'): wide.append(h)
        ok(f'{tag}: nothing is wider than the screen', not wide); print(*wide)
        page.goto(URL + '#/roots'); page.wait_for_timeout(200); page.screenshot(path=f'/tmp/rt_{tag}_tab.png'); page.goto(URL + '#/roots/shin'); page.wait_for_timeout(200); page.screenshot(path=f'/tmp/rt_{tag}_story.png'); ctx.close()
