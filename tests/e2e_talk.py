"""Real interviews: only for reading, sentence by sentence, in the voice of the speaker. Nothing of them is studied by ear."""
from harness import *
serve(); mic_file('/tmp/mic.wav', lead=1.2, tail=1.4); g = Google(); g.speed = 1.8; fails = []
def ok(name, v):
    print(('PASS ' if v else 'FAIL ') + name)
    if not v: fails.append(name)
TALKS = [json.loads((APP / f'data/talk{n}.json').read_text('utf-8')) for n in (1, 2)]; REAL = json.loads((APP / 'data/voices.json').read_text('utf-8'))['clips']
bare = lambda s: re.sub(r'[\u064B-\u0652\u0670]', '', s)
said = lambda: [t.strip() for path, b in g.log if b and 'tts' in b.get('model', '') for t in b['input'][0]['content'][0]['text'].split('<long pause>')]
SPY = """async ()=>{const {player}=await import('/Arabic/js/player.js');window.K=[];const f=player.clip.bind(player);player.clip=(k,o)=>{K.push(k);return f(k,o)}}"""
P1 = TALKS[0]['p'][0]; lines = lambda p: ['real:' + bare(x['ar']) for x in p['s']]
ok('every sentence has a recording', all(k in REAL for t in TALKS for p in t['p'] for k in lines(p)))
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='voice', knows=True); page.wait_for_selector('.sign')
    # a phone from before version 16, where parts of the interview were a step of the daily lesson: one was heard, and its sentences are due
    page.evaluate("""async()=>{const [m,c,{today}]=await Promise.all(['store','content','srs'].map(x=>import('/Arabic/js/'+x+'.js'))),p=c.talks[0].p[0];m.progress.parts[p.id]={at:Date.now()-864e5,score:2};for(const x of p.s)m.progress.items[x.id]={b:0,due:today(),n:1,ok:0,h:[0],last:Date.now()-864e5};await m.saveProgress()}"""); page.reload(); page.wait_for_selector('[data-act=go]')
    t = page.inner_text('#app'); steps = page.evaluate("import('/Arabic/js/srs.js').then(m=>m.plan().steps.map(s=>s.type).join())"); ok('the lesson has neither a new part of it nor a review', 'ריאיון' not in t and 'חזר' not in t and steps == 'drill,new'); page.screenshot(path='/tmp/t_home.png')
    page.goto(URL + '#/path'); page.wait_for_selector('.seg'); t = page.inner_text('#app'); ok('nor does the road', 'ריאיון' not in t and 'צריך עוד חזרה' not in t)
    page.goto(URL + '#/'); until(page, "import('/Arabic/js/studio.js').then(m=>!m.studio.queue.ar.length&&!m.studio.queue.he.length&&!m.studio.coming.size)", 240000)
    ok('Google is not asked for its sentences', not any(bare(x['ar']) in said() for t in TALKS for q in t['p'] for x in q['s'])); C = kv(page, 'clips'); ok('they are on the phone, in the voice of the speaker', all(C[k].get('real') for t in TALKS for q in t['p'] for k in lines(q)))
    ok('whole parts and pieces of sentences stay out of it', not any(k.startswith(('talk:', 'cut:')) for k in C))
    # reading
    page.goto(URL + '#/read'); says(page, 'ריאיון אמיתי: איך גדלנו'); page.screenshot(path='/tmp/t_read.png', full_page=True); n = len(g.log); page.goto(URL + '#/read/t1.p1'); page.wait_for_selector('[data-w]'); page.evaluate(SPY)
    ok('a part, and whose voice it is', 'ריאיון, חלק 1' in page.inner_text('h1') and page.inner_text('.src').startswith('שיחה אמיתית: אישה פלסטינית')); page.click('[data-act=play]'); page.wait_for_timeout(700); page.screenshot(path='/tmp/t_part.png'); ok('the sentence that is heard is marked', bool(page.query_selector('.text span.on')))
    until(page, f"K.length==={len(P1['s'])}", 60000); page.wait_for_timeout(300); ok('it is heard from beginning to end, as it was spoken', page.evaluate('K') == lines(P1)); page.click('[data-act=play]'); page.wait_for_timeout(200)
    page.locator('[data-w]').filter(has_text=re.compile('^أنفار$')).first.click(); says(page, 'נפשות'); page.evaluate('K.length=0'); page.click('#sheet [data-act=s]'); until(page, 'K.length>0'); ok('from a word to its sentence', page.evaluate('K[0]') == lines(P1)[0]); page.screenshot(path='/tmp/t_word.png'); page.keyboard.press('Escape'); page.mouse.click(196, 30); page.wait_for_timeout(300)
    page.click('[data-act=all]'); says(page, P1['s'][0]['he']); t = page.inner_text('#app'); ok('meaning and notes', 'רבים של' in t and 'לחלק 2' in t); page.screenshot(path='/tmp/t_all.png', full_page=True)
    # what he has read counts apart, and never comes back by ear
    page.click('[data-act=answer]'); page.click('[data-act=y]'); page.wait_for_timeout(300); pr = kv(page)['progress']; ok('a part that he understood is marked as read', pr['reads'] == {'t1.p1': 0.5} and page.evaluate("import('/Arabic/js/srs.js').then(m=>m.plan().steps.map(s=>s.type).join())") == 'drill,new')
    page.evaluate("import('/Arabic/js/store.js').then(async m=>{for(const i of [1,2,3,4,5])m.progress.reads['t1.p'+i]=1;await m.saveProgress()})"); page.goto(URL + '#/read'); page.reload(); says(page, 'ריאיון אמיתי: בית ספר לכולם'); t = page.inner_text('#app'); ok('after the last part the next interview opens', t.index('בית ספר לכולם') < t.index('המשפטים של שבוע') < t.index('איך גדלנו'))
    print('errors', [e for e in page.errors if 'Failed to load' not in e]); print('fails', fails); ctx.close()
sys.exit(1 if fails or [e for e in page.errors if 'Failed to load' not in e] else 0)
