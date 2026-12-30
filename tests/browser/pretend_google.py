"""A stand-in for Google's API: it answers in the documented form, with speech from espeak."""

import base64
import io
import json
import re
import threading
import urllib.parse
import wave

import numpy as np
import speech

KEY = 'test-key-123'
SR = 24000
MODELS = (
    'gemini-3.8-flash-tts',
    'gemini-3.8-flash-lite-tts',
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-transcribe-1',
    'gemini-3.5-transcribe',
)
DESIGNED = {
    'id': 'voice_abc123',
    'type': 'prompted',
    'display_name': 'ירושלים',
    'prompted': {'input': 'A native Palestinian woman in her thirties from East Jerusalem.'},
}
CATALOGUE = [
    {'id': 'Kore', 'type': 'prebuilt', 'display_name': 'Kore', 'language_code': 'en-US', 'persona': 'Firm'},
    {
        'id': 'en-us-kira-3',
        'type': 'prebuilt',
        'display_name': 'Kira',
        'language_code': 'en-US',
        'accent': 'American',
        'persona': 'Warm, Friendly',
    },
    {'id': 'en-us-kirana-1', 'type': 'prebuilt', 'display_name': 'Kirana', 'language_code': 'en-IN'},
]
ANSWER = {
    'heard': 'מה ההבדל בין אחרי לאחר כך',
    'parts': [
        {'lang': 'he', 'text': 'אחרי בא לפני שם עצם.'},
        {'lang': 'ar', 'text': 'بعد الشغل'},
        {'lang': 'he', 'text': 'ואחר כך עומד לבד.'},
        {'lang': 'ar', 'text': 'بعدين رحت'},
    ],
}


def wav(x, sr=SR):
    b = io.BytesIO()
    w = wave.open(b, 'wb')
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(sr)
    w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())
    w.close()
    return b.getvalue()


def text64(b):
    return base64.b64encode(b).decode()


def in_new_form(path, body):
    """A request in the older form of the API (generateContent), as the newer one would have it."""
    parts = body['contents'][0]['parts']
    config = body['generationConfig']
    if 'tts' in path:
        given = [{'content': [{'type': 'text', 'text': parts[0].get('text', '')}]}]
    else:
        given = [{'type': 'audio'} if 'inlineData' in x else {'type': 'text', **x} for x in parts]
    return {
        'model': path.split('/')[1].split(':')[0],
        'input': given,
        'generation_config': {'speech_config': [config.get('speechConfig', {}).get('voiceConfig', {})]},
        'response_format': {'schema': config.get('responseJsonSchema')},
    }


class Google:
    """What the tests can change: fail(path, body) gives 'net' for no connection, or (status, answer) for a refusal.
    asked: what the listeners write down when he asks something, one text for both or a pair. bad_check: what the
    proofreader hears instead of the first text, once for each. who(n): who is heard in each of n verbs. speed: of the
    voice. log: every request that came, as (path, body)."""

    def __init__(self, speed=1.0):
        self.log, self.fail, self.bad_check, self.who = [], None, [], None
        self.asked = 'מה ההבדל בין אחרי לאחר כך'
        self.speed = speed
        self.voices, self.catalogue = [DESIGNED], list(CATALOGUE)
        self.rng, self.lock = np.random.default_rng(1), threading.Lock()

    def tts(self, text, lang):
        """The texts with a pause after each, over a soft noise."""
        with self.lock:
            out = [np.zeros(3000)]
            for i, part in enumerate(text.split('<long pause>')):
                if i:
                    out.append(np.zeros(int(SR * self.rng.uniform(0.9, 1.6))))
                out.append(speech.say(part.strip(), lang, rate=int(170 * self.speed)))
            x = np.concatenate([*out, np.zeros(4000)]).astype(np.float32)
            return x + self.rng.standard_normal(len(x)).astype(np.float32) * 3e-4

    def __call__(self, route):
        request = route.request
        path = request.url.split('/v1beta/')[1]
        body = json.loads(request.post_data) if request.post_data else None
        key = request.headers.get('x-goog-api-key')
        assert key, 'request without a key'
        self.log.append((path, body))
        refusal = self.fail(path, body) if self.fail and key == KEY else None
        if refusal == 'net':
            return route.abort('internetdisconnected')
        if key != KEY:
            message = 'API key not valid. Please pass a valid API key.'
            status, answer = 400, {'error': {'code': 400, 'message': message, 'status': 'INVALID_ARGUMENT'}}
        elif refusal:
            status, answer = refusal
        else:
            status, answer = 200, self.answer(request.method, path, body)
        route.fulfill(
            status=status,
            content_type='application/json',
            headers={'access-control-allow-origin': '*'},
            body=json.dumps(answer, ensure_ascii=False),
        )

    def answer(self, method, path, body):
        if path.startswith('models?'):
            return {'models': [{'name': f'models/{m}'} for m in MODELS]}
        if path.startswith('voices'):
            return self.voice(method, path, body)
        old_form = path.endswith(':generateContent')
        if old_form:
            body = in_new_form(path, body)
        if 'tts' in body['model']:
            return self.recording(body, old_form)
        schema = (body.get('response_format') or {}).get('schema') or {}
        if 'transcribe' in body['model'] or 'text' in (schema.get('properties') or {}):
            text = self.question(body['model'])
        else:
            checks = schema['type'] == 'array'
            assert checks or 'parts' in schema['properties'], 'nobody is asked whether he was right'
            text = json.dumps(self.checked(body, schema) if checks else ANSWER, ensure_ascii=False)
            if old_form:
                text = f'```json\n{text}\n```'
        if old_form:
            thought = [{'text': 'hm', 'thought': True}] if text.startswith('```') else []
            return {'candidates': [{'content': {'parts': [*thought, {'text': text}]}}]}
        said = {'type': 'model_output', 'content': [{'type': 'text', 'text': text}]}
        return {'id': 'i2', 'status': 'completed', 'steps': [{'type': 'thought'}, said] if text else []}

    def voice(self, method, path, body):
        if path.startswith('voices?'):
            search = urllib.parse.parse_qs(path.split('?')[1]).get('search')
            fits = lambda v: search[0].lower() in (v['display_name'] + v.get('persona', '')).lower()
            return {'voices': [v for v in self.catalogue if fits(v)] if search else self.voices}
        if method == 'DELETE':
            return {}
        sample = {'data': text64(wav(self.tts('مرحبا كيفك', 'ar'))), 'mime_type': 'audio/wav'}
        if method == 'GET':
            return {'id': path[len('voices/') :], 'sample_audio': sample}
        name = body['voice']['display_name']
        made = {'id': f'voice_new{len(self.voices)}', 'type': 'prompted', 'display_name': name}
        self.voices.insert(0, {**made, 'sample_audio': sample})
        return self.voices[0]

    def recording(self, body, old_form):
        text = body['input'][0]['content'][0]['text']
        assert body['generation_config']['speech_config'][0]['voice']
        sound = wav(self.tts(text, 'he' if re.search('[\u05d0-\u05ea]', text) else 'ar'))
        if old_form:
            data = {'mimeType': 'audio/L16;codec=pcm;rate=24000', 'data': text64(sound[44:])}
            return {'candidates': [{'content': {'parts': [{'inlineData': data}]}}]}
        audio = {'type': 'audio', 'mime_type': 'audio/wav', 'data': text64(sound)}
        return {'id': 'i1', 'status': 'completed', 'steps': [{'type': 'model_output', 'content': [audio]}]}

    def question(self, model):
        """What a listener writes down. One of the two answers as JSON."""
        writes = 'transcribe' in model
        text = self.asked if isinstance(self.asked, str) else self.asked[not writes]
        return text if writes else json.dumps({'text': text}, ensure_ascii=False)

    def checked(self, body, schema):
        n = sum(x['type'] == 'audio' for x in body['input'])
        if 'who' in schema['items']['properties']:
            return [{'i': i, 'who': w} for i, w in enumerate(self.who(n) if self.who else ['unsure'] * n)]
        wrong = self.bad_check.pop(0) if self.bad_check else None
        return [{'i': i, 'heard': wrong if wrong and not i else 'x', 'same': bool(i) or not wrong} for i in range(n)]
