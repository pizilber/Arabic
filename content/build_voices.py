"""מכין את ההקלטות של הדוברים האמיתיים: חותך שקט, משווה עוצמה, וכותב docs/voices ו-docs/data/voices.json.

הרשימה עצמה, כולל המקור של כל הקלטה, נמצאת ב-content/voices_src.json.
קובצי המקור לא נשמרים במאגר. RAW היא התיקייה שבה הם נמצאים:
  words/  ההקלטות מתוך sounds-1.zip עד sounds-3.zip של https://github.com/Anna023000/OpenLevantine (מקורן ב-Wikimedia Commons)
  talk/   קטעי השיחה של SHAMS, https://huggingface.co/datasets/shams-nlp/shams, קובץ wav לכל seg_id
הרצה: RAW=/path python3 content/build_voices.py
עם NEW=1 מוכנות רק ההקלטות שעוד לא קיימות ב-docs/voices."""
import hashlib, json, os, pathlib, re, subprocess, sys
import numpy as np

HERE = pathlib.Path(__file__).parent
DOCS = HERE.parent / 'docs'
RAW = pathlib.Path(os.environ.get('RAW', ''))
SR = 24000
bare = lambda s: re.sub(r'[\u064B-\u0652\u0670]', '', s)


def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-af', 'highpass=f=70', '-f', 's16le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, '<i2').astype(np.float32) / 32768


def piece(path, a=0, b=None):
    """קובץ מקור, או קטע ממנו. מה שנחתך באמצע מקבל שוליים רכים, שלא יישמע קליק בחיבור."""
    x = load(RAW / path)
    if b is None:
        return x
    x = np.pad(x, (0, max(0, round(b * SR) - len(x))))[round(a * SR):round(b * SR)]
    r = np.linspace(0, 1, SR // 100)
    x[:len(r)] *= r
    x[-len(r):] *= r[::-1]
    return x


def squeeze(x, most=.6):
    """מקצר שתיקות ארוכות מאוד בקטע רצוף."""
    n = SR // 100
    e = np.sqrt((x[:len(x) // n * n].reshape(-1, n) ** 2).mean(1))
    quiet, out, run = e < max(np.percentile(e, 8) * 3, np.percentile(e, 95) * .06), [], 0
    for i, q in enumerate(quiet):
        run = run + 1 if q else 0
        if run * n <= most * SR:
            out.append(x[i * n:(i + 1) * n])
    return np.concatenate(out)


def polish(x, trim=True, fade=.012):
    """כמו polish באפליקציה, כדי שהקול האמיתי והקול של Google יישמעו באותה עוצמה."""
    n = SR // 100
    e = np.sqrt((x[:len(x) // n * n].reshape(-1, n) ** 2).mean(1))
    floor, top = np.percentile(e, 8), np.percentile(e, 95)
    thr = max(min(floor * 3, top * .25), top * 0.06, 1e-4)  # בקטע שנחתך מתוך דיבור רצוף אין שקט, וגם החלק החלש שלו הוא דיבור
    on = np.flatnonzero(e > thr)
    assert len(on), 'silent recording'
    if trim:
        a, b = max(0, on[0] * n - int(.05 * SR)), min(len(x), (on[-1] + 1) * n + int(.09 * SR))
        x = x[a:b]
    rms = np.sqrt((e[e > thr] ** 2).mean())
    x = x * min(max(0.11 / rms, .3), 9, .97 / max(np.abs(x).max(), 1e-6))
    f = min(int(.012 * SR), len(x) // 2)
    r = np.linspace(0, 1, f)
    x[:f] *= r
    f = min(int(fade * SR), len(x) // 2)  # ארוך יותר כשהדובר כבר ממשיך למילה הבאה
    x[-f:] *= np.linspace(1, 0, f)
    return x


def main():
    src = json.loads((HERE / 'voices_src.json').read_text('utf-8'))
    out, keep, total = DOCS / 'voices', set(), 0
    out.mkdir(exist_ok=True)
    clips = {}
    for c in src['clips']:
        name = c['id'] + '.mp3'
        keep.add(name)
        path = out / name
        raw = [r if isinstance(r, list) else [r] for r in ([c['raw']] if isinstance(c['raw'], str) else c['raw'])]
        if not (os.environ.get('NEW') and path.exists()) and RAW.name and all((RAW / r[0]).exists() for r in raw):
            x = np.concatenate([piece(*r) for r in raw])
            if 'to' in c:
                x = x[int(c['from'] * SR):int(c['to'] * SR)]
            x = polish(squeeze(x) if 'key' in c else x, fade=c.get('fade', .012))
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '56k' if len(x) < 3 * SR else '64k', '-map_metadata', '-1', str(path)],
                           input=x.astype('<f4').tobytes(), check=True)
        assert path.exists(), f'missing {name}; set RAW'
        total += path.stat().st_size
        key = c.get('key') or 'real:' + c.get('t', bare(c['ar']))  # ar: שמור לאותו טקסט בקול של Google
        assert key not in clips, key
        v = hashlib.sha1(path.read_bytes()).hexdigest()[:6]
        clips[key] = {'f': f'{name}?{v}', 'p': c['p']}
    compare = [{'t': c.get('t', bare(c['ar'])), **c} for c in src['compare']]
    for c in compare:
        assert 'real:' + c['t'] in clips, c['ar']
    (DOCS / 'data' / 'compare.json').write_text(json.dumps(compare, ensure_ascii=False, separators=(',', ':')), 'utf-8')
    for f in out.glob('*.mp3'):
        if f.name not in keep: f.unlink()
    (DOCS / 'data' / 'voices.json').write_text(json.dumps({'people': src['people'], 'clips': clips}, ensure_ascii=False, separators=(',', ':')), 'utf-8')
    print(len(compare), 'to compare,', len(clips), 'recordings,', round(total / 1e6, 2), 'MB')


if __name__ == '__main__':
    main()
