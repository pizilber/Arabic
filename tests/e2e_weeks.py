"""From the first week into the second: real voices on its first day, verbs checked for who is meant, and every screen with two weeks and two interviews."""
from harness import *
serve(); mic_file('/tmp/mic.wav', lead=1.2, tail=1.4); g = Google(); g.speed = 1.8; fails = []
def ok(name, v):
    print(('PASS ' if v else 'FAIL ') + name, flush=True)
    if not v: fails.append(name)
W2 = json.loads((APP / 'data/week2.json').read_text('utf-8')); T2 = json.loads((APP / 'data/talk2.json').read_text('utf-8')); REAL = json.loads((APP / 'data/voices.json').read_text('utf-8'))['clips']
bare = lambda s: re.sub(r'[\u064B-\u0652\u0670]', '', s)
asked = lambda: [t.strip() for path, b in g.log if b and 'tts' in b.get('model', '') for t in b['input'][0]['content'][0]['text'].split('<long pause>')]
# the first n days of the course are behind him, the last of them so many days ago
BEHIND = """async ([n,back,parts])=>{const [m,c,{today}]=await Promise.all(['store','content','srs'].map(x=>import('/Arabic/js/'+x+'.js')));m.progress.items={};m.progress.parts={};m.progress.days={};
 c.days.slice(0,n).forEach((d,i)=>{const ago=back+n-1-i,at=Date.now()-ago*864e5;for(const x of [...d.s,...d.drill])m.progress.items[x.id]={b:4,due:today()+9,n:1,ok:1,h:[2],last:at};m.progress.parts[d.part.id]={at,score:2};m.progress.days[d.id]={start:today()-ago}});
 c.talks.flatMap(t=>t.p).slice(0,parts).forEach((p,i)=>{m.progress.parts[p.id]={at:Date.now()-(back+parts-1-i)*864e5,score:2}});m.progress.log=[{d:today()-back,at:Date.now(),min:14,n:20,ok:15,of:20}];await m.saveProgress()}"""
IDLE = "import('/Arabic/js/studio.js').then(m=>!m.studio.queue.ar.length&&!m.studio.queue.he.length&&!m.studio.coming.size&&!m.studio.busy.ar&&!m.studio.busy.he)"
SAY = "async ([ids,day])=>{const [{begin},c]=await Promise.all(['play','content'].map(x=>import('/Arabic/js/'+x+'.js')));window.LEFT=false;begin({steps:[{type:'drill',items:ids.map(i=>c.byId.get(i)),day:c.days.find(d=>d.id===day)}],day:c.days.find(d=>d.id===day),minutes:1},()=>{window.LEFT=true})}"
ok('the first day of week 2 is spoken by real people', all('ar:' + bare(x['ar']) in REAL for x in W2['days'][0]['drill']))
ok('and so is every sentence and part of the new interview', all('ar:' + bare(x['ar']) in REAL for p in T2['p'] for x in p['s']) and all(f"talk:{p['id']}" in REAL for p in T2['p']))
ok('the man who spoke too fast is gone', not any(v['p'] == 'tm' for v in REAL.values()) and len(json.loads((APP / 'data/compare.json').read_text('utf-8'))) == 13)
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, talk=True, mode='voice', knows=True); page.wait_for_selector('.sign')
    # the evening on which week 1 ends
    page.evaluate(BEHIND, [5, 0, 5]); page.reload(); says(page, 'שבוע 2 נפתח מחר'); t = page.inner_text('#app'); ok('the evening before', 'להתחיל את שבוע 2 כבר עכשיו' in t and 'להיום סיימת' in t); page.screenshot(path='/tmp/w_eve.png')
    # the next day
    page.evaluate(BEHIND, [5, 1, 5]); page.reload(); says(page, 'יום 1 מתוך 5, שבוע 2'); t = page.inner_text('#app')
    ok('the new day', all(x in t for x in ('ה-ק שנעלמת', '7 מילים בלי ה-ק', '8 משפטים חדשים', 'קטע 1 מהסיפור', 'חלק 1 מריאיון אמיתי', 'לקרוא את קטע 1'))); page.screenshot(path='/tmp/w_home.png')
    until(page, "import('/Arabic/js/studio.js').then(async m=>{const c=await import('/Arabic/js/content.js');return !m.studio.missing(c.dayClips(c.days[5])).length})", 200000)
    ok('Google is not asked for those seven words', not any(bare(x['ar']) in asked() for x in W2['days'][0]['drill'])); C = kv(page, 'clips'); ok('they are the real recordings', all(C['ar:' + bare(x['ar'])].get('real') for x in W2['days'][0]['drill']))
    page.goto(URL + '#/path'); page.wait_for_selector('.fold'); page.screenshot(path='/tmp/w_path.png', full_page=True); t = page.inner_text('#app'); ok('the road: week 2 is open, week 1 and its interview are one line each', 'יום 1: ה-ק שנעלמת' in t and 'שבוע 1: סיומות' in t and 'יום 1: המשפחה שלי' not in t and 'שבוע 3: עבר' in t and 'שבוע 2: ' in t)
    page.locator('.fold summary').first.click(); says(page, 'יום 1: המשפחה שלי'); page.screenshot(path='/tmp/w_path_open.png', full_page=True)
    page.goto(URL + '#/read'); says(page, 'הסיפור: מי מתקשר?'); page.screenshot(path='/tmp/w_read.png', full_page=True); t = page.inner_text('#app'); ok('reading: the new story, the new interview and the new sentences', 'בית ספר לכולם' in t and 'המשפטים של שבוע 2' in t and 'עוד לקריאה' in t)
    page.locator('.fold summary').first.click(); says(page, 'הסיפור: ההתחלה' if 'ההתחלה' in page.content() else 'המשפטים'); page.locator('.fold[open] a').first.click(); page.wait_for_selector('[data-w]'); ok('the first story can still be read', '#/read/w1.p1' in page.url)
    page.goto(URL + '#/read/w1.d5'); page.wait_for_selector('[data-w]'); ok('the days go on into the next week', 'לשבוע 2, יום 1' in page.inner_text('#app')); page.goto(URL + '#/read/w2.d1'); page.wait_for_selector('[data-w]'); page.screenshot(path='/tmp/w_day.png')
    page.locator('[data-act=open]').first.click(); page.wait_for_timeout(200); page.screenshot(path='/tmp/w_day_open.png'); page.locator('[data-w]').first.click(); says(page, 'כמה'); page.keyboard.press('Escape')
    page.goto(URL + '#/read/w2.p1'); page.wait_for_selector('[data-w]'); page.click('[data-act=all]'); page.wait_for_timeout(200); page.screenshot(path='/tmp/w_story.png', full_page=True)
    page.goto(URL + '#/settings'); says(page, 'של שבוע 2'); ok('the credit of the dictionary', 'Maknuune' in page.inner_text('#app')); page.screenshot(path='/tmp/w_settings.png', full_page=True)

    # verbs whose first sound is that of someone else are recorded once more, with all their vowels
    until(page, IDLE, 400000); W = [b for path, b in g.log if b and 'who' in ((((b.get('response_format') or {}).get('schema') or {}).get('items') or {}).get('properties') or {})]
    ok('verbs were checked, without a hint of what they should be', len(W) >= 1 and not any(re.search('[\u0600-\u06FF]', json.dumps(b['input'][0] if b['input'][0]['type'] == 'text' else '', ensure_ascii=False)) for b in W))
    KEYS = ['ar:' + (x.get('t') or bare(x['ar'])) for x in W2['days'][1]['drill']]; quiet(page)   # nothing else is recorded in the meantime
    page.evaluate("async (keys)=>{const [m,{studio}]=await Promise.all(['store','studio'].map(x=>import('/Arabic/js/'+x+'.js')));for(const k of keys){await m.clips.del(k);studio.have.delete(k)}await m.kv.del('redo')}", KEYS)
    n0, calls = len(g.log), []
    def who(n): calls.append(n); return ['he', 'you', 'he', 'we', 'you', 'he', 'you'][:n] if len(calls) == 1 else ['I'] * n
    g.who = who; page.evaluate("async ()=>{const [c,{studio}]=await Promise.all(['content','studio'].map(x=>import('/Arabic/js/'+x+'.js')));studio.want(c.dayClips(c.days[6]).filter(x=>x.who).slice(0,7),{front:true})}")
    until(page, IDLE, 60000); page.wait_for_timeout(1500); until(page, IDLE, 60000); page.wait_for_timeout(800); new = [t.strip() for path, b in g.log[n0:] if b and 'tts' in b.get('model', '') for t in b['input'][0]['content'][0]['text'].split('<long pause>')]
    print('  ', new, calls); C = kv(page, 'clips'); ok('the wrong one is recorded again, fully vowelled, and passes', new.count('بَشْرَب') == 1 and len(new) == 8 and calls == [7, 1] and not C[KEYS[0]].get('doubt') and C[KEYS[0]]['say'] == 'بَشْرَب')
    page.evaluate("async (k)=>{const m=await import('/Arabic/js/store.js');await m.clips.set(k,{...await m.clips.get(k),doubt:'נשמע כמו הוא או הם'})}", KEYS[0]); page.goto(URL + '#/settings'); page.wait_for_selector('[data-act=doubts]'); page.click('[data-act=doubts]'); says(page, 'נשמע כמו הוא או הם'); page.screenshot(path='/tmp/w_doubt.png'); page.keyboard.press('Escape')

    # answering: who is doing it
    D = [x['id'] for x in W2['days'][1]['drill']]; page.evaluate("import('/Arabic/js/store.js').then(async m=>{for(const k of Object.keys(m.progress.items))if(k.startsWith('w2.'))delete m.progress.items[k];await m.saveProgress()})")
    A = [dict(heard='אני שותה', kind='x', score=0, say=''), dict(heard='אתה שותה', heard2='היא שותה', kind='x', score=0, say=''), dict(heard='הוא שותה', heard2='אני שותה', kind='x', score=0, say=''), dict(heard='הוא שותה', kind='x', score=0, say=''), dict(heard='שותים', kind='answer', score=1, say='מי שותים? אנחנו.')]
    seq = iter(A); g.judge = lambda b: next(seq, dict(heard='די', kind='x', score=0, say='')); j0 = g.judged
    page.goto(URL + '#/path'); page.wait_for_selector('.fold'); page.evaluate(SAY, [D[:4], 'w2.d2']); page.evaluate(TRACE); says(page, 'ההתחלה של הפועל אומרת מי עושה'); page.screenshot(path='/tmp/w_intro.png'); until(page, "T.some(x=>x.includes('tell | w2.d2.w4')&&x.includes('['))", 90000); page.wait_for_timeout(400); page.screenshot(path='/tmp/w_tell.png')
    T = page.evaluate('T'); print('  ', *T[-14:], g.judged - j0, g.last[-700:], sep='\n   ') if '-v' in sys.argv else 0; marks = [x for x in T if ' tell | ' in x and '[' in x]; print('  ', *marks, sep='\n   ')
    ok('who is doing it decides, and either of two is enough', any('w2.d2.w1' in x and '[2,' in x for x in marks) and any('w2.d2.w2' in x and '[2,' in x for x in marks))
    ok('two transcripts that disagree on it: he is asked again', any('w2.d2.w3' in x and '[1.5,' in x or 'w2.d2.w3' in x and '[2,' in x for x in marks) and sum('listen | w2.d2.w3' in x for x in T) == 2)
    ok('the examiner is told what the drill is about', g.judged == j0 + 1 and 'beginning of the verb' in g.last and any('w2.d2.w4' in x and '[1,' in x for x in marks))
    until(page, "T.at(-1).includes('done')", 60000); page.click('[data-leave]')

    # a speaker who was taken out of the app
    page.evaluate("async ()=>{const m=await import('/Arabic/js/store.js'),r=await m.kv.get('real');r['ar:قدماء']='s-174.mp3?1';await m.kv.set('real',r);await m.clips.set('ar:قدماء',{key:'ar:قدماء',lang:'ar',text:'قدماء',say:'قدماء',real:'s-174.mp3?1',wav:new Blob(['x'])})}")
    page.goto(URL); page.reload(); page.wait_for_selector('.sign'); page.wait_for_timeout(500); ok('his recordings leave the phone too', 'ar:قدماء' not in kv(page, 'clips') and 'ar:قدماء' not in kv(page)['real'])
    # everything done
    page.evaluate(BEHIND, [10, 1, 10]); page.reload(); says(page, 'שבוע 2 הושלם'); page.screenshot(path='/tmp/w_done.png')
    for u in ('#/path', '#/read', '#/settings'): page.goto(URL + u); page.wait_for_selector('h1'); page.wait_for_timeout(300)
    page.goto(URL + '#/path'); page.wait_for_selector('.fold'); page.screenshot(path='/tmp/w_path_done.png', full_page=True)
    print('errors', [e for e in page.errors if 'Failed to load' not in e]); print('fails', fails); ctx.close()
sys.exit(1 if fails or [e for e in page.errors if 'Failed to load' not in e] else 0)
