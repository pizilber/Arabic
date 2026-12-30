"""Runs the tests in Chrome side by side, each with a phone of its own.

    python3 tests/browser/run.py             those that belong to what has changed
    python3 tests/browser/run.py session roots   these
    python3 tests/browser/run.py all         everything, as before a release

Prints what failed. All that a test says, and the pictures that it takes, are left in a folder of its own.
"""

import concurrent.futures
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import time

from versions import git, live

HERE = pathlib.Path(__file__).parent
OUT = pathlib.Path(tempfile.gettempdir()) / 'arabic-tests'
AT_ONCE = 8  # they mostly wait: for sound to be over, and for the pretend Google

# Which test belongs to which part of docs/, the longest test first. A file that is not here is used everywhere, and
# then these stand for all
EVERYWHERE = ('session', 'words', 'look', 'setup')
ALWAYS = 'update'  # an app that is open moves to the new version
BELONGS = {
    'kitchen': 'js/voice/commands.js js/voice/spotter.js js/voice/ear.js js/voice/voicenet vendor/',
    'voice': 'js/voice/ js/lesson/session.js js/screens/my-words.js vendor/',
    'correct': 'js/lesson/piece.js js/lesson/marks.js js/lesson/session.js',
    'back': 'bg.js js/phone/background.js js/recordings/',
    'trouble': 'js/recordings/ js/ai/ js/screens/sounds-wrong.js js/ui/messages.js',
    'length': 'js/course/length.js js/lesson/plan.js js/lesson/summary.js js/screens/road.js data/',
    'edges': 'js/lesson/session.js js/lesson/screen.js js/voice/mic.js js/recordings/player.js',
    'look': 'app.css js/ui/ js/screens/ js/lesson/screen.js js/lesson/tile.js index.html sw.js',
    'ready': 'js/recordings/need js/course/clips.js data/',
    'more': 'js/screens/read js/screens/ask.js js/screens/road.js js/screens/settings js/ai/explain.js js/ai/think.js',
    'claude': 'js/ai/claude.js js/ai/explain.js js/lesson/question.js js/screens/ask.js js/screens/settings',
    'session': 'js/lesson/ js/course/srs.js js/words/choose.js',
    'quota': 'js/recordings/ js/ai/google.js',
    'weeks': 'js/course/load.js js/course/content.js js/screens/read js/screens/road.js js/ai/check.js data/',
    'real': 'js/recordings/speakers.js js/course/real.js js/course/pairs.js js/screens/compare.js js/screens/word-tap.js',
    'room': 'js/phone/room.js js/screens/settings js/recordings/need.js',
    'words': 'js/words/ js/screens/words.js js/screens/word js/screens/cards.js js/screens/own-words.js js/screens/games/',
    'setup': 'js/screens/setup.js js/ai/voices.js js/screens/my-words.js js/ai/google.js',
    'wordsession': 'js/lesson/plan.js js/lesson/piece.js js/words/',
    'roots': 'js/course/stories.js js/screens/roots.js data/roots.json',
    'say': 'js/lesson/ js/words/meanings.js',
    'both': 'js/words/ js/course/reading.js js/screens/cards.js js/screens/games/ js/screens/read',
    'update': '',
    'talk': 'js/course/reading.js js/course/origin.js js/screens/read data/talk',
}


def changed():
    """The files that differ from the version on his phone, with those that are not yet known to git."""
    names = lambda *args: git(*args).stdout.decode().splitlines()
    since = (names('merge-base', 'HEAD', live()) or [live()])[0]
    return {*names('diff', '--name-only', since), *names('ls-files', '--others', '--exclude-standard')}


def concerned(files):
    names = {m[1] for f in files if (m := re.match(r'tests/browser/test_(\w+)\.py', f))}
    for f in files:
        if f.startswith('docs/'):
            own = [name for name, parts in BELONGS.items() if any(f[5:].startswith(p) for p in parts.split())]
            names.update([ALWAYS, *(own or EVERYWHERE)])
    return sorted(names, key=list(BELONGS).index)


def run(job):
    number, name = job
    folder = OUT / name
    folder.mkdir(parents=True, exist_ok=True)
    start = time.time()
    log = folder / 'log.txt'
    env = {**os.environ, 'PORT': str(8200 + number), 'OUT': str(folder)}
    with log.open('w') as out:
        code = subprocess.run(
            [sys.executable, HERE / f'test_{name}.py'], env=env, stdout=out, stderr=subprocess.STDOUT
        ).returncode
    lines = log.read_text('utf-8').split('\n')
    passed, failed = ([l for l in lines if l.startswith(w)] for w in ('PASS', 'FAIL'))
    good = not code and passed and not failed
    print(f'{"ok  " if good else "FAIL"} {name}: {len(passed)} checks, {time.time() - start:.0f} s', flush=True)
    if not good:
        print('\n'.join(f'     {l}' for l in failed or lines[-12:]) + f'\n     more in {log}', flush=True)
    return good


def main():
    names = sys.argv[1:]
    if names == ['all']:
        names = list(BELONGS)
    elif not names:
        names = concerned(changed())
        print('these belong to what has changed:', *names or ['none'], flush=True)
    if unknown := [n for n in names if n not in BELONGS]:
        sys.exit(f'no such test: {" ".join(unknown)}. There are: {" ".join(BELONGS)}')
    start = time.time()
    with concurrent.futures.ThreadPoolExecutor(AT_ONCE) as pool:
        good = dict(zip(names, pool.map(run, enumerate(names)), strict=True))
    # eight phones on one computer are sometimes late. What fails alone too is a real failure
    for number, name in enumerate(names):
        if not good[name]:
            print(f'{name} once more, alone:')
            good[name] = run((number, name))
    print(f'{sum(good.values())} of {len(good)} tests in {time.time() - start:.0f} s')
    sys.exit(0 if all(good.values()) else 1)


main()
