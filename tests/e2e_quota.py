"""What is not needed yet is recorded out of what the daily quota can spare, down to its last request, and never in the way of what he needs now."""
from harness import *
serve(); mic_file('/tmp/mic.wav'); g = Google(); g.speed = 2
ok = lambda name, v: print(('PASS ' if v else 'FAIL ') + name)
AR, HE = 'gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'
get = lambda page, js: page.evaluate("async()=>{const m=await import('/Arabic/js/store.js'),{studio:s}=await import('/Arabic/js/studio.js'),far=(lang,n,w,size='word')=>Array.from({length:n},(_,i)=>({key:`${lang}:${w}${i}`,lang,text:`${w}`.repeat(1+i%2),size}));return " + js + '}')
OVER = lambda n: (429, {'error': {'code': 429, 'message': f'Rate limit exceeded for model {AR} (limit: {n} requests per day on Free Tier). Please retry in 9h28m19s or upgrade your tier.', 'status': 'RESOURCE_EXHAUSTED'}})
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='voice', knows=True); page.wait_for_selector('[data-act=go]'); page.goto(URL + '#/ask'); quiet(page)   # a page that asks for nothing by itself
    sent = lambda m: sum((b or {}).get('model') == m for _, b in g.log)
    sizes = lambda n, m=AR: [len(b['input'][0]['content'][0]['text'].split(' <long pause>\n')) for b in [b for _, b in g.log if (b or {}).get('model') == m][-n:]]
    idle = lambda: (page.wait_for_timeout(500), until(page, "import('/Arabic/js/studio.js').then(({studio:s})=>!s.busy.ar&&!s.busy.he&&!s.afloat.ar&&!s.afloat.he)", 90000), page.wait_for_timeout(300))
    left = lambda: get(page, 's.far.ar.length')
    new_day = lambda: get(page, "(async()=>{await m.kv.del('usage');for(const c of Object.values(s.cap))delete c.over;s.hold={ar:0,he:0};s.drift('ar');s.drift('he')})()")
    def limit(n):
        """Google stops at n requests a day, and says so."""
        k = {'n': 0}
        def stop(path, b):
            if (b or {}).get('model') != AR: return None
            k['n'] += 1
            return OVER(n) if k['n'] > n else None
        g.fail = stop; return k
    # requests grow as long as the recordings can be cut: 10, 14, 19, and 20 from then on
    get(page, "(async()=>{await m.kv.del('usage');await m.kv.del('cap');await m.kv.del('reach');s.cap={};s.reach={};s.plan([],[...far('ar',200,'بيت'),...far('he',40,'בית')])})()"); a, h = sent(AR), sent(HE); idle()
    ok('as long as the quota is not known: seven requests, three are kept', sent(AR) - a == 7 and sent(HE) - h == 3 and get(page, 's.far.he.length') == 0)
    print('  ', sizes(7), left(), get(page, 's.reach')); ok('requests grow while all goes well', sizes(7) == [10, 14, 19, 20, 20, 20, 20] and left() == 77)
    a = sent(AR); get(page, "(s.want([{key:'ar:هلأ حالا',lang:'ar',text:'هلأ حالا',size:'long'}],{front:true}),0)"); idle(); ok('what he waits for is recorded all the same', sent(AR) == a + 1 and get(page, "s.have.has('ar:هلأ حالا')") and left() == 77)

    # a recording that cannot be cut: half and half, and smaller requests from then on
    say = g.tts; k = {'n': 0}
    def blur(text, lang):
        k['n'] += lang == 'ar'
        return say(text.replace(' <long pause>\n', ' ', 1) if k['n'] == 1 and lang == 'ar' else text, lang)
    g.tts = blur; a = sent(AR); get(page, "s.make(s.far.ar.slice(0,20)).then(()=>s.done('ar',new Set(s.far.ar.slice(0,20).map(c=>c.key))))"); g.tts = say
    print('  ', sizes(3), get(page, 's.reach')); ok('an unclear one is made again in two halves', sizes(3) == [20, 10, 10] and left() == 57); ok('and requests become smaller', get(page, "s.reach['ar word']") == {'n': 14, 'slow': True})
    new_day(); idle(); print('  ', sizes(4), left()); ok('and then grow slowly', sizes(4) == [14, 15, 16, 12] and left() == 0 and get(page, 's.cap') == {})

    # Google stops at five, and says so
    get(page, "s.plan([],far('ar',200,'كتاب'))"); idle(); n = limit(5); new_day(); idle(); ok('the quota is learned from the answer', get(page, 's.cap.ar.n') == 5 and n['n'] == 6)
    page.wait_for_timeout(1500); get(page, "s.drift('ar')"); idle(); ok('no hammering', n['n'] == 6)
    g.fail = None; a = sent(AR); new_day(); idle(); ok('from then on two a day, and three are kept', sent(AR) - a == 2)

    # after he has left the app in the evening nothing is kept, because it would be lost in the morning
    away = lambda on, hour: page.evaluate("([on,h])=>{const real=window.clock??=Date.now;const d=new Date(real());d.setHours(h,10,0,0);const by=d-real();Date.now=()=>real()+by;Object.defineProperty(document,'hidden',{configurable:true,get:()=>on})}", [on, hour])
    refill = lambda: get(page, "s.plan([],far('ar',200,'مدينة'+Math.random().toString(36).slice(2,4).replace(/./g,(c)=>'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'[c.charCodeAt(0)%28])))")
    get(page, "(s.plan([],[]),s.cap={ar:{n:5}},0)"); n = limit(5)
    away(False, 22); new_day(); refill(); idle(); ok('in the evening, with the app open, some are still kept', n['n'] == 2)
    away(True, 15); get(page, "s.drift('ar')"); idle(); ok('and in the middle of the day also when he has left it', n['n'] == 2)
    away(True, 22); ok('there is more to do', get(page, 's.more()') is True); get(page, "s.drift('ar')"); idle(); ok('after he has left it in the evening all of them go', n['n'] == 6 and get(page, 's.cap.ar.n') == 5); ok('and that is it for the day', get(page, 's.more()') is False)
    # Google has become more generous, for example because he pays: found out by itself
    n = limit(9); new_day(); refill(); idle(); ok('a larger quota is found', n['n'] == 10 and get(page, 's.cap.ar.n') == 9)
    away(False, 12)
    # he asks for everything now
    n = limit(9); new_day(); refill(); idle(); a = n['n']; get(page, '(s.retry(true),0)'); idle(); ok('on his wish everything goes at once', a == 6 and n['n'] == 10)
    ok('the message says so when the quota is over', get(page, "(s.hold.ar=Date.now()+5*36e5,[s.over()>0,s.stuck('ar:x')])") == [True, 'quota']); ok('a short hold is not the end of the quota', get(page, "(s.hold.ar=Date.now()+4e4,[s.over(),s.stuck('ar:x'),s.heldUntil('ar')>0])") == [0, '', True])

    # lessons come first, and are filled up with what is needed later
    g.fail = None; get(page, "(async()=>{s.hold={ar:0,he:0};s.eager=0;s.cap={};s.reach={};s.plan([],[]);await m.kv.del('usage');s.plan(far('ar',4,'شارع'),[...far('ar',5,'مدرستنا قريبة','long'),...far('ar',30,'مكتب')])})()"); idle()
    texts = [b['input'][0]['content'][0]['text'].split(' <long pause>\n') for b in [b for _, b in g.log if (b or {}).get('model') == AR][-4:]]; print('  ', [(len(t), t[0], t[-1]) for t in texts])
    ok('a lesson first, filled up with words of later, also from behind the sentences', any(len(t) == 10 and t[0].startswith('شارع') and t[-1].startswith('مكتب') for t in texts))
    ok('a lesson goes on also when nothing is left to spare', get(page, "(async()=>{await m.kv.set('usage',{day:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles'}).format(Date.now()),n:{'gemini-3.8-flash-tts':9}});s.plan(far('ar',3,'سوق'),far('ar',60,'كتاب جديد'));return true})()") and (idle() or True) and get(page, "s.have.has('ar:سوق0')&&s.far.ar.length>40"))

    # what he waits for: a small request, which also brings what he may tap next. It is quicker alone when there are requests enough, and for an answer to his question
    ask = lambda t, opt='': (get(page, f"(s.want([{{key:'ar:{t}',lang:'ar',text:'{t}',size:'long'}}],{{front:true{opt}}}),0)"), idle(), sizes(1)[0], get(page, f"s.have.has('ar:{t}')"))[2:]
    spent = lambda n: get(page, "(s.cap={ar:{n:%d,over:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles'}).format(Date.now())}},1)" % n)   # nothing goes out by itself today
    rest = lambda: get(page, "s.far.ar.filter(c=>c.size==='long').length")
    spent(10); get(page, "(s.plan([],[...far('ar',9,'سوق كبير'),...far('ar',30,'المدرسة قريبة من البيت','long')]),0)"); idle(); n = [rest()]
    r = [ask('وين المفتاح')]; n.append(rest()); r.append(ask('وين الشنطة', ',quick:true')); spent(100); r.append(ask('وين الباص')); print('  ', r, n)
    ok('what he waits for brings four others along', r[0] == (5, True) and n == [30, 26]); ok('and none when it is urgent, or when there are requests enough', r[1:] == [(1, True), (1, True)]); get(page, '(s.cap={},0)')

    # what can wait leaves room in the minute, and what he asks for does not wait
    a = sent(AR); get(page, "(async()=>{s.plan([],[]);s.gap=6000;s.sent.ar=Date.now();s.plan([...far('ar',3,'شباك'),...far('ar',3,'الشباك كبير','long')],[])})()"); page.wait_for_timeout(2500); ok('what can wait does wait', sent(AR) == a)
    t = time.time(); get(page, "(s.want([{key:'ar:ستارة',lang:'ar',text:'ستارة',size:'word'}],{front:true}),0)"); until(page, "import('/Arabic/js/studio.js').then(({studio:s})=>s.have.has('ar:ستارة'))", 5000); ok(f'he does not ({time.time() - t:.1f} s)', sizes(1) == [4])
    idle(); ok('the others follow', get(page, "s.have.has('ar:شباك2')&&s.have.has('ar:الشباك كبير2')") and sent(AR) == a + 2)
    ok('no errors', not [e for e in page.errors if 'Failed to load' not in e]); print(page.errors[:3]); ctx.close()
