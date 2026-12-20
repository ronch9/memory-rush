# זיכרון בזק ⚡

משחק זיכרון בעברית עם ניקוד מבוסס רצפים, בונוס זמן ולוח מובילים משותף.
האפיון המלא: [PRD.md](PRD.md).

🎮 **לשחק עכשיו:** https://memory-rush-d2e82.web.app

## מבנה

| קובץ | תפקיד |
|---|---|
| `public/index.html` | ארבעת המסכים (פתיחה, משחק, סיום, לוח מובילים) |
| `public/style.css` | עיצוב ורוד-לילך, נייד קודם |
| `public/game.js` | לוגיקה טהורה: חפיסה, ניקוד, ולידציית כינוי |
| `public/app.js` | ממשק ותזמור |
| `public/firebase.js` | הזדהות אנונימית, שמירת שיא, לוח מובילים |
| `firestore.rules` | כללי אבטחה |
| `tests/game.test.mjs` | בדיקות ללוגיקה (בלי תלויות) |

בלי build ובלי npm. ה-Firebase SDK (גרסה 12.19.0) נטען מ-gstatic, וההגדרות נטענות מ-`/__/firebase/init.json` של Firebase Hosting.

## הגדרה חד-פעמית ב-Firebase Console (פרויקט `memory-rush-d2e82`)

1. **Authentication ← Sign-in method:** להפעיל **Anonymous**.
2. **Firestore Database:** ליצור מסד (Production mode).

## הרצה מקומית

```bash
firebase emulators:start --only hosting,auth,firestore
```

ואז לפתוח `http://localhost:5000/?emulators=1`. הפרמטר `emulators` מחבר את האפליקציה לאמולטורים של Auth ו-Firestore. בלעדיו, `localhost` מתחבר לפרויקט האמיתי.

בדיקות הלוגיקה:

```bash
node --test tests/*.test.mjs
```

## פריסה

```bash
firebase deploy --only hosting,firestore:rules
```

## בדיקות ידניות אחרי פריסה

**מותר:**
- משחק מלא עד מסך הסיום. התוצאה נשמרת ומוצג "שיא אישי חדש!".
- התוצאה מופיעה בלוח המובילים, וגם ממכשיר אחר.
- סיבוב עם ניקוד נמוך יותר לא מוריד את השיא. מוצג "השיא שלך: X".
- החלפת כינוי מעדכנת את השם בלוח.

**אסור** (ב-Console של הדפדפן, אחרי טעינת המשחק):
- כתיבה ל-`players/<uid של מישהו אחר>` נדחית.
- `bestScore: 5001`, ניקוד שלילי, ניקוד לא שלם או ניקוד כמחרוזת נדחים.
- שדה נוסף (למשל `email`) נדחה.
- כינוי עם `<`, אימוג'י או ניקוד, או כינוי באורך 1 או 17 תווים, נדחה.
- הורדת שיא או מחיקת מסמך נדחות.
- כתיבה לאוסף אחר נדחית.

## כללים חשובים

- `MAX_SCORE` ו-`NICK_PATTERN` ב-`game.js` חייבים להיות זהים לערכים ב-`firestore.rules`.
- טקסט של משתמשים מוצג רק עם `textContent`.
- לא נאסף מידע מעבר לכינוי.
