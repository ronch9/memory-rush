// לוגיקה טהורה של המשחק: חפיסה, ניקוד, ולידציית כינוי.
// אין כאן DOM ואין Firebase – כך אפשר לבדוק הכול גם ב-node.

// ---- קבועי המשחק (מקור אמת יחיד; ההוראות במסך הפתיחה נבנות מהם) ----
export const PAIRS = 8;                // 8 זוגות = 16 קלפים (4×4)
export const MATCH_POINTS = 100;       // נקודות לזוג = 100 × רצף
export const MISS_PENALTY = 20;        // הורדה על טעות
export const MISMATCH_DELAY_MS = 750;  // זמן עד שקלפים שגויים נסגרים
export const TIME_LIMIT_S = 90;        // בונוס זמן = (90 − שניות) × 10
export const TIME_BONUS_PER_S = 10;
// חייב להיות זהה לתקרה ב-firestore.rules!
export const MAX_SCORE = 5000;

export const NICK_MIN = 2;
export const NICK_MAX = 16;
// אותיות עבריות, לטיניות, ספרות, רווח, מקף וקו תחתון.
// כל התווים האלה הם תו יחיד ב-UTF-16, כך שהאורך ב-JS זהה לאורך בכללי האבטחה.
// חייב להיות זהה לביטוי ב-firestore.rules!
export const NICK_PATTERN = /^[a-zA-Z0-9א-ת _-]+$/;

// אימוג'ים בנושא חיי סטודנטים
export const EMOJIS = ['📚', '☕', '💻', '🎓', '📝', '🍕', '⏰', '🎧'];

// ---- חפיסה ----

// יוצרת חפיסה מעורבבת: כל אימוג'י פעמיים (ערבוב Fisher–Yates).
// אפשר להזריק rng כדי לקבל תוצאה צפויה בבדיקות.
export function createDeck(rng = Math.random) {
  const deck = EMOJIS.slice(0, PAIRS).flatMap((e) => [e, e]);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// ---- ניקוד ----

// מצב התחלתי של סיבוב
export function createState() {
  return { score: 0, streak: 0, moves: 0, matched: 0 };
}

// מחזירה מצב חדש אחרי תור (היפוך של 2 קלפים)
export function applyTurn(state, isMatch) {
  const moves = state.moves + 1;
  if (isMatch) {
    const streak = state.streak + 1;
    return {
      score: state.score + MATCH_POINTS * streak,
      streak,
      moves,
      matched: state.matched + 1,
    };
  }
  return {
    score: Math.max(0, state.score - MISS_PENALTY),
    streak: 0,
    moves,
    matched: state.matched,
  };
}

// האם נמצאו כל הזוגות
export function isComplete(state) {
  return state.matched >= PAIRS;
}

// ממירה מילישניות לשניות שלמות (עיגול כלפי מטה)
export function toSeconds(ms) {
  return Math.max(0, Math.floor(ms / 1000));
}

// בונוס זמן: (90 − שניות) × 10, לא פחות מ-0
export function timeBonus(seconds) {
  return Math.max(0, (TIME_LIMIT_S - seconds) * TIME_BONUS_PER_S);
}

// ניקוד סופי = ניקוד משחק + בונוס זמן, עם תקרה. תמיד מספר שלם.
export function finalScore(gameScore, seconds) {
  const total = Math.floor(gameScore + timeBonus(seconds));
  return Math.min(MAX_SCORE, Math.max(0, total));
}

// ---- כינוי ----

// מנקה ומאמתת כינוי. מחזירה { ok, value, error }
export function validateNickname(raw) {
  const value = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (value.length < NICK_MIN) {
    return { ok: false, value, error: `הכינוי צריך להכיל לפחות ${NICK_MIN} תווים` };
  }
  if (value.length > NICK_MAX) {
    return { ok: false, value, error: `הכינוי יכול להכיל עד ${NICK_MAX} תווים` };
  }
  if (!NICK_PATTERN.test(value)) {
    return { ok: false, value, error: 'מותר להשתמש רק באותיות (עברית/אנגלית), ספרות, רווח, ‎-‎ ו-‎_‎' };
  }
  return { ok: true, value, error: '' };
}
