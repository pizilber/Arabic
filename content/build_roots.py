"""בונה את docs/data/roots.json מתוך roots.txt: הסיפורים של הטאב "שורשים".

ההנחיות לכתיבה והמבנה של כל סיפור מוסברים בראש roots.txt.
הסקריפט בודק שכל מילה נמצאת במאגר ומוזכרת בטקסט, שיש מקור, שהסיפור קצר, ושלפחות חצי מהסיפורים בצד העברי.
הרצה: python3 content/build_roots.py   (אחרי build_words.py)"""
import datetime, json, pathlib, re, unicodedata

HERE = pathlib.Path(__file__).parent
DATA = HERE.parent / 'docs' / 'data'
OUT = DATA / 'roots.json'
bare = lambda s: re.sub(r'[\u064B-\u0652\u0670]', '', s)
nfc = lambda s: unicodedata.normalize('NFC', s)
MOST = 100  # מילים בסיפור

# הסוגים לפי הסדר באפליקציה. חמשת הראשונים הם הצד העברי
TYPES = [
    ('תנ"ך', 'מילים יומיומיות בערבית שיושבות בתוך פסוק'),
    ('עברית', 'מילים שעברו בין השפות, או שצמחו מאותו שורש'),
    ('ארמית', 'הגמרא, דניאל ומה שנשאר מהם בדיבור'),
    ('מילים שנפרדו', 'נשמעות אותו דבר, אומרות משהו אחר'),
    ('כללים לניחוש', 'איך לזהות מילה שעוד לא למדת'),
    ('בתוך המדוברת', 'מילים מהדיבור שמתגלות כמשפחה אחת'),
    ('מול הספרותית', 'מה קרה למילה בדרך אל הדיבור'),
    ('היסטוריה', 'מאיפה המילה הגיעה, ומה היא היתה קודם'),
    ('ניבים שכנים', 'איך אומרים את זה במצרים, במפרץ ובכפר ליד'),
    ('ביטויים', 'מה יש מאחורי המשפט'),
]
HEBREW = 5
NAMES = [t for t, _ in TYPES]


def finder():
    """מוצא את המזהה המדויק במאגר. כששתי מילים נכתבות אותו דבר, זו שהמזהה שלה בלי ניקוד נכתבת בלי ניקוד, והשנייה איתו."""
    ids = [w['id'] for w in json.loads((DATA / 'words.json').read_text('utf-8'))['w']]
    exact = {nfc(i): i for i in ids}

    def find(word, where):
        if nfc(word) in exact:
            return exact[nfc(word)]
        near = [i for i in ids if bare(i) == bare(word)]
        if len(near) == 1 and word == bare(word):
            return near[0]
        raise SystemExit(f'{where}: {word} לא נמצאת במאגר' + (f'. אולי {" או ".join(near)}' if near else ''))
    return find, ids


def stories():
    """כל סיפור: שורת הכותרת, השדות והפסקאות."""
    now = None
    for line in (HERE / 'roots.txt').read_text('utf-8').splitlines():
        if line.startswith('#') or not line.strip():
            continue
        head = re.fullmatch(r'\[([a-z0-9-]+)\] (.+?) \| (\d{4}-\d\d-\d\d)', line.strip())
        if head:
            if now:
                yield now
            now = {'id': head[1], 'type': head[2], 'at': head[3], 'p': []}
            continue
        field = re.match(r'(כותרת|מילים|להוספה|מקורות|משוער): (.+)', line)
        if field and not now['p']:
            now[field[1]] = field[2].strip()
        else:
            now['p'].append(line.strip())
    yield now


def main():
    find, ids = finder()
    out, seen = [], set()
    for s in stories():
        i = s['id']
        assert i not in seen, f'{i}: מזהה כפול'
        seen.add(i)
        assert s['type'] in NAMES, f'{i}: אין סוג כזה, {s["type"]}'
        assert datetime.date.fromisoformat(s['at']) and s['p'] and s.get('כותרת') and s.get('מקורות'), f'{i}: חסר משהו'
        main_, _, more = s['מילים'].partition('|')
        words = [[find(w.strip(), i) for w in part.split(',') if w.strip()] for part in (main_, more)]
        text = [re.sub(r'\{([^}]+)\}', lambda m: '{' + find(m[1], i) + '}', p) for p in s['p']]
        used = set(re.findall(r'\{([^}]+)\}', ' '.join(text)))
        assert used == set(words[0] + words[1]), f'{i}: המילים ברשימה ובטקסט שונות: {used ^ set(words[0] + words[1])}'
        assert 1 <= len(words[0]) <= 3, f'{i}: בשלט יש מקום לשלוש מילים'
        n = len(' '.join(text).split())
        assert n <= MOST, f'{i}: {n} מילים, יותר מ-{MOST}'
        add = [[c.strip() for c in a.split('=')] for a in s.get('להוספה', '').split(';') if a.strip()]
        for a, _he in add:
            assert bare(re.split('[–/،]', a)[0].strip()) not in {bare(x) for x in ids}, f'{i}: {a} כבר במאגר'
        src = [re.fullmatch(r'(.+?)(?: (https://\S+))?', x.strip()).groups() for x in s['מקורות'].split(' ; ')]
        out.append({'id': i, 't': NAMES.index(s['type']), 'h': s['כותרת'], 'w': words[0], 'm': words[1], 'p': text, 'at': s['at'], 'src': [[n_, u] if u else [n_] for n_, u in src]}
                   | ({'add': add} if add else {}) | ({'maybe': s['משוער']} if 'משוער' in s else {}))
    he = sum(s['t'] < HEBREW for s in out)
    assert he * 2 >= len(out), f'רק {he} מתוך {len(out)} סיפורים בצד העברי'
    # מספר המילים במאגר ביום של הסיפורים האחרונים. ממנו האפליקציה סופרת כמה מילים נוספו מאז
    at, count = max(s['at'] for s in out), len(ids)
    if OUT.exists():
        old = json.loads(OUT.read_text('utf-8'))
        if old['at'] == at:
            count = old['words']
    OUT.write_text(json.dumps({'at': at, 'words': count, 'types': [list(t) for t in TYPES], 's': out}, ensure_ascii=False, separators=(',', ':')) + '\n', 'utf-8')
    size = [len(' '.join(s['p']).split()) for s in out]
    print(f'{len(out)} סיפורים, {he} בצד העברי. {min(size)} עד {max(size)} מילים, בממוצע {sum(size) // len(size)}')
    for t, name in enumerate(NAMES):
        print(f'  {name}: {sum(s["t"] == t for s in out)}')


main()
