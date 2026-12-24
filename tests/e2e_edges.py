from harness import *
serve(); mic_file('/tmp/mic.wav'); g = Google(); g.speed = 1.5
ok = lambda name, v: print(('PASS ' if v else 'FAIL ') + name)
A = lambda k, s=0, h='', say='': dict(heard=h, kind=k, score=s, say=say)
with sync_playwright() as p:
    ctx, page = open_app(p, g); seed(page, mode='voice', knows=False)
    until(page, "!document.body.innerText.includes('מקליט את יום')&&!!document.querySelector('[data-act=go]:not([disabled])')", 90000)
    seq = iter([A('repeat', h='شغلي'), A('answer', 0, 'הבית שלי', 'זו העבודה ולא הבית.')]); g.judge = lambda b: next(seq, A('answer', 2, 'כן'))
    page.click('[data-act=go]'); page.evaluate(TRACE); until(page, "T.some(x=>x.includes('אחרי הצליל'))", 5000); ok('first session explains itself', True)
    until(page, "T.at(-1).includes('[0,')", 40000); ok('repeating the Arabic is followed by "and what does it mean"', len([t for t in page.evaluate('T') if 'listen | w1.d1.w1' in t]) == 2); page.screenshot(path='/tmp/y_over.png')
    page.click('[data-k=got]'); until(page, "T.some(x=>x.includes('w1.d1.w2'))", 4000); page.wait_for_timeout(300); ok('his word overrides the examiner', kv(page)['progress']['items']['w1.d1.w1']['h'] == [2])
    # a call or an unplugged earphone
    until(page, "T.at(-1).includes('play | w1.d1.w3')", 30000); page.evaluate("import('/Arabic/js/player.js').then(m=>m.player.el.pause())"); page.wait_for_timeout(400)
    ok('sound stopped by the phone pauses the session', page.evaluate("import('/Arabic/js/play.js').then(m=>m.session.view.paused)")); page.click('[data-k=toggle]'); until(page, "T.at(-1).includes('listen | w1.d1.w3')", 8000); ok('and it goes on afterwards', True)
    page.evaluate("import('/Arabic/js/player.js').then(m=>m.player.bed.pause())"); page.wait_for_timeout(1500); ok('the quiet bed restarts by itself', page.evaluate("import('/Arabic/js/player.js').then(m=>!m.player.bed.paused)"))
    # spoken stop
    g.judge = lambda b: A('stop', h='מספיק להיום'); says(page, 'עצרת באמצע', 30000); ok('spoken stop ends the session', True); ok('microphone released', page.evaluate("import('/Arabic/js/mic.js').then(m=>!m.mic.open)")); page.click('[data-leave]')
    page.wait_for_selector('[data-act=go]'); g.judge = None; page.click('[data-act=go]'); page.evaluate(TRACE); page.wait_for_timeout(2500); ok('explanation is not repeated', not any('אחרי הצליל' in t for t in page.evaluate('T')))
    page.evaluate("navigator.mediaSession.metadata.title") ; print('media session', page.evaluate("[navigator.mediaSession.metadata.title,navigator.mediaSession.playbackState]"))
    print('errors', page.errors); ctx.close()
    # no permission for the microphone
    ctx, page = open_app(p, g, user_dir='/tmp/prof-deny'); ctx.clear_permissions(); seed(page, mode='voice', knows=True)
    until(page, "import('/Arabic/js/studio.js').then(m=>m.studio.have.has('ar:شغلي'))", 60000); until(page, "!!document.querySelector('[data-act=go]:not([disabled])')", 60000); page.evaluate("(()=>{navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('no','NotAllowedError'))})()")
    page.click('[data-act=go]'); page.evaluate(TRACE); until(page, "T.some(x=>x.includes('wait | w1.d1.w1'))", 15000); ok('no microphone: goes on in listening mode', 'אין הרשאה למיקרופון' in page.inner_text('body')); print('errors', page.errors); ctx.close()
