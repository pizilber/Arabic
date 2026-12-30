# Arabic: how to work on this app

An app for spoken Palestinian Arabic, mostly by ear, for one learner: the owner of this repository, "he" below. A static
site without a build step: GitHub Pages publishes `docs/` from `main`, so a push to `main` is live on his phone. He
writes in Hebrew, and so does the app. `README.md` (Hebrew) explains what the app does and why, and how content is
added.

## A change, from beginning to end

1. `grep -m1 '' docs/js/*/*.js docs/js/*/*/*.js` shows what each file is for. Open only those that the task touches.
2. Change the code, then `npm run fix`. It writes the import lines, the lists of files and the layout, so do none of
   that by hand.
3. `npm test`, half a minute: structure, lint, unit tests, and random lessons and walks through all screens.
4. `npm run browser`, one to three minutes: the tests in Chrome that belong to the changed files. Once, at the end of
   the work and not after every edit. Before pushing a change to what everything uses: `npm run browser all`, six
   minutes.
5. Raise `VERSION` in `docs/js/version.js` with every push to `main`: phones look there to notice a new version.

When it helps:

- `npm run compare`, two minutes, runs the same random lessons and walks on `main` and on the changed files, and shows
  the first thing that differs. After tidying nothing should. `node tests/compare.mjs HEAD --walks 8 --lessons 200`
  takes another version, or less time.
- `python3 tests/browser/shot.py '#/words' lesson` takes pictures of screens in 12 seconds. `--dark`, `--small`,
  `--full`.
- `python3 tests/browser/test_say.py` runs one browser test. What the last run said is in
  `/tmp/arabic-tests/NAME/log.txt`.

New behaviour gets a test in `tests/unit` when it is logic: `session.test.mjs` goes through whole lessons in virtual
time, in less than a second. `tests/browser` is only for what needs a real browser: sound, the microphone, layout,
storage.

A new session needs `npm ci` and `pip install --break-system-packages playwright numpy espeakng-loader`. Chrome is
expected at `/usr/bin/google-chrome`.

**Keep the work in proportion.** Versions 17 and 18 were small requests that took hours: one round of the browser tests
was 28 minutes, and a small change in how words are recognised was measured with sixty made-up voices. A small request
gets a small change and the checks above. Do not start a study for it, such as made-up voices, training, or trying out
many thresholds. If only a measurement can settle something, tell him how long it would take, and let him decide.

## Where things are

| Folder in `docs/js` | What is in it                                                                                                | Start at      |
| ------------------- | ------------------------------------------------------------------------------------------------------------ | ------------- |
| `app/`              | which screen is shown, new versions, coming back to the app                                                  | `router.js`   |
| `screens/`          | one file a screen. `xxx-view.js` is how it looks, `xxx.js` what the buttons do                               |               |
| `ui/`               | HTML pieces that screens share, icons, messages, sheets                                                      | `parts.js`    |
| `lesson/`           | a lesson: what is in it (`plan`), its course (`session`, `piece`), what is heard and seen (`sounds`, `tile`) | `session.js`  |
| `course/`           | weeks, days, sentences, interviews, stories, and what he knows of them                                       | `content.js`  |
| `words/`            | the word bank: levels, schedule, from Hebrew to Arabic                                                       | `bank.js`     |
| `recordings/`       | what to record (`need`), when (`studio`), how much (`quota`), how (`make`), and playing it (`player`)        | `studio.js`   |
| `voice/`            | the microphone, his seven words (`commands`, `spotter`), recording them (`enroll`)                           | `commands.js` |
| `ai/`               | requests to Google and Claude, and all prompts                                                               | `google.js`   |
| `phone/`            | storage, background work, installing                                                                         | `store.js`    |

`docs/bg.js` is the background worker and `docs/sw.js` the offline cache. `docs/app.css` holds all styles. `content/`
builds `docs/data`, `ear/` trains and measures the voice network, `tools/` keeps imports and lists.

| Task                                     | Place                                                           |
| ---------------------------------------- | --------------------------------------------------------------- |
| a new week or interview                  | `content/`, and a line in `course/load.js`                      |
| what a prompt says                       | `ai/explain.js`, `ai/check.js`, `ai/listen.js`                  |
| what a day holds, how long sentences are | `lesson/plan.js`, `course/length.js`                            |
| how much is asked in Hebrew              | `SAY` in `lesson/plan.js`                                       |
| what is said after "שוב" or "אוקיי"      | `lesson/sounds.js`, `lesson/piece.js`                           |
| which of his words counts when           | `live` and `as` in `lesson/session.js`                          |
| how easily a word is recognised          | the numbers at the top of `voice/spotter.js`                    |
| a setting                                | default in `phone/store.js`, look in `screens/settings-view.js` |
| what is told when something fails        | `ui/messages.js`                                                |

## Words used in the code

- **he** in comments is the learner. **say** as an argument: from Hebrew to Arabic, the direction in which he speaks.
- **kind** of an item: `w` form of a drill, `s` sentence, `f` form explained after a sentence, `p` passage, `l` line of
  a passage, `x` example sentence, `v` word of the bank, `o` the same word asked in Hebrew. An item has `ar`, `he` and
  `id`. With `say` he is asked in Hebrew (`ask`): every `o`, and in a lesson also some `w` and `s`.
- **clip**: a recording that is needed, `{ key, lang, text, size }`. Keys: `ar:` and `he:` from Google, `real:` a
  speaker, `cmp:` only for the comparison. A key is the text itself, so a changed text is recorded again.
- **span**: how many words a sentence may have by now. **within**: short enough. **awake**: may come back for review.
  **rung**: how he does at this length. **climb**: one word longer. **ripe**: the longer sentences of today.
- **ways** of a word: all words that say the same, one card under the **lead**. **near**: shares one meaning of several.
  **hint** and **differ**: which meaning is asked for, and what sets the words apart. **flip**: the word as kind `o`.
  **turn**: a sentence or a form with `say`.
- **grade** 1 to 4 after a card. **know**: he knew it before. **sooner**: he missed it or asked for it. **level** 0
  to 3.
- **mine** (session): the lesson waits for his words. Otherwise it runs on by itself.
- **soon** and **far** (recordings): for today and tomorrow, and for later.

## Rules that keep it easy

`npm test` checks the first six.

- A name is exported by one file only, so a name alone tells where it comes from. The tests find it by its name too.
- No imports in a circle. When two files need each other, what they share moves to a file below both.
- Files up to 400 lines, lines up to 120, one `const` for each name.
- A missing import, an unused name and an export that nobody uses are errors.
- A button has `data-act`, and one object in the screen holds what each act does. A button without an answer is an
  error.
- The lists in `docs/sw.js` and `docs/index.html` are written by `npm run fix`.
- A comment says why, or what a short name stands for. Exported functions have one `/** */`.
- Screens build HTML as text. Everything that comes from outside goes through `esc()`.

## What must not break

- His progress and thousands of recordings are only on his phone. Never rename a key in `settings`, `progress` or a
  clip, and give every new field a default in `phone/store.js`.
- `docs/js/version.js` stays where it is: apps that are open look for it.
- A font, picture or weights file is never fetched again under the same name. A new one needs a new name.
- The address of a new service has to be added to the Content-Security-Policy in `docs/index.html`.
- `docs/bg.js` has no `document`. What it imports must not need one while loading.
- Keys for Google and Claude stay on the phone. They never go into the log, the backup or the repository.
