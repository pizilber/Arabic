"""With a key for Claude, Claude judges and explains. Hearing stays with Google, and Gemini steps in when Claude cannot answer."""
from harness import *
serve(); mic_file('/tmp/mic.wav', lead=1.2, tail=1.4); g = Google(); g.speed = 1.8
KEY = 'sk-ant-test-000'; fails = []
def ok(name, v):
    print(('PASS ' if v else 'FAIL ') + name)
    if not v: fails.append(name)

class Claude:
    """Answers like the documented Messages API, and refuses what it would refuse."""
    def __init__(self): self.seen, self.fail = [], None
    def closed(self, s):
        if isinstance(s, dict):
            assert not {'minItems', 'maxItems', 'minLength', 'maximum'} & set(s) or 'type' not in s, s
            if s.get('type') == 'object': assert s.get('additionalProperties') is False, s
            for v in s.values(): self.closed(v)
        elif isinstance(s, list): [self.closed(v) for v in s]
    def __call__(self, route):
        r = route.request; b = json.loads(r.post_data); h = r.headers
        def send(j, status=200): route.fulfill(status=status, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(j, ensure_ascii=False))
        err = lambda t, m: {'type': 'error', 'error': {'type': t, 'message': m}, 'request_id': 'req_1'}
        assert r.url == 'https://api.anthropic.com/v1/messages' and h['anthropic-version'] == '2026-10-21' and h['anthropic-dangerous-direct-browser-access'] == 'true'
        assert set(b) == {'model', 'max_tokens', 'system', 'messages', 'output_config'} and b['output_config']['effort'] in ('low', 'medium'), b.keys()
        assert isinstance(b['messages'][0]['content'], str) and 'data' not in b['messages'][0]; self.closed(b['output_config']['format']['schema'])
        self.seen.append(b)
        if h['x-api-key'] != KEY: return send(err('authentication_error', 'invalid x-api-key'), 401)
        if self.fail == 'net': return route.abort('internetdisconnected')
        if self.fail == 'hang': return None
        if self.fail == 'credit': return send(err('invalid_request_error', 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.'), 400)
        if self.fail == 'busy': return send(err('overloaded_error', 'Overloaded'), 529)
        if self.fail == 'gone' and b['model'] == 'claude-sonnet-5-6': return send(err('not_found_error', 'model: claude-sonnet-5-6'), 404)
        if 'parts' in b['output_config']['format']['schema']['properties']: a = {'heard': 'מה זה עמרי', 'parts': [{'lang': 'he', 'text': 'הגיל שלי, כשאומרים בן כמה אני.'}, {'lang': 'ar', 'text': 'عمري'}]}
        else: a = {**{k: g.pending[k] for k in ('kind', 'score', 'say')}, 'best': 1} if g.pending else {'kind': 'answer', 'score': 2, 'say': '', 'best': 1}
        send({'id': 'msg_1', 'type': 'message', 'role': 'assistant', 'model': b['model'], 'stop_reason': 'end_turn', 'stop_sequence': None, 'usage': {'input_tokens': 1300, 'output_tokens': 150}, 'content': [{'type': 'thinking', 'thinking': '', 'signature': 's'}, {'type': 'text', 'text': json.dumps(a, ensure_ascii=False)}]})
    def models(self): return [b['model'].replace('claude-', '') for b in self.seen]

A = lambda heard, kind='answer', score=0, say='': dict(heard=heard, kind=kind, score=score, say=say)
R = A('קוראים לו ראמי', 'answer', 2); NO = A('')
PLAN = """async (ids)=>{const [{begin},c,s]=await Promise.all(['play','content','store'].map(x=>import('/Arabic/js/'+x+'.js')));
 s.progress.items={};begin({steps:[{type:'new',items:ids.map(i=>c.byId.get(i)),day:c.days[0]}],minutes:1},()=>{location.hash='#/path';setTimeout(()=>{location.hash='#/settings'},80)})}"""
def play(page, ids, script):
    seq = iter(script); g.judge = lambda b: next(seq, R); g.judged = 0; c.seen.clear()
    page.evaluate(PLAN, ids); page.evaluate(TRACE); until(page, "!!document.querySelector('[data-leave]')", 90000)
    marks = {k: v['h'] for k, v in kv(page)['progress']['items'].items() if v['h']}; T = page.evaluate('T'); page.click('[data-leave]'); page.wait_for_selector('[data-act=log]'); page.wait_for_timeout(400)
    return marks, T
def enter(page, key):
    page.fill('#ck', key); page.click('#cf button')
with sync_playwright() as p:
    c = Claude(); ctx, page = open_app(p, g); ctx.route('https://api.anthropic.com/**', c); seed(page, mode='voice', knows=True)
    until(page, "!document.body.innerText.includes('מקליט את יום')&&!!document.querySelector('[data-act=go]:not([disabled])')", 90000)
    text = lambda: page.inner_text('#app')
    record(page, 'w1.d1.s1', 'w1.d1.s2'); quiet(page)

    m, T = play(page, ['w1.d1.s1'], [R]); ok('without a key Gemini judges', g.judged == 1 and not c.seen and 'Gemini מחליט אם הבנת' in text())
    page.click('[data-act=claude]'); page.wait_for_timeout(200); page.screenshot(path='/tmp/c_sheet.png')
    enter(page, 'nonsense'); says(page, 'לא קיבל את המפתח'); ok('a wrong key is refused and not kept', not kv(page)['settings'].get('claudeKey'))
    c.fail = 'credit'; enter(page, KEY); says(page, 'אין קרדיט בחשבון ה-API'); page.screenshot(path='/tmp/c_credit.png'); ok('an account without credit is explained', not kv(page)['settings'].get('claudeKey'))
    c.fail = None; enter(page, KEY); says(page, 'Claude בודק מעכשיו'); says(page, 'Claude מחליט אם הבנת'); page.wait_for_timeout(300); page.locator('text=בדיקת התשובות').scroll_into_view_if_needed(); page.screenshot(path='/tmp/c_on.png'); ok('a good key is checked and kept', kv(page)['settings']['claudeKey'] == KEY)

    # an ordinary run: a miss, a question about it, a right answer, the repeat
    m, T = play(page, ['w1.d1.s1', 'w1.d1.s2'], [A('הוא בן עשרים ושבע', 'answer', 1, 'הוא מדבר על עצמו, וגם אומר את השם.'), A('מה זה עמרי', 'question'), NO, R, R])
    ok('Claude judges and explains, Gemini does neither', g.judged == 0 and not any(b.get('model') == 'gemini-3.8-flash' for _, b in g.log if b) and len(c.seen) == 5 and m == {'w1.d1.s1': [1, 2], 'w1.d1.s2': [2]})
    ok('its words reach him', any('וגם אומר את השם' in x for x in T) and any('reply' in x for x in T))
    ok('it gets the transcript and the meaning, never a recording', 'Transcript 1: "הוא בן עשרים ושבע"' in c.seen[0]['messages'][0]['content'] and next(x['he'] for x in WEEK['days'][0]['s'] if x['id'] == 'w1.d1.s1') in c.seen[0]['messages'][0]['content'] and not any('audio' in json.dumps(b['messages']) for b in c.seen))
    ok('the settings show use and cost', '6 בקשות, בערך 0.02 דולר' in text() or print(text()[:900])); page.locator('text=בדיקת התשובות').scroll_into_view_if_needed(); page.screenshot(path='/tmp/c_used.png')

    page.click('[data-sw=claudeFast]'); m, T = play(page, ['w1.d1.s1'], [A('מה זה עמרי', 'question'), R]); ok('quick checking uses the small model, questions the large one', c.models() == ['haiku-5-5', 'sonnet-5-6', 'haiku-5-5']); page.click('[data-sw=claudeFast]')
    c.fail = 'gone'; m, T = play(page, ['w1.d1.s1'], [R]); ok('a retired model is replaced by the next one', c.models() == ['sonnet-5-6', 'sonnet-5-5'] and g.judged == 0)

    for f, want in (('busy', 'Claude עמוס כרגע'), ('net', 'לא הצלחתי להגיע ל-Claude'), ('hang', 'Claude מגיב לאט כרגע'), ('credit', 'אין קרדיט בחשבון ה-API')):
        c.fail = f; page.evaluate("import('/Arabic/js/claude.js').then(m=>m.claudeOk())"); t0 = time.time()
        m, T = play(page, ['w1.d1.s1', 'w1.d1.s2'], [R, R]); ok(f'{f}: Gemini steps in, without asking Claude again and again', m == {'w1.d1.s1': [2], 'w1.d1.s2': [2]} and g.judged == 2 and len(c.seen) == 1 and want in text() and 'בינתיים Gemini ממלא את מקומו' in text())
    page.locator('text=בדיקת התשובות').scroll_into_view_if_needed(); page.screenshot(path='/tmp/c_down.png')

    c.fail = None; page.evaluate("import('/Arabic/js/claude.js').then(m=>m.claudeOk())"); m, T = play(page, ['w1.d1.s1'], [R]); ok('and Claude returns', g.judged == 0 and 'ממלא את מקומו' not in text())
    log = page.evaluate("import('/Arabic/js/store.js').then(m=>m.readLog())"); back = page.evaluate("import('/Arabic/js/store.js').then(m=>m.exportProgress())")
    ok('neither the log nor the backup holds the key', KEY not in log and KEY not in back and 'claude-sonnet-5-6' in log)
    page.click('[data-act=noclaude]'); says(page, 'Gemini מחליט אם הבנת'); ok('back to Gemini, and the key is gone', KEY not in json.dumps(kv(page), ensure_ascii=False, default=str))
    m, T = play(page, ['w1.d1.s1'], [R]); ok('Gemini judges again', g.judged == 1 and not c.seen)
    print('errors', [e for e in page.errors if 'Failed to load' not in e]); print('fails', fails); ctx.close()
