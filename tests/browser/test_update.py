"""An app that is open on his phone moves to this version by itself. What he has done and recorded stays, and the new
version also opens without a connection."""

import subprocess

from harness import *
from versions import git, live

old = TMP / 'old'
shutil.rmtree(old, ignore_errors=True)
old.mkdir()
subprocess.run(['tar', '-x', '-C', old], input=git('archive', live(), 'docs').stdout, check=True)
number = lambda docs: int(re.search(r'VERSION = (\d+)', (docs / 'js/version.js').read_text('utf-8'))[1])

g = Google(speed=2)
Site.docs = old / 'docs'
with sync_playwright() as p:
    ctx, page = open_app(p, g)
    seed(page, mode='voice')
    page.wait_for_selector('[data-act=go]')
    js(page, "(progress.items['w1.d1.w1'] = { b: 2, due: 1, n: 1, ok: 1, h: [2], last: 1, from: 1 }, saveProgress())")
    until(page, 'studio.have.size > 20', 60000)
    until(page, "!!navigator.serviceWorker.controller && caches.match('js/version.js').then((r) => !!r)")
    version = lambda: (page.goto(URL + '#/settings'), re.search(r'גרסה (\d+)', page.inner_text('#app'))[1])[1]
    ok('the old version is open', version() == str(number(Site.docs)))
    page.goto(URL + '#/')
    before = kv(page), set(kv(page, 'clips'))

    # the new one comes to the site, and he comes back to the app after a while
    Site.docs = APP
    SWAP['js/version.js'] = [('VERSION = ', 'VERSION = 1000 + ')]
    page.evaluate('(() => { const now = Date.now; Date.now = () => now() + 120000; })()')
    with page.expect_navigation():
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_selector('[data-act=go]')
    ok('it is there without a word from him', version() == str(1000 + number(APP)))
    now = kv(page), set(kv(page, 'clips'))
    ok('what he has learned is kept', now[0]['progress'] == before[0]['progress'])
    ok('and his settings, with all that they had', before[0]['settings'].items() <= now[0]['settings'].items())
    ok('and every recording', before[1] <= now[1])

    # its files are all on the phone
    page.goto(URL + '#/')
    until(page, "caches.match('js/version.js').then((r) => r.text()).then((t) => t.includes('1000 + '))")
    page.wait_for_timeout(4000)
    ctx.set_offline(True)
    page.reload()
    page.wait_for_selector('nav a')
    ok('it opens without a connection too', version() == str(1000 + number(APP)))
    for screen in ('#/words', '#/read/w1.d1', '#/path', '#/roots', '#/ask'):
        page.goto(URL + screen)
        page.wait_for_selector('#app *')
    ctx.set_offline(False)
    # the background worker is put in place again from the new files
    state = """navigator.serviceWorker
      .register('bg.js', { type: 'module', scope: './bg/', updateViaCache: 'none' })
      .then((r) => r.update())
      .then((r) => new Promise((ok) => setTimeout(() => ok(!!(r.active ?? r.waiting ?? r.installing)), 1500)))"""
    ok('and the background worker comes along', page.evaluate(state))
    finish(page)
