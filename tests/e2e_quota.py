"""The words of the coming weeks are recorded only from what the daily quota can spare, and never in the way of what he needs now."""
from harness import *
serve(); mic_file('/tmp/mic.wav'); g = Google(); g.speed = 2
ok = lambda name, v: print(('PASS ' if v else 'FAIL ') + name)
AR, HE = 'gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'
get = lambda page, js: page.evaluate("async()=>{const m=await import('/Arabic/js/store.js'),{studio:s}=await import('/Arabic/js/studio.js'),far=(lang,n,w)=>Array.from({length:n},(_,i)=>({key:`${lang}:${w}${i}`,lang,text:`${w}`.repeat(1+i%2),size:'word'}));return " + js + '}')
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='voice', knows=True); page.wait_for_selector('[data-act=go]'); page.goto(URL + '#/ask'); quiet(page)   # a page that asks for nothing by itself
    sent = lambda m: sum((b or {}).get('model') == m for _, b in g.log)
    idle = lambda: (page.wait_for_timeout(500), until(page, "import('/Arabic/js/studio.js').then(({studio:s})=>!s.busy.ar&&!s.busy.he&&!s.afloat.ar&&!s.afloat.he)", 90000), page.wait_for_timeout(300))
    new_day = lambda days=0: get(page, f"(async()=>{{await m.kv.del('usage');s.cap=Object.fromEntries(Object.entries(s.cap).map(([k,c])=>[k,{{...c,day:c.day-{days}}}]));s.hold={{ar:0,he:0}};s.drift('ar');s.drift('he')}})()")
    # 120 Arabic and 40 Hebrew words are ten to a request
    get(page, "(async()=>{await m.kv.del('usage');await m.kv.del('cap');s.cap={};s.plan([],[...far('ar',120,'بيت'),...far('he',40,'בית')])})()"); a, h = sent(AR), sent(HE); idle()
    ok('as long as the quota is not known: seven requests, three are kept', sent(AR) - a == 7 and sent(HE) - h == 4 and get(page, 's.far.ar.length') == 50 and get(page, 's.far.he.length') == 0)
    a = sent(AR); get(page, "(s.want([{key:'ar:هلأ حالا',lang:'ar',text:'هلأ حالا',size:'long'}],{front:true}),0)"); idle(); ok('what he waits for is recorded all the same', sent(AR) == a + 1 and get(page, "s.have.has('ar:هلأ حالا')"))
    idle(); ok('and does not take the others along', get(page, 's.far.ar.length') == 50)
    # the next day Google stops at five, and says so
    n = {'k': 0}
    def stop(path, b):
        if (b or {}).get('model') != AR: return None
        n['k'] += 1
        return (429, {'error': {'code': 429, 'message': 'Rate limit exceeded for model gemini-3.8-flash-tts (limit: 5 requests per day on Free Tier). Please retry in 9h28m19s or upgrade your tier.', 'status': 'RESOURCE_EXHAUSTED'}}) if n['k'] > 3 else None
    g.fail = stop; new_day(); idle(); ok('the quota is learned from the answer', get(page, 's.cap.ar.n') == 5 and get(page, 's.far.ar.length') == 20 and n['k'] == 4)
    page.wait_for_timeout(1500); ok('no hammering', n['k'] == 4)
    n['k'] = 0; a = sent(AR); new_day(1); idle(); ok('from then on two a day, and three are kept', sent(AR) - a == 2 and get(page, 's.far.ar.length') == 0)
    # lessons come first, and take far words along when there is room in a request
    g.fail = None; get(page, "(async()=>{await m.kv.del('usage');s.plan(far('ar',4,'شارع'),far('ar',30,'مكتب'))})()"); idle(); log = [b for _, b in g.log if (b or {}).get('model') == AR]
    texts = [b['input'][0]['content'][0]['text'].split(' <long pause>\n') for b in log[-3:]]; print('  ', [(len(t), t[0], t[-1]) for t in texts])
    ok('a lesson first, filled up with words of later', any(len(t) == 10 and t[0].startswith('شارع') and t[-1].startswith('مكتب') for t in texts))
    ok('a lesson goes on also when nothing is left to spare', get(page, "(async()=>{await m.kv.set('usage',{day:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles'}).format(),n:{'gemini-3.8-flash-tts':9}});s.plan(far('ar',3,'سوق'),far('ar',60,'كتاب'));return true})()") and (idle() or True) and get(page, "s.have.has('ar:سوق0')&&s.far.ar.length>40"))
    ok('no errors', not [e for e in page.errors if 'Failed to load' not in e]); print(page.errors[:3]); ctx.close()
