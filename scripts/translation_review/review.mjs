// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Keeps track of which translations have been reviewed by a native speaker.
 *
 * Each language's review file, frontend/i18n/review/<code>.json, maps the full key of each
 * reviewed message (like 'BLOCKLY.START_STEPS') to a hash of its English text and its
 * translation when it was reviewed. A message needs review if it isn't in the review file, or if
 * its English text or its translation has changed since it was reviewed.
 *
 * This module doesn't read or write files, so it can be used by the translation_review.mjs script
 * and by the tests.
 * @author alan@porpoiseful.com (Alan Smith)
 */

/** The language that the others are translated from. */
export const SOURCE_LANGUAGE = 'en';

/** The key of the note in a locale file that says its translations need review. */
export const NOTE_KEY = '__TODO__';

/** The part of the note that tells a native speaker how to review the translations. */
export const REVIEW_POINTER = 'If you are a native speaker, see "Reviewing translations" in ' +
    'docs/adding_a_language.md for how to review them.';

/**
 * Returns the text of a locale file with the given messages, in the format every locale file is
 * in, so that saving a file changes only the messages that changed.
 * @param {{[key: string]: unknown}} messages
 * @returns {string}
 */
export function formatLocaleFile(messages) {
  return JSON.stringify(messages, null, 2) + '\n';
}

/**
 * Returns the note that is added to a locale file whose messages need review.
 * @param {string} code The language's code, like 'tr'.
 * @returns {string}
 */
export function makeNote(code) {
  const language = new Intl.DisplayNames(['en'], {type: 'language'}).of(code);
  return `Some of these strings need to be reviewed by a native ${language} speaker. ` +
      REVIEW_POINTER;
}

/**
 * Returns the messages of a locale file with or without the note saying that they need review.
 * An existing note is kept as it is, and a new one is put first.
 * @param {{[key: string]: unknown}} messages The messages of the locale file (not flattened).
 * @param {boolean} needsReview Whether any of the messages need review.
 * @param {string} code The language's code, like 'tr'.
 * @returns {{[key: string]: unknown}} The same object if nothing changed.
 */
export function updateNote(messages, needsReview, code) {
  const hasNote = NOTE_KEY in messages;
  if (needsReview === hasNote) {
    return messages;
  }
  if (needsReview) {
    return {[NOTE_KEY]: makeNote(code), ...messages};
  }
  const {[NOTE_KEY]: _note, ...rest} = messages;
  return rest;
}

/**
 * Returns the messages in a locale file as an object keyed by their full keys, like
 * 'BLOCKLY.OF_TYPE', in the order they are in the file.
 * @param {{[key: string]: unknown}} messages
 * @param {string} prefix
 * @returns {{[key: string]: unknown}}
 */
export function flattenMessages(messages, prefix = '') {
  const flat = {};
  for (const [key, value] of Object.entries(messages)) {
    if (value !== null && typeof value === 'object') {
      Object.assign(flat, flattenMessages(value, `${prefix}${key}.`));
    } else {
      flat[`${prefix}${key}`] = value;
    }
  }
  return flat;
}

/**
 * Returns the English text that the message with the given key is translated from, or undefined
 * if there isn't any. A language can have plural forms that English doesn't (like _two or _many),
 * which are translated from the English _other form.
 * @param {string} key
 * @param {{[key: string]: unknown}} english The flattened English messages.
 * @returns {unknown}
 */
export function getEnglishText(key, english) {
  if (key in english) {
    return english[key];
  }
  const match = key.match(/^(.*)_(zero|one|two|few|many|other)$/);
  if (match && `${match[1]}_other` in english) {
    return english[`${match[1]}_other`];
  }
  return undefined;
}

/**
 * Returns a short hash of a message's English text and its translation, which changes if either
 * of them changes. It's only used to notice changes, so it doesn't need to be cryptographic.
 * @param {unknown} englishText
 * @param {unknown} translation
 * @returns {string}
 */
export function hashMessage(englishText, translation) {
  const text = JSON.stringify([englishText, translation]);
  // 32-bit FNV-1a.
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Returns the keys of the messages in a language that are translated from English, in the order
 * they are in its locale file. The note saying that the file needs review isn't one of them.
 * @param {{[key: string]: unknown}} english The flattened English messages.
 * @param {{[key: string]: unknown}} translations The flattened messages of the language.
 * @returns {string[]}
 */
export function getTranslatedKeys(english, translations) {
  return Object.keys(translations).filter((key) =>
      key !== NOTE_KEY && getEnglishText(key, english) !== undefined);
}

/**
 * Returns which of a language's messages have been reviewed and which need review.
 * @param {{[key: string]: unknown}} english The flattened English messages.
 * @param {{[key: string]: unknown}} translations The flattened messages of the language.
 * @param {{[key: string]: string}} reviewed The language's review file.
 * @returns {{reviewed: string[], unreviewed: string[], changed: string[], stale: string[]}}
 *     reviewed: the keys of messages that have been reviewed.
 *     unreviewed: the keys of messages that have never been reviewed.
 *     changed: the keys of messages whose English text or translation has changed since they were
 *         reviewed.
 *     stale: the keys in the review file that aren't translated messages any more.
 */
export function getReviewStatus(english, translations, reviewed) {
  const status = {reviewed: [], unreviewed: [], changed: [], stale: []};
  const keys = getTranslatedKeys(english, translations);
  for (const key of keys) {
    if (!(key in reviewed)) {
      status.unreviewed.push(key);
    } else if (reviewed[key] !== hashMessage(getEnglishText(key, english), translations[key])) {
      status.changed.push(key);
    } else {
      status.reviewed.push(key);
    }
  }
  const keySet = new Set(keys);
  status.stale = Object.keys(reviewed).filter((key) => !keySet.has(key));
  return status;
}

/**
 * Returns a language's review file after marking the message with the given key as reviewed, as it
 * is now. Keys that aren't translated messages any more are removed, and the keys are put in the
 * order they are in the locale file.
 * @param {{[key: string]: unknown}} english The flattened English messages.
 * @param {{[key: string]: unknown}} translations The flattened messages of the language.
 * @param {{[key: string]: string}} reviewed The language's review file.
 * @param {string} keyToMark The key of the message that was reviewed.
 * @returns {{[key: string]: string}} The new review file.
 */
export function markReviewed(english, translations, reviewed, keyToMark) {
  const keys = getTranslatedKeys(english, translations);
  if (!keys.includes(keyToMark)) {
    throw new Error(`${keyToMark} isn't a translated message.`);
  }
  const newReviewed = {};
  for (const key of keys) {
    if (key === keyToMark) {
      newReviewed[key] = hashMessage(getEnglishText(key, english), translations[key]);
    } else if (key in reviewed) {
      newReviewed[key] = reviewed[key];
    }
  }
  return newReviewed;
}

/**
 * Returns a copy of the messages of a locale file (not flattened) with the message with the given
 * full key, like 'BLOCKLY.START_STEPS', set to the given value.
 * @param {{[key: string]: unknown}} messages
 * @param {string} key
 * @param {unknown} value
 * @returns {{[key: string]: unknown}}
 */
export function setMessage(messages, key, value) {
  const [first, ...rest] = key.split('.');
  if (!rest.length) {
    return {...messages, [first]: value};
  }
  const child = messages[first];
  if (child === null || typeof child !== 'object') {
    throw new Error(`There is no group of messages named ${first}.`);
  }
  return {...messages, [first]: setMessage(child, rest.join('.'), value)};
}

/**
 * Returns the placeholders in a message, like '{{count}}' or '%1', sorted, so that a translation
 * can be checked to have the same ones as the English text.
 * @param {string} text
 * @returns {string[]}
 */
export function getPlaceholders(text) {
  return (text.match(/\{\{\s*[^}]*?\s*\}\}|%\d+/g) ?? [])
      .map((placeholder) => placeholder.replace(/\s+/g, ''))
      .sort();
}

/**
 * Returns why a translation can't be accepted because its placeholders aren't the same as the
 * English text's, or null if they are. In a plural form, like ITEMS_one, {{count}} isn't compared,
 * because a language can leave it out (Hebrew's _two form can say "two") or need it where English
 * doesn't (French's _one form is also used for 0).
 * @param {string} key
 * @param {string} englishText
 * @param {string} translation
 * @returns {string | null}
 */
export function getPlaceholderProblem(key, englishText, translation) {
  const isPlural = /_(zero|one|two|few|many|other)$/.test(key);
  const compared = (text) => getPlaceholders(text)
      .filter((placeholder) => !(isPlural && placeholder === '{{count}}'));
  const expected = compared(englishText).join(' ');
  const actual = compared(translation).join(' ');
  if (expected === actual) {
    return null;
  }
  return `The English text has the placeholders ${expected || '(none)'}, but the translation ` +
      `has ${actual || '(none)'}. They have to be the same.`;
}

/**
 * Returns a message as it is shown for editing on one line: newlines are shown as \n, and
 * backslashes as \\.
 * @param {string} text
 * @returns {string}
 */
export function escapeForEditing(text) {
  return text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n');
}

/**
 * Returns a message that was edited on one line (see escapeForEditing).
 * @param {string} text
 * @returns {string}
 */
export function unescapeFromEditing(text) {
  return text.replace(/\\(\\|n)/g, (_match, escaped) => escaped === 'n' ? '\n' : '\\');
}

/**
 * The columns of a review spreadsheet (see makeReviewRows), in order. The last one holds a hash of
 * the English text and the translation when the file was exported (see makeExportedHash), so that
 * an old file can't undo a translation that changed after it was exported.
 */
export const CSV_COLUMNS = ['key', 'english', 'translation', 'reviewed', 'exported_hash'];

/**
 * Returns the value of the exported_hash column for a message: its hash (see hashMessage) with an
 * h in front of it. Without the h, a spreadsheet program would read some hashes as numbers and
 * change them (09875e89 would become 9.87E+92, and 00637392 would become 637392).
 * @param {unknown} englishText
 * @param {unknown} translation
 * @returns {string}
 */
function makeExportedHash(englishText, translation) {
  return `h${hashMessage(englishText, translation)}`;
}

/** The values of the reviewed column, in lowercase, that mark a row as reviewed. */
export const REVIEWED_VALUES = ['x', 'yes', 'y', 'true', '1', '\u2713', '\u2714'];

/**
 * The values of the reviewed column, in lowercase, that leave a row as it is. FALSE is what Google
 * Sheets saves for an unticked checkbox.
 */
export const NOT_REVIEWED_VALUES = ['', 'no', 'n', 'false', '0'];

/**
 * Returns a cell's value so that a spreadsheet program shows it as text. A value that starts with
 * =, +, - or @ would be read as a formula (so '+ Component' would become #NAME?), so it gets a '
 * in front of it, which unescapeCell takes off again.
 * @param {string} value
 * @returns {string}
 */
export function escapeCell(value) {
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

/**
 * Returns a cell's value as it was before escapeCell.
 * @param {string} value
 * @returns {string}
 */
export function unescapeCell(value) {
  return /^'[=+\-@]/.test(value) ? value.slice(1) : value;
}

/**
 * Returns the text of a CSV file with the given rows, which a spreadsheet program like Excel or
 * Google Sheets can open. It starts with a byte order mark, so that Excel reads it as UTF-8, every
 * value is quoted, so that newlines and commas in a message stay in its cell, and values that
 * would be read as formulas are escaped (see escapeCell).
 * @param {string[][]} rows
 * @returns {string}
 */
export function formatCsv(rows) {
  return '\ufeff' + rows
      .map((row) => row
          .map((value) => `"${escapeCell(String(value)).replace(/"/g, '""')}"`)
          .join(','))
      .join('\r\n') + '\r\n';
}

/**
 * Returns the rows of a CSV file, as a spreadsheet program saves it: values are separated by
 * commas, rows by newlines, and a value in double quotes can have commas, newlines, and doubled
 * double quotes in it. \r\n is read as \n everywhere, also inside a value, because some programs
 * change every line ending. Values escaped by formatCsv are unescaped. Empty rows are kept, so that
 * the row numbers are the ones a spreadsheet program shows, except at the end of the file.
 *
 * Excel saves CSV files with semicolons instead of commas in languages that use a comma as the
 * decimal separator (like Turkish), so if the first row has more semicolons than commas, values
 * are separated by semicolons.
 * @param {string} text
 * @returns {string[][]}
 */
export function parseCsv(text) {
  text = text.replace(/^\ufeff/, '').replace(/\r\n/g, '\n');
  const firstRow = text.split('\n', 1)[0];
  const separator =
      (firstRow.match(/;/g) ?? []).length > (firstRow.match(/,/g) ?? []).length ? ';' : ',';
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        value += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        value += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === separator) {
      row.push(unescapeCell(value));
      value = '';
    } else if (c === '\n') {
      row.push(unescapeCell(value));
      rows.push(row);
      row = [];
      value = '';
    } else {
      value += c;
    }
  }
  if (quoted) {
    throw new Error('The file ends inside a quoted value. A closing " is missing.');
  }
  if (value !== '' || row.length) {
    row.push(unescapeCell(value));
    rows.push(row);
  }
  while (rows.length && isEmptyRow(rows[rows.length - 1])) {
    rows.pop();
  }
  return rows;
}

/**
 * Returns whether every value in a row is empty, like a row that a spreadsheet program saved as
 * ",,,,".
 * @param {string[]} row
 * @returns {boolean}
 */
function isEmptyRow(row) {
  return row.every((value) => value.trim() === '');
}

/**
 * Returns the rows of a review spreadsheet for the messages in a language that need review, in
 * the order they are in its locale file, with a header row first. The reviewed column is left
 * empty, for the reviewer to fill in.
 * @param {{[key: string]: unknown}} english The flattened English messages.
 * @param {{[key: string]: unknown}} translations The flattened messages of the language.
 * @param {{[key: string]: string}} reviewed The language's review file.
 * @returns {string[][]}
 */
export function makeReviewRows(english, translations, reviewed) {
  const status = getReviewStatus(english, translations, reviewed);
  const keySet = new Set([...status.unreviewed, ...status.changed]);
  return [
    CSV_COLUMNS,
    ...Object.keys(translations).filter((key) => keySet.has(key)).map((key) => {
      const englishText = getEnglishText(key, english);
      return [key, String(englishText), String(translations[key]), '',
        makeExportedHash(englishText, translations[key])];
    }),
  ];
}

/**
 * Applies a review spreadsheet (see makeReviewRows) to a language. Each row whose reviewed column
 * has one of REVIEWED_VALUES (like "x" or "yes") is marked as reviewed, with the translation in
 * its translation column, which may have been edited. Rows whose reviewed column has one of
 * NOT_REVIEWED_VALUES (like nothing or "FALSE") are left as they are. Rows that are empty, or have
 * only one of NOT_REVIEWED_VALUES in the reviewed column, are skipped.
 *
 * Nothing is applied if any row has a problem: a key that isn't a translated message, a key that
 * is in the file twice, a reviewed column with another value, English text or a translation that
 * has changed in the locale files since the file was exported, or a translation that is empty or
 * doesn't have the same placeholders as the English text.
 * @param {{[key: string]: unknown}} english The flattened English messages.
 * @param {{[key: string]: unknown}} messages The messages of the language's locale file (not
 *     flattened).
 * @param {{[key: string]: string}} reviewed The language's review file.
 * @param {string[][]} rows The rows of the spreadsheet, with the header row first.
 * @returns {{messages: {[key: string]: unknown}, reviewed: {[key: string]: string},
 *     accepted: string[], modified: string[], skipped: string[], problems: string[]}}
 *     messages and reviewed: the new locale file and review file.
 *     accepted: the keys of the rows that were marked as reviewed as they were.
 *     modified: the keys of the rows whose translation was changed and marked as reviewed.
 *     skipped: the keys of the rows that weren't marked as reviewed.
 *     problems: what is wrong with the file, one line for each problem, with the row number.
 */
export function applyReviewRows(english, messages, reviewed, rows) {
  const result = {messages, reviewed, accepted: [], modified: [], skipped: [], problems: []};
  const header = (rows[0] ?? []).map((name) => name.trim().toLowerCase());
  const columns = Object.fromEntries(CSV_COLUMNS.map((name) => [name, header.indexOf(name)]));
  const missing = CSV_COLUMNS.filter((name) => columns[name] < 0);
  if (missing.length) {
    result.problems.push(`The first row has to name the columns ${CSV_COLUMNS.join(', ')}, ` +
        `but ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} missing. ` +
        'Export a new file with npm run translation-review export.');
    return result;
  }
  const translations = flattenMessages(messages);
  const translatedKeys = new Set(getTranslatedKeys(english, translations));
  const seen = new Set();
  const changes = [];
  for (const [i, row] of rows.slice(1).entries()) {
    const rowNumber = i + 2;
    const cell = (name) => row[columns[name]] ?? '';
    const reviewedValue = cell('reviewed').trim().toLowerCase();
    // Google Sheets saves a blank row with an unticked checkbox as ",,,FALSE,".
    if (NOT_REVIEWED_VALUES.includes(reviewedValue) &&
        isEmptyRow(row.toSpliced(columns.reviewed, 1))) {
      continue;
    }
    const key = cell('key').trim();
    if (!translatedKeys.has(key)) {
      result.problems.push(`Row ${rowNumber}: ${key || '(no key)'} isn't a translated message.`);
      continue;
    }
    if (seen.has(key)) {
      result.problems.push(`Row ${rowNumber}: ${key} is in the file more than once.`);
      continue;
    }
    seen.add(key);
    if (NOT_REVIEWED_VALUES.includes(reviewedValue)) {
      result.skipped.push(key);
      continue;
    }
    if (!REVIEWED_VALUES.includes(reviewedValue)) {
      result.problems.push(`Row ${rowNumber}: ${key}: the reviewed column has ` +
          `"${cell('reviewed').trim()}". Put x (or yes, true, or a check mark) in it for a ` +
          'message that has been reviewed, and leave it empty (or no, false) for one that hasn\'t.');
      continue;
    }
    const englishText = String(getEnglishText(key, english));
    if (cell('english') !== englishText) {
      result.problems.push(`Row ${rowNumber}: the English text of ${key} has changed since the ` +
          'file was exported, so it has to be reviewed again. Empty its reviewed column and ' +
          'review it in a new export.');
      continue;
    }
    const currentHash = makeExportedHash(getEnglishText(key, english), translations[key]);
    if (cell('exported_hash').trim() !== currentHash) {
      result.problems.push(`Row ${rowNumber}: the translation of ${key} has changed in the ` +
          'locale file since this file was exported, maybe by someone else\'s review, so saving ' +
          'this row could undo it. Empty its reviewed column and review it in a new export.');
      continue;
    }
    const translation = cell('translation');
    const problem = !translation.trim()
        ? 'The translation is empty.'
        : getPlaceholderProblem(key, englishText, translation);
    if (problem) {
      result.problems.push(`Row ${rowNumber}: ${key}: ${problem}`);
      continue;
    }
    changes.push({key, translation});
  }
  if (result.problems.length) {
    return result;
  }
  let newMessages = messages;
  for (const {key, translation} of changes) {
    if (translation === String(translations[key])) {
      result.accepted.push(key);
    } else {
      newMessages = setMessage(newMessages, key, translation);
      result.modified.push(key);
    }
  }
  const newTranslations = flattenMessages(newMessages);
  let newReviewed = reviewed;
  for (const {key} of changes) {
    newReviewed = markReviewed(english, newTranslations, newReviewed, key);
  }
  result.messages = newMessages;
  result.reviewed = newReviewed;
  return result;
}
