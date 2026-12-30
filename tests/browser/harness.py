"""Phone-size Chrome with the app in it, a fake microphone, and what the tests do with them.

A test is a script that begins with "from harness import *". It says ok(what, whether) for everything that it checks, and
finish(page) at the end, or close(page) when another phone follows. js(page, 'studio.have.size') looks into the app: whatever it exports is at hand, whichever file
it stands in.
"""

import base64
import contextlib
import functools
import http.server
import json
import os
import pathlib
import re
import shutil
import sys
import tempfile
import threading
import time

import numpy as np
from playwright.sync_api import sync_playwright

import speech
from pretend_google import KEY, Google, wav

HERE = pathlib.Path(__file__).parent
ROOT = HERE.parent.parent
APP = ROOT / 'docs'
# every test that runs at the same time has a port and a folder of its own. The pictures of the screens are left there
PORT = int(os.environ.get('PORT', 8123))
TMP = pathlib.Path(os.environ.get('OUT', pathlib.Path(tempfile.gettempdir()) / 'arabic-test'))
TMP.mkdir(parents=True, exist_ok=True)
BASE = '/Arabic/'  # the site lives in a sub-folder on GitHub Pages
URL = f'http://127.0.0.1:{PORT}{BASE}'


def data(name):
    """A file from docs/data."""
    return json.loads((APP / f'data/{name}.json').read_text('utf-8'))


WEEK = data('week1')

# ---------- the site ----------
# What the tests change in the files of the app, only for themselves: { file: [(text, other text)] }. The app leaves half
# a minute between recordings that can wait. The tests do not
SWAP = {'js/recordings/studio.js': [('gap = 30000', 'gap = 0')]}
ALL = 'all.js'


def every_module(docs):
    """A module that gives everything that the others export. main.js and the worklet export nothing."""
    names = (f.relative_to(docs).as_posix() for f in sorted(docs.glob('js/**/*.js')))
    return ''.join(f"export * from './{n}';\n" for n in names if not n.endswith(('main.js', '-worklet.js')))


class Site(http.server.SimpleHTTPRequestHandler):
    docs = APP  # a test can put another version in its place
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript',
        '.webmanifest': 'application/manifest+json',
    }

    def log_message(self, *_):
        pass

    def do_GET(self):
        name = self.path.split('?')[0][len(BASE) :]
        if name not in SWAP and name != ALL:
            return super().do_GET()
        text = every_module(self.docs) if name == ALL else (self.docs / name).read_text('utf-8')
        for a, b in SWAP.get(name, []):
            assert a in text, f'{a} is not in {name}'
            text = text.replace(a, b)
        body = text.encode()
        self.send_response(200)
        self.send_header('Content-Type', 'text/javascript')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def translate_path(self, path):
        name = path.split('?')[0][len(BASE) :] if path.startswith(BASE) else 'outside-the-site'
        return f'{self.docs}/{name}'

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


@functools.cache
def serve():
    """The site at URL, from the first time that a test needs it."""
    server = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Site)
    server.handle_error = lambda *_: None  # a page that is left in the middle of loading
    threading.Thread(target=server.serve_forever, daemon=True).start()


# ---------- results ----------
fails = []


def ok(name, value):
    print(('PASS ' if value else 'FAIL ') + name, flush=True)
    if not value:
        fails.append(name)


def close(page):
    """Done with this phone. Nothing may have gone wrong in the page unnoticed, except that a file could not be loaded,
    which is part of some tests."""
    errors = [e for e in page.errors if 'Failed to load' not in e and 'ERR_INTERNET' not in e]
    ok(f'no errors in the page {errors or ""}'.strip(), not errors)
    page.context.close()


def finish(page=None):
    """The end of a test."""
    if page:
        close(page)
    sys.exit(1 if fails else 0)


# ---------- the phone ----------
def mic_file(lead=1.6, tail=2.4, snr=10, talk=True):
    """What the microphone hears, again and again: running water, a real spoken sentence, running water."""
    spoken_sentence = np.frombuffer((ROOT / 'tests/fixtures/speech.raw').read_bytes(), '<i2').astype(np.float32) / 32768
    g = spoken_sentence[6000:30000]
    x = np.concatenate([np.zeros(int(16000 * lead)), g if talk else g * 0, np.zeros(int(16000 * tail))])
    hiss = np.fft.rfft(np.random.default_rng(5).standard_normal(len(x)))
    f = np.fft.rfftfreq(len(x), 1 / 16000)
    water = np.fft.irfft(hiss / (1 + (300 / np.maximum(f, 1)) ** 2) / (1 + (f / 5500) ** 4), len(x))
    water *= np.sqrt((g**2).mean()) * 10 ** (-snr / 20) / np.sqrt((water**2).mean())
    y = np.interp(np.arange(0, len(x), 1 / 3), np.arange(len(x)), x + water)
    (TMP / 'mic.wav').write_bytes(wav(y, 48000))


def open_app(p, google, dark=False, size=(393, 800), args=(), prefs=None, voice=None):
    """A new phone with the app open. voice: the microphone of page/mic.js, with so much running water."""
    serve()
    folder = pathlib.Path(tempfile.mkdtemp(prefix='profile-', dir=TMP))
    if prefs:
        (folder / 'Default').mkdir(parents=True)
        (folder / 'Default/Preferences').write_text(json.dumps(prefs))
    context = p.chromium.launch_persistent_context(
        folder,
        executable_path='/usr/bin/google-chrome',
        viewport={'width': size[0], 'height': size[1]},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
        locale='he-IL',
        timezone_id='Asia/Jerusalem',
        color_scheme='dark' if dark else 'light',
        permissions=['microphone', 'clipboard-read', 'clipboard-write'],
        args=[
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
            f'--use-file-for-fake-audio-capture={TMP / "mic.wav"}',
            '--autoplay-policy=document-user-activation-required',
            '--disable-background-networking',
            '--disable-component-update',
            '--disable-sync',
            '--no-first-run',
            '--disable-features=OptimizationHints,MediaRouter',
            *args,
        ],
    )
    context.on('close', lambda _: shutil.rmtree(folder, ignore_errors=True))
    context.route('https://generativelanguage.googleapis.com/**', google)
    context.add_init_script(path=HERE / 'page/app.js')
    if voice is not None:
        context.add_init_script(f'window.WATER = {voice}')
        context.add_init_script(path=HERE / 'page/mic.js')
    page = context.pages[0]
    page.errors = []
    page.on('pageerror', lambda e: page.errors.append(str(e)))
    page.on('console', lambda m: page.errors.append(m.text) if m.type == 'error' else None)
    page.goto(URL)
    return context, page


def seed(page, **over):
    """The first run is behind him: the key, the voice."""
    settings = {
        'key': KEY,
        'voice': {'id': 'en-us-kira-3', 'name': 'Kira'},
        'style': 'A native Palestinian woman.',
        'ready': True,
        'mode': 'voice',
        **over,
    }
    js(page, 'saveSettings(given)', settings)
    page.goto(URL)
    page.reload()


STORAGE = """(store) => new Promise((ok) => {
  indexedDB.open('arabic', 1).onsuccess = ({ target }) => {
    const t = target.result.transaction(store);
    const keys = t.objectStore(store).getAllKeys();
    const values = t.objectStore(store).getAll();
    const short = (v) => (store === 'clips' ? { ...v, wav: v.wav.size } : v);
    t.oncomplete = () => ok(Object.fromEntries(keys.result.map((k, i) => [k, short(values.result[i])])));
  };
})"""


def kv(page, store='kv'):
    """What the storage of the phone holds: 'kv', or 'clips' for the recordings."""
    return page.evaluate(STORAGE, store)


def picture(page, name, **options):
    page.screenshot(path=TMP / f'{name}.png', **options)


# ---------- the app from inside ----------
def js(page, code, given=None):
    """What a piece of JavaScript comes to, with everything that the app exports at hand: js(page, 'studio.have.size')."""
    return page.evaluate(f'async (given) => {{ with (await app) {{ return ({code}); }} }}', given)


def until(page, code, timeout=20000, every=150):
    """Waits until a piece of JavaScript comes to something true."""
    end = time.time() + timeout / 1000
    while time.time() < end:
        if js(page, code):
            return
        page.wait_for_timeout(every)
    raise TimeoutError(f'{code}\n{page.inner_text("body")[:600]}')


def says(page, text, timeout=20000):
    until(page, f'document.body.innerText.includes({json.dumps(text)})', timeout)


# nothing is being recorded, neither for today nor for later
AT_REST = '!studio.busy.ar && !studio.busy.he && !studio.afloat.ar && !studio.afloat.he'


def quiet(page):
    """Stop recording ahead, so that the screens behind a session started by hand do not redraw over it."""
    js(page, '[studio.queue, studio.far].forEach((l) => Object.assign(l, { ar: [], he: [] }))')
    until(page, f'{AT_REST} && !studio.speakers.coming.size', 60000)
    page.wait_for_timeout(1200)


RECORD = """studio.want(
  given.map((id) => byId.get(id)).flatMap((x) => (x.kind === 'p' ? partClips(x) : longClips(x))),
  { front: true },
)"""


def record(page, *ids):
    """These sentences and passages now, whenever their turn would come."""
    js(page, RECORD, list(ids))
    until(page, "!studio.waiting('ar') && !studio.waiting('he')", 90000)


# ---------- his voice ----------
# As the voice of espeak says them best. Two of them in sounds, because it would spell them
HE = {
    'okay': 'אוֹקֵי',
    'again': 'שׁוּב',
    'stop': 'עֲצוֹר',
    'go': "[[hemS'ex]]",
    'right': 'צָדַקְתִי',
    'almost': 'בְּעֵרֶך',
    'wrong': 'טָעִיתִי',
    'ask': "[[Se?el'a]]",
}
WRITTEN = {
    'okay': 'אוקיי',
    'again': 'שוב',
    'stop': 'עצור',
    'go': 'המשך',
    'right': 'צדקתי',
    'almost': 'בערך',
    'wrong': 'טעיתי',
    'ask': 'שאלה',
}
SEVEN = [w for w in WRITTEN if w != 'ask']
chance = np.random.default_rng(4)


def spoken(text, lang='he', rate=165, pitch=50, level=0.05):
    """One word, as he would say it: without the silence around it, and at an even loudness."""
    x = speech.say(text, lang, rate=rate, pitch=pitch)
    loud = np.convolve(np.abs(x), np.ones(480) / 480, 'same')
    on = np.nonzero(loud > loud.max() * 0.03)[0]
    x = x[on[0] : on[-1]]
    x = np.concatenate([np.zeros(240), x * level / np.sqrt((x**2).mean())])
    return base64.b64encode(wav(x)).decode()


def tell(page, word, rate=None, pitch=None):
    """He says one of his words, never twice in exactly the same way."""
    rate = rate or int(chance.integers(150, 185))
    pitch = pitch or int(chance.integers(44, 57))
    return page.evaluate('(b) => SAY(b)', spoken(HE.get(word, word), rate=rate, pitch=pitch))


def enroll(page, begin=False):
    """Says every word that the recording page asks for. Returns how many it took."""
    if begin:
        page.goto(URL + '#/voice')
        page.click('[data-act=go]')
    names = {he: word for word, he in WRITTEN.items()}
    n = 0
    page.wait_for_selector('.asked')
    while page.query_selector('.asked'):
        page.wait_for_timeout(350)
        asked = page.query_selector('.asked')
        if not asked:
            break
        before = page.inner_text('.prog span')
        tell(page, names[asked.inner_text().strip()])
        n += 1
        moved_on = f"document.querySelector('.prog span')?.innerText !== {json.dumps(before)}"
        with contextlib.suppress(TimeoutError):  # he is asked for it again
            until(page, moved_on, 1200, 40)
        assert n < 60, page.inner_text('#app')
    return n


# ---------- a lesson ----------
IN_LESSON = '((s, v) => %s)(session, session?.view)'


def view(page, code):
    """Something about the lesson: s is the session, v what it shows."""
    return js(page, IN_LESSON % code)


def follow(page):
    """From now on every step of the lesson is written down in T."""
    page.evaluate('follow()')


def knows_him(page):
    """As if he had recorded his words. heard() says them, whatever the microphone hears."""
    net = re.search(r'const NET = (\d+)', (APP / 'js/voice/ear.js').read_text('utf-8'))[1]
    page.evaluate(f'knowsHim({net})')


def heard(page, word):
    """One of his words was understood. Returns whether it counts at this moment."""
    live = view(page, '[s?.live, !!s?.ears]')
    assert live[1], 'the lesson does not listen'
    if word not in (live[0] or []):
        return False
    view(page, f's.ears.heard({json.dumps(word)})')
    return True


def lesson(page, steps, out='#/path', day='w1.d1'):
    """These pieces as a lesson, begun the way the first screen does it. steps: [[type, [id, …]], …]."""
    page.goto(URL + '#/path')  # a page that does not draw itself again when a recording arrives
    page.wait_for_selector('nav:not([hidden])')
    page.evaluate('(l) => lessonOf(l)', [steps, out, day])
    follow(page)


def leave(page):
    """The X in the middle of a lesson: no question, straight back."""
    page.click('[data-k=quit]')
    page.wait_for_selector('nav:not([hidden])', timeout=5000)
    page.wait_for_timeout(200)


def at(page, phase, item=None, timeout=20000):
    """Waits until the lesson is there: wait (for his answer), mark, play, listen …"""
    same = f' && v.item?.id === {json.dumps(item)}' if item else ''
    until(page, IN_LESSON % f'v?.phase === {json.dumps(phase)}{same}', timeout, 40)


def study(page, mark=lambda item, kind: 'right', timeout=400, each=None):
    """Goes through a lesson with nothing but his words, to its end. mark(item, type): what he says once he has heard the
    answer. Returns the items in their order, as [id, type, number]."""
    end, seen = time.time() + timeout, []
    while time.time() < end:
        now = view(page, 'v ? [v.phase, v.item?.id, v.type, v.at] : null')
        if now is None:
            return seen
        phase, *piece = now
        if phase == 'wait' and (not seen or seen[-1] != piece):
            seen.append(piece)
            if each:
                each(*piece[:2])
        if phase in ('wait', 'mark'):
            heard(page, 'okay' if phase == 'wait' else mark(*piece[:2]))
        page.wait_for_timeout(30)
    raise TimeoutError('the lesson does not end\n' + page.inner_text('body')[:600])
