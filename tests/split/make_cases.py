"""Makes recordings of several texts, spoken by espeak, to measure how well splitRecording (recordings/wav.js) cuts them.

    python3 tests/split/make_cases.py    writes tests/split/cases
    node tests/split/measure.mjs         cuts them, and counts what went wrong

Only needed after a change in how recordings are cut.
"""

import json
import pathlib
import re
import sys

import numpy as np

HERE = pathlib.Path(__file__).parent
sys.path.insert(0, str(HERE.parent / 'browser'))
import speech  # noqa: E402

CASES = HERE / 'cases'
SR = 24000
rng = np.random.default_rng(33)


def text_of(x):
    """What Google is asked to say: the text without vowels, unless another one is given."""
    return x.get('t') or re.sub(r'[\u064B-\u0652\u0670]', '', x['ar'])


def batches():
    """The groups in which the first week is recorded: [(language, texts)]."""
    week = json.loads((HERE.parent.parent / 'docs/data/week1.json').read_text('utf-8'))
    for day in week['days']:
        yield 'ar', [text_of(x) for x in day['s']]
        words = day['drill'] + [form for x in day['s'] for form in x['f']]
        for i in range(0, len(words), 10):
            yield 'ar', [text_of(x) for x in words[i : i + 10]]
        yield 'he', [x['he'] for x in day['s']]
    for part in week['story']['p']:
        yield 'ar', [text_of(x) for x in part['s']]


def record(texts, lang, pause, noise):
    """pause(i): the silence after text i, in seconds. Returns the sound, and where each text is in it."""
    sound = [np.zeros(int(SR * rng.uniform(0.1, 0.5)))]
    truth = []
    for i, text in enumerate(texts):
        y = speech.say(text, lang) * rng.uniform(0.5, 1.2)
        y = np.trim_zeros(np.where(np.abs(y) < 2e-4, 0, y))
        start = sum(map(len, sound))
        truth.append([start, start + len(y)])
        sound += [y, np.zeros(int(SR * (pause(i) if i < len(texts) - 1 else 0.4)))]
    x = np.concatenate(sound).astype(np.float32)
    return x + rng.standard_normal(len(x)).astype(np.float32) * noise, truth


def usual(_):
    return rng.uniform(0.8, 1.8)


CASES.mkdir(exist_ok=True)
cases = []


def save(name, sound, truth, letters, good):
    sound.astype('<f4').tofile(CASES / f'{name}.f32')
    cases.append({'name': name, 'letters': letters, 'truth': truth, 'good': good})


for k, (lang, texts) in enumerate(batches()):
    letters = [len(re.sub(r'[^\u0590-\u05FF\u0621-\u064A]', '', t)) for t in texts]
    save(f'ok{k}', *record(texts, lang, usual, 10 ** rng.uniform(-4.2, -2.9)), letters, True)
    if k % 3 or len(texts) < 3:
        continue
    # two texts that run into each other, and a text that was left out: both have to be refused
    merged = int(rng.integers(0, len(texts) - 1))
    save(f'merge{k}', *record(texts, lang, lambda i: 0.22 if i == merged else usual(i), 1e-4), letters, False)
    lost = int(rng.integers(0, len(texts)))
    save(f'drop{k}', *record(texts[:lost] + texts[lost + 1 :], lang, usual, 1e-4), letters, False)
(CASES / 'cases.json').write_text(json.dumps(cases))
print(len(cases), 'cases')
