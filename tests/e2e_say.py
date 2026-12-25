"""Hands-free, from Hebrew to Arabic: he hears a Hebrew word, says it, hears a speaker, and marks himself. And leaving a lesson."""
from harness import *
serve(); mic_file('/tmp/mic.wav'); g = Google(); g.speed = 1.6
ok = lambda name, v: print(('PASS ' if v else 'FAIL ') + name)
get = lambda page, js: page.evaluate("async()=>{const b=await import('/Arabic/js/bank.js'),m=await import('/Arabic/js/store.js'),{progress,settings}=m,c=await import('/Arabic/js/content.js'),r=await import('/Arabic/js/srs.js'),p=await import('/Arabic/js/play.js'),s=(await import('/Arabic/js/studio.js')).studio;return " + js + '}')
WORDS = ['بيت', 'يوم', 'شو', 'شغل', 'أخ', 'باص', 'صوت', 'مدير', 'مكتب']
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='voice', knows=True); page.wait_for_selector('[data-act=go]')
    get(page, "(async()=>{await m.saveSettings({newWords:0,newSay:2});for(const i of " + json.dumps(WORDS, ensure_ascii=False) + ")if(b.bank.has(i))b.know(i,30);b.setOwn([{id:'m:إيش',ar:'إيش',he:'מה?'}]);await b.saveOwn();b.know('شو',0);"
        "for(const i of ['بيت','باص','مكتب'])b.know(i,0,undefined,true);b.know('بيت',0);b.know('صوت',0);await m.saveProgress()})()")
    ok('the lesson of the day stays in one direction', get(page, "b.forSession().every(x=>x.kind==='v')"))
    page.goto(URL + '#/words'); page.wait_for_selector('.games'); until(page, "import('/Arabic/js/studio.js').then(m=>!m.studio.waiting('ar')&&!m.studio.waiting('he')&&!m.studio.coming.size)", 150000)
    page.goto(URL + '#/'); page.goto(URL + '#/words'); page.wait_for_selector('[data-act=ear]'); quiet(page); page.click('[data-act=ear]'); page.evaluate(TRACE)
    plan = get(page, "p.session.plan.steps[0].items.map(x=>[x.kind,x.id,x.ask??x.he])"); print('    ', plan)
    kinds = ''.join(x[0] for x in plan); ok('both directions, mixed, and no word twice', 'v' in kinds and kinds.count('o') >= 3 and 'ooo' not in kinds and len({x[1] for x in plan}) == len(plan) and not any(x[0] == 'o' and x[1] == 'بيت' for x in plan))
    outs = [x[1] for x in plan if x[0] == 'o']; right, wrong, mute = outs[0], outs[1], outs[2]; he = {x[1]: x[2].split(',')[0].strip('?') for x in plan}; count = {}
    shots = {}
    def answer(body):
        k, i, phase = get(page, "[p.session.view.item.kind,p.session.view.item.id,p.session.view.phase]"); count[(k, i)] = n = count.get((k, i), 0) + 1
        if k == 'v': return dict(heard=he[i], kind='answer', score=2, say='')
        if i == right: page.screenshot(path='/tmp/s_mark.png'); return dict(heard='ידעתי', kind='noise', score=0, say='')
        if i == wrong: return dict(heard='לא ידעתי' if n == 1 else 'כן', kind='noise', score=0, say='')
        if i == mute: return dict(heard='', kind='noise', score=0, say='')
        return dict(heard='כן', kind='noise', score=0, say='')
    g.judge = answer; judged = g.judged
    until(page, "T.some(x=>x.includes('listen')&&x.includes('" + right + "'))", 90000); page.screenshot(path='/tmp/s_try.png'); front = page.inner_text('#face')
    ok('he hears and sees the Hebrew only', not re.search('[\u0621-\u064A]', front) and he[right] in front and 'תגיד בערבית' in page.inner_text('#status'))
    until(page, "document.body.innerText.includes('סיימת סיבוב')", 260000); T = page.evaluate('T'); say, words, day = get(page, 'progress.say'), get(page, 'progress.words'), get(page, 'r.today()')
    ok('the way it goes is explained once', sum('ידעתי, או: לא ידעתי' in x for x in T) == 1 and get(page, 'settings.knowsSay'))
    ok('"ידעתי" is a right answer', say[right]['due'] > day + 1 and say[right]['at'] == day); ok('"לא ידעתי" is not, and it comes again at the end', say[wrong]['l'] == 1 if wrong in ('بيت', 'باص', 'مكتب') else say[wrong]['n'] == 2); ok('asked twice in the end', count[('o', wrong)] == 2)
    ok('without an answer nothing is marked', mute not in say or say[mute].get('ear') == day or say[mute]['at'] != day); ok('no examiner was needed for his Arabic', g.judged == judged)
    ok('understanding is marked apart', words['صوت']['at'] == day and all(words[i]['at'] != day for i in outs if i in words))
    page.screenshot(path='/tmp/s_end.png'); print('    ', [x for x in T if f' {right} ' in x][:8]); page.click('[data-leave]')

    # ---------- leaving ----------
    page.goto(URL + '#/'); page.wait_for_selector('[data-act=go]:not([disabled])'); page.click('[data-act=go]'); g.judge = lambda b: dict(heard='לא יודע', kind='dont_know', score=0, say=''); page.wait_for_selector('[data-k=stop]')
    until(page, "import('/Arabic/js/play.js').then(m=>m.session.scores.size>0)", 60000); n = get(page, 'p.session.scores.size'); page.click('[data-k=stop]'); page.wait_for_selector('.home', timeout=4000)
    ok('the X goes straight home, and what he did is saved', page.is_hidden('#sheet') and page.is_visible('nav') and 'נשמר' in page.inner_text('#toast') and get(page, "Object.keys(progress.items).length+Object.values(progress.words).filter(w=>w.at===r.today()).length") >= n)
    page.click('[data-act=go]'); page.wait_for_selector('[data-k=stop]'); page.wait_for_timeout(800); page.go_back(); page.wait_for_selector('.home', timeout=4000); ok('so does the back button', page.is_hidden('#sheet') and page.is_visible('nav') and page.url.endswith('#/'))
    ok('and the lesson can be started again', page.query_selector('[data-act=go]:not([disabled])'))
    ok('no errors', not [e for e in page.errors if 'Failed to load' not in e]); print(page.errors[:3]); ctx.close()
