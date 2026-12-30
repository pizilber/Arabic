"""From Hebrew to Arabic in a lesson: he hears a Hebrew word, says it to himself, hears it in Arabic, and marks himself. And leaving a lesson."""
from harness import *
serve(); mic_file('/tmp/mic.wav', talk=False); g = Google(); g.speed = 1.6; fails = []
def ok(name, v):
    print(('PASS ' if v else 'FAIL ') + name, flush=True)
    if not v: fails.append(name)
get = lambda page, js: page.evaluate("async()=>{const b=await import('/Arabic/js/bank.js'),m=await import('/Arabic/js/store.js'),{progress,settings}=m,c=await import('/Arabic/js/content.js'),r=await import('/Arabic/js/srs.js'),p=await import('/Arabic/js/play.js'),s=(await import('/Arabic/js/studio.js')).studio;return " + js + '}')
WORDS = ['بيت', 'يوم', 'شو', 'شغل', 'أخ', 'باص', 'صوت', 'مدير', 'مكتب']
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='voice'); page.wait_for_selector('[data-act=go]'); knows_him(page)
    get(page, "(async()=>{await m.saveSettings({newWords:0,newSay:2});for(const i of " + json.dumps(WORDS, ensure_ascii=False) + ")if(b.bank.has(i))b.know(i,30);b.setOwn([{id:'m:إيش',ar:'إيش',he:'מה?'}]);await b.saveOwn();b.know('شو',0);"
        "for(const i of ['بيت','باص','مكتب'])b.know(i,0,undefined,true);b.know('بيت',0);b.know('صوت',0);await m.saveProgress()})()")
    ok('the lesson of the day stays in one direction', get(page, "b.forSession().every(x=>x.kind==='v')"))
    page.goto(URL + '#/words'); page.wait_for_selector('.games'); until(page, "import('/Arabic/js/studio.js').then(m=>!m.studio.waiting('ar')&&!m.studio.waiting('he')&&!m.studio.coming.size)", 150000)
    page.goto(URL + '#/'); page.goto(URL + '#/words'); page.wait_for_selector('[data-act=ear]'); quiet(page); page.click('[data-act=ear]'); page.evaluate(TRACE)
    plan = get(page, "p.session.plan.steps[0].items.map(x=>[x.kind,x.id,x.ask??x.he])"); print('    ', plan)
    kinds = ''.join(x[0] for x in plan); ok('both directions, mixed, and no word twice', 'v' in kinds and kinds.count('o') >= 3 and 'ooo' not in kinds and len({x[1] for x in plan}) == len(plan) and not any(x[0] == 'o' and x[1] == 'بيت' for x in plan))
    outs = [x[1] for x in plan if x[0] == 'o']; right, wrong, mute = outs[0], outs[1], outs[2]; he = {x[1]: x[2].split(',')[0].strip('?') for x in plan}; count = {}; looks = {}
    end = time.time() + 260
    while time.time() < end:   # he lets one of them go by without a mark, with the button of the earphone
        v = page.evaluate(SESSION % "v?[v.phase,v.item?.kind,v.item?.id]:null")
        if v is None: break
        if v[0] == 'wait' and v[1] == 'o':
            count[v[2]] = count.get(v[2], 0) + 1
            if v[2] == right: page.wait_for_timeout(120); looks['try'] = page.inner_text('#face'), page.inner_text('#status'); page.screenshot(path='/tmp/s_try.png')
        if v[0] == 'mark' and v[1] == 'o' and v[2] == right: page.wait_for_timeout(120); looks['mark'] = page.inner_text('#face'), page.inner_text('#status'); page.screenshot(path='/tmp/s_mark.png')
        if v[0] == 'wait': page.evaluate(SESSION % "s.do('next')") if v[2] == mute else heard(page, 'okay')
        if v[0] == 'mark': page.evaluate(SESSION % "s.do('next')") if v[2] == mute else heard(page, 'wrong' if v[1:] == ['o', wrong] and count[wrong] == 1 else 'right')
        page.wait_for_timeout(30)
    says(page, 'סיימת סיבוב'); T = page.evaluate('T'); say, words, day = get(page, 'progress.say'), get(page, 'progress.words'), get(page, 'r.today()'); front = looks['try'][0]
    ok('he hears and sees the Hebrew only', not re.search('[\u0621-\u064A]', front) and he[right] in front and 'איך אומרים' in looks['try'][1]); ok('and then the Arabic', re.search('[\u0621-\u064A]', looks['mark'][0]) and 'צדקת' in looks['mark'][1])
    ok('"צדקתי" is a right answer', say[right]['due'] > day + 1 and say[right]['at'] == day); ok('"טעיתי" is not, and it comes again at the end', (say[wrong]['l'] == 1 if wrong in ('بيت', 'باص', 'مكتب') else say[wrong]['n'] == 2) and count[wrong] == 2)
    ok('what he let go by is not marked, only heard', mute not in say or say[mute].get('ear') == day or say[mute]['at'] != day); ok('understanding is marked apart', words['صوت']['at'] == day and all(words[i]['at'] != day for i in outs if i in words))
    page.screenshot(path='/tmp/s_end.png'); print('    ', [x for x in T if f' {right} ' in x][:8]); page.click('[data-leave]')

    # ---------- leaving ----------
    page.goto(URL + '#/'); page.wait_for_selector('[data-act=go]:not([disabled])'); page.click('[data-act=go]'); at(page, 'wait'); heard(page, 'okay'); at(page, 'mark'); heard(page, 'right')
    until(page, "import('/Arabic/js/play.js').then(m=>m.session.scores.size>0)", 60000); n = get(page, 'p.session.scores.size'); page.click('[data-k=quit]'); page.wait_for_selector('.home', timeout=4000)
    ok('the X goes straight home, and what he did is saved', page.is_hidden('#sheet') and page.is_visible('nav') and 'נשמר' in page.inner_text('#toast') and get(page, "Object.keys(progress.items).length+Object.values(progress.words).filter(w=>w.at===r.today()).length") >= n)
    page.click('[data-act=go]'); page.wait_for_selector('[data-k=quit]'); page.wait_for_timeout(800); page.go_back(); page.wait_for_selector('.home', timeout=4000); ok('so does the back button', page.is_hidden('#sheet') and page.is_visible('nav') and page.url.endswith('#/'))
    ok('and the lesson can be started again', page.query_selector('[data-act=go]:not([disabled])')); ok('the microphone is closed', page.evaluate("import('/Arabic/js/mic.js').then(m=>!m.mic.open)"))
    print('errors', [e for e in page.errors if 'Failed to load' not in e]); print('fails', fails); ctx.close()
sys.exit(1 if fails or [e for e in page.errors if 'Failed to load' not in e] else 0)
