"""With a key for Claude, Claude answers his questions. Listening stays with Google, and Gemini steps in when Claude cannot answer."""

from harness import *

mic_file(lead=1.2, tail=1.4)
g = Google(speed=1.8)
KEY = 'sk-ant-test-000'


class Claude:
    """Answers like the documented Messages API, and refuses what it would refuse."""

    def __init__(self):
        self.seen, self.fail = [], None

    def closed(self, s):
        if isinstance(s, dict):
            assert not {'minItems', 'maxItems', 'minLength', 'maximum'} & set(s) or 'type' not in s, s
            if s.get('type') == 'object':
                assert s.get('additionalProperties') is False, s
            for v in s.values():
                self.closed(v)
        elif isinstance(s, list):
            [self.closed(v) for v in s]

    def __call__(self, route):
        r = route.request
        b = json.loads(r.post_data)
        h = r.headers

        def send(j, status=200):
            route.fulfill(
                status=status,
                content_type='application/json',
                headers={'access-control-allow-origin': '*'},
                body=json.dumps(j, ensure_ascii=False),
            )

        err = lambda t, m: {'type': 'error', 'error': {'type': t, 'message': m}, 'request_id': 'req_1'}
        assert (
            r.url == 'https://api.anthropic.com/v1/messages'
            and h['anthropic-version'] == '2026-10-21'
            and h['anthropic-dangerous-direct-browser-access'] == 'true'
        )
        assert set(b) == {'model', 'max_tokens', 'system', 'messages', 'output_config'} and b['output_config'][
            'effort'
        ] in ('low', 'medium'), b.keys()
        assert isinstance(b['messages'][0]['content'], str) and 'data' not in b['messages'][0]
        self.closed(b['output_config']['format']['schema'])
        self.seen.append(b)
        if h['x-api-key'] != KEY:
            return send(err('authentication_error', 'invalid x-api-key'), 401)
        if self.fail == 'net':
            return route.abort('internetdisconnected')
        if self.fail == 'hang':
            return None
        if self.fail == 'credit':
            return send(
                err(
                    'invalid_request_error',
                    'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.',
                ),
                400,
            )
        if self.fail == 'busy':
            return send(err('overloaded_error', 'Overloaded'), 529)
        if self.fail == 'gone' and b['model'] == 'claude-sonnet-5-6':
            return send(err('not_found_error', 'model: claude-sonnet-5-6'), 404)
        a = {
            'heard': 'מה זה עמרי',
            'parts': [{'lang': 'he', 'text': 'הגיל שלי, כשאומרים בן כמה אני.'}, {'lang': 'ar', 'text': 'عمري'}],
        }
        send(
            {
                'id': 'msg_1',
                'type': 'message',
                'role': 'assistant',
                'model': b['model'],
                'stop_reason': 'end_turn',
                'stop_sequence': None,
                'usage': {'input_tokens': 1300, 'output_tokens': 150},
                'content': [
                    {'type': 'thinking', 'thinking': '', 'signature': 's'},
                    {'type': 'text', 'text': json.dumps(a, ensure_ascii=False)},
                ],
            }
        )

    def models(self):
        return [b['model'].replace('claude-', '') for b in self.seen]


gemini = lambda: [
    b for _, b in g.log if b and 'patient teacher' in str(b.get('system_instruction', ''))
]  # what it was asked to explain


def ask(page):
    """A question on the page for questions, and back to the settings"""
    c.seen.clear()
    g.log.clear()
    n = len(kv(page)['progress']['asks'])
    page.goto(URL + '#/ask')
    page.fill('#q', 'מה ההבדל?')
    page.click('#qf button')
    until(page, f'progress.asks.length>{n}', 60000)
    a = kv(page)['progress']['asks'][0]['parts'][0]['text']
    page.goto(URL + '#/settings')
    page.wait_for_selector('[data-act=claude]')
    page.wait_for_timeout(500)
    return 'Claude' if 'הגיל שלי' in a else 'Gemini'


def enter(page, key):
    page.fill('#ck', key)
    page.click('#cf button')


with sync_playwright() as p:
    c = Claude()
    ctx, page = open_app(p, g)
    ctx.route('https://api.anthropic.com/**', c)
    seed(page, mode='voice')
    knows_him(page)
    until(
        page,
        "!document.body.innerText.includes('מקליט את יום')&&!!document.querySelector('[data-act=go]:not([disabled])')",
        90000,
    )
    text = lambda: page.inner_text('#app')
    shot = lambda name: (
        page.locator('h2', has_text='שאלות').scroll_into_view_if_needed(),
        picture(page, f'c_{name}'),
    )
    record(page, 'w1.d1.s1')
    quiet(page)

    ok(
        'without a key Gemini answers',
        ask(page) == 'Gemini' and len(gemini()) == 1 and not c.seen and 'Gemini עונה על השאלות שלך' in text(),
    )
    page.click('[data-act=claude]')
    page.wait_for_timeout(200)
    picture(page, 'c_sheet')
    enter(page, 'nonsense')
    says(page, 'לא קיבל את המפתח')
    ok('a wrong key is refused and not kept', not kv(page)['settings'].get('claudeKey'))
    c.fail = 'credit'
    enter(page, KEY)
    says(page, 'אין קרדיט בחשבון ה-API')
    picture(page, 'c_credit')
    ok('an account without credit is explained', not kv(page)['settings'].get('claudeKey'))
    c.fail = None
    enter(page, KEY)
    says(page, 'Claude עונה מעכשיו')
    says(page, 'Claude עונה על השאלות שלך')
    page.wait_for_timeout(300)
    shot('on')
    ok('a good key is checked and kept', kv(page)['settings']['claudeKey'] == KEY)

    # in a lesson: his voice is written down by Google, and only the text goes to Claude
    c.seen.clear()
    g.log.clear()
    g.asked = 'מה זה עמרי'
    lesson(page, [['new', ['w1.d1.s1']]], '#/settings')
    at(page, 'wait')
    heard(page, 'okay')
    at(page, 'mark')
    page.click('[data-k=ask]')
    until(page, "T.some(x=>x.includes('reply'))", 40000)
    page.wait_for_timeout(150)
    picture(page, 'c_reply')
    face = page.inner_text('#face')
    q = c.seen[0]['messages'][0]['content'] if c.seen else ''
    ok(
        'a question in a lesson: Claude explains, Gemini does not',
        len(c.seen) == 1 and not gemini() and 'הגיל שלי' in face and 'عمري' in face,
    )
    ok(
        'it gets the question and the sentence, never a recording',
        'His question: מה זה עמרי' in q
        and next(x['he'] for x in WEEK['days'][0]['s'] if x['id'] == 'w1.d1.s1') in q
        and 'audio' not in json.dumps(c.seen[0]['messages']),
    )
    at(page, 'mark', None, 30000)
    ok(
        'and the lesson waits where it was',
        view(page, '[v.stage,v.item.id,v.score]') == ['tell', 'w1.d1.s1', None],
    )
    heard(page, 'right')
    page.wait_for_selector('[data-leave]', timeout=30000)
    page.click('[data-leave]')
    page.wait_for_selector('[data-act=claude]')
    page.wait_for_timeout(600)
    ok(
        'nobody was asked whether he was right',
        kv(page)['progress']['items']['w1.d1.s1']['h'] == [2] and len(c.seen) == 1,
    )
    ok(
        'the settings show use and cost',
        '2 בקשות, בערך פחות מסנט' in text() or '2 בקשות, בערך 0.01 דולר' in text() or print(text()[:900]),
    )
    shot('used')

    c.fail = 'gone'
    ok(
        'a retired model is replaced by the next one',
        ask(page) == 'Claude' and c.models() == ['sonnet-5-6', 'sonnet-5-5'],
    )
    for f, want in (
        ('busy', 'Claude עמוס כרגע'),
        ('net', 'לא הצלחתי להגיע ל-Claude'),
        ('hang', 'Claude מגיב לאט כרגע'),
        ('credit', 'אין קרדיט בחשבון ה-API'),
    ):
        c.fail = f
        js(page, 'claudeOk()')
        a = ask(page), len(c.seen)
        said = text()
        b = ask(page), len(c.seen)
        ok(
            f'{f}: Gemini steps in, without asking Claude again and again',
            a == ('Gemini', 1) and b == ('Gemini', 0) and want in said and 'בינתיים Gemini ממלא את מקומו' in said,
        )
    shot('down')
    c.fail = None
    js(page, 'claudeOk()')
    ok('and Claude returns', ask(page) == 'Claude' and not gemini() and 'ממלא את מקומו' not in text())
    log = js(page, 'readLog()')
    back = js(page, 'exportProgress()')
    ok(
        'neither the log nor the backup holds the key',
        KEY not in log and KEY not in back and 'claude-sonnet-5-6' in log,
    )
    page.click('[data-act=noclaude]')
    says(page, 'Gemini עונה על השאלות שלך')
    ok('back to Gemini, and the key is gone', KEY not in json.dumps(kv(page), ensure_ascii=False, default=str))
    ok('Gemini answers again', ask(page) == 'Gemini' and not c.seen)
    finish(page)
