"""Real speakers: used wherever a recording exists, and compared with Google side by side."""
from harness import *
serve(); mic_file('/tmp/mic.wav', lead=1.2, tail=1.4); g = Google(); g.speed = 1.8; fails = []
def ok(name, v):
    print(('PASS ' if v else 'FAIL ') + name)
    if not v: fails.append(name)
REAL = json.loads((APP / 'data/voices.json').read_text('utf-8'))['clips']; COMP = json.loads((APP / 'data/compare.json').read_text('utf-8'))
SPY = """async ()=>{const {player}=await import('/Arabic/js/player.js');window.K=[];const f=player.clip.bind(player);player.clip=(k,o)=>{K.push(k);return f(k,o)}}"""
bare = lambda s: re.sub(r'[\u064B-\u0652\u0670]', '', s)
said = lambda: [t.strip() for path, b in g.log if b and 'tts' in b.get('model', '') for t in b['input'][0]['content'][0]['text'].split('<long pause>')]
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='voice', knows=True)
    # a phone that already has Google's recording of a word a real speaker has said
    page.evaluate("import('/Arabic/js/store.js').then(m=>m.clips.set('ar:حابب',{key:'ar:حابب',lang:'ar',text:'حابب',say:'حابب',size:'word',wav:new Blob(['x'])}))"); page.reload()
    until(page, "!document.body.innerText.includes('מקליט את יום')&&!!document.querySelector('[data-act=go]:not([disabled])')", 120000)
    until(page, "import('/Arabic/js/studio.js').then(m=>!m.studio.queue.ar.length&&!m.studio.coming.size)", 120000)
    c = kv(page, 'clips'); mine = {k for k, v in c.items() if v.get('real')}
    ok(f'recordings of real speakers are on the phone ({len(mine)})', len(mine) >= 10 and all('ar:' + bare(x) in mine for x in ('شُغُل', 'حابِب', 'جامْعَة'))); print(sorted(mine))
    ok('and replace an older one by Google', c['ar:حابب']['real'] and c['ar:حابب']['wav'] > 1000)
    ok('Google is not asked for them', not any('ar:' + t in REAL for t in said()))
    # the drill opens with the bare word; after a miss it comes before the form
    page.evaluate(SPY); g.judge = lambda b: dict(heard='משהו אחר', kind='answer', score=0, say='לא.')
    page.click('[data-act=go]'); page.evaluate(TRACE); until(page, "K.filter(k=>k==='ar:شغلي').length>1", 40000); K = page.evaluate('K'); a = [k for k in K if k.startswith('ar:')]
    ok('the drill opens with the word itself, by a real speaker', a[:2] == ['ar:شغل', 'ar:شغلي']); ok('and repeats it after a miss', a[2:4] == ['ar:شغل', 'ar:شغلي'])
    leave(page)
    # reading: a tapped word
    n = len(g.log); page.goto(URL + '#/read/w1.d3'); page.wait_for_selector('[data-w]'); w = page.locator('[data-w]').filter(has_text=re.compile('^حابب$')).first; w.click(); says(page, 'דובר מלוד'); page.evaluate('K.length=0'); page.click('#sheet [data-act=w]'); until(page, "K.includes('ar:حابب')"); page.wait_for_timeout(700)
    ok('a tapped word says who speaks, and needs no request', len(g.log) == n); page.screenshot(path='/tmp/r_word.png'); page.keyboard.press('Escape')
    # one that is not on the phone yet plays even when Google's daily quota is used up
    page.evaluate("import('/Arabic/js/studio.js').then(m=>{m.studio.hold.ar=Date.now()+36e5})"); page.goto(URL + '#/read/w1.p1'); page.wait_for_selector('.sent [data-w], [data-w]'); page.wait_for_timeout(300)
    page.evaluate("Promise.all(['real','studio','content','store'].map(x=>import('/Arabic/js/'+x+'.js'))).then(async([r,{studio:s},c,m])=>{const k=[...document.querySelectorAll('[data-w]')].map(e=>c.wordClip(e.dataset.w).key).find(k=>r.real.has(k));s.have.delete(k);await m.clips.del(k)})")
    k = page.evaluate("Promise.all(['real','studio','content'].map(x=>import('/Arabic/js/'+x+'.js'))).then(([r,s,c])=>[...document.querySelectorAll('[data-w]')].findIndex(e=>{const k=c.wordClip(e.dataset.w).key;return r.real.has(k)&&!s.studio.have.has(k)}))"); n = len(g.log); page.evaluate('K.length=0')
    key = page.evaluate(f"import('/Arabic/js/content.js').then(c=>c.wordClip(document.querySelectorAll('[data-w]')[{k}].dataset.w).key)"); page.locator('[data-w]').nth(k).click(); page.wait_for_selector('#sheet [data-act=w]'); page.click('#sheet [data-act=w]'); until(page, f"K.includes({json.dumps(key, ensure_ascii=False)})", 5000)
    ok(f'a word that is not on the phone yet plays without Google ({key})', k >= 0 and len(g.log) == n); page.keyboard.press('Escape'); page.evaluate("import('/Arabic/js/studio.js').then(m=>{m.studio.hold.ar=0})")
    # a sentence by a real speaker, and changing one's mind about it
    page.evaluate("""async ()=>{const [{real},c,{studio},{soundsWrong}]=await Promise.all(['real','content','studio','reader'].map(x=>import('/Arabic/js/'+x+'.js')));const it=c.days[0].s[2],k=c.arKey(it);real.set(k,{...real.get('ar:حابب')});studio.have.delete(k);studio.want([{key:k,lang:'ar',text:'x',size:'long'}]);await new Promise(r=>setTimeout(r,900));window.KEY=k;soundsWrong(it)}"""); says(page, 'זו הקלטה של דובר מלוד'); page.screenshot(path='/tmp/r_flag.png'); page.click('#sheet [data-act=google]')
    until(page, "import('/Arabic/js/store.js').then(m=>m.clips.get(KEY)).then(c=>!!c&&!c.real)", 30000); ok('he can switch one sentence to Google', page.evaluate("import('/Arabic/js/store.js').then(m=>m.settings.skipReal.includes(KEY))"))
    # the comparison
    page.goto(URL + '#/'); page.wait_for_selector('a[href="#/compare"]'); page.click('a[href="#/compare"]'); page.wait_for_selector('[data-v=real]'); until(page, f"import('/Arabic/js/studio.js').then(m=>{json.dumps(['cmp:' + x['t'] for x in COMP], ensure_ascii=False)}.every(k=>m.studio.have.has(k)))", 90000)
    ok('Google records the same texts, without a stop in the middle', all(re.sub(r'\.+ ', '، ', x['t']) in said() for x in COMP) and not any(re.search(r'\.+ ', t) for t in said() if t.startswith(('حكى مع', 'خليها')))); page.evaluate('K.length=0'); page.click('[data-v=real]'); until(page, "document.querySelector('#cs').textContent.startsWith('דובר')", 5000, 40); page.screenshot(path='/tmp/r_cmp.png'); until(page, "document.querySelector('#cs').textContent===''", 8000, 40); page.click('[data-v=google]'); until(page, "K.length===2&&document.querySelector('#cs').textContent===''", 9000, 40)
    ok('each voice on its own', page.evaluate('K') == ['ar:' + COMP[0]['t'], 'cmp:' + COMP[0]['t']]); page.evaluate('K.length=0'); page.click('[data-m="2"]'); until(page, 'K.length===2', 9000); ok('the next one plays both, the real one first', page.evaluate('K') == ['ar:' + COMP[1]['t'], 'cmp:' + COMP[1]['t']])
    page.click('[data-act=prev]'); page.wait_for_timeout(100); ok('back to the previous one, with its mark', '1 מתוך' in page.inner_text('#app') and page.get_attribute('[data-m="2"]', 'aria-pressed') == 'true')
    # his own words: kept while typing, also when the sound is switched to slow or the mark comes at once
    page.fill('#vn', 'בסוף נשמע "מראו"'); page.click('[data-act=slow]'); page.wait_for_timeout(150); a = page.input_value('#vn'); page.click('[data-act=slow]'); page.click('[data-m="1"]'); page.wait_for_timeout(150); ok('a note is kept', a == 'בסוף נשמע "מראו"' and page.input_value('#vn') == '' and kv(page)['progress']['voiceNotes'] == {COMP[0]['t']: a}); page.click('[data-act=prev]'); page.wait_for_timeout(150); page.screenshot(path='/tmp/r_note.png', full_page=True); page.click('[data-m="1"]'); page.wait_for_timeout(150); page.click('[data-act=prev]'); page.wait_for_timeout(100); page.click('[data-m="1"]'); page.wait_for_timeout(100)
    page.fill('#vn', 'טיוטה'); page.goto(URL + '#/'); page.wait_for_selector('a[href="#/compare"]'); page.click('a[href="#/compare"]'); page.wait_for_selector('#vn'); ok('also when he leaves in the middle', page.input_value('#vn') == 'טיוטה' and '2 מתוך' in page.inner_text('#app')); page.fill('#vn', '')
    page.click('[data-act=list]'); says(page, 'להמשיך בהשוואה'); page.screenshot(path='/tmp/r_list.png', full_page=True); t = page.inner_text('#app'); ok('the list of what was marked', 'בסוף נשמע' in t and 'קצת אחר' in t); page.click('.rows [data-t]'); page.wait_for_selector('#vn'); ok('opens one of them again', page.input_value('#vn') == a); page.fill('#vn', a + '!'); page.click('[data-m="1"]'); says(page, 'להמשיך בהשוואה'); ok('and returns to the list', a + '!' in page.inner_text('#app')); page.click('[data-act=go]'); page.wait_for_selector('#vn'); ok('then goes on from where he stopped', '2 מתוך' in page.inner_text('#app'))
    for k in range(1, len(COMP)): page.wait_for_timeout(120); page.click(f'[data-m="{0 if k == 3 else 2}"]')
    says(page, 'להעתיק את התוצאות'); page.screenshot(path='/tmp/r_end.png'); t = page.inner_text('#app'); num = {g: sum(x['g'] == g for x in COMP) for g in 'sew'}; same = {g: sum(x['g'] == g and k not in (0, 3) for k, x in enumerate(COMP)) for g in 'sew'}; ok('the summary', f'במשפטים, Google נשמע אותו דבר ב-{same["s"]} מתוך {num["s"]}' in t and f'בביטויים, ב-{same["e"]} מתוך {num["e"]}' in t and f'במילים בודדות, ב-{num["w"]} מתוך {num["w"]}' in t and 'לא נשמע נכון' in t)
    page.click('[data-act=copy]'); page.wait_for_timeout(300); clip = page.evaluate('navigator.clipboard.readText()'); ok('results can be copied', COMP[3]['t'] in clip.split('\n')[3] and 'Kira' in clip and clip.endswith(f"הערות:\n- {COMP[0]['t']} (קצת אחר): {a}!")); print(clip)
    page.click('a[href="#/"]'); page.wait_for_selector('[data-act=go]'); ok('once done, the home screen no longer offers it', not page.query_selector('#app a[href="#/compare"]'))
    print('errors', [e for e in page.errors if 'Failed to load' not in e]); print('fails', fails); ctx.close()
