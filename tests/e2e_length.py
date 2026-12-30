"""From short sentences to long ones: a phone that comes from version 15, the first days on it, and a length that he chooses himself."""
from harness import *
serve(); mic_file('/tmp/mic.wav'); g = Google(); g.speed = 2; fails = []
def ok(name, v):
    print(('PASS ' if v else 'FAIL ') + name, flush=True)
    if not v: fails.append(name)
words = lambda s: len(re.findall('[\u0621-\u064A\u064B-\u0652\u0670]+', s)); LEN = {x['id']: words(x['ar']) for d in WEEK['days'] for x in d['s']}; SHORT = [[x['id'] for x in d['s'] if LEN[x['id']] <= 3] for d in WEEK['days']]
get = lambda page, js: page.evaluate("async()=>{const m=await import('/Arabic/js/store.js'),{progress}=m,c=await import('/Arabic/js/content.js'),r=await import('/Arabic/js/srs.js');return " + js + '}')
IDLE = "import('/Arabic/js/studio.js').then(m=>!m.studio.queue.ar.length&&!m.studio.queue.he.length&&!m.studio.busy.ar&&!m.studio.busy.he)"
# Three days with the eight sentences that a day had then, long ones from the first day on, and all of them due again. The first passage of the story was heard too
OLD = """async()=>{const m=await import('/Arabic/js/store.js'),c=await import('/Arabic/js/content.js'),{today}=await import('/Arabic/js/srs.js'),t=today(),p=m.progress;
 c.days.slice(0,3).forEach((d,i)=>{const at=Date.now()-(4-i)*864e5;p.days[d.id]={start:t-4+i};for(const x of d.drill)p.items[x.id]={b:4,due:t+9,n:2,ok:2,h:[2,2],last:at};for(const x of d.s)if(+x.id.split('.s')[1]<=8)p.items[x.id]={b:0,due:t,n:1,ok:0,h:[0],last:at}});
 p.parts[c.days[0].part.id]={at:Date.now()-4*864e5,score:2};delete p.span;delete p.since;await m.saveProgress()}"""
YESTERDAY = "import('/Arabic/js/store.js').then(async m=>{const p=m.progress;for(const x of Object.values(p.items)){x.due--;x.last-=864e5;if(x.from)x.from--}for(const x of Object.values(p.days))x.start--;for(const x of Object.values(p.parts))x.at-=864e5;if(p.since)p.since-=864e5;await m.saveProgress()})"
def listen(page, answer='right'):
    """Listens to the whole lesson and presses the same button after every piece. Returns the pieces and what was announced"""
    page.wait_for_selector('[data-act=go]:not([disabled])'); page.click('[data-act=go]'); page.evaluate(TRACE); view = "import('/Arabic/js/play.js').then(m=>{const v=m.session?.view;return v?[v.phase,v.item?.id??'',v.at]:null})"; done = -1
    while True:
        v = page.evaluate(view)
        if not v or v[0] == 'done': break
        if v[1] and v[2] != done and v[0] in ('play', 'wait'): page.wait_for_timeout(380); page.click(f'[data-k={answer}]'); done = v[2]
        page.wait_for_timeout(40)
    T = [t.split(' ', 1)[1].split(' | ') for t in page.evaluate('T')]; seen = []
    for t in T:
        if t[0] == 'play' and t[1] not in seen: seen.append(t[1])
    return seen, [t[1] for t in T if t[0] == 'intro']
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='quiet'); page.wait_for_selector('.sign'); page.evaluate(OLD); page.reload(); says(page, 'יום 1 מתוך 5, שבוע 1'); t = page.inner_text('.gap p')
    ok('the course begins again with the short sentences of its first day', t.startswith('10 משפטים קצרים. בערך')); page.screenshot(path='/tmp/n_home.png')
    ok('what he has heard is kept, and the long ones wait', get(page, "[progress.span,Object.keys(progress.items).length,r.stats().weak.length]") == [3, 45, 0]); ok('but it does not say how long they may be now', get(page, "r.SPANS.map(n=>r.rung(n).met).join()") == '0,0,0,0,0,0'); until(page, IDLE, 240000)
    seen, intro = listen(page); ok('ten sentences, from two words to three', seen == SHORT[0] and [LEN[i] for i in seen] == [2] * 5 + [3] * 5); page.wait_for_timeout(200); ok('one lesson says too little to go on', 'מהפעם הבאה' not in page.inner_text('#app') and get(page, 'progress.span') == 3); page.click('[data-leave]')
    # he had begun the second day too, so he may go on at once
    says(page, 'יום 2 מתוך 5, שבוע 1'); until(page, IDLE, 240000); seen, intro = listen(page); page.wait_for_timeout(200); page.screenshot(path='/tmp/n_longer.png')
    ok('when they are clear, the next ones may be longer', seen == SHORT[1] and 'מהפעם הבאה יבואו גם משפטים של 4 מילים.' in page.inner_text('#app') and get(page, 'progress.span') == 4 and any('רוב המשפטים כבר ברורים' in t for t in intro)); page.click('[data-leave]')
    says(page, 'יום 3 מתוך 5, שבוע 1'); t = page.inner_text('.gap p'); ok('but not on the same day, also not those from before', t.startswith('10 משפטים קצרים. בערך'))
    # the next day
    page.evaluate(YESTERDAY); page.reload(); says(page, 'ארוכים יותר'); t = page.inner_text('.gap p'); ok('a few longer ones after the short ones', '10 משפטים קצרים, 4 משפטים ארוכים יותר' in t); page.screenshot(path='/tmp/n_next.png'); until(page, IDLE, 240000)
    grow = get(page, "r.plan().steps.find(s=>s.type==='grow').items.map(x=>x.id)"); seen, intro = listen(page); ok('they come at the end, with four words, from the days before, and those he once heard among them', seen[-4:] == grow and {'w1.d1.s3', 'w1.d1.s5'} <= set(grow) and all(LEN[i] == 4 and i.split('.')[1] in ('d1', 'd2') for i in grow) and any('קצת יותר ארוכים' in t for t in intro) and seen[-14:-4] == SHORT[2]); print('  ', intro)
    ok('nothing that he hears is longer than that', max(LEN.get(i, 0) for i in seen) == 4); page.click('[data-leave]'); page.wait_for_selector('.sign')
    # the road says where he is, and lets him choose
    page.goto(URL + '#/path'); page.wait_for_selector('[data-span]'); t = page.inner_text('#app'); ok('the road tells how far he is', page.get_attribute('[data-span="4"]', 'aria-pressed') == 'true' and re.search(r'עד 4 מילים\. מתוך \d+ משפטים באורך הזה ששמעת, \d+ ברורים לך', t) and 'יתווספו משפטים של 5 מילים' in t); page.screenshot(path='/tmp/n_path.png', full_page=True)
    page.evaluate(YESTERDAY); page.click('[data-span="3"]'); page.wait_for_timeout(300); t = page.inner_text('#app'); ok('he can go back to shorter ones', 'עד 3 מילים.' in t and 'ששמעת' not in t.split('כמה מילים במשפט')[1].split('שבוע 1')[0]); page.goto(URL + '#/'); page.wait_for_selector('[data-act=go]'); ok('and then no longer ones come', 'ארוכים' not in page.inner_text('.gap p') and get(page, "r.plan().steps.every(s=>s.items.every(x=>!x.len||x.len<=3))"))
    page.goto(URL + '#/path'); page.wait_for_selector('[data-span]'); page.click('[data-span="99"]'); page.wait_for_timeout(300); t = page.inner_text('#app'); ok('or to all of them, with the story', 'משפטים בכל אורך, וגם קטעים מהסיפור' in t and 'אפשר גם לבחור' not in t); page.screenshot(path='/tmp/n_all.png'); page.goto(URL + '#/'); page.wait_for_selector('[data-act=go]'); t = page.inner_text('.gap p'); ok('the passage that comes next is the first he has not heard', 'קטע 2 מהסיפור' in t); print('  ', t)
    page.reload(); page.wait_for_selector('[data-act=go]'); ok('his choice is kept', get(page, 'progress.span') == 99)
    # the games hold to it as well
    get(page, 'r.setSpan(3)'); until(page, IDLE, 240000); page.goto(URL + '#/words/build'); page.wait_for_selector('[data-on]'); n = []
    for _ in range(4):
        page.click('[data-on]')
        while not page.query_selector('[data-act=see]') and not page.query_selector('[data-act=next]'): page.click('[data-on]'); page.wait_for_timeout(40)
        if page.query_selector('[data-act=see]'): page.click('[data-act=see]')
        n.append(len(page.query_selector_all('.built button'))); page.click('[data-act=next]'); page.wait_for_timeout(80)
    ok(f'a sentence to build has three words too {n}', n == [3] * 4)
    print('errors', [e for e in page.errors if 'Failed to load' not in e]); print('fails', fails); ctx.close()
sys.exit(1 if fails or [e for e in page.errors if 'Failed to load' not in e] else 0)
