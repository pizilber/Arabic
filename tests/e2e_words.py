"""The words tab: loading a list, cards, the bank, the games, and words inside a hands-free session."""
from harness import *
serve(); mic_file('/tmp/mic.wav'); g = Google(); g.speed = 1.6
ok = lambda name, v: print(('PASS ' if v else 'FAIL ') + name)
LIST = 'طاولة\tשולחן\nكلب – كلاب\tכלב\nقهوة\tקפה\nيا ريت\tהלוואי\nشبّاك\tחלון\n'
get = lambda page, js: page.evaluate("async()=>{const b=await import('/Arabic/js/bank.js'),{progress,settings}=await import('/Arabic/js/store.js'),c=await import('/Arabic/js/content.js'),r=await import('/Arabic/js/srs.js');return " + js + '}')
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='voice', knows=True, newSay=0)   # the other direction has a test of its own
    ready = lambda: until(page, "import('/Arabic/js/studio.js').then(m=>!m.studio.waiting('ar')&&!m.studio.waiting('he')&&!m.studio.coming.size)", 120000)
    page.wait_for_selector('[data-act=go]')
    ok('no words in the lesson before he starts with them', 'מילים,' not in page.inner_text('.gap p') and 'מילה' not in page.inner_text('.gap p'))

    # ---------- a list of words he knows ----------
    page.click('nav a[href="#/words"]'); page.wait_for_selector('[data-act=load]')
    with page.expect_file_chooser() as fc: page.click('[data-act=load]')
    fc.value.set_files({'name': 'my.txt', 'mimeType': 'text/plain', 'buffer': LIST.encode()})
    says(page, '5 מילים בקובץ'); page.click('#sheet [data-act=know]'); says(page, 'נטענו 5 מילים')
    w = get(page, 'progress.words'); day = get(page, 'r.today()')
    ok('known words are checked in the coming weeks', len(w) == 5 and all(day < x['due'] <= day + 14 for x in w.values()) and 'قهوة' in w and get(page, "b.bank.get('m:طاولة').own&&b.bank.get('قهوة').mine"))
    ok('and count as familiar', 'מוכרת\t5' in page.inner_text('.tally'))

    # ---------- cards ----------
    ready(); page.click('a[href="#/words/cards"]'); page.wait_for_selector('[data-act=open]')
    text = lambda: page.inner_text('#face')
    ok('a card begins with sound only', not re.search('[\u0621-\u064A]', text()) and 'מילה חדשה' in text() and page.is_hidden('nav'))
    first = get(page, 'b.freshWords()[0]')
    page.click('[data-act=text]'); ok('the word can be read', first['ar'] in text() and first['he'] not in text())
    page.click('[data-act=open]'); ok('then the meaning. The sentences are still ahead of him', first['he'] in text() and not page.query_selector('.ex'))
    get(page, f"r.record(b.usesOf({json.dumps(first['id'])}).find(x=>x.kind==='s').id,2)")
    ok('the answers say when it comes back', page.inner_text('#keys').split('\n') == ['קשה מאוד', 'עוד מעט', 'קשה', 'מחר', 'בינוני', 'יומיים', 'קל', '8 ימים'])
    page.click('[data-g="1"]'); page.wait_for_timeout(150)
    order = []
    for _ in range(4):
        page.click('[data-act=open]'); order.append(text().split('\n')); page.click('[data-g="3"]'); page.wait_for_timeout(120)
    page.click('[data-act=open]'); ok('very hard comes back after four others', first['he'] in text()); ok('a sentence that he has met stands under the word', page.query_selector('.ex')); page.screenshot(path='/tmp/wt_ex.png')
    page.click('.prev'); page.wait_for_timeout(150); m = get(page, 'progress.words'); ok('one step back', first['id'] in m and len([1 for x in m.values() if x['first'] == day]) == 4)
    page.click('[data-g="4"]'); page.wait_for_timeout(150)
    while page.query_selector('#keys'): page.click('[data-act=open]'); page.click('[data-g="3"]'); page.wait_for_timeout(120)
    ok('a summary at the end', 'עברת על 6 מילים' in page.inner_text('#app') and first['ar'] in page.inner_text('#app')); page.screenshot(path='/tmp/wt_end.png')
    ok('six new words a day', get(page, 'b.newLeft()') <= 1 and get(page, "progress.log.at(-1).words") == 6)

    # ---------- the bank ----------
    page.goto(URL + '#/words/all'); page.fill('#find', 'שולחן'); ok('search in Hebrew', len(page.query_selector_all('[data-word]')) == 1)
    page.fill('#find', 'كلب'); page.click('[data-word]'); ok('a word up close', 'כלב' in page.inner_text('#sheet') and 'كلاب' in page.inner_text('#sheet') and 'מוכרת' in page.inner_text('#sheet'))
    page.click('#sheet [data-act=soon]'); page.wait_for_timeout(200); ok('it can be asked for today', get(page, "b.dueWords()[0].id") == 'm:كلب')
    page.click('[data-word]'); page.click('#sheet [data-act=drop]'); page.wait_for_timeout(300); ok('and deleted', not get(page, "b.bank.has('m:كلب')||!!progress.words['m:كلب']") and len(kv(page)['bank']) == 4)
    page.fill('#find', ''); page.click('[data-act=add]'); page.fill('#na', 'عصير'); page.fill('#nh', 'מיץ'); page.click('#nw button'); says(page, 'ראשונה בתור'); ok('a word of his own is next', get(page, "b.freshWords()[0].id") == 'm:عصير')

    # ---------- from a sentence to the cards ----------
    page.goto(URL + '#/read/w1.d1'); page.wait_for_selector('[data-w]'); page.click('[data-w]'); page.click('#sheet [data-act=learn]'); page.wait_for_timeout(300)
    ok('a word tapped while reading joins the queue', get(page, 'Object.keys(progress.want).length') >= 2)

    # ---------- backup ----------
    page.goto(URL + '#/settings'); page.wait_for_selector('[data-act=export]')
    with page.expect_download() as d: page.click('[data-act=export]')
    b = json.loads(pathlib.Path(d.value.path()).read_text('utf-8')); ok(f"the backup holds his words ({len(b['words'])}, {len(b['progress']['words'])})", len(b['words']) == 5 and len(b['progress']['words']) >= 10)
    get(page, 'b.setOwn([])'); ok('they can be lost', not get(page, "b.bank.has('m:طاولة')"))
    with page.expect_file_chooser() as fc: page.click('[data-act=import]')
    fc.value.set_files(d.value.path()); says(page, 'ההתקדמות נטענה'); ok('and brought back', get(page, "b.bank.has('m:طاولة')"))

    # ---------- games ----------
    page.goto(URL + '#/words/catch'); says(page, 'ייפתח אחרי השיעור הבא')
    page.goto(URL + '#/words'); ready()
    get(page, "(async()=>{for(const d of c.days.slice(0,3))for(const x of d.s){r.record(x.id,2);for(const i of b.wordsIn(x))if(!progress.words[i])b.grade(i,3)}await (await import('/Arabic/js/store.js')).saveProgress()})()")
    due = lambda: get(page, 'Object.fromEntries(Object.entries(progress.words).map(([k,v])=>[k,v.due]))')
    for n in ('catch', 'gap', 'pics'):
        page.goto(URL + f'#/words/{n}'); page.wait_for_selector('[data-o]'); before = due(); i = wrong = 0
        while page.query_selector('[data-o]') and i < 12:
            i += 1; page.click(f'[data-o="{i % 4}"]'); wrong += bool(page.query_selector('.opts .n'))
            if page.query_selector('.opts .n') or n != 'pics': page.click('#after [data-act=next]')
            else: page.wait_for_timeout(2150)
            page.wait_for_timeout(60)
        t = page.inner_text('#app'); score = int(re.search(r'(\d+) מתוך 10 נכון', t)[1]); lost = len(page.query_selector_all('[data-word]')); after = due()
        ok(f'{n}: ten questions, mistakes come back tomorrow', score + wrong == 10 and 0 < lost <= wrong and all(after[k] == before[k] or after[k] == day + 1 for k in before) and page.is_hidden('nav')); 
    page.goto(URL + '#/words/build'); page.wait_for_selector('[data-on]')
    page.click('[data-act=slow]'); n = 0
    while page.query_selector('.built') and n < 9:
        n += 1
        if n == 1:   # a wrong order first
            while not page.query_selector('[data-act=see]') and not page.query_selector('[data-act=next]'): page.click('[data-on]'); page.wait_for_timeout(40)
        if page.query_selector('[data-act=see]'): page.click('[data-act=see]')
        else:
            want = get(page, "(()=>{const t=[...document.querySelectorAll('[data-on]')].map(e=>e.innerText);const x=[...c.byId.values()].filter(x=>x.kind==='s').map(x=>[...x.ar.matchAll(c.WORD)].map(m=>c.bare(m[0]))).filter(w=>w.length>2&&w.length<9&&r&&t.length-w.length===(w.length<7?2:0)&&w.every(k=>t.filter(q=>q===k).length>=w.filter(q=>q===k).length));return x})()")
            for w in want[0]:
                b_ = [e for e in page.query_selector_all('[data-on]') if e.inner_text() == w]
                if b_ : b_[0].click()
            if not page.query_selector('[data-act=next]'): page.click('[data-act=see]')
        page.click('[data-act=next]'); page.wait_for_timeout(60)
    ok('build: eight sentences', 'בניסיון ראשון' in page.inner_text('#app'))
    page.goto(URL + '#/words/pairs'); page.wait_for_selector('.pairs'); ok('pairs: by ear', not re.search('[\u0621-\u064A]', page.inner_text('.pairs')))
    for _ in range(3):
        for i in [e.get_attribute('data-id') for e in page.query_selector_all('[data-side=ar]')]: page.click(f'[data-side=ar][data-id="{i}"]'); page.click(f'[data-side=he][data-id="{i}"]'); page.wait_for_timeout(50)
        page.wait_for_timeout(1300)
    ok('pairs: three boards', 'בלי אף טעות' in page.inner_text('#app'))
    page.goto(URL + '#/words/minute'); page.click('[data-act=go]')
    for i in range(12): page.click('[data-act=y]'); page.wait_for_timeout(1200 if page.query_selector('.mean.red') else 60)
    page.evaluate("()=>{const n=Date.now;Date.now=()=>n()+61000}"); says(page, 'תשוב'); page.wait_for_timeout(300); ok('one minute', get(page, 'progress.best.minute') > 0)
    ok('no errors', not [e for e in page.errors if 'Failed to load' not in e]); print(page.errors[:3]); ctx.close()
