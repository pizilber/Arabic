#!/bin/sh
# בונה את כל התוכן לפי הסדר. RAW היא תיקיית קובצי המקור של ההקלטות, והיא נחוצה רק כשהקלטה השתנתה או נוספה
set -e
cd "$(dirname "$0")"
python3 build_talk1.py
python3 build_voices.py   # השיעורים בודקים למה יש הקלטה אמיתית
python3 build_week1.py
python3 build_week2.py
python3 build_talk2.py
python3 build_voices.py   # ועכשיו גם הריאיון השני
python3 build_words.py    # מאגר המילים, לפי כל הטקסטים
python3 build_roots.py    # הסיפורים של הטאב "שורשים", על מילים מהמאגר
