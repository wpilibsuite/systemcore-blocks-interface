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
