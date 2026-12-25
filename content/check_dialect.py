"""האם המילים מדוברות? משווה את מאגר המילים ואת המשפטים שנכתבו לאפליקציה למילון הפלסטיני Maknuune.

    LEX=/path/to/data python3 content/check_dialect.py [4]

LEX היא התיקייה data מתוך הקובץ dictionary.zip של OpenLevantine.
מודפסות מילים שאין להן ערך במילון, ומילים שמופיעות בו לכל היותר במספר כזה של משפטי דוגמה.
מילה שאינה מדוברת מחליפים. אם דובר אמר אותה בריאיון, רושמים ב-words_course.txt מה אומרים ביום-יום.
"""
import collections, json, os, pathlib, re, sys

from build_words import DATA, bare, forms

LEX, FEW = pathlib.Path(os.environ['LEX']), int(sys.argv[1]) if len(sys.argv) > 1 else 4
AR = '[\u0621-\u064A]+'


def norm(s):
    return re.sub('[أإآٱ]', 'ا', bare(s)).replace('ى', 'ي').replace('ة', 'ه')


def load(f):
    s = f.read_text('utf-8')
    return json.loads(s[s.index('=') + 1:].rstrip().rstrip(';'))


def strings(x):
    if isinstance(x, str): yield x
    elif isinstance(x, list):
        for y in x: yield from strings(y)


entries, uses = set(), collections.defaultdict(set)
for f in LEX.glob('*.js'):
    if f.stem == 'heads': entries |= {norm(h[0]) for h in load(f)}
    if not f.stem.isdigit(): continue
    for entry in load(f):
        entries |= {norm(x[0]) for x in entry[1]}
        for s in strings(entry[0]):
            if re.search(AR + ' ', s):
                for t in re.findall(AR, norm(s)): uses[t].add(s)

bank = json.loads((DATA / 'words.json').read_text('utf-8'))
print('מילים במאגר')
for w in bank['w']:
    known = norm(w['ar']) in entries
    n = len(set().union(*(uses.get(norm(f), ()) for f in forms({'x': '', 'v': 0, **w}))))
    if not known or n <= FEW:
        print(f"{n:4} {'' if known else 'אין ערך '}{w['ar']} = {w['he']}" + (f" (ביום-יום: {w['lit']})" if w.get('lit') else ''))

print('\nצורות במשפטים שנכתבו לאפליקציה, שאינן מופיעות באף דוגמה')
for f in sorted(DATA.glob('week*.json')):
    j = json.loads(f.read_text('utf-8'))
    for x in [x for d in j['days'] for x in d['s']] + [x for p in j['story']['p'] for x in p['s']]:
        new = [t for t in re.findall(AR, bare(x['ar'])) if norm(t) not in uses and norm(t) not in entries] if x.get('src') != 'lex' else []
        if new: print(x['id'], ' '.join(new), '|', x['he'])
