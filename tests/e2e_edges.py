"""What can happen in the middle of a lesson: a call, the buttons of an earphone, a microphone that goes silent or was never allowed, and nobody there any more."""
from harness import *
SWAP['js/session.js'] = [('GONE = 15 * 60000', 'GONE = 11000')]
serve(); g = Google(); g.speed = 1.5; fails = []
def ok(name, v):
    print(('PASS ' if v else 'FAIL ') + name, flush=True)
    if not v: fails.append(name)
EARPHONE = "(()=>{const H=window.H={},f=MediaSession.prototype.setActionHandler;MediaSession.prototype.setActionHandler=function(a,h){H[a]=h;return f.call(this,a,h)}})()"
view = lambda page, what: page.evaluate(SESSION % what); last = lambda page, t, ms=8000: until(page, f"T.at(-1).includes({json.dumps(t)})", ms, 40); W = lambda n: f'w1.d1.w{n}'
MIC = "import('/Arabic/js/mic.js').then(m=>%s)"
with sync_playwright() as p:
    ctx, page = open_app(p, g, voice=0); ctx.add_init_script(EARPHONE); seed(page, mode='voice'); page.wait_for_selector('[data-act=go]'); until(page, "!document.body.innerText.includes('מקליט את יום')", 120000)
    # without his words there is nothing to listen to
    page.click('[data-act=go]'); page.evaluate(TRACE); at(page, 'wait', W(1)); ok('without his words only the buttons, and no microphone', not view(page, 'v.voice') and not page.evaluate(MIC % 'm.mic.open') and 'הקש "אוקיי"' in page.inner_text('#status')); page.screenshot(path='/tmp/y_keys.png')
    page.click('[data-k=okay]'); at(page, 'mark'); page.wait_for_timeout(400); page.click('[data-k=right]'); at(page, 'wait', W(2)); ok('which do everything', kv(page)['progress']['items'][W(1)]['h'] == [2]); leave(page)
    knows_him(page); page.reload(); page.wait_for_selector('[data-act=go]:not([disabled])'); page.click('[data-act=go]'); page.evaluate(TRACE); at(page, 'wait'); ok('with them it listens', view(page, 'v.voice') and page.evaluate(MIC % 'm.mic.open'))

    # a call or an unplugged earphone
    heard(page, 'again'); last(page, 'play | '); page.evaluate("import('/Arabic/js/player.js').then(m=>m.player.el.pause())"); page.wait_for_timeout(300); ok('sound stopped by the phone stops the lesson', view(page, 'v.paused')); page.click('[data-k=go]'); at(page, 'wait'); ok('and it goes on afterwards', True)
    page.evaluate("import('/Arabic/js/player.js').then(m=>m.player.bed.pause())"); page.wait_for_timeout(1500); ok('the quiet bed restarts by itself', page.evaluate("import('/Arabic/js/player.js').then(m=>!m.player.bed.paused)"))
    # the buttons of an earphone, and of the lock screen
    i = view(page, 'v.item.id'); page.evaluate('H.pause()'); page.wait_for_timeout(150); a = view(page, 'v.paused'), page.evaluate('navigator.mediaSession.playbackState'); page.evaluate('H.play()'); at(page, 'wait', i); ok('pause and play', a == (True, 'paused') and page.evaluate('navigator.mediaSession.playbackState') == 'playing')
    n = len(page.evaluate('T')); page.evaluate('H.previoustrack()'); until(page, f"T.length>{n}&&T.slice({n}).some(x=>x.includes('play | '))", 3000); at(page, 'wait', i); page.evaluate('H.nexttrack()'); at(page, 'mark', i); page.wait_for_timeout(400); page.evaluate('H.nexttrack()'); until(page, SESSION % f"v.item.id!=={json.dumps(i)}", 4000, 40); ok('back plays it again, and next gives the answer and then goes on without a mark', kv(page)['progress']['items'][i]['h'] == [])

    # the microphone goes silent. It is opened again, and when that does not help the buttons are left
    page.evaluate(MIC % '{m.mic.node.port.onmessage=null}'); t0 = time.time(); page.evaluate("window.N=0"); until(page, "import('/Arabic/js/mic.js').then(m=>!!m.mic.node.port.onmessage)", 12000); page.wait_for_timeout(300); at(page, 'wait'); ok(f'a silent microphone is opened again ({time.time() - t0:.0f} s)', view(page, 'v.voice') and page.evaluate(MIC % 'm.mic.open') and view(page, 'v.trouble') is None)
    heard(page, 'again'); page.evaluate("()=>{window.NOMIC='NotReadableError'}"); page.evaluate(MIC % '{m.mic.node.port.onmessage=null}'); until(page, SESSION % '!v.voice', 12000); until(page, "document.body.innerText.includes('ממשיכים עם הכפתורים')", 3000); page.screenshot(path='/tmp/y_lost.png'); page.click('[data-k=okay]'); at(page, 'mark'); ok('and when that fails he is told, and the buttons go on', not page.evaluate(MIC % 'm.mic.open')); page.evaluate('window.NOMIC=null')
    # nobody there any more
    page.wait_for_selector('[data-leave]', timeout=20000); ok('after a long silence the lesson ends by itself, and what he did is kept', 'עצרת באמצע' in page.inner_text('#app') and len(kv(page)['progress']['log']) >= 2); page.click('[data-leave]')
    page.wait_for_selector('[data-act=go]:not([disabled])'); page.click('[data-act=go]'); at(page, 'wait'); heard(page, 'stop'); page.wait_for_timeout(200); a = view(page, 'v.paused'); page.wait_for_selector('.home [data-act=go], [data-leave]', timeout=20000); ok('also after "עצור"', a and not page.evaluate(MIC % 'm.mic.open')); page.click('[data-leave]') if page.query_selector('[data-leave]') else None

    # no permission for the microphone
    page.wait_for_selector('[data-act=go]:not([disabled])'); page.evaluate("()=>{window.NOMIC='NotAllowedError'}"); page.click('[data-act=go]'); at(page, 'wait'); t = page.inner_text('body'); page.screenshot(path='/tmp/y_deny.png'); ok('no microphone: he is told, and goes on with the buttons', 'אין הרשאה למיקרופון' in t and not view(page, 'v.voice')); page.click('[data-k=okay]'); at(page, 'mark'); ok('which work', True); leave(page)
    # a question without a microphone
    page.click('[data-act=go]'); at(page, 'wait'); page.click('[data-k=ask]'); page.wait_for_timeout(700); at(page, 'wait'); ok('nor does a question hang', 'אין הרשאה למיקרופון' in page.inner_text('body')); leave(page)
    print('errors', [e for e in page.errors if 'Failed to load' not in e]); print('fails', fails); ctx.close()
sys.exit(1 if fails or [e for e in page.errors if 'Failed to load' not in e] else 0)
