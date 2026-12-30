"""The first time: the key, the voice, and his own words."""
from harness import *
serve(); fails = []
def ok(name, v):
    print(('PASS ' if v else 'FAIL ') + name, flush=True)
    if not v: fails.append(name)
is_tts = lambda b: 'tts' in (b or {}).get('model', '')
with sync_playwright() as p:
    g = Google(); ctx, page = open_app(p, g, voice=0)
    page.wait_for_selector('#key'); page.fill('#key', 'wrong'); page.click('#kf button'); page.wait_for_selector('#toast:not([hidden])'); ok('bad key is refused', 'לא התקבל' in page.inner_text('#toast'))
    page.fill('#key', 'test-key-123'); page.click('#kf button'); says(page, 'Kira, עם ההנחיה שבדקת'); s = kv(page)['settings']
    ok('the tested voice is found and set by itself', s['voice'] == {'id': 'en-us-kira-3', 'name': 'Kira'} and s['style'].startswith('A native Palestinian woman')); page.wait_for_timeout(3500); page.screenshot(path='/tmp/s1.png', full_page=True)
    page.click('[data-act=try]'); until(page, "!document.querySelector('[data-act=try]').disabled", 30000); req = [b for _, b in g.log if is_tts(b)]
    ok('one request, with this voice and this instruction', len(req) == 1 and req[0]['generation_config']['speech_config'] == [{'voice': 'en-us-kira-3'}] and req[0]['input'][0]['content'][0]['annotations'][0]['style'] == s['style'])
    ok('Hebrew gets no Palestinian instruction', all('annotations' not in b['input'][0]['content'][0] for _, b in g.log if is_tts(b) and b['generation_config']['speech_config'][0]['voice'] == 'Charon'))
    page.click('[data-act=pick]'); page.wait_for_selector('#vq'); page.wait_for_timeout(400); page.screenshot(path='/tmp/s2.png', full_page=True); page.fill('#vq', 'Kore'); page.click('#vf button'); says(page, 'Firm'); page.click('[data-act=use]'); page.wait_for_timeout(300)
    ok('another voice starts the Arabic recordings over', kv(page)['settings']['voice']['id'] == 'Kore' and not [k for k in kv(page, 'clips') if k.startswith('ar:')])
    page.click('[data-act=pick]'); page.wait_for_selector('#vq'); page.fill('#vq', 'Nobody'); page.click('#vf button'); says(page, 'לא מצאתי קול בשם Nobody'); ok('unknown name is explained', True); page.fill('#vq', 'Kira'); page.click('#vf button'); page.wait_for_selector('[data-id=en-us-kira-3]'); page.click('[data-id=en-us-kira-3]'); page.wait_for_timeout(200)
    ok('the third step is his words, and it can be skipped', 'מקליטים אותן פעם אחת' in page.inner_text('#app') and page.is_visible('[data-act=done]')); page.click('a[href="#/voice"]'); page.wait_for_selector('[data-act=go]'); page.click('text=בלי מילים, רק עם כפתורים'); page.wait_for_selector('.step'); ok('without them he comes back here', page.url.endswith('#/setup'))
    page.click('a[href="#/voice"]'); page.click('[data-act=go]'); n = enroll(page); page.wait_for_timeout(500); page.click('[data-act=done]'); page.wait_for_selector('.step'); ok(f'recorded, with {n} words said', page.url.endswith('#/setup') and 'הטלפון מכיר את הקול שלך' in page.inner_text('#app') and page.evaluate("import('/Arabic/js/mic.js').then(m=>!m.mic.open)")); page.screenshot(path='/tmp/s4.png', full_page=True)
    page.click('[data-act=done]'); page.wait_for_selector('[data-act=go]:not([disabled])', timeout=60000); ok('ready to listen', 'להתחיל להקשיב' in page.inner_text('#app'))
    errors = [e for e in page.errors if 'Failed to load' not in e]; print('address', page.url, 'errors', errors); ctx.close()
    # the name is missing from the account
    g = Google(); g.catalogue = g.catalogue[:1]; ctx, page = open_app(p, g); page.wait_for_selector('#key'); page.fill('#key', 'test-key-123'); page.click('#kf button'); says(page, 'לא מצאתי קול בשם Kira'); page.wait_for_timeout(300); page.screenshot(path='/tmp/s3.png', full_page=True); ok('missing voice: offers Kore and his own voices', 'Kore' in page.inner_text('.rows') and 'ירושלים' in page.inner_text('body')); ctx.close()
    print('fails', fails)
sys.exit(1 if fails or errors else 0)
