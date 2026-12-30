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
    s.handle_error = lambda *a: None   # a page that is left in the middle of loading
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s

def wav(x, sr=24000):
    b = io.BytesIO(); w = wave.open(b, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
    w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()); w.close(); return b.getvalue()

class Google:
    """Answers like the documented API. Behaviour is switchable from the tests."""
    def __init__(self):
        self.log, self.fail, self.bad_check, self.who = [], None, [], None   # who(n): who is heard in each of n verbs
        self.asked = 'מה ההבדל בין אחרי לאחר כך'   # what the listeners write down when he asks something: one text for both, or a pair
        self.rng = np.random.default_rng(1); self.lock = threading.Lock(); self.voices = [{'id': 'voice_abc123', 'type': 'prompted', 'display_name': 'ירושלים', 'prompted': {'input': 'A native Palestinian woman in her thirties from East Jerusalem.'}}]
        self.speed = 1.0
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
            text = self.asked if isinstance(self.asked, str) else self.asked['transcribe' not in m]
            if 'transcribe' not in m: text = json.dumps({'text': text}, ensure_ascii=False)
            if gen: return send({'candidates': [{'content': {'parts': [{'text': text}]}}]})
            return send({'id': 'i3', 'status': 'completed', 'steps': [{'type': 'model_output', 'content': [{'type': 'text', 'text': text}]}] if text else []})
        schema = body['response_format']['schema']
        if schema['type'] == 'array':
            n = sum(c['type'] == 'audio' for c in body['input'])
            if 'who' in schema['items']['properties']: ans = [{'i': i, 'who': w} for i, w in enumerate(self.who(n) if self.who else ['unsure'] * n)]
            else: ans = [{'i': i, 'heard': self.bad_check[0] if self.bad_check and i == 0 else 'x', 'same': not (self.bad_check and i == 0)} for i in range(n)]
            if self.bad_check and 'who' not in schema['items']['properties']: self.bad_check.pop(0)
        else:
            assert 'parts' in schema['properties'], 'nobody is asked whether he was right'
            ans = {'heard': 'מה ההבדל בין אחרי לאחר כך', 'parts': [{'lang': 'he', 'text': 'אחרי בא לפני שם עצם.'}, {'lang': 'ar', 'text': 'بعد الشغل'}, {'lang': 'he', 'text': 'ואחר כך עומד לבד.'}, {'lang': 'ar', 'text': 'بعدين رحت'}]}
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

def open_app(p, google, mic='/tmp/mic.wav', dark=False, size=(393, 800), user_dir='/tmp/arabic-profile', seed=None, args=(), prefs=None, voice=None):
    import shutil; shutil.rmtree(user_dir, ignore_errors=True)
    if prefs: d = pathlib.Path(user_dir) / 'Default'; d.mkdir(parents=True); (d / 'Preferences').write_text(json.dumps(prefs))
    ctx = p.chromium.launch_persistent_context(user_dir, executable_path='/usr/bin/google-chrome', viewport={'width': size[0], 'height': size[1]}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='he-IL', timezone_id='Asia/Jerusalem',
        color_scheme='dark' if dark else 'light', permissions=['microphone', 'clipboard-read', 'clipboard-write'],
        args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', f'--use-file-for-fake-audio-capture={mic}', '--autoplay-policy=document-user-activation-required', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run', '--disable-features=OptimizationHints,MediaRouter', *args])
    ctx.route('https://generativelanguage.googleapis.com/**', google)
    if voice is not None: ctx.add_init_script(VOICE % voice)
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
    page.click('[data-k=quit]'); page.wait_for_selector('nav:not([hidden])', timeout=5000); page.wait_for_timeout(200)

def seed(page, **over):
    s = {'key': 'test-key-123', 'voice': {'id': 'en-us-kira-3', 'name': 'Kira'}, 'style': 'A native Palestinian woman.', 'ready': True, 'mode': 'voice', **over}
    page.evaluate("s=>import('/Arabic/js/store.js').then(m=>m.saveSettings(s))", s)
    page.goto(URL); page.reload()

# ---------- his voice ----------
# A microphone that says what the test wants, when it wants it. TAP(v): how loud the water runs next to him, where .08 is about 10 decibels
# below his voice. ECHO(v): how much of what the app plays comes back into it, 0 with earphones, .3 for a loudspeaker
VOICE = """(()=>{let c,d,tap,echo=0;const RUN=%s;
  const open=()=>{if(c)return;c=new AudioContext({sampleRate:48000});d=c.createMediaStreamDestination();
    const loop=(make,g)=>{const n=c.createBuffer(1,48000*4,48000),x=n.getChannelData(0);make(x);const s=c.createBufferSource();s.buffer=n;s.loop=true;s.connect(g).connect(d);s.start()};
    loop(x=>{for(let i=0;i<x.length;i++)x[i]=(Math.random()-.5)*2e-4},c.createGain());
    tap=c.createGain();tap.gain.value=RUN;loop(x=>{let a=0,b=0;for(let i=0;i<x.length;i++){const w=Math.random()*2-1;a=.92*a+.08*w;b=.6*b+.4*w;x[i]=b-a*.8}},tap)};
  const data=async(b)=>{const s=c.createBufferSource();s.buffer=await c.decodeAudioData(b);return s};
  navigator.mediaDevices.getUserMedia=async()=>{if(window.NOMIC)throw new DOMException('no',window.NOMIC);open();await c.resume();return new MediaStream(d.stream.getAudioTracks().map(t=>t.clone()))};
  window.TAP=(v)=>{open();tap.gain.value=v};
  window.ECHO=(v)=>{echo=v};
  const play=HTMLMediaElement.prototype.play,make=URL.createObjectURL.bind(URL),kept=new Map();
  URL.createObjectURL=(b)=>{const u=make(b);if(b.type==='audio/wav')kept.set(u,b);return u};
  HTMLMediaElement.prototype.play=function(){
    if(echo&&!this.loop&&kept.has(this.src)){const src=this.src,t0=performance.now();kept.get(src).arrayBuffer().then(data).then(s=>{if(this.src!==src||this.paused)return;const g=c.createGain(),b=c.createBiquadFilter();g.gain.value=echo;b.type='highpass';b.frequency.value=350;s.playbackRate.value=this.playbackRate;s.connect(b).connect(g).connect(d);s.start(0,(performance.now()-t0)/1000);const stop=()=>{try{s.stop(c.currentTime+.06)}catch{}};for(const e of ['pause','ended','emptied'])this.addEventListener(e,stop,{once:true})}).catch(()=>{})}
    return play.call(this)};
  // plays a WAV into the microphone. Returns when the word is over, with the time
  window.SAY=async(b64)=>{open();await c.resume();const s=await data(Uint8Array.from(atob(b64),x=>x.charCodeAt(0)).buffer);s.connect(d);await new Promise(ok=>{s.onended=ok;s.start()});return performance.now()}})()"""
HE = {'okay': 'אוֹקֵי', 'again': 'שׁוּב', 'stop': 'עֲצוֹר', 'go': "[[hemS'ex]]", 'right': 'צָדַקְתִי', 'almost': 'בְּעֵרֶך', 'wrong': 'טָעִיתִי', 'ask': "[[Se?el'a]]"}   # two of them in sounds, because the voice would spell them
def spoken(text, lang='he', rate=165, pitch=50, level=.05):
    """One word, as he would say it: without the silence around it, and at an even loudness"""
    x = speech.say(text, lang, rate=rate, pitch=pitch); e = np.convolve(np.abs(x), np.ones(480) / 480, 'same'); on = np.nonzero(e > e.max() * .03)[0]; x = x[on[0]:on[-1]]
    return base64.b64encode(wav(np.concatenate([np.zeros(240), x * level / np.sqrt((x ** 2).mean())]))).decode()
def tell(page, word, rate=None, pitch=None):
    """He says one of his words, never twice in exactly the same way"""
    r = tell.r; return page.evaluate('b=>SAY(b)', spoken(HE.get(word, word), rate=rate or int(r.integers(150, 185)), pitch=pitch or int(r.integers(44, 57))))
tell.r = np.random.default_rng(4)
def enroll(page, begin=False):
    """Says every word that the recording page asks for. Returns how many it took"""
    if begin: page.goto(URL + '#/voice'); page.click('[data-act=go]')
    names = {'אוקיי': 'okay', 'שוב': 'again', 'עצור': 'stop', 'המשך': 'go', 'צדקתי': 'right', 'בערך': 'almost', 'טעיתי': 'wrong', 'שאלה': 'ask'}; n = 0
    page.wait_for_selector('.asked')
    while page.query_selector('.asked'):
        page.wait_for_timeout(350); w = page.query_selector('.asked')
        if not w: break
        at = page.inner_text('.prog span'); tell(page, names[w.inner_text().strip()]); n += 1
        for _ in range(30):   # accepted, or he is asked for it again
            page.wait_for_timeout(40)
            if page.evaluate(f"document.querySelector('.prog span')?.innerText!=={json.dumps(at)}"): break
        assert n < 60, page.inner_text('#app')
    return n

SESSION = "import('/Arabic/js/play.js').then(m=>{const s=m.session,v=s?.view;return %s})"
def knows_him(page):
    """As if he had recorded his words. Whatever comes through the microphone is none of them, and heard() says them instead"""
    page.evaluate("""async()=>{const {kv,saveSettings}=await import('/Arabic/js/store.js'),{WORDS,loadTakes}=await import('/Arabic/js/ear.js'),t={};
      for(const w of WORDS)if(!w.extra)t[w.id]=[0,1,2].map(()=>({x:new Int16Array(16),a:0,b:16,loud:.05,at:Date.now(),net:NET,rows:[0,1,2,3].map(()=>{const r=Float32Array.from({length:96},()=>Math.random()-.5),n=Math.hypot(...r);return r.map(v=>v/n)})}));
      await kv.set('ear',t);await saveSettings({knowsWords:true});await loadTakes()}""".replace('NET', re.search(r'const NET = (\d+)', (APP / 'js/ear.js').read_text('utf-8'))[1]))
def heard(page, word):
    """One of his words was understood. Only if the lesson listens to it now"""
    live = page.evaluate(SESSION % '[s?.live,!!s?.ears]'); assert live[1], 'the lesson does not listen'
    if word not in (live[0] or []): return False
    page.evaluate(SESSION % f"s.ears.heard({json.dumps(word)})"); return True
def lesson(page, steps, out='#/path', day='w1.d1'):
    """These pieces as a lesson, as if nothing had been learned yet, begun the way the first screen does it. steps: [[type, [id, …]], …]. out: where it leads in the end"""
    page.goto(URL + '#/path'); page.wait_for_selector('nav:not([hidden])')   # a page that does not draw itself again when a recording arrives
    page.evaluate("""async([steps,out,day])=>{const [{begin},c,s]=await Promise.all(['play','content','store'].map(x=>import('/Arabic/js/'+x+'.js')));
      s.progress.items={};s.progress.parts={};s.progress.log=[];history.pushState({play:1},'','#/play');document.getElementById('nav').hidden=true;
      begin({steps:steps.map(([type,ids])=>({type,items:ids.map(i=>c.byId.get(i)),day:c.days.find(d=>d.id===day)})),minutes:1},()=>{location.hash=out})}""", [steps, out, day]); page.evaluate(TRACE)
def study(page, mark=lambda item, kind: 'right', timeout=400, each=None):
    """Goes through a lesson with nothing but his words, to its end. mark(item, type): what he says once he has heard the answer. Returns the items in their order"""
    end, seen = time.time() + timeout, []
    while time.time() < end:
        v = page.evaluate(SESSION % "v?[v.phase,v.item?.id,v.type,v.at]:null")
        if v is None: return seen
        if v[0] == 'wait' and (not seen or seen[-1] != v[1:]): seen.append(v[1:]); each and each(*v[1:3])
        if v[0] in ('wait', 'mark'): heard(page, 'okay' if v[0] == 'wait' else mark(*v[1:3]))
        page.wait_for_timeout(30)
    raise TimeoutError('the lesson does not end\n' + page.inner_text('body')[:600])
at = lambda page, phase, item=None, timeout=20000: until(page, SESSION % (f"v?.phase==={json.dumps(phase)}" + (f"&&v.item?.id==={json.dumps(item)}" if item else '')), timeout, 40)

TRACE = '''async ()=>{const m=await import('/Arabic/js/play.js');const s=m.session;window.T=[];const t0=performance.now();let last='';
 const f=()=>{const v=s.view;const k=[v.phase,v.item?.id??v.intro??'',v.type??'',v.rate??'',v.shown?'shown':'',v.score!==null?'['+v.score+']':'',v.voice?'':'buttons',v.reply?'reply':'',v.line>=0?'line'+v.line:'',v.extra?'extra':'',v.paused?'PAUSED':'',v.trouble??''].filter(x=>x!=='').join(' | ');if(k!==last){last=k;T.push(((performance.now()-t0)/1000).toFixed(1)+' '+k)}};
 s.addEventListener('view',f);f()}'''
