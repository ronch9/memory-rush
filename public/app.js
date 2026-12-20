// ממשק: מסכים, לוח, טיימר, חיבור ללוגיקה ול-Firebase.
// טקסט של משתמשים מוצג רק עם textContent – אף פעם לא innerHTML.
import {
  PAIRS, MATCH_POINTS, MISS_PENALTY, MISMATCH_DELAY_MS, TIME_LIMIT_S, TIME_BONUS_PER_S, MAX_SCORE,
  createDeck, createState, applyTurn, isComplete, toSeconds, timeBonus, finalScore, validateNickname,
} from './game.js';

const NICK_KEY = 'memoryRush.nickname';

// Firebase נטען דינמית: אם ה-CDN או הרשת לא זמינים, המשחק עדיין עובד (בלי שמירה)
let fbModule = null;
function loadFirebase() {
  fbModule ??= import('./firebase.js');
  return fbModule;
}
const $ = (id) => document.getElementById(id);

// ---- מסכים ----

const screens = ['home', 'game', 'end', 'board'];

function showScreen(name) {
  for (const s of screens) $(`screen-${s}`).hidden = s !== name;
  // מעבירים פוקוס לכותרת המסך (חשוב לקוראי מסך)
  const heading = $(`screen-${name}`).querySelector('[tabindex="-1"]');
  heading?.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

// פורמט זמן m:ss
function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return `${m}:${s}`;
}

// ---- מסך פתיחה ----

// ההוראות נבנות מהקבועים ב-game.js, כך שתמיד יתאימו לחוקי הניקוד
function renderRules() {
  const items = [
    `הופכים 2 קלפים בכל תור ומחפשים את ${PAIRS} הזוגות.`,
    `זוג = ${MATCH_POINTS} × רצף נקודות (${MATCH_POINTS}, ${MATCH_POINTS * 2}, ${MATCH_POINTS * 3}…).`,
    `טעות = ‎−${MISS_PENALTY} נקודות והרצף מתאפס.`,
    `הטיימר מתחיל בהיפוך הראשון. בונוס זמן: (${TIME_LIMIT_S} − שניות) × ${TIME_BONUS_PER_S}.`,
    `ניקוד מקסימלי: ${MAX_SCORE.toLocaleString('he-IL')}.`,
  ];
  const list = $('rules-list');
  list.replaceChildren(...items.map((text) => {
    const li = document.createElement('li');
    li.textContent = text;
    return li;
  }));
}

let nickname = '';

function setupNickname() {
  const input = $('nick-input');
  const error = $('nick-error');
  const startBtn = $('start-btn');

  // שחזור הכינוי מהביקור הקודם (המידע היחיד שנשמר במכשיר)
  try { input.value = localStorage.getItem(NICK_KEY) || ''; } catch { /* מצב פרטי */ }

  const check = (showError) => {
    const result = validateNickname(input.value);
    startBtn.disabled = !result.ok;
    const show = showError && !result.ok && input.value.trim() !== '';
    error.textContent = show ? result.error : '';
    input.setAttribute('aria-invalid', show ? 'true' : 'false');
    return result;
  };

  input.addEventListener('input', () => check(true));
  check(false);

  $('nick-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const result = check(true);
    if (!result.ok) { input.focus(); return; }
    nickname = result.value;
    input.value = nickname;
    try { localStorage.setItem(NICK_KEY, nickname); } catch { /* מצב פרטי */ }
    startGame();
  });
}

// ---- משחק ----

const game = {
  deck: [],
  state: createState(),
  open: [],          // אינדקסים של קלפים פתוחים שעוד לא הוכרעו
  matched: new Set(),
  locked: false,     // נעילה בזמן ההמתנה לסגירת קלפים שגויים
  startTime: null,
  timerId: null,
  pending: null,     // setTimeout של סגירת קלפים
  round: 0,          // מזהה סיבוב – מונע מטיימרים ישנים לפעול על סיבוב חדש
};

function tileLabel(i, face) {
  return face ? `קלף ${i + 1}, ${face}` : `קלף ${i + 1}, סגור`;
}

function renderBoard() {
  const board = $('board');
  const tiles = game.deck.map((_, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tile';
    btn.dataset.index = String(i);
    btn.setAttribute('aria-label', tileLabel(i));

    const inner = document.createElement('span');
    inner.className = 'tile-inner';
    const back = document.createElement('span');
    back.className = 'tile-face tile-back';
    back.setAttribute('aria-hidden', 'true');
    back.textContent = '⚡';
    const front = document.createElement('span');
    front.className = 'tile-face tile-front';
    front.setAttribute('aria-hidden', 'true');
    // הפנים מתמלאות רק בהיפוך, כדי שלא יהיה אפשר "להציץ" בקוד הדף
    inner.append(back, front);
    btn.append(inner);
    return btn;
  });
  board.replaceChildren(...tiles);
}

function tileEl(i) {
  return $('board').children[i];
}

function setTileOpen(i, open) {
  const el = tileEl(i);
  el.classList.toggle('is-open', open);
  el.querySelector('.tile-front').textContent = open ? game.deck[i] : '';
  el.setAttribute('aria-label', tileLabel(i, open ? game.deck[i] : null));
}

function updateHud() {
  $('hud-score').textContent = String(game.state.score);
  $('hud-streak').textContent = String(game.state.streak);
  $('hud-moves').textContent = String(game.state.moves);
  $('hud-time').textContent = formatTime(elapsedSeconds());
}

function elapsedSeconds() {
  return game.startTime === null ? 0 : toSeconds(performance.now() - game.startTime);
}

function stopTimers() {
  clearInterval(game.timerId);
  clearTimeout(game.pending);
  game.timerId = null;
  game.pending = null;
}

function startGame() {
  stopTimers();
  game.round += 1;
  game.deck = createDeck();
  game.state = createState();
  game.open = [];
  game.matched = new Set();
  game.locked = false;
  game.startTime = null;
  renderBoard();
  updateHud();
  $('game-announce').textContent = '';
  showScreen('game');
}

function announce(text) {
  $('game-announce').textContent = text;
}

function onTileClick(i) {
  if (game.locked || game.matched.has(i) || game.open.includes(i)) return;

  // הטיימר מתחיל בהיפוך הראשון
  if (game.startTime === null) {
    game.startTime = performance.now();
    game.timerId = setInterval(updateHud, 250);
  }

  setTileOpen(i, true);
  game.open.push(i);
  if (game.open.length < 2) return;

  const [a, b] = game.open;
  const isMatch = game.deck[a] === game.deck[b];
  game.state = applyTurn(game.state, isMatch);
  game.open = [];

  if (isMatch) {
    game.matched.add(a).add(b);
    for (const k of [a, b]) {
      const el = tileEl(k);
      el.classList.add('is-matched');
      el.setAttribute('aria-disabled', 'true'); // לא disabled – כדי שהפוקוס במקלדת לא ילך לאיבוד
      el.setAttribute('aria-label', `${tileLabel(k, game.deck[k])}, נמצא זוג`);
    }
    announce(`זוג! רצף ${game.state.streak}`);
    updateHud();
    if (isComplete(game.state)) finishGame();
    return;
  }

  // לא זוג: נועלים, מסמנים, וסוגרים אחרי ההשהיה
  announce('לא זוג');
  updateHud();
  game.locked = true;
  tileEl(a).classList.add('is-wrong');
  tileEl(b).classList.add('is-wrong');
  const round = game.round;
  game.pending = setTimeout(() => {
    if (round !== game.round) return;
    for (const k of [a, b]) {
      tileEl(k).classList.remove('is-wrong');
      setTileOpen(k, false);
    }
    game.locked = false;
    game.pending = null;
  }, MISMATCH_DELAY_MS);
}

// ---- סיום ----

let lastResult = null;

function finishGame() {
  const seconds = elapsedSeconds();
  stopTimers();
  const gameScore = game.state.score;
  lastResult = {
    gameScore,
    bonus: timeBonus(seconds),
    total: finalScore(gameScore, seconds),
    moves: game.state.moves,
    seconds,
  };
  const round = game.round;
  // השהיה קצרה כדי לראות את הזוג האחרון נפתח
  setTimeout(() => {
    if (round !== game.round) return;
    showEnd(lastResult);
  }, 600);
}

function showEnd(r) {
  $('end-final').textContent = r.total.toLocaleString('he-IL');
  $('end-game-score').textContent = String(r.gameScore);
  $('end-bonus').textContent = String(r.bonus);
  $('end-moves').textContent = String(r.moves);
  $('end-time').textContent = formatTime(r.seconds);
  showScreen('end');
  saveResult(r);
}

async function saveResult(r) {
  const round = game.round;
  setSaveStatus('שומר…', 'pending');
  try {
    const fb = await loadFirebase();
    const { newBest, best } = await fb.saveScore(nickname, r.total);
    if (round !== game.round) return;
    if (newBest) setSaveStatus('שיא אישי חדש! 🎉', 'best');
    else setSaveStatus(`השיא שלך: ${best.toLocaleString('he-IL')}`, 'kept');
  } catch (err) {
    console.warn('השמירה נכשלה:', err.message);
    if (round === game.round) setSaveStatus('לא נשמר – אין חיבור לשרת', 'error');
  }
}

function setSaveStatus(text, kind) {
  const el = $('save-status');
  el.textContent = text;
  el.dataset.kind = kind;
}

// ---- לוח מובילים ----

const MEDALS = ['🥇', '🥈', '🥉'];
let boardRequest = 0; // מונע ממענה ישן לדרוס מענה חדש

function boardRow(entry, index, isMe) {
  const li = document.createElement('li');
  li.className = 'lb-row' + (isMe ? ' is-me' : '');
  const rank = document.createElement('span');
  rank.className = 'lb-rank';
  rank.textContent = MEDALS[index] ?? String(index + 1);
  if (index < MEDALS.length) rank.setAttribute('aria-label', `מקום ${index + 1}`);
  const name = document.createElement('span');
  name.className = 'lb-name';
  // כינוי של משתמש – רק textContent
  name.textContent = isMe ? `${entry.nickname} (אני)` : entry.nickname;
  const score = document.createElement('span');
  score.className = 'lb-score';
  score.textContent = Number(entry.bestScore).toLocaleString('he-IL');
  li.append(rank, name, score);
  return li;
}

async function openBoard() {
  const req = ++boardRequest;
  const list = $('leaderboard');
  const status = $('board-status');
  const myBest = $('my-best');
  list.replaceChildren();
  myBest.hidden = true;
  status.textContent = 'טוען…';
  showScreen('board');

  try {
    const fb = await loadFirebase();
    const rows = await fb.getLeaderboard();
    if (req !== boardRequest) return;
    const me = fb.getMyUid();
    list.replaceChildren(...rows.map((r, i) => boardRow(r, i, r.uid === me)));
    status.textContent = rows.length ? '' : 'עדיין אין תוצאות – היו הראשונים!';

    // אם אני לא בטופ 10 – מציגים את השיא שלי מתחת לרשימה
    if (me && !rows.some((r) => r.uid === me)) {
      const best = await fb.getMyBest();
      if (req !== boardRequest) return;
      if (best !== null) {
        myBest.textContent = `השיא שלך: ${best.toLocaleString('he-IL')}`;
        myBest.hidden = false;
      }
    }
  } catch (err) {
    console.warn('טעינת הלוח נכשלה:', err.message);
    if (req === boardRequest) status.textContent = 'אין חיבור לשרת – נסו שוב מאוחר יותר';
  }
}

// ---- חיווי חיבור ----

const CONN_TEXT = {
  connecting: 'מתחבר לשרת…',
  online: 'מחובר – התוצאות נשמרות',
  offline: 'אין חיבור – אפשר לשחק, התוצאה לא תישמר',
};

function setConnStatus(state) {
  $('conn-status').dataset.state = state;
  $('conn-text').textContent = CONN_TEXT[state];
}

async function connect() {
  let fb;
  try {
    fb = await loadFirebase();
  } catch {
    // ה-SDK לא נטען (אין רשת / CDN חסום) – ננסה שוב בפעם הבאה
    fbModule = null;
    setConnStatus('offline');
    return;
  }
  // initFirebase מעדכן את החיווי בעצמו, גם במקרה של כישלון
  fb.initFirebase(setConnStatus).catch(() => {});
}

// ---- חיבור אירועים ----

function init() {
  renderRules();
  setupNickname();
  connect();
  // חזרה לרשת – מנסים להתחבר שוב
  window.addEventListener('online', connect);
  window.addEventListener('offline', () => setConnStatus('offline'));

  $('board').addEventListener('click', (e) => {
    const tile = e.target.closest('.tile');
    if (tile) onTileClick(Number(tile.dataset.index));
  });

  $('game-back-btn').addEventListener('click', () => {
    // יציאה באמצע: עוצרים הכול ולא שומרים
    stopTimers();
    game.round += 1;
    showScreen('home');
  });
  $('again-btn').addEventListener('click', startGame);
  $('home-board-btn').addEventListener('click', openBoard);
  $('end-board-btn').addEventListener('click', openBoard);
  $('board-back-btn').addEventListener('click', () => showScreen('home'));
}

init();
