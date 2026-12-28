"""בונה את docs/data/words.json: מאגר המילים, ובאיזו מילה מהמאגר מופיעה כל צורה בטקסטים של הקורס.

words_course.txt  המילים של השיעורים ושל הריאיונות, בצורת הבסיס שלהן
words_small.txt   מילות שאלה, קישור ויחס
words_new.txt     מילים נפוצות שלא מופיעות בקורס, עם משפט לדוגמה
meanings.txt      פירושים בעברית שיש להם יותר ממילה אחת בערבית, בשביל השאלות מעברית לערבית
בכולן, בעמודה של ההקלטה: תחילת המזהה של הקלטה מתוך voices_src.json, או ~ למילה שנכתבת כמו מילה אחרת במאגר ונבדלת ממנה רק בניקוד.
מהעמודה הזאת נקבע המזהה של המילה, ולפיו נשמר מה שכבר ידוע עליה. לכן היא לא משתנה, גם אם את הכרטיסים מקליט Google.
מה נשלח ל-Google לכל מילה, עם ניקוד או בלי, נקבע ב-say.py.
הרצה: python3 content/build_words.py [-v]   (עם -v נכתב גם מה שויך לכל מילה)"""
import json, pathlib, re, sys
import say
from say import bare

HERE = pathlib.Path(__file__).parent
DATA = HERE.parent / 'docs' / 'data'
TOKEN = r'[\u0621-\u064A\u064B-\u0652\u0670]+'
norm = lambda s: re.sub('[أإآ]', 'ا', bare(s)).replace('ى', 'ي').replace('ة', 'ه')

# צורות שאפשר לשייך ליותר ממילה אחת, או שהסקריפט טועה בהן. ריק: אין להן כרטיס
FIXED = {
    'مرة': 'مرة', 'بتعمل': 'عمل', 'بتعملوا': 'عمل', 'نعمل': 'عمل', 'أعمل': 'عمل', 'العمل': 'عَمَل', 'ترجع': 'رجع', 'ارجع': 'رجع', 'رجع': 'رجع', 'يرجع': 'رجع', 'أرجع': 'رجع',
    'بدل': 'بدل', 'المحل': 'محل', 'توصل': 'وصل', 'يوصلوش': 'وصل', 'يوصلوا': 'وصل', 'يحملوهم': 'حمل', 'بقلك': 'قال', 'بتقلي': 'قال', 'بيقلي': 'قال', 'بقلو': 'قال', 'قلتلك': 'قال', 'قلتلو': 'قال',
    'حلو': 'حلو', 'عم': 'عم', 'مش': 'مش', 'مين': 'مين', 'ما': '', 'وما': '', 'لما': '', 'الدالول': '', 'أول': 'أول', 'هوني': 'هون',
}


# מילים שהפירוש שלהן הוא הסבר, ולכן אי אפשר לשאול איך אומרים אותן
ONE = {'رح', 'عم', 'إنو', 'اللي'}


def rows(name):
    for l in (HERE / name).read_text('utf-8').splitlines():
        if l.strip() and not l.startswith('#'):
            yield [c.strip() for c in l.split('|')]


def voices():
    """הטקסט של כל הקלטה של מילה, לפי עשר האותיות הראשונות של הקובץ."""
    src = json.loads((HERE / 'voices_src.json').read_text('utf-8'))['clips']
    return {c['id'][2:]: c.get('t', bare(c['ar'])) for c in src if c['id'].startswith('w-')}


def meanings():
    """לכל פירוש: הקבוצות של המילים שאומרות אותו, עם הבהרה לשאלה והסבר על ההבדל."""
    out = {}
    for c in rows('meanings.txt'):
        he, ar, hint, note = (c + [''] * 4)[:4]
        assert not re.search('[\u0600-\u06FF]', he + hint) and not re.search('[\u0590-\u05FF]', ar), c
        out.setdefault(he, []).append({'w': [norm(x.strip()) for x in ar.split('،')]} | ({'hint': hint} if hint else {}) | ({'note': note} if note else {}))
    return out


def texts():
    """כל המשפטים של הקורס: (מזהה, ערבית), וגם הפירושים של הצורות."""
    out, gloss = [], {}
    for name in ('week1', 'week2', 'talk1', 'talk2'):
        j = json.loads((DATA / f'{name}.json').read_text('utf-8'))
        gloss |= j['gloss']
        parts = j['days'] and [d['s'] for d in j['days']] + [p['s'] for p in j['story']['p']] if 'days' in j else [p['s'] for p in j['p']]
        out += [(x['id'], x['ar']) for p in parts for x in p]
    return out, gloss


PRE = ['', 'ال', 'و', 'وال', 'ب', 'بال', 'ل', 'لل', 'لال', 'ف', 'فال', 'ع', 'عال', 'هال', 'وب', 'ول', 'وع', 'ولل', 'وعال', 'وبال', 'من']
SUF = ['', 'ي', 'ك', 'و', 'ه', 'ها', 'نا', 'كم', 'هم', 'ني', 'ين', 'ات', 'ش']
VERB = ['', 'ت', 'نا', 'وا', 'و', 'تي', 'تو', 'ها', 'ه', 'ك', 'ني', 'كم', 'هم', 'ي', 'ش', 'له', 'لي', 'لك', 'تها', 'تهم', 'وه', 'وها', 'وهم', 'وني', 'توا', 'تك', 'ته']
NOW = ['ي', 'ت', 'ن', 'ا', 'بي', 'بت', 'من', 'بن', 'ب', 'مني', 'م']


def forms(w):
    """הצורות שבהן מילה יכולה להופיע בתוך משפט."""
    out = set()
    for f in filter(None, (w['ar'], w['x'])):
        f = norm(f)
        stem = [f] + ([f[:-1] + 'ت', f[:-1]] if f.endswith('ه') else []) + ([f[:-1] + 'ا', f[:-1]] if f.endswith('ي') else [])
        if w['v']:
            for s in stem:
                if s.startswith('ي') and f == norm(w['x']):
                    s, begin = s[1:], NOW + ['']
                else:
                    begin = ['']
                out |= {a + b + s + c for a in ('', 'و', 'ف', 'ما', 'ل') for b in begin for c in VERB}
        else:
            # במילה של שתי אותיות כל תוספת כבר עושה מילה אחרת
            out |= {a + s + c for a in PRE for s in stem for c in SUF} if len(f) > 2 else {a + f for a in ('', 'ال', 'و', 'بال', 'وال')}
    return out


def main():
    keys, words, ids = voices(), [], set()
    for file, l in (('words_course.txt', 0), ('words_small.txt', 2), ('words_new.txt', 1)):
        for c in rows(file):
            c += [''] * (8 - len(c))
            lit = c[6] if l != 1 else ''
            ar, he, x, pic = c[:4]
            rec = c[4 if l == 1 else 5]
            name = '' if not rec else ar if rec == '~' else keys[rec[:10]]
            w = {'id': name or bare(ar), 'ar': ar, 'he': he, 'x': x, 'p': pic, 'v': bool(re.match('ي', x)) and not bare(ar).startswith('ي'), 'hint': '' if l == 1 else c[4]}
            t = say.word(ar, w['v'] or w['id'] != bare(ar)).get('t', '')
            if t and t != bare(ar): w['t'] = t
            if l: w['l'] = l
            if lit: w['lit'] = lit
            if bare(ar) in ONE and l == 2: w['one'] = 1
            if l == 1: w |= {'ex': c[5], 'exhe': c[6], **({'src': c[7]} if c[7] else {})}
            assert w['id'] not in ids, w['id']
            ids.add(w['id'])
            words.append(w)
    sents, gloss = texts()
    by = {}
    for i, w in enumerate(words):
        for f in forms(w): by.setdefault(f, []).append(i)
    base = {}
    for i, w in enumerate(words):
        for f in (w['ar'], w['x']):
            if f: base.setdefault(norm(f), []).append(i)
        for f in w['hint'].split(): base.setdefault('!' + norm(f), []).append(i)
    tok, left, doubt = {}, {}, {}
    for sid, text in sents:
        for m in re.findall(TOKEN, text):
            b = bare(m)
            if b in tok or b in left: continue
            g = gloss.get(b, '')
            if b in FIXED:
                assert not FIXED[b] or FIXED[b] in ids, b
                if FIXED[b]: tok[b] = FIXED[b]
                else: left[b] = g
                continue
            inside = [x for p in re.findall(r'\(([^)]*)\)', g) for x in re.findall(TOKEN, p)] + re.findall(r'מ-(' + TOKEN + ')', g)
            # "عالدكان = לחנות (على + الدكّان)": המילה היא חנות, לא על
            named = [h for x in inside if (h := base.get(norm(x)) or by.get(norm(x)))]
            hit = base.get('!' + norm(b)) or (len(base.get(norm(b), [])) == 1 and base[norm(b)]) or next((h for h in named if words[h[0]].get('l') != 2), None) or (named and named[0]) or base.get(norm(b)) or by.get(norm(b), [])
            hit = list(dict.fromkeys(hit))
            if len(hit) == 1: tok[b] = words[hit[0]]['id']
            elif hit: doubt[b] = [words[i]['id'] + ' ' + words[i]['he'] for i in hit]; tok[b] = words[hit[0]]['id']
            else: left[b] = g
    # צורות הבסיס עצמן, גם כשהן לא מופיעות כך באף משפט. צורה של שתי מילים שונות נשארת בלי שיוך
    plain = {}
    for w in words:
        for f in filter(None, (w['ar'], w['x'])): plain.setdefault(bare(f), set()).add(w['id'])
    for f, i in plain.items():
        if len(i) == 1 and f not in left: tok.setdefault(f, *i)
    out = [{k: v for k, v in w.items() if v and k not in ('hint', 'v')} | ({'v': 1} if w['v'] else {}) for w in words]
    for w in out:
        assert not re.search('[\u0600-\u06FF]', w['he'] + w.get('exhe', '')), w['he']
        assert not re.search('[\u0590-\u05FF]', w['ar'] + w.get('x', '') + w.get('ex', '')), w['ar']
    (DATA / 'words.json').write_text(json.dumps({'w': out, 'tok': tok, 'm': meanings()}, ensure_ascii=False, separators=(',', ':')), 'utf-8')
    if '-v' in sys.argv:
        rev = {}
        for b, i in tok.items(): rev.setdefault(i, []).append(f'{b}={gloss.get(b, "").split(".")[0]}')
        for w in words:
            if w['id'] in rev: print(w['id'], w['he'], '<-', ' ; '.join(rev[w['id']]))
        print('\nDOUBT'); [print(b, gloss.get(b), v) for b, v in doubt.items()]
        print('\nLEFT'); print(' ; '.join(f'{b}={g}' for b, g in left.items()))
        print('\nNOT IN TEXTS', [w['id'] for w in words if 'l' not in w and w['id'] not in rev])
    print(len(words), 'words,', len(tok), 'forms mapped,', len(doubt), 'in doubt,', len(left), 'left')


if __name__ == '__main__':
    main()
