// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Tests for keeping track of which translations have been reviewed
 * (scripts/translation_review/review.mjs).
 * @author alan@porpoiseful.com (Alan Smith)
 */
import { describe, expect, test } from 'vitest';
import {
  flattenMessages,
  getEnglishText,
  getReviewStatus,
  hashMessage,
  markReviewed,
  makeNote,
  matchKeys,
  updateNote,
} from '../scripts/translation_review/review.mjs';

const ENGLISH = flattenMessages({
  OK: 'OK',
  ITEMS_one: '{{count}} item',
  ITEMS_other: '{{count}} items',
  BLOCKLY: {
    START_STEPS: 'start steps',
    TOOLTIP: {
      START_STEPS: 'Start the steps.',
      STOP_STEPS: 'Stop the steps.',
    },
  },
});

const HEBREW = flattenMessages({
  __TODO__: 'These strings need review.',
  OK: 'אישור',
  ITEMS_one: 'פריט אחד',
  ITEMS_two: 'שני פריטים',
  ITEMS_other: '{{count}} פריטים',
  BLOCKLY: {
    START_STEPS: 'התחל צעדים',
    TOOLTIP: {
      START_STEPS: 'מתחיל את הצעדים.',
      STOP_STEPS: 'עוצר את הצעדים.',
    },
  },
  NOT_IN_ENGLISH: 'נשאר מגרסה קודמת',
});

describe('translation review', () => {
  test('flattenMessages uses full keys', () => {
    expect(ENGLISH['BLOCKLY.TOOLTIP.STOP_STEPS']).toBe('Stop the steps.');
  });

  test('plural forms that English does not have are translated from _other', () => {
    expect(getEnglishText('ITEMS_two', ENGLISH)).toBe('{{count}} items');
    expect(getEnglishText('ITEMS_one', ENGLISH)).toBe('{{count}} item');
    expect(getEnglishText('NOT_IN_ENGLISH', ENGLISH)).toBeUndefined();
  });

  test('the hash changes when the English text or the translation changes', () => {
    const hash = hashMessage('start steps', 'התחל צעדים');
    expect(hash).toMatch(/^[0-9a-f]{8}$/);
    expect(hashMessage('start steps', 'התחל צעדים')).toBe(hash);
    expect(hashMessage('start the steps', 'התחל צעדים')).not.toBe(hash);
    expect(hashMessage('start steps', 'התחל את הצעדים')).not.toBe(hash);
  });

  test('matchKeys matches full keys, prefixes, and everything', () => {
    const keys = Object.keys(ENGLISH);
    expect(matchKeys('OK', keys)).toEqual(['OK']);
    expect(matchKeys('BLOCKLY.TOOLTIP.*', keys))
        .toEqual(['BLOCKLY.TOOLTIP.START_STEPS', 'BLOCKLY.TOOLTIP.STOP_STEPS']);
    expect(matchKeys('BLOCKLY.TOOL*', keys)).toEqual([]);
    expect(matchKeys('*', keys)).toEqual(keys);
  });

  test('nothing has been reviewed without a review file', () => {
    const status = getReviewStatus(ENGLISH, HEBREW, {});
    expect(status.reviewed).toEqual([]);
    expect(status.changed).toEqual([]);
    expect(status.stale).toEqual([]);
    // The note and messages that aren't in English aren't translations.
    expect(status.unreviewed).toEqual([
      'OK', 'ITEMS_one', 'ITEMS_two', 'ITEMS_other', 'BLOCKLY.START_STEPS',
      'BLOCKLY.TOOLTIP.START_STEPS', 'BLOCKLY.TOOLTIP.STOP_STEPS',
    ]);
  });

  test('marked messages are reviewed until they change', () => {
    const {reviewed, marked, unmatched} =
        markReviewed(ENGLISH, HEBREW, {}, ['BLOCKLY.TOOLTIP.*', 'OK']);
    expect(marked).toEqual(['OK', 'BLOCKLY.TOOLTIP.START_STEPS', 'BLOCKLY.TOOLTIP.STOP_STEPS']);
    expect(unmatched).toEqual([]);
    expect(getReviewStatus(ENGLISH, HEBREW, reviewed).reviewed).toEqual(marked);

    const newEnglish = {...ENGLISH, 'BLOCKLY.TOOLTIP.STOP_STEPS': 'Stop the steps now.'};
    const newHebrew = {...HEBREW, OK: 'בסדר'};
    const status = getReviewStatus(newEnglish, newHebrew, reviewed);
    expect(status.reviewed).toEqual(['BLOCKLY.TOOLTIP.START_STEPS']);
    expect(status.changed).toEqual(['OK', 'BLOCKLY.TOOLTIP.STOP_STEPS']);
  });

  test('marking keeps earlier reviews, removes stale keys, and reports unmatched patterns', () => {
    const before = {...markReviewed(ENGLISH, HEBREW, {}, ['OK']).reviewed, GONE: '12345678'};
    expect(getReviewStatus(ENGLISH, HEBREW, before).stale).toEqual(['GONE']);

    const {reviewed, unmatched} =
        markReviewed(ENGLISH, HEBREW, before, ['BLOCKLY.START_STEPS', 'NO_SUCH_KEY', '__TODO__']);
    expect(Object.keys(reviewed)).toEqual(['OK', 'BLOCKLY.START_STEPS']);
    expect(unmatched).toEqual(['NO_SUCH_KEY', '__TODO__']);
  });

  test('the note names the language and says how to see what needs review', () => {
    expect(makeNote('tr')).toBe('Some of these strings need to be reviewed by a native Turkish ' +
        'speaker. Run "npm run translation-review list tr" to see which ones. If you are a ' +
        'native speaker, see "Reviewing translations" in docs/adding_a_language.md for how to ' +
        'review them.');
  });

  test('updateNote adds a note first, keeps an existing one, and removes it', () => {
    const messages = {OK: 'Tamam', BLOCKLY: {STEPS: 'adımlar'}};
    const withNote = updateNote(messages, true, 'tr');
    expect(Object.keys(withNote)).toEqual(['__TODO__', 'OK', 'BLOCKLY']);
    expect(withNote.__TODO__).toBe(makeNote('tr'));
    expect(updateNote(withNote, true, 'tr')).toBe(withNote);

    const aiNote = {OK: 'Tamam', __TODO__: 'Made with AI tools.'};
    expect(updateNote(aiNote, true, 'tr')).toBe(aiNote);
    expect(updateNote(aiNote, false, 'tr')).toEqual({OK: 'Tamam'});
    expect(updateNote(messages, false, 'tr')).toBe(messages);
  });
});
