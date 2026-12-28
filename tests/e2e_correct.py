"""Marks he takes back by voice, also where one part of the session ends and the next begins."""
from harness import *
serve(); mic_file('/tmp/mic.wav', lead=1.2, tail=1.4); g = Google(); g.speed = 1.8
fails = []
def ok(name, v):
    print(('PASS ' if v else 'FAIL ') + name)
    if not v: fails.append(name)
A = lambda heard, kind='answer', score=0, say='': dict(heard=heard, kind=kind, score=score, say=say)
R = A('נכון מאוד', 'answer', 2); W = A('משהו אחר', 'answer', 0, 'לא זה.'); NO = A('')
item = lambda i: next(x for d in WEEK['days'] for x in d['drill'] + d['s'] if x['id'] == i)
says_it = lambda i: A(item(i)['he'])
PLAN = """async (steps)=>{const [{begin},c,s]=await Promise.all(['play','content','store'].map(x=>import('/Arabic/js/'+x+'.js')));
 s.progress.items={};s.progress.parts={};s.progress.log=[];
 begin({steps:steps.map(([type,ids])=>({type,items:ids.map(i=>c.byId.get(i)),day:c.days[0]})),minutes:1},()=>{window.LEFT=true})}"""
def play(page, steps, script):
    seq = iter(script); left = []
    def judge(b):
        try: return next(seq)
        except StopIteration: left.append(1); return R
    g.judge = judge; g.judged = 0
    page.evaluate(PLAN, steps); page.evaluate(TRACE)
    until(page, "!!document.querySelector('[data-leave]')", 120000)
    T = page.evaluate('T'); marks = {k: v['h'] for k, v in kv(page)['progress']['items'].items() if v['h']}
    seen = [x.split(' ', 1)[1].split(' | ') for x in T]; order = []
    for x in seen:
        if x[0] in ('play', 'tell') and len(x) > 2 and (x[0] == 'play' or 'shown' in x) and (not order or order[-1] != (x[0], x[1], x[2])): order.append((x[0], x[1], x[2]))
    pos = page.evaluate("document.body.innerText"); page.click('[data-leave]')
    return marks, order, sum(1 for _ in seq), len(left), T
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='voice', knows=True)
    until(page, "!document.body.innerText.includes('מקליט את יום')&&!!document.querySelector('[data-act=go]:not([disabled])')", 90000)
    page.evaluate('window.LEFT=false'); record(page, 'w1.d1.s1', 'w1.d1.s3', 'w1.d1.s4', 'w1.p1'); quiet(page)

    # the last word of the drill, taken back while the first sentence is being asked
    m, o, rest, extra, T = play(page, [['drill', ['w1.d1.w1']], ['new', ['w1.d1.s1']]], [says_it('w1.d1.w1'), A('טעיתי'), NO, R, says_it('w1.d1.w1')])
    ok('"טעיתי" reaches back into the previous part', m == {'w1.d1.w1': [0, 2], 'w1.d1.s1': [2]} and rest == extra == 0)
    ok('explained, then the current sentence again, then a second round', [x for x in o if x[1] != 'w1.d1.s1'] == [('play', 'w1.d1.w1', 'drill'), ('tell', 'w1.d1.w1', 'drill'), ('tell', 'w1.d1.w1', 'drill'), ('play', 'w1.d1.w1', 'retry'), ('tell', 'w1.d1.w1', 'retry')][:len([x for x in o if x[1] != 'w1.d1.s1'])] and ('play', 'w1.d1.w1', 'retry') in o)
    ok('he hears why', any('סימנתי שטעית' in x for x in T))

    # taken back only when the last round has begun: it joins that round
    m, o, rest, extra, T = play(page, [['drill', ['w1.d1.w1', 'w1.d1.w2']]], [W, NO, says_it('w1.d1.w2'), A('טעיתי'), NO, says_it('w1.d1.w1'), says_it('w1.d1.w2')])
    ok('taken back during the last round, it still returns', m == {'w1.d1.w1': [0, 2], 'w1.d1.w2': [0, 2]} and rest == extra == 0 and o[-2:] == [('play', 'w1.d1.w2', 'retry'), ('tell', 'w1.d1.w2', 'retry')])

    # "I was right", after the app has moved on: marked, the current item starts over, no second round for the corrected one
    m, o, rest, extra, T = play(page, [['drill', ['w1.d1.w1', 'w1.d1.w2']]], [W, NO, A('צדקתי'), says_it('w1.d1.w2')])
    ok('"צדקתי" about the previous item', m == {'w1.d1.w1': [2], 'w1.d1.w2': [2]} and rest == extra == 0 and not any(x[2] == 'retry' for x in o))
    ok('and the current one is heard again without a penalty', o.count(('play', 'w1.d1.w2', 'drill')) == 1 and sum('play | w1.d1.w2' in x for x in T) == 2)

    # "I was right" in the last round, about the item that is being repeated
    m, o, rest, extra, T = play(page, [['drill', ['w1.d1.w1', 'w1.d1.w2', 'w1.d1.w3']]], [W, NO, W, NO, W, NO, A('צדקתי'), says_it('w1.d1.w1'), says_it('w1.d1.w2')])
    ok('a corrected item is dropped from the last round', m == {'w1.d1.w1': [0, 2], 'w1.d1.w2': [0, 2], 'w1.d1.w3': [2]} and rest == extra == 0 and not any(x[1:] == ('w1.d1.w3', 'retry') for x in o))

    # during the question about the story
    m, o, rest, extra, T = play(page, [['new', ['w1.d1.s1']], ['story', ['w1.p1']]], [R, A('טעיתי'), NO, R])
    ok('"טעיתי" at the story question: explained, then the passage again', m == {'w1.d1.s1': [0]} and rest == extra == 0 and o[-2:] == [('play', 'w1.p1', 'story'), ('tell', 'w1.p1', 'story')])

    # nothing to correct yet; "no, I was right" flips; "you were wrong" flips; twice unclear
    m, o, rest, extra, T = play(page, [['drill', ['w1.d1.w1', 'w1.d1.w2', 'w1.d1.w3']]], [A('טעיתי'), says_it('w1.d1.w1'), A('לא, טעיתי'), A('לא, צדקתי'), says_it('w1.d1.w2'), dict(A('העבודה שלו'), heard2='העבודה שלי'), dict(A('העבודה שלי'), heard2='העבודה שלו')])
    ok('nothing to take back on the first item; a flip and its reverse; unclear twice returns tomorrow', m == {'w1.d1.w1': [2], 'w1.d1.w2': [2], 'w1.d1.w3': [1.5]} and rest == extra == 0 and g.judged == 0)
    if fails: print(m, o, rest, extra)

    # sentences: the examiner finds the two transcripts contradictory
    U = dict(A('אחותי גדולה ממני', 'unclear'), heard2='אחותי גדולה ממנו')
    m, o, rest, extra, T = play(page, [['new', ['w1.d1.s3', 'w1.d1.s4']]], [U, R, U, U, NO, R])
    ok('a sentence that stays unclear is explained and returns', m == {'w1.d1.s3': [2], 'w1.d1.s4': [1, 2]} and rest == extra == 0 and 'asked to repeat' not in g.last)
    if fails: print(m, o, rest, extra)
    print('errors', [e for e in page.errors if 'Failed to load' not in e]); print('fails', fails); ctx.close()
