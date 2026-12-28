"""Words of the bank inside a hands-free session, and words that were missed inside a sentence."""
from harness import *
serve(); mic_file('/tmp/mic.wav'); g = Google(); g.speed = 1.6
ok = lambda name, v: print(('PASS ' if v else 'FAIL ') + name)
get = lambda page, js: page.evaluate("async()=>{const b=await import('/Arabic/js/bank.js'),{progress,settings}=await import('/Arabic/js/store.js'),c=await import('/Arabic/js/content.js'),r=await import('/Arabic/js/srs.js'),p=await import('/Arabic/js/play.js');return " + js + '}')
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='voice', knows=True, newSay=0); page.wait_for_selector('[data-act=go]')
    page.goto(URL + '#/words'); page.wait_for_selector('.games')
    # two words he knew long ago, now due
    get(page, "(async()=>{for(const i of ['بيت','يوم']){b.know(i,0)}await (await import('/Arabic/js/store.js')).saveProgress();(await import('/Arabic/js/need.js')).prepare()})()")
    until(page, "import('/Arabic/js/studio.js').then(m=>!m.studio.waiting('ar')&&!m.studio.waiting('he')&&!m.studio.coming.size)", 150000)
    page.goto(URL + '#/'); page.wait_for_selector('[data-act=go]:not([disabled])')
    line = page.inner_text('.gap p'); ok('the lesson has words now', 'מילים' in line or 'מילה' in line); print('    ', line)
    steps = get(page, 'r.plan().steps.map(s=>s.type+":"+s.items.length)'); ok('just before the sentences that need them', [s.split(':')[0] for s in steps] == ['words', 'drill', 'new']); quiet(page)

    # ---------- only words ----------
    page.goto(URL + '#/words'); page.click('[data-act=ear]'); page.evaluate(TRACE)
    plan = get(page, "p.session.plan.steps[0].items.map(w=>[w.id,w.he,!!progress.words[w.id]])"); print('    ', plan)
    old = [x[0] for x in plan if x[2]]; new = [x[0] for x in plan if not x[2]]
    ok('two to repeat and some new ones', old == ['بيت', 'يوم'] and len(new) >= 1)
    he = {x[0]: x[1].split(',')[0].split('.')[0] for x in plan}; no = dict(heard='לא יודע', kind='answer', score=2, say='')
    yes = lambda i: dict(heard=he[i], kind='answer', score=2, say='')
    seen = []
    def answer(body):
        i, extra = get(page, '[p.session.view.item.id,p.session.view.shown]')
        if extra: return dict(heard='תודה', kind='noise', score=0, say='')   # the moment for a question after a miss
        seen.append(i)
        if i == 'يوم' and seen.count(i) == 1: return dict(heard='שבוע', kind='answer', score=0, say='זה יום ולא שבוע.')
        return no if i in new and seen.count(i) == 1 else yes(i)
    g.judge = answer; asked = g.judged
    until(page, "T.at(-1).includes('shown')", 30000); page.wait_for_timeout(500); page.screenshot(path='/tmp/ws_tile.png')
    until(page, "document.body.innerText.includes('סיימת סיבוב')", 200000)
    T = page.evaluate('T'); w = get(page, 'progress.words'); day = get(page, 'r.today()')
    ok('a right answer needs no judge', 'בית' not in g.last and w['بيت']['due'] > day + 20)
    ok('a wrong one is lost, and asked again at the end', seen.count('يوم') == 2 and w['يوم']['l'] == 1 and day < w['يوم']['due'] <= day + 3)
    first = [t for t in T if f'| {new[0]} |' in t]; ok('a new word he does not know is explained at once, without a slow repeat', seen.count(new[0]) == 2 and any('dont_know' in t for t in first) and not any('| 0.75' in t for t in first))
    t = page.inner_text('#app'); ok('the summary counts words apart, and new ones are not forgotten ones', 'זכרת 1 מתוך 2 מילים' in t and f'{len(new)} מילים חדשות' in t and 'בשמיעה ראשונה' not in t); page.screenshot(path='/tmp/ws_end.png')
    page.click('[data-leave]'); page.wait_for_timeout(500); ok('back to the words', page.url.endswith('#/words'))
    ok('sentences are untouched', get(page, "Object.keys(progress.items).length") == 0)

    # ---------- a word missed inside a sentence ----------
    s = get(page, "(()=>{const x=c.byId.get('w1.d1.s14');return {ar:x.ar,ids:b.wordsIn(x),tok:x.ar.match(c.WORD).filter(t=>b.idOf(t)&&!b.bank.get(b.idOf(t)).l)}})()")
    miss = s['tok'][-1]; mid = get(page, f"b.idOf({json.dumps(miss)})")
    g.judge = lambda b: dict(heard='לא שמעתי את סוף המשפט הזה', kind='answer', score=1, say='פספסת מילה אחת.', missed=[miss, 'شي غريب'])
    page.evaluate("async()=>{const b=await import('/Arabic/js/play.js'),c=await import('/Arabic/js/content.js');history.pushState({},'','#/play');document.getElementById('nav').hidden=true;b.begin({day:null,steps:[{type:'review',items:[c.byId.get('w1.d1.s14')]}]},()=>{location.hash='#/'})}")
    until(page, "document.body.innerText.includes('סיימת להיום')", 90000); t = page.inner_text('#app'); page.screenshot(path='/tmp/ws_miss.png')
    ok('it is named in the summary', 'מילים שהתפספסו במשפטים' in t); q = get(page, "[b.freshWords(1)[0]?.id,b.dueWords()[0]?.id]"); ok('and is the next card', mid in q)
    ok('the judge is asked about words', '"missed"' in json.dumps([b.get('system_instruction', '') for _, b in g.log if b and 'system_instruction' in b][-1], ensure_ascii=False).replace('\\"', '"'))
    ok('no errors', not [e for e in page.errors if 'Failed to load' not in e]); print(page.errors[:3]); ctx.close()
