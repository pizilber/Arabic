"""While the app is closed: the background worker records what is still missing, right after he has left it and later on, and reminds him to study once a day."""

import os

os.environ['PLAYWRIGHT_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS'] = '1'  # the pretend Google answers the worker too
from harness import *

SWAP['bg.js'] = [('MINUTES = 1.7', 'MINUTES = 0.25')]
# the last hours before the quota starts again, at any time of the day
SWAP['js/recordings/quota.js'] = [('NIGHT = 13 * 36e5', 'NIGHT = 25 * 36e5')]
mic_file()
g = Google(speed=1.8)
ORIGIN = f'http://127.0.0.1:{PORT}'
STUDIED = """(day) => new Promise((ok) => {
  indexedDB.open('arabic', 1).onsuccess = ({ target }) => {
    const t = target.result.transaction('kv', 'readwrite');
    const shelf = t.objectStore('kv');
    const change = (key, how) => {
      shelf.get(key).onsuccess = (e) => shelf.put(how(e.target.result), key);
    };
    const lesson = { d: day, at: Date.now(), min: 10, n: 5, ok: 5, of: 5 };
    change('progress', (p) => ({ ...p, log: [...p.log, lesson] }));
    change('bg', (b) => ({ ...b, reminded: 0 }));
    t.oncomplete = ok;
  };
})"""
tts = lambda: [b for _, b in g.log if b and 'tts' in b.get('model', '')]
with sync_playwright() as p:
    ctx, page = open_app(p, g, prefs={'profile': {'default_content_setting_values': {'notifications': 1}}})
    regs = {}  # as if he had allowed them
    cdp = ctx.new_cdp_session(page)
    cdp.on(
        'ServiceWorker.workerRegistrationUpdated',
        lambda e: regs.update({r['scopeURL']: r['registrationId'] for r in e['registrations'] if not r['isDeleted']}),
    )
    cdp.send('ServiceWorker.enable')
    seed(page, mode='voice')
    page.wait_for_selector('[data-act=go]')
    allow = lambda c, *more: c.send(
        'Browser.grantPermissions', {'origin': ORIGIN, 'permissions': ['backgroundSync', *more]}
    )
    allow(cdp)  # which Chrome allows every site
    section = lambda: page.locator('section', has=page.locator('h2', has_text='כשהאפליקציה סגורה')).inner_text()
    page.goto(URL + '#/settings')
    says(page, 'כשהאפליקציה סגורה')
    page.wait_for_timeout(600)
    ok('an app that is not installed is told how', 'צריך להתקין אותה' in section())
    # he leaves the app, which is not installed, in the middle of the work
    page.goto(URL)
    page.wait_for_selector('[data-act=go]')
    quiet(page)
    ok('the worker has not worked yet', not kv(page).get('bg'))
    n0 = len(tts())
    hide = """(on) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => on });
      document.dispatchEvent(new Event('visibilitychange'));
    }"""
    page.evaluate(hide, True)
    page.wait_for_timeout(1500)
    ok('with nothing left to record it is left alone', not kv(page).get('bg') and len(tts()) == n0)
    # what the worker is registered for: kind is sync or periodicSync
    tags = lambda kind: page.evaluate(
        f"""navigator.serviceWorker
          .getRegistrations()
          .then((l) => l.find((x) => x.scope.endsWith('/bg/')).{kind}.getTags())"""
    )
    # the page itself records nothing from here on
    js(page, 'Object.assign(studio, { run() {}, drift() {} }) && prepare()')
    page.evaluate(hide, True)
    page.wait_for_timeout(3000)
    ok(
        'nor does it interfere while he is in the app',
        not kv(page).get('bg') and len(tts()) == n0 and tags('sync') == [],
    )
    # to this browser the page is always in sight, so the worker is told that it is not
    next(w for w in ctx.service_workers if w.url.endswith('/bg.js')).evaluate('()=>{self.clients.matchAll=async()=>[]}')
    page.evaluate(hide, True)
    until(page, "kv.get('bg').then((b) => !!b?.made)", 60000)
    b = kv(page)['bg']
    print('  ', b, len(tts()) - n0)
    ok('it goes on recording after he has left', b['made'] > 5 and len(tts()) > n0 and not b.get('reminded'))
    ok(
        'and the app finds the recordings when he is back',
        js(page, 'studio.have.size') < len(kv(page, 'clips'))
        and (page.evaluate(hide, False) or page.wait_for_timeout(1500) or js(page, 'studio.have.size'))
        == len(kv(page, 'clips')),
    )
    page.reload()
    page.goto(URL + '#/settings')
    says(page, 'כשהאפליקציה סגורה')
    page.wait_for_timeout(900)
    print('  ', section().replace('\n', ' / '))
    ok('the settings say so', 'היום' in section() and 'צריך להתקין אותה' in section())
    installed = lambda c: allow(c, 'periodicBackgroundSync', 'notifications')
    installed(cdp)
    page.goto(URL)
    page.reload()
    page.wait_for_selector('[data-act=go]')
    page.goto(URL + '#/settings')
    says(page, 'כשהאפליקציה סגורה')
    page.wait_for_timeout(1500)
    print('  ', section().replace('\n', ' / '))
    ok('once it is, the work is registered', tags('periodicSync') == ['study'] and 'להתקין' not in section())
    page.click('[data-sw=remind]')
    page.wait_for_timeout(500)
    ok('the reminder is off until he turns it on', kv(page)['settings']['remind'] is True)
    picture(page, 'bg_set')

    # the app is closed with most recordings still missing
    scope = next(s for s in regs if s.endswith('/bg/'))

    def wake(wait=150):
        """What Chrome does once or twice a day. Returns when the worker has finished."""
        at = (kv(watch).get('bg') or {}).get('at', 0)
        last, still = None, 0
        cdp2.send(
            'ServiceWorker.dispatchPeriodicSyncEvent', {'origin': ORIGIN, 'registrationId': regs[scope], 'tag': 'study'}
        )
        end = time.time() + wait
        while time.time() < end and still < 8:
            watch.wait_for_timeout(500)
            b = kv(watch).get('bg') or {}
            now = (b, len(tts()))
            still = still + 1 if now == last and b.get('at', 0) > at else 0
            last = now
        return b

    # a page of the same site that is not the app, to look into the storage from
    watch = ctx.new_page()
    watch.goto(ORIGIN + '/elsewhere')
    cdp2 = ctx.new_cdp_session(watch)
    cdp2.send('ServiceWorker.enable')
    page.close()
    installed(cdp2)
    watch.wait_for_timeout(1500)
    # this browser has no screen to show a notification on, so the worker itself is asked what it showed
    worker = next(w for w in ctx.service_workers if w.url.endswith('/bg.js'))
    worker.evaluate(
        """() => {
          Date.prototype.getHours = () => 12;
          const r = self.registration,
            f = r.showNotification.bind(r);
          self.SHOWN = [];
          r.showNotification = (t, o) => {
            SHOWN.push([t, o.body, o.tag]);
            return f(t, o);
          };
        }"""
    )
    shown = lambda: worker.evaluate('SHOWN')
    n0, c0 = len(tts()), len(kv(watch, 'clips'))
    b = wake()
    n1 = len(tts())
    print('  ', b, n0, n1, c0, len(kv(watch, 'clips')))
    ok(
        'recordings are made while the app is closed',
        b and b['made'] > 5 and n1 > n0 and len(kv(watch, 'clips')) >= c0 + b['made'],
    )
    note = shown()
    print('  ', note)
    ok(
        'a reminder says what is waiting',
        len(note) == 1
        and note[0][0] == 'השיעור בערבית מחכה'
        and '10 משפטים קצרים' in note[0][1]
        and note[0][2] == 'study',
    )
    ok('nothing is lost or changed in his progress', not kv(watch)['progress']['items'])
    # the same day again: no second reminder
    day = b['reminded']
    b = wake()
    print('  ', b)
    ok('one reminder a day', len(shown()) == 1 and b['reminded'] == day)
    # he has studied today
    watch.evaluate(STUDIED, day)
    b = wake()
    ok('and none on a day on which he has studied', len(shown()) == 1 and not b.get('reminded'))
    # back in the app: what was recorded in the meantime is there, and is not recorded again
    page = ctx.new_page()
    page.errors = []
    page.on('pageerror', lambda e: page.errors.append(str(e)))
    page.goto(URL)
    page.wait_for_selector('[data-act=go]')
    have = js(page, 'studio.have.size')
    ok('the app finds them', have >= c0 + 5)
    page.goto(URL + '#/settings')
    says(page, 'כשהאפליקציה סגורה')
    page.wait_for_timeout(1500)
    print('  ', section().replace('\n', ' / '))
    ok('and says when it last worked', 'היום' in section())
    picture(page, 'bg_last')
    log = js(page, 'readLog()')
    ok('no trouble in the background', 'bg.fail' not in log)
    print('  ', [l for l in log.split('\n') if 'bg' in l][:5])
    # switched off
    page.click('[data-sw=background]')
    page.wait_for_timeout(300)
    page.click('[data-sw=remind]')
    page.wait_for_timeout(600)
    ok('switched off, Chrome no longer wakes it', tags('periodicSync') == [])
    finish(page)
