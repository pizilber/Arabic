"""Phone-size Chrome, a fake microphone and a stand-in for Google's API."""
import base64, io, json, re, sys, threading, time, wave, pathlib, http.server, functools, urllib.parse
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import speech
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).parent.parent
APP = ROOT / 'docs'
WEEK = json.loads((APP / 'data/week1.json').read_text('utf-8'))
PORT = 8123
BASE = '/Arabic/'            # the site lives in a sub-folder on GitHub Pages
URL = f'http://127.0.0.1:{PORT}{BASE}'

# The app leaves half a minute between recordings that can wait. The tests do not
SWAP = {'js/studio.js': [('gap = 30000', 'gap = 0')]}

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        name = self.path.split('?')[0][len(BASE):]
        if name not in SWAP: return super().do_GET()
        text = (APP / name).read_text('utf-8')
        for a, b in SWAP[name]:
            assert a in text, f'{a} is not in {name}'
            text = text.replace(a, b)
        body = text.encode(); self.send_response(200); self.send_header('Content-Type', 'text/javascript'); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)
    def translate_path(self, path):
        return super().translate_path('/' + path[len(BASE):]) if path.startswith(BASE) else str(APP / 'outside-the-site')
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
Quiet.extensions_map = {**Quiet.extensions_map, '.js': 'text/javascript', '.webmanifest': 'application/manifest+json'}

def serve():
    s = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Quiet, directory=str(APP)))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s

def wav(x, sr=24000):
    b = io.BytesIO(); w = wave.open(b, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
    w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()); w.close(); return b.getvalue()

class Google:
    """Answers like the documented API. Behaviour is switchable from the tests."""
    def __init__(self):
        self.log, self.fail, self.judge, self.bad_check, self.who = [], None, None, [], None   # who(n): who is heard in each of n verbs
        self.rng = np.random.default_rng(1); self.lock = threading.Lock(); self.voices = [{'id': 'voice_abc123', 'type': 'prompted', 'display_name': 'ירושלים', 'prompted': {'input': 'A native Palestinian woman in her thirties from East Jerusalem.'}}]
        self.speed = 1.0; self.blind, self.pending, self.judged, self.clip, self.last = [], None, 0, None, ''
        self.catalogue = [{'id': 'Kore', 'type': 'prebuilt', 'display_name': 'Kore', 'language_code': 'en-US', 'persona': 'Firm'}, {'id': 'en-us-kira-3', 'type': 'prebuilt', 'display_name': 'Kira', 'language_code': 'en-US', 'accent': 'American', 'persona': 'Warm, Friendly'}, {'id': 'en-us-kirana-1', 'type': 'prebuilt', 'display_name': 'Kirana', 'language_code': 'en-IN'}]
    def tts(self, text, lang):
        with self.lock:
            out = [np.zeros(3000)]
            parts = [p.strip() for p in text.split('<long pause>')]
            for i, p in enumerate(parts):
                out.append(speech.say(p, lang, rate=int(170 * self.speed)))
                if i < len(parts) - 1: out.append(np.zeros(int(24000 * self.rng.uniform(.9, 1.6))))
            x = np.concatenate(out + [np.zeros(4000)]).astype(np.float32)
        return x + self.rng.standard_normal(len(x)).astype(np.float32) * 3e-4
    def __call__(self, route):
        r = route.request; path = r.url.split('/v1beta/')[1]; body = json.loads(r.post_data) if r.post_data else None
        assert r.headers.get('x-goog-api-key'), 'request without a key'
        self.log.append((path, body))
        def send(j, status=200): route.fulfill(status=status, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(j, ensure_ascii=False))
        if r.headers['x-goog-api-key'] != 'test-key-123': return send({'error': {'code': 400, 'message': 'API key not valid. Please pass a valid API key.', 'status': 'INVALID_ARGUMENT'}}, 400)
        if self.fail:
            f = self.fail(path, body)
            if f == 'net': return route.abort('internetdisconnected')
            if f: return send(f[1], f[0])
        if path.startswith('models?'): return send({'models': [{'name': f'models/{m}'} for m in ('gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-transcribe-1', 'gemini-3.5-transcribe')]})
        if path.startswith('voices?'):
            q = urllib.parse.parse_qs(path.split('?')[1])
            if 'search' not in q: return send({'voices': self.voices})
            return send({'voices': [v for v in self.catalogue if q['search'][0].lower() in (v['display_name'] + v.get('persona', '')).lower()]})
        if path == 'voices' and r.method == 'POST':
            v = {'id': f'voice_new{len(self.voices)}', 'type': 'prompted', 'display_name': body['voice']['display_name'], 'sample_audio': {'data': base64.b64encode(wav(self.tts('مرحبا كيفك', 'ar'))).decode(), 'mime_type': 'audio/wav'}}
            self.voices.insert(0, v); return send(v)
        if path.startswith('voices/'):
            if r.method == 'DELETE': return send({})
            return send({'id': path[7:], 'sample_audio': {'data': base64.b64encode(wav(self.tts('مرحبا كيفك', 'ar'))).decode(), 'mime_type': 'audio/wav'}})
        gen = path.endswith(':generateContent')
        if gen:
            parts = body['contents'][0]['parts']
            body = {'model': path.split('/')[1].split(':')[0], 'input': [{'content': [{'type': 'text', 'text': parts[0].get('text', '')}]}] if 'tts' in path else [{'type': 'audio'} if 'inlineData' in x else {'type': 'text', **x} for x in parts],
                    'generation_config': {'speech_config': [body['generationConfig'].get('speechConfig', {}).get('voiceConfig', {})]}, 'response_format': {'schema': body['generationConfig'].get('responseJsonSchema')}}
        m = body['model']
        if 'tts' in m:
            t = body['input'][0]['content'][0]['text']; voice = body['generation_config']['speech_config'][0]['voice']
            x = self.tts(t, 'he' if re.search('[\u05D0-\u05EA]', t) else 'ar')
            if gen: return send({'candidates': [{'content': {'parts': [{'inlineData': {'mimeType': 'audio/L16;codec=pcm;rate=24000', 'data': base64.b64encode(wav(x)[44:]).decode()}}]}}]})
            return send({'id': 'i1', 'status': 'completed', 'steps': [{'type': 'model_output', 'content': [{'type': 'audio', 'mime_type': 'audio/wav', 'data': base64.b64encode(wav(x)).decode()}]}]})
        if 'transcribe' in m or 'text' in (((body.get('response_format') or {}).get('schema') or {}).get('properties') or {}):
            # hearing: must work without any trace of the right answer
            said = json.dumps([c for c in body['input'] if c['type'] != 'audio'] + [body.get('system_instruction', ''), body['generation_config'] if 'generation_config' in body else ''], ensure_ascii=False)
            self.blind.append(said)
            key = [c['data'] for c in body['input'] if c['type'] == 'audio'][0] if not gen else 'gen' + str(len(self.blind))
            if key != self.clip:   # both listeners get the same recording
                self.clip, self.pending = key, None
                self.pending = self.judge(body) if self.judge else {'heard': 'הבנתי את המשפט הזה', 'kind': 'answer', 'score': 2, 'say': ''}
            while self.pending is None: r.frame.page.wait_for_timeout(20)   # the other listener's request is still asking the test
            text = self.pending['heard'] if 'transcribe' in m else self.pending.get('heard2', self.pending['heard'])
            if 'transcribe' not in m: text = json.dumps({'text': text}, ensure_ascii=False)
            if gen: return send({'candidates': [{'content': {'parts': [{'text': text}]}}]})
            return send({'id': 'i3', 'status': 'completed', 'steps': [{'type': 'model_output', 'content': [{'type': 'text', 'text': text}]}] if text else []})
        schema = body['response_format']['schema']
        if schema['type'] == 'array':
            n = sum(c['type'] == 'audio' for c in body['input'])
            if 'who' in schema['items']['properties']: ans = [{'i': i, 'who': w} for i, w in enumerate(self.who(n) if self.who else ['unsure'] * n)]
            else: ans = [{'i': i, 'heard': self.bad_check[0] if self.bad_check and i == 0 else 'x', 'same': not (self.bad_check and i == 0)} for i in range(n)]
            if self.bad_check and 'who' not in schema['items']['properties']: self.bad_check.pop(0)
        elif 'parts' in schema['properties']:
            ans = {'heard': 'מה ההבדל בין אחרי לאחר כך', 'parts': [{'lang': 'he', 'text': 'אחרי בא לפני שם עצם.'}, {'lang': 'ar', 'text': 'بعد الشغل'}, {'lang': 'he', 'text': 'ואחר כך עומד לבד.'}, {'lang': 'ar', 'text': 'بعدين رحت'}]}
        else:
            assert not any(c['type'] == 'audio' for c in body['input']), 'the judge must not get the recording'
            assert self.pending['heard'] in body['input'][0]['text'], 'the judge must get the transcript'
            ans = {**{k: self.pending[k] for k in ('kind', 'score', 'say')}, 'best': self.pending.get('best', 1), 'missed': self.pending.get('missed', [])}; self.judged += 1; self.last = body['input'][0]['text']
        if gen: return send({'candidates': [{'content': {'parts': [{'text': 'hm', 'thought': True}, {'text': '```json\n' + json.dumps(ans, ensure_ascii=False) + '\n```'}]}}]})
        return send({'id': 'i2', 'status': 'completed', 'steps': [{'type': 'thought'}, {'type': 'model_output', 'content': [{'type': 'text', 'text': json.dumps(ans, ensure_ascii=False)}]}]})

def mic_file(path, lead=1.6, tail=2.4, snr=10, talk=True):
    """Loop: running water, a real spoken sentence, running water."""
    g = np.frombuffer((ROOT / 'tests/fixture_speech.raw').read_bytes(), '<i2').astype(np.float32) / 32768
    g = g[6000:30000]
    x = np.concatenate([np.zeros(int(16000 * lead)), g if talk else g * 0, np.zeros(int(16000 * tail))])
    n = np.random.default_rng(5).standard_normal(len(x)); f = np.fft.rfft(n); fr = np.fft.rfftfreq(len(x), 1 / 16000)
    n = np.fft.irfft(f / (1 + (300 / np.maximum(fr, 1)) ** 2) / (1 + (fr / 5500) ** 4), len(x)); n *= np.sqrt((g ** 2).mean()) * 10 ** (-snr / 20) / np.sqrt((n ** 2).mean())
    y = np.interp(np.arange(0, len(x), 1 / 3), np.arange(len(x)), x + n)
    pathlib.Path(path).write_bytes(wav(y, 48000)); return path

def open_app(p, google, mic='/tmp/mic.wav', dark=False, size=(393, 800), user_dir='/tmp/arabic-profile', seed=None, args=(), prefs=None):
    import shutil; shutil.rmtree(user_dir, ignore_errors=True)
    if prefs: d = pathlib.Path(user_dir) / 'Default'; d.mkdir(parents=True); (d / 'Preferences').write_text(json.dumps(prefs))
    ctx = p.chromium.launch_persistent_context(user_dir, executable_path='/usr/bin/google-chrome', viewport={'width': size[0], 'height': size[1]}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='he-IL', timezone_id='Asia/Jerusalem',
        color_scheme='dark' if dark else 'light', permissions=['microphone', 'clipboard-read', 'clipboard-write'],
        args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', f'--use-file-for-fake-audio-capture={mic}', '--autoplay-policy=document-user-activation-required', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run', '--disable-features=OptimizationHints,MediaRouter', *args])
    ctx.route('https://generativelanguage.googleapis.com/**', google)
    page = ctx.pages[0]
    page.errors = []
    page.on('pageerror', lambda e: page.errors.append(str(e)))
    page.on('console', lambda m: page.errors.append(m.text) if m.type == 'error' else None)
    page.goto(URL)
    return ctx, page

def kv(page, store='kv'):
    return page.evaluate('''(store)=>new Promise(ok=>{const r=indexedDB.open('arabic',1);r.onsuccess=()=>{const t=r.result.transaction(store),s=t.objectStore(store),k=s.getAllKeys(),v=s.getAll();t.oncomplete=()=>ok(Object.fromEntries(k.result.map((x,i)=>[x,store==='clips'?{...v.result[i],wav:v.result[i].wav.size}:v.result[i]])))}})''', store)

def until(page, js, timeout=20000, every=150):
    end = time.time() + timeout / 1000
    while time.time() < end:
        if page.evaluate(js): return True
        page.wait_for_timeout(every)
    raise TimeoutError(js + '\n' + page.inner_text('body')[:600])
says = lambda page, t, timeout=20000: until(page, f"document.body.innerText.includes({json.dumps(t)})", timeout)

def quiet(page):
    """Stop recording ahead, so that the screens behind a session started by hand do not redraw over it."""
    page.evaluate("import('/Arabic/js/studio.js').then(({studio:s})=>{for(const l of [s.queue,s.far])l.ar=l.he=[]})")
    until(page, "import('/Arabic/js/studio.js').then(({studio:s})=>!s.busy.ar&&!s.busy.he&&!s.afloat.ar&&!s.afloat.he&&!s.coming.size)", 60000); page.wait_for_timeout(1200)

def record(page, *ids):
    """These sentences and passages now, whenever their turn would come."""
    page.evaluate("ids=>Promise.all(['studio','content'].map(x=>import('/Arabic/js/'+x+'.js'))).then(([{studio:s},c])=>s.want(ids.map(i=>c.byId.get(i)).flatMap(x=>x.kind==='p'?c.partClips(x):c.longClips(x)),{front:true}))", list(ids))
    until(page, "import('/Arabic/js/studio.js').then(m=>!m.studio.waiting('ar')&&!m.studio.waiting('he'))", 90000)

def leave(page):
    """The X in the middle of a lesson: no question, straight back."""
    page.click('[data-k=stop]'); page.wait_for_selector('nav:not([hidden])', timeout=5000); page.wait_for_timeout(200)

def seed(page, **over):
    s = {'key': 'test-key-123', 'voice': {'id': 'en-us-kira-3', 'name': 'Kira'}, 'style': 'A native Palestinian woman.', 'ready': True, 'mode': 'voice', **over}
    page.evaluate("s=>import('/Arabic/js/store.js').then(m=>m.saveSettings(s))", s)
    page.goto(URL); page.reload()

TRACE = '''async ()=>{const m=await import('/Arabic/js/play.js');const s=m.session;window.T=[];const t0=performance.now();let last='';
 const f=()=>{const v=s.view;const k=[v.phase,v.item?.id??v.intro??'',v.type??'',v.rate??'',v.shown?'shown':'',v.result?JSON.stringify([v.result.score,v.result.kind??'',v.result.say??'']):'',v.reply?'reply':'',v.line>=0?'line'+v.line:'',v.extra?'extra':'',v.paused?'PAUSED':'',v.trouble??''].filter(x=>x!=='').join(' | ');if(k!==last){last=k;T.push(((performance.now()-t0)/1000).toFixed(1)+' '+k)}};
 s.addEventListener('view',f);f()}'''
