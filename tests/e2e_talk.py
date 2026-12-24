"""A real interview: one part a day, sentence by sentence, and then as it was spoken."""
from harness import *
serve(); mic_file('/tmp/mic.wav', lead=1.2, tail=1.4); g = Google(); g.speed = 1.8; fails = []
def ok(name, v):
    print(('PASS ' if v else 'FAIL ') + name)
    if not v: fails.append(name)
TALK = json.loads((APP / 'data/talk1.json').read_text('utf-8')); REAL = json.loads((APP / 'data/voices.json').read_text('utf-8'))['clips']
bare = lambda s: re.sub(r'[\u064B-\u0652\u0670]', '', s)
said = lambda: [t.strip() for path, b in g.log if b and 'tts' in b.get('model', '') for t in b['input'][0]['content'][0]['text'].split('<long pause>')]
SPY = """async ()=>{const {player}=await import('/Arabic/js/player.js');window.K=[];const f=player.clip.bind(player);player.clip=(k,o)=>{if(!k.startsWith('he:'))K.push(k);return f(k,o)}}"""
DAY1 = """async (back)=>{const [m,c,{today}]=await Promise.all(['store','content','srs'].map(x=>import('/Arabic/js/'+x+'.js')));const d=c.week.days[0],at=Date.now()-back*864e5;
 for(const x of [...d.s,...d.drill])m.progress.items[x.id]={b:4,due:today()+9,n:1,ok:1,h:[2],last:at};m.progress.parts[d.part.id]={at,score:2};m.progress.days[d.id]={start:today()-back};await m.saveProgress()}"""
P1, P2 = TALK['p'][0], TALK['p'][1]; lines = lambda p: ['ar:' + bare(x['ar']) for x in p['s']]
ok('every sentence and every part has a recording', all(k in REAL for p in TALK['p'] for k in lines(p) + [f"talk:{p['id']}"] + [f['k'] for x in p['s'] for f in x['f'] if 'k' in f]))
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, talk=True, mode='voice', knows=True); page.wait_for_selector('.sign'); page.evaluate(DAY1, 0); page.reload()
    says(page, 'ריאיון אמיתי, חלק 1 מתוך 5'); t = page.inner_text('#app'); ok('with the lesson behind him, the home screen offers the interview', 'חלק 1 מריאיון אמיתי' in t and 'דקות' in t); page.screenshot(path='/tmp/t_home.png')
    until(page, "import('/Arabic/js/studio.js').then(m=>!m.studio.queue.ar.length&&!m.studio.queue.he.length&&!m.studio.coming.size)", 240000)
    ok('Google records only the highlighted words', not any(bare(x['ar']) in said() for q in TALK['p'] for x in q['s']) and bare(P1['s'][0]['f'][0]['ar']) in said() and P1['s'][0]['he'] in said() and not any(x.startswith('t1.') for x in said()))
    n = {'judge': 0}
    def judge(b): n['judge'] += 1; return dict(heard='לא יודע מה', kind='answer', score=0, say='לא בדיוק.') if n['judge'] == 1 else dict(heard='תשובה', kind='answer', score=2, say='')
    g.judge = judge; page.evaluate(SPY); page.click('[data-act=go]'); page.evaluate(TRACE)
    says(page, 'עכשיו ריאיון אמיתי'); until(page, "T.some(x=>x.includes('listen | t1.p1.s1'))"); page.screenshot(path='/tmp/t_hear.png'); until(page, "T.some(x=>x.includes('tell | t1.p1.s1'))"); page.wait_for_timeout(500); page.screenshot(path='/tmp/t_line.png')
    until(page, "T.some(x=>x.includes('ask | t1.p1'))", 90000); page.screenshot(path='/tmp/t_ask.png'); until(page, "T.at(-1).includes('done')", 60000); T = page.evaluate('T'); K = page.evaluate('K'); L = lines(P1)
    seq = [k for i, k in enumerate(K) if k in L + ['talk:t1.p1'] and (i == 0 or K[i - 1] != k)]; print('  ', seq)
    ok('each sentence, once more what he missed, then the whole part in one go', seq[0] == L[0] and L[1] in seq and seq[-2:] == [L[0], 'talk:t1.p1'])
    ok('with a word before it', any('ועכשיו הכול ברצף' in x for x in T) and any('חוזרים על מה שלא היה ברור' in x for x in T))
    ok('the voice of the speaker, not of Google', all(kv(page, 'clips')[k].get('real') for k in L + ['talk:t1.p1']))
    pr = kv(page)['progress']; ok('sentences are marked for review like any other', pr['items']['t1.p1.s1']['b'] == 0 and pr['items']['t1.p1.s2']['b'] == 2 and pr['parts']['t1.p1']['score'] == 2)
    page.screenshot(path='/tmp/t_end.png'); page.click('[data-leave]'); page.wait_for_selector('.sign'); ok('the next part waits for tomorrow', 'מריאיון' not in page.inner_text('#app') and 'להיום סיימת' in page.inner_text('#app'))
    # tomorrow
    page.evaluate("import('/Arabic/js/store.js').then(async m=>{for(const x of Object.values(m.progress.parts))x.at-=864e5;for(const x of Object.values(m.progress.items)){x.due--;x.last-=864e5}for(const x of Object.values(m.progress.days))x.start--;await m.saveProgress()})"); page.reload()
    says(page, 'חלק 2 מריאיון אמיתי'); t = page.inner_text('#app'); ok('the next day: a review of what was missed, the lesson, and part 2', 'חזרה אחת' in t and '8 משפטים חדשים' in t); page.screenshot(path='/tmp/t_day2.png')
    # reading
    page.goto(URL + '#/read'); says(page, 'ריאיון אמיתי: איך גדלנו'); page.screenshot(path='/tmp/t_read.png', full_page=True); page.goto(URL + '#/read/t1.p1'); page.wait_for_selector('[data-w]'); page.locator('[data-w]').filter(has_text=re.compile('^أنفار$')).first.click(); says(page, 'נפשות'); page.screenshot(path='/tmp/t_word.png'); page.keyboard.press('Escape'); page.mouse.click(196, 30); page.wait_for_timeout(300)
    page.click('[data-act=all]'); says(page, P1['s'][0]['he']); t = page.inner_text('#app'); ok('reading: words, meaning and notes', 'רבים של' in t and 'לחלק 2' in t); page.screenshot(path='/tmp/t_part.png', full_page=True)
    page.goto(URL + '#/path'); page.wait_for_selector('.rows'); page.screenshot(path='/tmp/t_path.png', full_page=True)
    print('errors', [e for e in page.errors if 'Failed to load' not in e]); print('fails', fails); ctx.close()
