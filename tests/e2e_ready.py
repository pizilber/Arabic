"""Nothing is recorded only when he asks for it: every recording that can be heard anywhere in the app is in the plan. Every play button is pressed here."""
from harness import *
serve(); mic_file('/tmp/mic.wav'); g = Google()
ok = lambda name, v: print(('PASS ' if v else 'FAIL ') + name)
# all that is planned counts as recorded, and whatever else is asked for is written down
WATCH = '''async()=>{const [{studio:s},need,{player}]=await Promise.all(['studio','need','player'].map(x=>import('/Arabic/js/'+x+'.js')));
  for(const l of [s.queue,s.far])l.ar=l.he=[];const lack=window.LACK=new Map(),heard=window.HEARD=new Set(),miss=(k)=>{if(!s.have.has(k)&&k.startsWith('ar:'))lack.set(k,location.hash)};
  window.PLAN=()=>{for(const c of need.everything())s.have.add(c.key)};PLAN();
  s.bring=()=>{};s.run=()=>{};s.drift=()=>{};s.want=(l)=>{for(const c of l){miss(c.key);s.have.add(c.key)}};player.clip=async(k)=>{heard.add(k);miss(k)};player.he=async()=>{};
  window.tick=(n=0)=>new Promise(ok=>setTimeout(ok,n));window.press=async(css,root=document)=>{let n=0;for(const e of [...root.querySelectorAll(css)]){e.click();n++;await tick()}return n};
  window.go=async(h)=>{location.hash=h;await tick(60)};return need.everything().length}'''
# he has been through the whole course, and has begun with every word
VETERAN = '''async()=>{const [c,m,b,{today}]=await Promise.all(['content','store','bank','srs'].map(x=>import('/Arabic/js/'+x+'.js'))),t=today(),at=Date.now()-3*864e5;
  for(const d of c.days){m.progress.days[d.id]={at,score:2};m.progress.parts[d.part.id]={at,score:2};for(const x of [...d.s,...d.drill,...d.part.s])m.progress.items[x.id]={b:4,due:t+3,n:2,ok:2,h:[2,2],last:at}}
  for(const p of c.talks.flatMap(x=>x.p)){m.progress.parts[p.id]={at,score:2};for(const x of p.s)m.progress.items[x.id]={b:4,due:t+3,n:2,ok:2,h:[2,2],last:at}}
  [...b.bank.values()].forEach((w,i)=>{b.grade(w.id,3,t-40);b.grade(w.id,4,t-20);if(i%3===0)b.grade(w.id,3,t-1,true);for(const l of [m.progress.words,m.progress.say])if(l[w.id])l[w.id].due=t});await m.saveProgress()}'''
TEXTS = '''async()=>{const c=await import('/Arabic/js/content.js');let n=0;
  for(const id of [...c.days.flatMap(d=>[d.id,d.part.id]),...c.talks.flatMap(t=>t.p).map(p=>p.id)]){await go('#/read/'+id);await press('#app [data-act=one]');await press('#app [data-act=play]');
    for(const w of [...document.querySelectorAll('#app [data-w]')]){w.click();await press('#sheet [data-act=w]');await press('#sheet [data-act=s]');(await import('/Arabic/js/ui.js')).closeSheet();n++}}return n}'''
WORDS = '''async()=>{const b=await import('/Arabic/js/bank.js'),w=await import('/Arabic/js/words.js'),{closeSheet}=await import('/Arabic/js/ui.js');await go('#/words/all');
  for(const id of [...b.bank.keys()]){w.wordSheet(id);await press('#sheet [data-act=say]');await press('#sheet [data-act^=u]');await press('#sheet [data-way]');closeSheet()}return b.bank.size}'''
CARDS = '''async(n)=>{await go('#/words');await go('#/words/cards');let done=0,ex=0;for(let i=0;i<n;i++){if(await press('[data-act=more]')){await tick(60);continue}if(!await press('#keys [data-act=open]'))break;ex+=await press('#face [data-act=ex]');await press('#face [data-act=say]');await press('#face [data-way]');await press('#keys [data-g="3"]');await tick(5);done++}return [done,ex]}'''
STORIES = '''async()=>{const r=await (await fetch('data/roots.json')).json();let n=0;for(const s of r.s){await go('#/roots/'+s.id);n+=await press('#app [data-say]')+await press('#app [data-act=hear]')}return n}'''
GAMES = '''async()=>{const {GAMES}=await import('/Arabic/js/games.js');for(const x of GAMES){await go('#/words/'+x.id);await tick(300)}await go('#/path');return press('#app [data-play]')}'''
with sync_playwright() as p:
    for name, begin in (('new', None), ('veteran', VETERAN)):
        ctx, page = open_app(p, g); seed(page, talk=True, mode='voice', knows=True); page.wait_for_selector('[data-act=go]'); quiet(page)
        if begin: page.evaluate(begin); page.reload(); page.wait_for_selector('nav a'); quiet(page)
        print(name, 'planned', page.evaluate(WATCH)); lack = lambda: page.evaluate('[...LACK]')
        n = page.evaluate(TEXTS); ok(f'{name}: {n} words and all sentences in the texts', n > 700 and not lack()); print('  ', lack()[:5])
        n = page.evaluate(WORDS); ok(f'{name}: {n} words of the bank, their sentences and what else is said', n > 400 and not lack()); print('  ', lack()[:5])
        n = page.evaluate(CARDS, 60); ok(f'{name}: {n[0]} cards, {n[1]} sentences on them', n[0] > 5 and not lack()); print('  ', lack()[:5])
        n = page.evaluate(STORIES); ok(f'{name}: {n} words in the stories', n > 60 and not lack()); print('  ', lack()[:5])
        n = page.evaluate(GAMES); ok(f'{name}: the games and the path', not lack()); print('  ', lack()[:5], n)
        # every step of every lesson
        n = page.evaluate("""async()=>{const [c,{studio:s},{plan}]=await Promise.all(['content','studio','srs'].map(x=>import('/Arabic/js/'+x+'.js')));const l=[...c.byId.values()].filter(x=>x.ar);return [l.length,l.filter(x=>!s.have.has(c.itemClips(x)[0].key)).length]}"""); ok(f'{name}: {n[0]} items of the lessons', n[0] > 300 and n[1] == 0)
        # a word of his own, and one from a story
        page.evaluate("go('#/words/all')"); page.click('[data-act=add]'); page.fill('#na', 'مغسلة'); page.fill('#nh', 'כיור'); page.click('#nw button[type=submit]'); page.wait_for_timeout(400)
        ok(f'{name}: a word that he adds is planned at once', page.evaluate("import('/Arabic/js/studio.js').then(({studio:s})=>[...s.queue.ar,...s.far.ar].some(c=>c.key==='ar:مغسلة'))"))
        print('   heard', page.evaluate('HEARD.size')); ok(f'{name}: no errors', not page.errors); print(page.errors[:3]); ctx.close()
