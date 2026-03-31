# Shoham Safe Spaces

אפליקציית חירום ניידת (mobile-first) לאיתור מהיר של מרחבים מוגנים פתוחים עכשיו בשוהם והסביבה.

## מה יש בפרויקט

- מסך ציבורי אחד בלבד (ללא התחברות): מפה אינטראקטיבית עם מרחבים פתוחים כרגע.
- ממשק מנהל נפרד: הוספה, עריכה, מחיקה וניהול חוקי פתיחה.
- תמיכה מלאה ב-RTL + ממשק בעברית.
- סינון בזמן אמת לפי חוקי פתיחה (Asia/Jerusalem).
- הדגשת המרחב הקרוב ביותר לאחר איתור מיקום משתמש.

## טכנולוגיה

- Backend: `Node.js + Express`
- Frontend: `HTML/CSS/Vanilla JS`
- מפה: `Leaflet + OpenStreetMap`
- אחסון נתונים: קובץ JSON קטן (`data/spaces.json`)
- לוג שינויים: כל יצירה/עריכה/מחיקה נרשמת בקובץ `data/spaces.audit.log` בפורמט JSONL

## פיצ'ר פלגס (Frontend)

- `public/app.js` כולל את הקבוע `ENABLE_PRIVATE_HOMES_TOGGLE`.
- כשהערך `false` כפתור "הצג בתים פרטיים" מוסתר, והאפליקציה ממשיכה להסתיר קטגוריית `private_home` כברירת מחדל.
- כדי להפעיל מחדש את הכפתור, יש להחליף את הערך ל-`true`.

## הרצה מקומית

1. התקנת תלויות:

```bash
npm install
```

2. הגדרת פרטי מנהל (נדרש):

```bash
# חשבון יחיד:
export ADMIN_CREDENTIALS="admin:replace-with-strong-password"
# או מספר חשבונות בפורמט user:password מופרד בפסיקים:
# export ADMIN_CREDENTIALS="admin:pass1,ops:pass2,viewer:pass3"
```

3. הרצה:

```bash
ADMIN_CREDENTIALS=admin:admin123 npm start
```

4. פתיחה בדפדפן:

- ציבורי: [http://localhost:3000](http://localhost:3000)
- מנהל: [http://localhost:3000/admin](http://localhost:3000/admin)

## חוקי פתיחה נתמכים

- `always` - פתוח 24/7
- `weekdays` - פתוח בימים נבחרים
- `hours` - פתוח בכל יום בשעות קבועות
- `weekdays_hours` - פתוח בימים נבחרים ובטווח שעות

כולל תמיכה בטווח שעות שחוצה חצות (למשל `20:00-06:00`).

## בדיקות

```bash
npm test
```

הבדיקות מכסות את מנוע חוקי הפתיחה.

## API

### ציבורי

- `GET /api/public/spaces`
  - מחזיר רק מרחבים שפתוחים כרגע.

### מנהל (דורש Basic Auth)

- `GET /api/admin/session`
- `GET /api/admin/spaces`
- `POST /api/admin/spaces`
- `PUT /api/admin/spaces/:id`
- `DELETE /api/admin/spaces/:id`
