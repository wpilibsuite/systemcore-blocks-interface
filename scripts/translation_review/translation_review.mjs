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
//   review <lang>                 Goes through the messages in <lang> that need review, one at a
//                                time. For each, press a to accept it (mark it reviewed), m to
//                                modify the translation and mark it reviewed, s to skip it, or q
//                                to quit. Each change is saved right away. Then shows its status.
//
// Each language's review file is frontend/i18n/review/<lang>.json (see review.mjs). A message
// needs review again when its English text or its translation changes.
//
// @author alan@porpoiseful.com (Alan Smith)

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  SOURCE_LANGUAGE,
  NOTE_KEY,
  escapeForEditing,
  flattenMessages,
  formatLocaleFile,
  getEnglishText,
  getPlaceholderProblem,
  getReviewStatus,
  markReviewed,
  setMessage,
  unescapeFromEditing,
  updateNote,
} from './review.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LOCALES_DIR = path.join(ROOT_DIR, 'frontend/i18n/locales');
const REVIEW_DIR = path.join(ROOT_DIR, 'frontend/i18n/review');

const USAGE = `Usage: npm run translation-review <command> ...

  status [<lang>...]           How many messages need review. Adds or removes the __TODO__ notes.
  review <lang>                Goes through the messages in <lang> that need review, one at a time,
                               to accept, modify, or skip each one.`;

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
          'removed the next time a message is reviewed.');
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

/**
 * Returns the keys of the messages in a language that need review, in the order they are in the
 * locale file, and the keys of the ones that changed since they were reviewed.
 */
function getKeysToReview(code) {
  const {english, translations, reviewed} = load(code);
  const result = getReviewStatus(english, translations, reviewed);
  const keySet = new Set([...result.unreviewed, ...result.changed]);
  return {
    keys: Object.keys(translations).filter((key) => keySet.has(key)),
    changed: new Set(result.changed),
  };
}

/** Records that the message with the given key has been reviewed, as it is now. */
function saveReviewed(code, key) {
  const {english, translations, reviewed} = load(code);
  const newReviewed = markReviewed(english, translations, reviewed, key);
  fs.mkdirSync(REVIEW_DIR, {recursive: true});
  fs.writeFileSync(reviewFile(code), JSON.stringify(newReviewed, null, 2) + '\n');
}

/** Sets the translation of the message with the given key in a language's locale file. */
function saveTranslation(code, key, translation) {
  const messages = readJson(localeFile(code));
  fs.writeFileSync(localeFile(code), formatLocaleFile(setMessage(messages, key, translation)));
}

/** Waits for one of the given keys to be pressed, and returns it. Ctrl-C returns 'q'. */
function readKey(validKeys) {
  return new Promise((resolve) => {
    process.stdin.setRawMode(true);
    process.stdin.resume();
    const onData = (data) => {
      let key = data.toString().toLowerCase();
      if (key === '\u0003') {
        key = 'q';
      }
      if (validKeys.includes(key)) {
        process.stdin.off('data', onData);
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdout.write(key + '\n');
        resolve(key);
      }
    };
    process.stdin.on('data', onData);
  });
}

/** Asks for a line of text, starting with the given text so that it can be edited. */
function readLine(prompt, initialText) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({input: process.stdin, output: process.stdout});
    rl.question(prompt, (answer) => {
      rl.close();
      resolve(answer);
    });
    rl.write(initialText);
  });
}

/**
 * Asks for a new translation of a message. Returns it, or null if the translation shouldn't be
 * changed.
 */
/**
 * Asks for a new translation of a message until it has the same placeholders as the English text.
 * Returns it, or null if the translation shouldn't be changed.
 */
async function askForTranslation(code, key, englishText, translation) {
  console.log('Edit the translation and press Enter. Newlines are shown as \\n. ' +
      'Clear it and press Enter to cancel.');
  let text = translation;
  for (;;) {
    const edited = unescapeFromEditing((await readLine(`  ${code}: `, escapeForEditing(text))).trim());
    if (!edited || edited === translation) {
      console.log('The translation wasn\'t changed.');
      return null;
    }
    const problem = getPlaceholderProblem(key, englishText, edited);
    if (!problem) {
      return edited;
    }
    console.log(problem + ' Edit it again.');
    text = edited;
  }
}

async function review(code) {
  checkLanguage(code);
  if (!process.stdin.isTTY) {
    fail('review asks a question about each message, so it has to be run in a terminal.');
  }
  const {english, translations} = load(code);
  const {keys, changed} = getKeysToReview(code);
  if (!keys.length) {
    console.log(`No messages in ${code}.json need review.`);
    return;
  }
  const counts = {accepted: 0, modified: 0, skipped: 0};
  for (const [i, key] of keys.entries()) {
    const englishText = getEnglishText(key, english);
    const translation = translations[key];
    console.log();
    console.log(`${i + 1} of ${keys.length}: ${key}` +
        (changed.has(key) ? '  (changed since it was reviewed)' : ''));
    console.log(`  ${SOURCE_LANGUAGE}: ${formatText(englishText)}`);
    console.log(`  ${code}: ${formatText(translation)}`);
    // A translation without the same placeholders as the English text can't be accepted.
    const problem = getPlaceholderProblem(key, String(englishText), String(translation));
    if (problem) {
      console.log(problem);
    }
    let done = false;
    while (!done) {
      process.stdout.write(problem
          ? '[m]odify, [s]kip, or [q]uit? '
          : '[a]ccept, [m]odify, [s]kip, or [q]uit? ');
      const choice = await readKey(problem ? ['m', 's', 'q'] : ['a', 'm', 's', 'q']);
      if (choice === 'q') {
        console.log();
        printSummary(code, counts);
        return;
      } else if (choice === 'a') {
        saveReviewed(code, key);
        counts.accepted++;
        done = true;
      } else if (choice === 'm') {
        const newTranslation =
            await askForTranslation(code, key, String(englishText), String(translation));
        if (newTranslation !== null) {
          saveTranslation(code, key, newTranslation);
          saveReviewed(code, key);
          counts.modified++;
          done = true;
        }
      } else {
        counts.skipped++;
        done = true;
      }
    }
  }
  console.log();
  printSummary(code, counts);
}

function printSummary(code, counts) {
  console.log(`Accepted ${counts.accepted}, modified ${counts.modified}, ` +
      `and skipped ${counts.skipped} of the messages in ${code}.json.`);
  status([code]);
}

const [command, ...args] = process.argv.slice(2);
switch (command) {
  case 'status':
    status(args);
    break;
  case 'review':
    if (args.length !== 1) fail(USAGE);
    await review(args[0]);
    break;
  default:
    fail(USAGE);
}
