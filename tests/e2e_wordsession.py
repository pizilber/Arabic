"""Words of the bank inside a lesson, and words that were missed inside a sentence."""
from harness import *
serve(); mic_file('/tmp/mic.wav', talk=False); g = Google(); g.speed = 1.6; fails = []
def ok(name, v):
    print(('PASS ' if v else 'FAIL ') + name, flush=True)
    if not v: fails.append(name)
get = lambda page, js: page.evaluate("async()=>{const b=await import('/Arabic/js/bank.js'),{progress,settings}=await import('/Arabic/js/store.js'),c=await import('/Arabic/js/content.js'),r=await import('/Arabic/js/srs.js'),p=await import('/Arabic/js/play.js');return " + js + '}')
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='voice', newSay=0); page.wait_for_selector('[data-act=go]'); knows_him(page)
    page.goto(URL + '#/words'); page.wait_for_selector('.games')
    # two words he knew long ago, now due
    get(page, "(async()=>{for(const i of ['بيت','يوم']){b.know(i,0)}await (await import('/Arabic/js/store.js')).saveProgress();(await import('/Arabic/js/need.js')).prepare()})()")
    until(page, "import('/Arabic/js/studio.js').then(m=>!m.studio.waiting('ar')&&!m.studio.waiting('he')&&!m.studio.coming.size)", 150000)
    page.goto(URL + '#/'); page.wait_for_selector('[data-act=go]:not([disabled])')
    line = page.inner_text('.gap p'); ok('the lesson has words now', 'מילים' in line or 'מילה' in line); print('    ', line)
    steps = get(page, 'r.plan().steps.map(s=>s.type+":"+s.items.length)'); ok('just before the sentences that need them', [s.split(':')[0] for s in steps] == ['words', 'drill', 'new']); quiet(page)

    # ---------- only words ----------
    get(page, "(async()=>{const x=b.usesOf('يوم').find(x=>x.kind==='s');progress.span=99;r.record(x.id,2);progress.items[x.id].due+=9;await (await import('/Arabic/js/store.js')).saveProgress();(await import('/Arabic/js/need.js')).prepare()})()"); until(page, "import('/Arabic/js/studio.js').then(m=>!m.studio.waiting('ar')&&!m.studio.waiting('he')&&!m.studio.coming.size)", 150000)   # one sentence with one of the words he has heard before
    page.goto(URL + '#/words'); page.click('[data-act=ear]'); page.evaluate(TRACE)
    plan = get(page, "p.session.plan.steps[0].items.map(w=>[w.id,w.he,!!progress.words[w.id]])"); print('    ', plan)
    old = [x[0] for x in plan if x[2]]; new = [x[0] for x in plan if not x[2]]; ok('two to repeat and some new ones', old == ['بيت', 'يوم'] and len(new) >= 1)
    one, ex = 'يوم', get(page, "c.arKey(b.example(b.bank.get('يوم')))")
    # what he forgot, and the new ones, come once more at the end. There he asks for one of them again, and then in detail
    def each(i, t):
        if i == one and t == 'retry':
            heard(page, 'okay'); at(page, 'mark', i); page.screenshot(path='/tmp/ws_tile.png')
            for _ in range(2): n = len(page.evaluate('T')); heard(page, 'again'); until(page, f'T.length>{n}', 2000, 20); at(page, 'mark', i, 30000)
    page.evaluate("import('/Arabic/js/player.js').then(({player:p})=>{window.K=[];const f=p.clip.bind(p);p.clip=(k,o)=>{K.push(k);return f(k,o)}})")
    seen = study(page, lambda i, t: 'right' if t == 'retry' or i == 'بيت' else 'wrong', each=each); says(page, 'סיימת סיבוב'); w = get(page, 'progress.words'); day = get(page, 'r.today()'); K = page.evaluate('K')
    ok('a right answer puts it off for long', w['بيت']['due'] > day + 20); ok('a wrong one is lost, and asked again at the end', [i for i, *_ in seen].count('يوم') == 2 and w['يوم']['l'] == 1 and day < w['يوم']['due'] <= day + 3)
    ok('"שוב" twice after the answer: also in a sentence', K.count(ex) == 1); print('    ', ex, K[-9:])
    t = page.inner_text('#app'); ok('the summary counts words apart, and new ones are not forgotten ones', 'זכרת 1 מתוך 2 מילים' in t and (f'{len(new)} מילים חדשות' in t or len(new) == 1) and 'בשמיעה ראשונה' not in t); page.screenshot(path='/tmp/ws_end.png')
    page.click('[data-leave]'); page.wait_for_timeout(500); ok('back to the words', page.url.endswith('#/words')); ok('sentences are untouched', get(page, "Object.values(progress.items).map(x=>x.h)") == [[2]])

    # ---------- a word missed inside a sentence ----------
    s = get(page, "(()=>{const x=c.byId.get('w1.d1.s14');return {ar:x.ar,ids:b.wordsIn(x),tok:x.ar.match(c.WORD).filter(t=>b.idOf(t)&&!b.bank.get(b.idOf(t)).l)}})()"); miss = s['tok'][-1]; mid = get(page, f"b.idOf({json.dumps(miss)})")
    record(page, 'w1.d1.s14'); lesson(page, [['review', ['w1.d1.s14']]])
    study(page, lambda i, t: 'almost'); says(page, 'סיימת להיום'); page.wait_for_timeout(200); t = page.inner_text('#app'); page.screenshot(path='/tmp/ws_miss.png'); ok('every word of the sentence can be tapped at the end', 'פספסת מילה מסוימת' in t and page.locator('[data-line="w1.d1.s14"] [data-w]').count() == len(re.findall(r'[\u0621-\u0670]+', s['ar'])))
    page.locator(f'[data-line="w1.d1.s14"] [data-w="{miss}"]').first.click(); page.click('#sheet [data-act=learn]'); page.wait_for_timeout(300); q = get(page, "[b.freshWords(1)[0]?.id,b.dueWords()[0]?.id]"); ok('and is then the next card', mid in q)
    print('errors', [e for e in page.errors if 'Failed to load' not in e]); print('fails', fails); ctx.close()
sys.exit(1 if fails or [e for e in page.errors if 'Failed to load' not in e] else 0)
