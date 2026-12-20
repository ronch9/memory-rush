// בדיקות ללוגיקה הטהורה. הרצה: node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDeck, createState, applyTurn, isComplete, timeBonus, finalScore,
  toSeconds, validateNickname, MAX_SCORE, PAIRS,
} from '../public/game.js';

test('חפיסה: 16 קלפים, כל אימוג׳י פעמיים', () => {
  const deck = createDeck();
  assert.equal(deck.length, PAIRS * 2);
  const counts = {};
  for (const c of deck) counts[c] = (counts[c] || 0) + 1;
  assert.ok(Object.values(counts).every((n) => n === 2));
});

test('זוגות ברצף: 100, 200, 300', () => {
  let s = createState();
  s = applyTurn(s, true); assert.equal(s.score, 100);
  s = applyTurn(s, true); assert.equal(s.score, 300);
  s = applyTurn(s, true); assert.equal(s.score, 600);
  assert.equal(s.streak, 3);
  assert.equal(s.moves, 3);
});

test('טעות: רצף מתאפס, ‎−20, לא מתחת ל-0', () => {
  let s = applyTurn(createState(), false);
  assert.equal(s.score, 0);
  s = applyTurn(applyTurn(s, true), false);
  assert.deepEqual(s, { score: 80, streak: 0, moves: 3, matched: 1 });
  s = applyTurn(s, true);
  assert.equal(s.score, 180); // הרצף התחיל מחדש
});

test('משחק מושלם: 3600 נקודות ו-8 זוגות', () => {
  let s = createState();
  for (let i = 0; i < PAIRS; i++) s = applyTurn(s, true);
  assert.equal(s.score, 3600);
  assert.ok(isComplete(s));
});

test('בונוס זמן וניקוד סופי', () => {
  assert.equal(toSeconds(30999), 30);
  assert.equal(timeBonus(30), 600);
  assert.equal(timeBonus(90), 0);
  assert.equal(timeBonus(200), 0);
  assert.equal(finalScore(3600, 0), 4500);
  assert.equal(finalScore(10000, 0), MAX_SCORE);
});

test('כינוי', () => {
  assert.equal(validateNickname('  רוני  ').value, 'רוני');
  assert.ok(validateNickname('Roni_9 כהן-ל').ok);
  assert.ok(!validateNickname('א').ok);
  assert.ok(!validateNickname('א'.repeat(17)).ok);
  assert.ok(validateNickname('א'.repeat(16)).ok);
  assert.ok(!validateNickname('<b>').ok);
  assert.ok(!validateNickname('אבג😀').ok);
  assert.ok(!validateNickname('שָׁלוֹם').ok); // ניקוד לא מותר
});
