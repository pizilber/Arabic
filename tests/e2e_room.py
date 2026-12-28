"""Room on the phone: what the settings show, what is thrown away, and one word that comes from two places."""
from harness import *
serve(); mic_file('/tmp/mic.wav'); g = Google(); g.speed = 1.6
ok = lambda name, v: print(('PASS ' if v else 'FAIL ') + name)
get = lambda page, js: page.evaluate("async()=>{const b=await import('/Arabic/js/bank.js'),m=await import('/Arabic/js/store.js'),{progress}=m,s=(await import('/Arabic/js/studio.js')).studio,DAY=864e5,rec=(key,days,n)=>m.clips.set(key,{key,lang:key.slice(0,2)==='he'?'he':'ar',text:key,size:'long',at:Date.now()-days*DAY,wav:new Blob([new Uint8Array(n)])});return " + js + '}')
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='voice', knows=True); page.wait_for_selector('[data-act=go]')
    until(page, "import('/Arabic/js/studio.js').then(m=>m.studio.have.size>60)", 90000)
    line = WEEK['days'][0]['s'][0]; mine = 'ar:' + (line.get('t') or re.sub('[\u064B-\u0652\u0670]', '', line['ar']))
    get(page, f"(async()=>{{const c=await m.clips.get({json.dumps(mine)});await m.clips.set(c.key,{{...c,at:Date.now()-90*DAY}});await rec('he:תיקון ישן',20,3e6);await rec('he:תיקון מהשבוע',3,3e6);await rec('ar:جملة قديمة',20,3e6);await rec('cmp:مرحبا',20,1e6)}})()")
    # his own words: two that the lessons teach too, one of them with a namesake, and one that is only spelled like a word of the lessons
    w = {'s': 20, 'd': 5, 'at': 1, 'due': 99999, 'n': 3, 'l': 0, 'first': 0}
    get(page, f"(async()=>{{await m.kv.set('bank',[{{id:'m:عشان',ar:'عشان',he:'כי, כדי ש'}},{{id:'m:دخل',ar:'دخل',he:'נכנס'}},{{id:'m:سير',ar:'سير',he:'חגורה'}}]);progress.words['m:عشان']={json.dumps(w)};progress.words['m:دخل']={json.dumps(w)};progress.words['m:سير']={json.dumps(w)};await m.saveProgress();await m.kv.del('tidy')}})()")
    before = get(page, 'm.room()'); ok('nothing is thrown away unless he asks for it', get(page, '[m.settings.tidy,m.settings.tidyDays]') == [False, 60])
    page.reload(); page.wait_for_selector('[data-act=go]')
    ok('his word and the word of the lessons are one', get(page, "b.bank.get('عشان').mine&&!b.bank.has('m:عشان')&&progress.words['عشان'].n===3&&!progress.words['m:عشان']"))
    ok('and that is saved', kv(page)['bank'][0]['id'] == 'عشان')
    ok('of two words with the same spelling, the one that means the same', get(page, "[...b.bank.values()].filter(w=>w.ar.replace(/[\u064B-\u0652]/g,'')==='دخل').map(w=>[w.he,!!w.mine,!!progress.words[w.id]]).sort()") == [['הכנסה', False, False], ['נכנס', True, True]])
    ok('and with another meaning it stays another word', get(page, "b.bank.get('m:سير').own&&!!progress.words['m:سير']&&!progress.words['سير']&&!b.bank.get('سير').mine"))

    # ---------- settings ----------
    page.goto(URL + '#/settings'); says(page, 'האפליקציה תופסת')
    sec = page.locator('section', has=page.locator('h2', has_text='מקום בטלפון')); t = sec.inner_text(); n = [int(x) for x in re.findall(r'^\s*(\d+) מגה', t, re.M)]; total = int(re.search(r'תופסת (\d+) מגה', t)[1])
    ok('the parts add up', abs(sum(n) - total) <= 3 and total >= before['by']['ar'] / 1e6 and not re.search('NaN|undefined|null', t))
    full = int(re.search(r'בערך (\d+) מגה', t)[1]); ok(f'and what is still to come ({total} MB now, {full} MB with everything)', full > total)
    # while Google records, the page is drawn again every few seconds
    get(page, '(s.queue={ar:[],he:[]},0)'); until(page, "import('/Arabic/js/studio.js').then(m=>!m.studio.busy.ar&&!m.studio.busy.he)"); page.wait_for_timeout(600)
    page.evaluate("[...document.querySelectorAll('h2')].find(h=>h.textContent==='מקום בטלפון').scrollIntoView({block:'center'})"); page.wait_for_timeout(200); page.screenshot(path='/tmp/room.png')
    page.wait_for_timeout(16000); ok('so old leftovers are still there', get(page, "(async()=>[await m.kv.get('tidy')??null,(await m.clips.keys()).includes('he:תיקון ישן')])()") == [None, True])
    page.click('[data-sw=tidy]'); page.wait_for_selector('[data-set=tidyDays]'); ok('two months, or as long as he likes', page.input_value('[data-set=tidyDays]') == '60'); page.wait_for_timeout(200); page.screenshot(path='/tmp/room_on.png')
    get(page, "(async()=>{const n=await import('/Arabic/js/need.js');await n.tidy(k=>k.startsWith('cmp:'));await m.kv.del('tidy')})()"); ok('nothing before its time', get(page, "m.clips.get('he:תיקון ישן')"))
    page.select_option('[data-set=tidyDays]', '14'); page.wait_for_timeout(200); page.reload(); page.wait_for_selector('nav a')
    until(page, "import('/Arabic/js/store.js').then(m=>m.clips.keys()).then(k=>!k.includes('he:תיקון ישן'))", 40000)
    k = get(page, 'm.clips.keys()')
    ok('old leftovers are gone', 'he:תיקון ישן' not in k and 'ar:جملة قديمة' not in k)
    ok('what is in use, or recent, stays', all(x in k for x in (mine, 'he:תיקון מהשבוע', 'cmp:مرحبا')))
    ok('only once a day', get(page, "(async()=>{await rec('he:עוד ישן',20,10);await (await import('/Arabic/js/need.js')).tidy(()=>false);return m.clips.get('he:עוד ישן')})()"))

    # ---------- a literary word ----------
    page.goto(URL + '#/words/all'); page.fill('#find', 'הכנה'); page.click('[data-word]'); t = page.inner_text('#sheet'); ok('a literary word says what is said every day', 'מילה ספרותית' in t and 'تَحْضير' in t); page.wait_for_timeout(300); page.screenshot(path='/tmp/lit.png')
    page.keyboard.press('Escape'); page.fill('#find', 'שולחן'); page.wait_for_timeout(100)
    page.fill('#find', 'תאומים'); page.click('[data-word]'); t = page.inner_text('#sheet'); ok('a spoken word does not', 'ספרותית' not in t and 'تَوم' in t and 'הקול: Google' in t); page.wait_for_timeout(300); page.screenshot(path='/tmp/tom.png')
    ok('no errors', not page.errors) or print(page.errors); ctx.close()
