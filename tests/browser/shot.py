"""Pictures of any screens, as he sees them in the middle of the course. For a look at a change without writing a test.

    python3 tests/browser/shot.py '#/' '#/words/cards' lesson say
    python3 tests/browser/shot.py --dark --small --full '#/settings'
    python3 tests/browser/shot.py --new '#/'        a learner who has only just begun

"lesson" is a sentence of a lesson, before and after its answer, and "say" the same from Hebrew to Arabic.
"""

import argparse

from harness import *

# Four days are behind him, with some words of the bank, and one sentence that he did not understand
PAST = """(async () => {
  const t = today();
  days.slice(0, 4).forEach((d, i) => {
    const ago = 4 - i;
    const last = Date.now() - ago * 864e5;
    progress.days[d.id] = { start: t - ago };
    progress.parts[d.part.id] = { at: last, score: 2 };
    for (const x of [...d.drill, ...short(d)])
      progress.items[x.id] = { b: 2, due: t + (ago % 2), n: 2, ok: 1, h: [2], last, from: t - ago };
    progress.log.push({ d: t - ago, at: last, min: 12, n: 20, ok: 15, of: 18 });
  });
  progress.items[short(days[0])[1].id].h = [0];
  progress.span = 4;
  freshWords(40).forEach((w, i) => know(w.id, i % 7));
  await saveProgress();
})()"""

parser = argparse.ArgumentParser()
for option in ('--dark', '--small', '--full', '--new'):
    parser.add_argument(option, action='store_true')
parser.add_argument('screens', nargs='+')
args = parser.parse_args()

with sync_playwright() as p:
    ctx, page = open_app(p, Google(speed=2), dark=args.dark, size=(320, 568) if args.small else (393, 800), voice=0)
    seed(page)
    page.wait_for_selector('nav a')
    knows_him(page)
    if not args.new:
        js(page, PAST)
    page.goto(URL + '#/path')
    page.reload()
    page.wait_for_selector('nav a')
    quiet(page)

    def shoot(name):
        page.wait_for_timeout(400)
        picture(page, name, full_page=args.full)
        print(TMP / f'{name}.png')

    for screen in args.screens:
        name = re.sub(r'\W+', '-', screen).strip('-') or 'home'
        if screen not in ('lesson', 'say'):
            page.goto(URL + screen)
            shoot(name)
            continue
        record(page, 'w1.d1.s5')
        lesson(page, [['new', ['w1.d1.s5' if screen == 'lesson' else 'say w1.d1.s5']]])
        at(page, 'wait')
        shoot(f'{screen}-1')
        heard(page, 'okay')
        at(page, 'mark')
        shoot(f'{screen}-2')
        leave(page)
    if page.errors:
        print('errors:', *page.errors[:5], sep='\n')
