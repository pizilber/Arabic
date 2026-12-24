"""מה שמשותף לכל הריאיונות האמיתיים: בונה את docs/data/talkN.json, ורושם ב-voices_src.json איפה לחתוך.

raw = הקטעים של SHAMS לפי הסדר: (מספר, אורך) או (מספר, מאיפה, עד איפה)
s = (מתי מתחיל, מתי נגמר, ערבית מנוקדת לפי מה שנשמע, פירוש, צורות להדגשה, הערה לקריאה)
זמן הוא שנייה בתוך כל הקטעים יחד, או (מספר קטע, שנייה בתוכו).
צורה עם שני זמנים אחריה נחתכת מהדיבור של האדם עצמו, ולא מוקלטת אצל Google."""
import json, pathlib, re

HERE = pathlib.Path(__file__).parent
DATA = HERE.parent / 'docs' / 'data'
bare = lambda s: re.sub(r'[\u064B-\u0652\u0670]', '', s)
tokens = lambda s: re.findall(r'[\u0621-\u064A\u064B-\u0652\u0670]+', s)


def clip(ar, he, say=None):
    return {'ar': ar, 'he': he} | ({'t': say} if say else {})


def build(TALK, P, G, file, before, say={}):
    """before = הקבצים שכבר יש בהם פירוש למילים. say = מה לשלוח להקלטה במקום צורה בלי ניקוד."""
    t = {k: TALK[k] for k in ('id', 'he', 'about', 'who', 'speaker')} | {'p': []}
    known = {}
    for f in before:
        known |= json.loads((DATA / f'{f}.json').read_text('utf-8'))['gloss']
    used, ids, clips = set(), [], []
    for i, p in enumerate(P, 1):
        pid = f'{TALK["id"]}.p{i}'
        raw, start, end = [], {}, 0
        for seg, *cut in p['raw']:
            raw.append(f'talk/PAL_{seg}.wav' if len(cut) == 1 and len(p['raw']) == 1 or TALK['id'] == 't1' else [f'talk/PAL_{seg}.wav', *([0] + cut)[-2:]])
            start[seg] = end - ([0] + cut)[-2]
            end += cut[-1] - ([0] + cut)[-2]
        at = lambda x: round(start[x[0]] + x[1], 3) if isinstance(x, tuple) else x
        part = {'id': pid, 'intro': p['intro'], 'q': p['q'], 'a': p['a'], 's': []}
        last = 0
        for j, (a, b, ar, he, f, n) in enumerate(p['s'], 1):
            a, b = at(a), at(b)
            assert last <= a < b <= end + .05, (pid, j)
            last = b
            assert len(f) <= 2
            for x in f:
                assert bare(x[0]).rstrip('ـ') in bare(ar), (pid, j, x[0])
            sid = f'{pid}.s{j}'
            forms = []
            for k, (far, fhe, *cut) in enumerate(f, 1):
                forms.append({'id': f'{sid}.f{k}', **clip(far, fhe, say.get(bare(far)))})
                if cut:
                    forms[-1]['k'] = f'cut:{sid}.f{k}'
                    clips.append({'id': f'{TALK["id"]}-{i}-{j}-{k}', 'key': forms[-1]['k'], 'p': TALK['who'], 'raw': raw, 'from': at(cut[0]), 'to': at(cut[1]), 'src': TALK['src'], 'title': TALK['title']} | ({'fade': TALK['fade']} if 'fade' in TALK else {}))
            part['s'].append({'id': sid, **clip(ar, he), 'f': forms, 'n': n})
            used |= {bare(w) for w in tokens(ar)}
            ids += [sid] + [x['id'] for x in part['s'][-1]['f']]
            clips.append({'id': f'{TALK["id"]}-{i}-{j}', 'ar': ar, 'he': he, 'p': TALK['who'], 'raw': raw, 'from': a, 'to': b, 'src': TALK['src'], 'title': TALK['title']})
        clips.append({'id': f'{TALK["id"]}-{i}', 'key': f'talk:{pid}', 'p': TALK['who'], 'raw': raw, 'from': at(p['s'][0][0]), 'to': last, 'src': TALK['src'], 'title': TALK['title']})
        t['p'].append(part)
    assert len(ids) == len(set(ids))
    missing = sorted(used - set(G) - set(known))
    assert not missing, missing
    assert not set(G) - used, set(G) - used
    t['gloss'] = {k: G[k] for k in sorted(G)}
    # רשימת ההקלטות של הריאיון נכתבת לתוך voices_src.json, ומשם build_voices.py חותך אותן
    src = json.loads((HERE / 'voices_src.json').read_text('utf-8'))
    src['clips'] = [c for c in src['clips'] if not c['id'].startswith(TALK['id'] + '-')] + clips
    (HERE / 'voices_src.json').write_text(json.dumps(src, ensure_ascii=False, indent=0), 'utf-8')
    (DATA / f'{file}.json').write_text(json.dumps(t, ensure_ascii=False, separators=(',', ':')), 'utf-8')
    print('ok', len(t['p']), 'parts,', sum(len(p['s']) for p in t['p']), 'sentences,', len(t['gloss']), 'glosses')
