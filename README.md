# Arabic

אפליקציה ללימוד ערבית פלסטינית מדוברת, בעיקר בהאזנה. אתר סטטי שמותקן כאייקון בטלפון, בלי שרת.

## איך זה עובד

- כשיש הקלטה של דובר פלסטיני אמיתי, משתמשים בה. את כל השאר מקליט Gemini פעם אחת, בקול ובהנחיה שנבחרו. הכול נשמר בטלפון, ומכאן והלאה מנגנים את הקובץ השמור.
- הקורס בנוי משבועות של חמישה ימים. בכל יום מילים או צורות, שמונה משפטים וקטע מסיפור, ולצידם חזרות.
- בכל יום נשמע גם חלק מריאיון אמיתי: קודם משפט אחר משפט, ואחר כך ברצף, כמו שנאמר.
- מודל שני מאזין לכל הקלטה ערבית חדשה של Google. במשפטים הוא מחפש מילים אחרות מהטקסט, ובפעלים בהווה הוא קובע מי עושה, בלי לדעת מה אמור להישמע. מה שלא מתאים מוקלט שוב.
- מסך "דובר אמיתי מול Google" משמיע את אותו טקסט בשני הקולות, כדי לשמוע אם אפשר לסמוך על Google.
- בהאזנה האפליקציה משמיעה משפט, מזהה במכשיר עצמו מתי מדברים (Silero VAD) ומקליטה את התשובה.
- שני מודלים שונים של Google כותבים מה נאמר, בלי לדעת מה התשובה הנכונה. האפליקציה משווה בין שני התמלולים, ואם הם סותרים בפרט שמכריע היא מבקשת לחזור על התשובה.
- פקודות כמו "שוב פעם", "צדקתי" ו"טעיתי" מזוהות במכשיר. תשובה חופשית נשלחת כטקסט למודל שבודק אם המשמעות נכונה.
- את הבדיקה ואת המענה לשאלות עושה Gemini. מי שמזין בהגדרות מפתח ל-API של Claude מעביר אותם ל-Claude, ואם הוא לא עונה Gemini ממלא את מקומו. קול לא נשלח ל-Claude.
- מפתחות ה-API, ההקלטות וההתקדמות נשמרים רק באחסון של הדפדפן בטלפון. אין מפתח בקוד, וכל מי שמשתמש באפליקציה מזין מפתח משלו.

## מבנה

| תיקייה | מה יש בה |
|---|---|
| `docs/` | האתר עצמו. זה מה ש-GitHub Pages מפרסם |
| `docs/js/session.js` | מהלך ההאזנה: שמיעה, תשובה, תיקון, חזרה |
| `docs/js/studio.js` | הכנת ההקלטות: קיבוץ לבקשות, חיתוך, בדיקה |
| `docs/js/real.js`, `docs/voices/` | ההקלטות של הדוברים האמיתיים |
| `docs/js/compare.js` | ההשוואה בין דובר אמיתי ל-Google |
| `docs/js/brain.js` | ההנחיות למודל שבודק תשובות ועונה על שאלות, והשוואת שני התמלולים |
| `docs/js/intent.js` | זיהוי הפקודות הקוליות במכשיר |
| `docs/js/srs.js` | מתי כל משפט חוזר, ומה לומדים היום |
| `docs/js/gemini.js` | הפנייה ל-Google, מכסות ושגיאות |
| `docs/js/claude.js` | הפנייה ל-Claude, אם הוזן מפתח |
| `content/` | מקור התוכן |
| `tests/` | בדיקות |

## להוסיף או לתקן תוכן

השיעורים נמצאים ב-`content/build_week1.py` וב-`content/build_week2.py`. הריאיונות נמצאים ב-`content/build_talk1.py` וב-`content/build_talk2.py`: טקסט, פירוש וזמני חיתוך. ההקלטות של הדוברים רשומות ב-`content/voices_src.json`, עם מקור לכל אחת, ו-`content/build_voices.py` מכין אותן.

אחרי שינוי מריצים את הכול לפי הסדר:

```
RAW=/path/to/raw sh content/build.sh
```

הסקריפטים בודקים שלכל מילה יש פירוש ושכל צורה מודגשת מופיעה במשפט שלה. משפט שהטקסט שלו השתנה יוקלט מחדש מעצמו. שבוע חדש או ריאיון חדש צריך גם שורה בסוף `docs/js/main.js` וברשימה שב-`docs/sw.js`.

## הרצה ובדיקות

```
python3 -m http.server -d docs   # האתר על המחשב, בכתובת localhost:8000
node tests/unit.mjs              # בדיקות מהירות
python3 tests/e2e_session.py     # שיעור שלם בדפדפן, מול תחליף ל-Google
```

בדיקות הדפדפן צריכות `playwright`, `numpy`, `espeakng-loader` ו-Google Chrome.

## פרסום

GitHub Pages מפרסם את התיקייה `docs` מהענף `main`. כל עדכון ב-`main` עולה לאתר מעצמו.

## רישיונות של צד שלישי

הקבצים `docs/voices/w-*.mp3` הם הקלטות של דוברי Lingua Libre ‏(Khalil.rantissi, ‏Muhammad, ‏MahmoudM, ‏AseelF, ‏IbrahimZ, ‏AmmanM, ‏Basil), שהקליטו Khalil.rantissi ו-AdrianAbdulBaha, מתוך Wikimedia Commons, ברישיון CC BY-SA 4.0. הן נחתכו והותאמו בעוצמה, וגם הגרסה הזאת ניתנת באותו רישיון.

רבים מהמשפטים ב-`docs/data/week2.json` לקוחים מהדוגמאות של [OpenLevantine](https://github.com/Anna023000/OpenLevantine), שמקורן במילון הפלסטיני Maknuune, ברישיון CC BY-SA 4.0. הם מסומנים ב-`LEX` ב-`content/build_week2.py`. חלקם שונו מעט, והקובץ כולו ניתן באותו רישיון.

הקבצים `docs/voices/s-*.mp3`, ‏`docs/voices/t1-*.mp3` ו-`docs/voices/t2-*.mp3` הם משפטים מתוך ראיונות של [LangMedia](https://www.langmedia.fivecolleges.edu/), ‏Five College Center for World Languages, לפי החיתוך והתמלול של [SHAMS](https://arxiv.org/abs/2610.01427) ‏(Sapirstein, Mattar, Mor-Lan, Mohamed, Cerqueglini, Alper). הרישיון באתר של LangMedia הוא CC BY-NC-SA 4.0, ולכן מותר להשתמש בהם רק שימוש לא מסחרי, עם קרדיט ובאותו רישיון. גם הם הותאמו בעוצמה.

המקור של כל הקלטה רשום ב-`content/voices_src.json`.

Silero VAD ‏(MIT, ‏`docs/vendor/vad/LICENSE`), הגופנים Alef ו-Noto Naskh Arabic ‏(OFL, ‏`docs/fonts/`), והקלטת הבדיקה `tests/fixture_speech.raw` מתוך CMU PocketSphinx ‏(BSD).
