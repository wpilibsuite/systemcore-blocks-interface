// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Tests for keeping track of which translations have been reviewed
 * (scripts/translation_review/review.mjs).
 * @author alan@porpoiseful.com (Alan Smith)
 */
import { describe, expect, test } from 'vitest';
import {
  applyReviewRows,
  escapeForEditing,
  flattenMessages,
  formatCsv,
  getEnglishText,
  getPlaceholderProblem,
  getPlaceholders,
  getReviewStatus,
  hashMessage,
  markReviewed,
  makeNote,
  makeReviewRows,
  parseCsv,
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

  test('CSV files keep commas, quotes, and newlines in their cells', () => {
    const rows = [
      ['key', 'english', 'translation', 'reviewed'],
      ['A', 'Say "hi", then go.', 'Önce "merhaba" de, sonra git.', ''],
      ['B', 'First line\nSecond line', 'İlk satır\nİkinci satır', 'x'],
    ];
    const text = formatCsv(rows);
    expect(text.startsWith('\ufeff')).toBe(true);
    expect(parseCsv(text)).toEqual(rows);
    // A spreadsheet program may save it without quotes, with \n line endings, or without the
    // byte order mark, and may leave empty rows at the end.
    expect(parseCsv('key,english\nA,"x, y"\n\n,,\n')).toEqual([['key', 'english'], ['A', 'x, y']]);
    expect(parseCsv('a,,c\r\n')).toEqual([['a', '', 'c']]);
    expect(() => parseCsv('a,"b')).toThrow();
    // Excel uses semicolons in languages with a decimal comma.
    expect(parseCsv('key;english\r\nA;"1,5; 2"\r\n')).toEqual([['key', 'english'], ['A', '1,5; 2']]);
    // A program that changes every line ending also changes the ones inside a cell.
    expect(parseCsv('"a\r\nb",c\r\n')).toEqual([['a\nb', 'c']]);
    // Empty rows in the middle are kept, so that row numbers stay right.
    expect(parseCsv('a\n,,\nb\n')).toEqual([['a'], ['', '', ''], ['b']]);
  });

  test('values that look like formulas are escaped in CSV files', () => {
    const rows = [['+ Component', '=SUM(A1)', '-1', '@me', "'quoted", 'plain']];
    const text = formatCsv(rows);
    expect(text).toContain(`"'+ Component"`);
    expect(text).toContain(`"'=SUM(A1)"`);
    expect(text).toContain(`"'quoted"`);
    expect(parseCsv(text)).toEqual(rows);
    // A spreadsheet program may take the ' off when it saves the file.
    expect(parseCsv('+ Component,x\n')).toEqual([['+ Component', 'x']]);
  });

  test('the review spreadsheet has the messages that need review', () => {
    const reviewed = markReviewed(ENGLISH, HEBREW, {}, 'OK');
    const rows = makeReviewRows(ENGLISH, HEBREW, reviewed);
    expect(rows[0]).toEqual(['key', 'english', 'translation', 'reviewed', 'exported_hash']);
    expect(rows.map((row) => row[0]).slice(1)).toEqual([
      'ITEMS_one', 'ITEMS_two', 'ITEMS_other', 'BLOCKLY.START_STEPS',
      'BLOCKLY.TOOLTIP.START_STEPS', 'BLOCKLY.TOOLTIP.STOP_STEPS',
    ]);
    expect(rows[2]).toEqual(['ITEMS_two', '{{count}} items', 'שני פריטים', '',
      `h${hashMessage('{{count}} items', 'שני פריטים')}`]);
  });

  test('a spreadsheet program cannot read an exported hash as a number', () => {
    // A spreadsheet program would change this hash to 9.87E+92.
    const english = {NOT_FOUND: 'Attributions file not found.'};
    const spanish = {NOT_FOUND: 'Archivo de atribuciones no encontrado.'};
    expect(hashMessage(english.NOT_FOUND, spanish.NOT_FOUND)).toBe('09875e89');
    const rows = parseCsv(formatCsv(makeReviewRows(english, spanish, {})));
    expect(rows[1][4]).toBe('h09875e89');
    rows[1][3] = 'x';
    const result = applyReviewRows(english, spanish, {}, rows);
    expect(result.problems).toEqual([]);
    expect(result.accepted).toEqual(['NOT_FOUND']);
    // The review file has the hash without the h.
    expect(result.reviewed).toEqual({NOT_FOUND: '09875e89'});
  });

  const HEBREW_FILE = {
    __TODO__: 'These strings need review.',
    OK: 'אישור',
    BLOCKLY: {
      START_STEPS: 'התחל צעדים',
      TOOLTIP: {START_STEPS: 'מתחיל את הצעדים.', STOP_STEPS: 'עוצר את הצעדים.'},
    },
  };

  /** Returns the rows of an exported review spreadsheet, as they are read back in. */
  const exportRows = (english: typeof ENGLISH, file: typeof HEBREW_FILE) =>
    parseCsv(formatCsv(makeReviewRows(english, flattenMessages(file), {})));

  test('importing saves and marks only the rows marked reviewed', () => {
    const rows = exportRows(ENGLISH, HEBREW_FILE);
    const row = (key: string) => rows.find((r) => r[0] === key)!;
    row('OK')[3] = 'x';
    row('BLOCKLY.START_STEPS')[2] = 'התחלת צעדים';
    row('BLOCKLY.START_STEPS')[3] = 'TRUE';
    // Google Sheets saves an unticked checkbox as FALSE.
    row('BLOCKLY.TOOLTIP.START_STEPS')[3] = 'FALSE';
    // Blank rows are skipped, also with an unticked checkbox.
    rows.splice(2, 0, ['', '', '', '', ''], ['', '', '', 'FALSE', '']);
    const result = applyReviewRows(ENGLISH, HEBREW_FILE, {}, rows);
    expect(result.problems).toEqual([]);
    expect(result.accepted).toEqual(['OK']);
    expect(result.modified).toEqual(['BLOCKLY.START_STEPS']);
    expect(result.skipped).toEqual(['BLOCKLY.TOOLTIP.START_STEPS', 'BLOCKLY.TOOLTIP.STOP_STEPS']);
    expect(flattenMessages(result.messages)['BLOCKLY.START_STEPS']).toBe('התחלת צעדים');
    expect(HEBREW_FILE.BLOCKLY.START_STEPS).toBe('התחל צעדים');
    const status = getReviewStatus(ENGLISH, flattenMessages(result.messages), result.reviewed);
    expect(status.reviewed).toEqual(['OK', 'BLOCKLY.START_STEPS']);
  });

  test('an old spreadsheet cannot undo a translation that changed after it was exported', () => {
    const rowsA = exportRows(ENGLISH, HEBREW_FILE);
    const rowsB = exportRows(ENGLISH, HEBREW_FILE);
    rowsA[1][2] = 'בסדר';
    rowsA[1][3] = 'x';
    const afterA = applyReviewRows(ENGLISH, HEBREW_FILE, {}, rowsA);
    expect(afterA.modified).toEqual(['OK']);
    rowsB[1][3] = 'x';
    const afterB = applyReviewRows(ENGLISH, afterA.messages, afterA.reviewed, rowsB);
    expect(afterB.problems).toHaveLength(1);
    expect(afterB.problems[0]).toContain('changed in the locale file');
    expect(afterB.messages).toBe(afterA.messages);
  });

  test('importing saves nothing if any row has a problem', () => {
    const english = {...ENGLISH, JUMP: 'Jump to {{step}}.'};
    const file = {...HEBREW_FILE, JUMP: 'קפוץ אל {{step}}.'};
    const rows = exportRows(english, file);
    const row = (key: string) => rows.find((r) => r[0] === key)!;
    rows[0] = rows[0].map((name) => name.toUpperCase()).concat(['Notes']);
    row('OK')[3] = 'x';
    row('BLOCKLY.START_STEPS')[1] = 'start the steps';
    row('BLOCKLY.START_STEPS')[3] = 'x';
    row('JUMP')[2] = 'קפוץ';
    row('JUMP')[3] = 'x';
    row('BLOCKLY.TOOLTIP.START_STEPS')[3] = 'maybe';
    rows.push(['NO_SUCH_KEY', 'x', 'x', 'x', 'x']);
    // A row without a key isn't blank if it's marked reviewed.
    rows.push(['', '', '', 'TRUE', '']);
    const result = applyReviewRows(english, file, {}, rows);
    expect(result.messages).toBe(file);
    expect(result.reviewed).toEqual({});
    expect(result.problems).toHaveLength(5);
    expect(result.problems.find((p) => p.includes('START_STEPS:'))).toContain('"maybe"');
    expect(result.problems.some((p) => p.includes('English text'))).toBe(true);
    expect(result.problems.some((p) => p.includes('placeholders'))).toBe(true);
    expect(result.problems.some((p) => p.includes('NO_SUCH_KEY'))).toBe(true);
    expect(result.problems.some((p) => p.includes('(no key)'))).toBe(true);
    expect(applyReviewRows(english, file, {}, [...rows.slice(0, 2), rows[1]]).problems[0])
        .toContain('more than once');
    expect(applyReviewRows(english, file, {}, [['key', 'translation']]).problems[0])
        .toContain('english, reviewed, exported_hash');
  });
});
