// Copyright (c) FIRST and other WPILib contributors.

// Keeps track of which translations have been reviewed by a native speaker.
//
// Usage: node scripts/translation_review/translation_review.mjs <command> ...
//    or: npm run translation-review <command> ...
//
// Commands:
//   status [<lang>...]           For each language (or the given ones), how many messages have
//                                been reviewed and how many need review. Adds a __TODO__ note to
//                                the locale file of a language that has messages that need
//                                review, and removes it from one that doesn't.
//   list <lang> [<pattern>...]   The messages in <lang> that need review, with their English
//                                text. Patterns limit it to the matching keys.
//   mark <lang> <pattern>...     Records that the messages in <lang> that match the patterns have
//                                been reviewed by a native speaker, then shows its status (which
//                                removes its __TODO__ note if nothing needs review any more).
//
// A pattern is a full key, like BLOCKLY.START_STEPS, a prefix ending in .*, like BLOCKLY.TOOLTIP.*,
// or * for every message. Quote patterns with * in them so the shell doesn't expand them.
//
// Each language's review file is frontend/i18n/review/<lang>.json (see review.mjs). A message
// needs review again when its English text or its translation changes.
//
// @author alan@porpoiseful.com (Alan Smith)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SOURCE_LANGUAGE,
  NOTE_KEY,
  flattenMessages,
  formatLocaleFile,
  getEnglishText,
  getReviewStatus,
  markReviewed,
  matchKeys,
  updateNote,
} from './review.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LOCALES_DIR = path.join(ROOT_DIR, 'frontend/i18n/locales');
const REVIEW_DIR = path.join(ROOT_DIR, 'frontend/i18n/review');

const USAGE = `Usage: npm run translation-review <command> ...

  status [<lang>...]           How many messages need review. Adds or removes the __TODO__ notes.
  list <lang> [<pattern>...]   The messages in <lang> that need review, with their English text.
  mark <lang> <pattern>...     Records that the matching messages in <lang> have been reviewed.

A pattern is a full key (BLOCKLY.START_STEPS), a prefix ending in .* ('BLOCKLY.TOOLTIP.*'), or '*'.`;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** Returns the codes of the translated languages, which are all of the locale files but English. */
function listLanguages() {
  return fs.readdirSync(LOCALES_DIR)
      .filter((file) => file.endsWith('.json'))
      .map((file) => file.slice(0, -'.json'.length))
      .filter((code) => code !== SOURCE_LANGUAGE)
      .sort();
}

function checkLanguage(code) {
  if (!listLanguages().includes(code)) {
    fail(`There is no translated language '${code}'. The languages are: ${listLanguages().join(', ')}`);
  }
}

function localeFile(code) {
  return path.join(LOCALES_DIR, `${code}.json`);
}

function reviewFile(code) {
  return path.join(REVIEW_DIR, `${code}.json`);
}

/** Returns the flattened English messages, a language's raw and flattened messages, and its review file. */
function load(code) {
  const english = flattenMessages(readJson(path.join(LOCALES_DIR, `${SOURCE_LANGUAGE}.json`)));
  const translations = flattenMessages(readJson(localeFile(code)));
  const reviewed = fs.existsSync(reviewFile(code)) ? readJson(reviewFile(code)) : {};
  return {english, translations, reviewed};
}

/** Returns the count and the noun, like '1 message' or '2 messages'. */
function count(n, noun) {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

function formatText(text) {
  return typeof text === 'string' ? text : JSON.stringify(text);
}

function status(codes) {
  codes.forEach(checkLanguage);
  for (const code of codes.length ? codes : listLanguages()) {
    const {english, translations, reviewed} = load(code);
    const result = getReviewStatus(english, translations, reviewed);
    const total = result.reviewed.length + result.unreviewed.length + result.changed.length;
    const needReview = result.unreviewed.length + result.changed.length;
    let line = `${code}: ${result.reviewed.length} of ${total} reviewed, ${needReview} need review`;
    if (result.changed.length) {
      line += ` (${result.changed.length} changed since ${result.changed.length === 1 ? 'it was' : 'they were'} reviewed)`;
    }
    console.log(line);
    if (result.stale.length) {
      console.log(`    ${count(result.stale.length, 'key')} in ${path.relative(ROOT_DIR, reviewFile(code))} ` +
          `${result.stale.length === 1 ? 'is no longer a message. It is' : 'are no longer messages. They are'} ` +
          'removed the next time messages are marked.');
    }
    updateLocaleNote(code, needReview > 0);
  }
}

/**
 * Adds the note saying that messages need review to a language's locale file, or removes it, if
 * it isn't already right.
 */
function updateLocaleNote(code, needsReview) {
  const messages = readJson(localeFile(code));
  const newMessages = updateNote(messages, needsReview, code);
  if (newMessages !== messages) {
    fs.writeFileSync(localeFile(code), formatLocaleFile(newMessages));
    console.log(needsReview
        ? `    Added a ${NOTE_KEY} note to ${code}.json saying that some messages need review.`
        : `    Everything has been reviewed, so the ${NOTE_KEY} note was removed from ${code}.json.`);
  }
}

function list(code, patterns) {
  checkLanguage(code);
  const {english, translations, reviewed} = load(code);
  const result = getReviewStatus(english, translations, reviewed);
  const changed = new Set(result.changed);
  let keys = [...result.unreviewed, ...result.changed];
  if (patterns.length) {
    keys = patterns.flatMap((pattern) => matchKeys(pattern, keys));
  }
  // Show them in the order they are in the locale file.
  const keySet = new Set(keys);
  keys = Object.keys(translations).filter((key) => keySet.has(key));
  for (const key of keys) {
    console.log(changed.has(key) ? `${key}  (changed since it was reviewed)` : key);
    console.log(`  ${SOURCE_LANGUAGE}: ${formatText(getEnglishText(key, english))}`);
    console.log(`  ${code}: ${formatText(translations[key])}`);
    console.log();
  }
  console.log(`${count(keys.length, 'message')} ${keys.length === 1 ? 'needs' : 'need'} review.`);
}

function mark(code, patterns) {
  checkLanguage(code);
  if (!patterns.length) {
    fail('Give the keys of the messages that were reviewed, or \'*\' for all of them.\n\n' + USAGE);
  }
  const {english, translations, reviewed} = load(code);
  const result = markReviewed(english, translations, reviewed, patterns);
  if (result.unmatched.length) {
    fail(`These don't match any messages in ${code}.json, so nothing was marked: ` +
        result.unmatched.join(', '));
  }
  fs.mkdirSync(REVIEW_DIR, {recursive: true});
  fs.writeFileSync(reviewFile(code), JSON.stringify(result.reviewed, null, 2) + '\n');
  console.log(`Marked ${count(result.marked.length, 'message')} in ${code}.json as reviewed.`);
  status([code]);
}

const [command, ...args] = process.argv.slice(2);
switch (command) {
  case 'status':
    status(args);
    break;
  case 'list':
    if (!args.length) fail(USAGE);
    list(args[0], args.slice(1));
    break;
  case 'mark':
    if (!args.length) fail(USAGE);
    mark(args[0], args.slice(1));
    break;
  default:
    fail(USAGE);
}
