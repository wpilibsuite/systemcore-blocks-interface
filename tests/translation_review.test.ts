// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Tests for keeping track of which translations have been reviewed
 * (scripts/translation_review/review.mjs).
 * @author alan@porpoiseful.com (Alan Smith)
 */
import { describe, expect, test } from 'vitest';
import {
  escapeForEditing,
  flattenMessages,
  getEnglishText,
  getPlaceholderProblem,
  getPlaceholders,
  getReviewStatus,
  hashMessage,
  markReviewed,
  makeNote,
  setMessage,
  unescapeFromEditing,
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
    let reviewed = {};
    for (const key of ['BLOCKLY.TOOLTIP.STOP_STEPS', 'OK', 'BLOCKLY.TOOLTIP.START_STEPS']) {
      reviewed = markReviewed(ENGLISH, HEBREW, reviewed, key);
    }
    // The keys are in the order they are in the locale file.
    expect(Object.keys(reviewed))
        .toEqual(['OK', 'BLOCKLY.TOOLTIP.START_STEPS', 'BLOCKLY.TOOLTIP.STOP_STEPS']);
    expect(getReviewStatus(ENGLISH, HEBREW, reviewed).reviewed).toEqual(Object.keys(reviewed));

    const newEnglish = {...ENGLISH, 'BLOCKLY.TOOLTIP.STOP_STEPS': 'Stop the steps now.'};
    const newHebrew = {...HEBREW, OK: 'בסדר'};
    const status = getReviewStatus(newEnglish, newHebrew, reviewed);
    expect(status.reviewed).toEqual(['BLOCKLY.TOOLTIP.START_STEPS']);
    expect(status.changed).toEqual(['OK', 'BLOCKLY.TOOLTIP.STOP_STEPS']);
  });

  test('marking keeps earlier reviews and removes stale keys', () => {
    const before = {...markReviewed(ENGLISH, HEBREW, {}, 'OK'), GONE: '12345678'};
    expect(getReviewStatus(ENGLISH, HEBREW, before).stale).toEqual(['GONE']);

    const reviewed = markReviewed(ENGLISH, HEBREW, before, 'BLOCKLY.START_STEPS');
    expect(Object.keys(reviewed)).toEqual(['OK', 'BLOCKLY.START_STEPS']);
  });

  test('only translated messages can be marked', () => {
    expect(() => markReviewed(ENGLISH, HEBREW, {}, 'NO_SUCH_KEY')).toThrow();
    expect(() => markReviewed(ENGLISH, HEBREW, {}, '__TODO__')).toThrow();
    expect(() => markReviewed(ENGLISH, HEBREW, {}, 'NOT_IN_ENGLISH')).toThrow();
  });

  test('the note names the language and says how to review the strings', () => {
    expect(makeNote('tr')).toBe('Some of these strings need to be reviewed by a native Turkish ' +
        'speaker. If you are a native speaker, see "Reviewing translations" in ' +
        'docs/adding_a_language.md for how to review them.');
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

  test('setMessage sets a nested message without changing the original', () => {
    const messages = {OK: 'Tamam', BLOCKLY: {TOOLTIP: {STEPS: 'adımlar'}, STEPS: 'adımlar'}};
    const changed = setMessage(messages, 'BLOCKLY.TOOLTIP.STEPS', 'yeni');
    expect(changed).toEqual(
        {OK: 'Tamam', BLOCKLY: {TOOLTIP: {STEPS: 'yeni'}, STEPS: 'adımlar'}});
    expect(messages.BLOCKLY.TOOLTIP.STEPS).toBe('adımlar');
    expect(Object.keys(setMessage(messages, 'OK', 'Evet'))).toEqual(['OK', 'BLOCKLY']);
    expect(() => setMessage(messages, 'OK.MORE', 'x')).toThrow();
  });

  test('getPlaceholders finds i18next and Blockly placeholders', () => {
    expect(getPlaceholders('Copy {{name}} to %2 and %1, {{ count }} times'))
        .toEqual(['%1', '%2', '{{count}}', '{{name}}']);
    expect(getPlaceholders('No placeholders')).toEqual([]);
  });

  test('a translation must have the same placeholders, except {{count}} in plural forms', () => {
    expect(getPlaceholderProblem('JUMP', 'Jump to {{step}}.', '{{step}} adlı adıma atlar.'))
        .toBeNull();
    expect(getPlaceholderProblem('JUMP', 'Jump to {{step}}.', 'Adıma atlar.'))
        .toContain('{{step}}');
    expect(getPlaceholderProblem('MOVE', 'Move %1 to %2', '%1 ile %1')).not.toBeNull();
    expect(getPlaceholderProblem('MOVE', 'Move %1 to %2', '%2 içine %1 taşı')).toBeNull();
    // Hebrew's _two form can say "two", and French's _one form is also used for 0.
    expect(getPlaceholderProblem('ITEMS_two', '{{count}} items', 'שני פריטים')).toBeNull();
    expect(getPlaceholderProblem('ITEMS_one', 'Delete it?', 'Supprimer {{count}} ?')).toBeNull();
    expect(getPlaceholderProblem('ITEMS_one', 'Delete {{name}}?', 'Supprimer ?')).not.toBeNull();
    expect(getPlaceholderProblem('COUNT', '{{count}} items', 'items')).not.toBeNull();
  });

  test('messages with newlines and backslashes are edited on one line', () => {
    const text = 'First line\nC:\\path\\n';
    const escaped = escapeForEditing(text);
    expect(escaped).not.toContain('\n');
    expect(escaped).toBe('First line\\nC:\\\\path\\\\n');
    expect(unescapeFromEditing(escaped)).toBe(text);
  });
});
