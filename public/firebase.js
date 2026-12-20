// Firebase: הזדהות אנונימית, שמירת שיא אישי ושליפת לוח מובילים.
// ה-SDK נטען מה-CDN של gstatic (גרסה מוצמדת). ההגדרות נטענות מ-/__/firebase/init.json
// שמסופק אוטומטית ע"י Firebase Hosting – אין מפתחות בקוד.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {
  getAuth, signInAnonymously, onAuthStateChanged, connectAuthEmulator,
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, serverTimestamp,
  collection, query, orderBy, limit, getDocs,
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
import { MAX_SCORE, validateNickname } from './game.js';

const COLLECTION = 'players';
const BOARD_SIZE = 10;
const TIMEOUT_MS = 10000;

let auth = null;
let db = null;
let uid = null;
let ready = null; // Promise שמתממש כשיש משתמש מחובר

// עוטף פעולה רשתית בזמן קצוב, כדי שהממשק לא ייתקע ב"שומר…" כשאין רשת
function withTimeout(promise, ms = TIMEOUT_MS) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

// חיבור לאמולטורים רק בפיתוח מקומי, ורק כשמבקשים במפורש: ‎?emulators=1
function useEmulators() {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  return local && new URLSearchParams(location.search).has('emulators');
}

// מאתחל את Firebase ומתחבר אנונימית.
// onStatus מקבל 'connecting' | 'online' | 'offline'
export function initFirebase(onStatus = () => {}) {
  if (ready) {
    ready.then(() => onStatus(navigator.onLine ? 'online' : 'offline'), () => {});
    return ready;
  }
  onStatus('connecting');

  ready = (async () => {
    const res = await withTimeout(fetch('/__/firebase/init.json'));
    if (!res.ok) throw new Error(`init.json: ${res.status}`);
    const config = await res.json();

    const app = initializeApp(config);
    auth = getAuth(app);
    db = getFirestore(app);
    if (useEmulators()) {
      connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      connectFirestoreEmulator(db, '127.0.0.1', 8080);
    }

    onAuthStateChanged(auth, (user) => { uid = user ? user.uid : null; });
    const cred = await withTimeout(signInAnonymously(auth));
    uid = cred.user.uid;
    return uid;
  })();

  ready.then(
    () => onStatus(navigator.onLine ? 'online' : 'offline'),
    (err) => {
      console.warn('Firebase לא זמין:', err.message);
      onStatus('offline');
      ready = null; // מאפשר ניסיון חוזר
    },
  );
  return ready;
}

export function getMyUid() {
  return uid;
}

// השיא השמור שלי (או null אם אין)
export async function getMyBest() {
  await initFirebase();
  const snap = await withTimeout(getDoc(doc(db, COLLECTION, uid)));
  return snap.exists() ? snap.data().bestScore : null;
}

// שומר תוצאה רק אם היא שיא אישי חדש (או מעדכן כינוי שהשתנה).
// מחזיר { newBest: boolean, best: number }
export async function saveScore(nickname, score) {
  const nick = validateNickname(nickname);
  if (!nick.ok) throw new Error('invalid nickname');
  if (!Number.isInteger(score) || score < 0 || score > MAX_SCORE) throw new Error('invalid score');

  await initFirebase();
  const ref = doc(db, COLLECTION, uid);
  const snap = await withTimeout(getDoc(ref));
  const prev = snap.exists() ? snap.data() : null;

  // המסמך תמיד נכתב בשלמותו – בדיוק שלושת השדות שהכללים מתירים
  if (!prev || score > prev.bestScore) {
    await withTimeout(setDoc(ref, { nickname: nick.value, bestScore: score, updatedAt: serverTimestamp() }));
    return { newBest: true, best: score };
  }
  if (prev.nickname !== nick.value) {
    await withTimeout(setDoc(ref, { nickname: nick.value, bestScore: prev.bestScore, updatedAt: serverTimestamp() }));
  }
  return { newBest: false, best: prev.bestScore };
}

// 10 השיאים הגבוהים: [{ uid, nickname, bestScore }]
export async function getLeaderboard() {
  await initFirebase();
  const q = query(collection(db, COLLECTION), orderBy('bestScore', 'desc'), limit(BOARD_SIZE));
  const snap = await withTimeout(getDocs(q));
  return snap.docs.map((d) => ({ uid: d.id, nickname: d.data().nickname, bestScore: d.data().bestScore }));
}
