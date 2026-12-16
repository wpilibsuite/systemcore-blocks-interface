// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Checks that each language in the settings dialog has everything it needs, so a
 * step that is forgotten when a language is added makes a test fail.
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as Blockly from 'blockly/core';
import dayjs from 'dayjs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  FALLBACK_LANGUAGE,
  getAntdLocale,
  LANGUAGE_OPTIONS,
  setBlocklyLocale,
  setDayjsLocale,
} from '../frontend/i18n/languages';
import { formatLocaleFile } from '../scripts/translation_review/review.mjs';

/** The app's messages, keyed by language. */
const APP_MESSAGES: {[language: string]: {[key: string]: unknown}} = Object.fromEntries(
    Object.entries(import.meta.glob<{[key: string]: unknown}>(
        '../frontend/i18n/locales/*.json', { eager: true, import: 'default' }))
        .map(([file, messages]) => [file.replace(/^.*\/|\.json$/g, ''), messages]));

/** The text of each locale file, keyed by language. */
const LOCALE_FILES: {[language: string]: string} = Object.fromEntries(
    Object.entries(import.meta.glob<string>(
        '../frontend/i18n/locales/*.json', { eager: true, query: '?raw', import: 'default' }))
        .map(([file, text]) => [file.replace(/^.*\/|\.json$/g, ''), text]));

const CODES = LANGUAGE_OPTIONS.map((option) => option.code);

const t = (key: string) => key;

/** Returns the messages in a locale file, keyed by their full keys, like 'BLOCKLY.OF_TYPE'. */
function flattenMessages(messages: {[key: string]: unknown}, prefix = ''): Map<string, unknown> {
  const flat = new Map<string, unknown>();
  for (const [key, value] of Object.entries(messages)) {
    if (value !== null && typeof value === 'object') {
      for (const [childKey, childValue] of flattenMessages(
          value as {[key: string]: unknown}, `${prefix}${key}.`)) {
        flat.set(childKey, childValue);
      }
    } else {
      flat.set(`${prefix}${key}`, value);
    }
  }
  return flat;
}

/**
 * Returns the plural form (like 'one' or 'other') of an i18next plural key in the given messages,
 * like 'one' for 'VERSIONS.DELETE_SELECTED_TITLE_one', or undefined if the key isn't plural.
 */
function getPluralForm(key: string, messages: Map<string, unknown>): string | undefined {
  const match = key.match(/^(.*)_(zero|one|two|few|many|other)$/);
  return match && messages.has(`${match[1]}_other`) ? match[2] : undefined;
}

/** Returns the language part of a locale name, like 'zh' for 'zh-cn'. */
function baseLanguage(locale: string): string {
  return locale.toLowerCase().split(/[-_]/)[0];
}

describe('languages', () => {
  afterEach(() => {
    setDayjsLocale(FALLBACK_LANGUAGE);
    setBlocklyLocale(FALLBACK_LANGUAGE, t);
  });

  test('the fallback language is in LANGUAGE_OPTIONS', () => {
    expect(CODES).toContain(FALLBACK_LANGUAGE);
  });

  test.each(CODES)('%s has a file in frontend/i18n/locales/', (code) => {
    expect(APP_MESSAGES[code], `frontend/i18n/locales/${code}.json is missing`).toBeDefined();
  });

  test.each(Object.keys(APP_MESSAGES))('%s is in LANGUAGE_OPTIONS', (code) => {
    expect(CODES).toContain(code);
  });

  test.each(Object.keys(APP_MESSAGES))('%s.json has the name of every language', (code) => {
    for (const option of LANGUAGE_OPTIONS) {
      expect(typeof APP_MESSAGES[code][option.nameKey], `${code}.json has no ${option.nameKey}`)
          .toBe('string');
    }
  });

  // A language uses its own plural forms (see Intl.PluralRules), and i18next uses the _other one
  // for any that are missing. So a plural message only needs the English forms that the language
  // uses: Japanese, for example, has no _one form.
  test.each(Object.keys(APP_MESSAGES))('%s.json has every message that en.json has', (code) => {
    const english = flattenMessages(APP_MESSAGES['en']);
    const messages = flattenMessages(APP_MESSAGES[code]);
    const pluralForms = new Intl.PluralRules(code).resolvedOptions().pluralCategories as string[];
    const missing = [...english.keys()].filter((key) => {
      const pluralForm = getPluralForm(key, english);
      if (pluralForm && !pluralForms.includes(pluralForm)) {
        return false;
      }
      return typeof messages.get(key) !== typeof english.get(key);
    });
    expect(missing, `${code}.json is missing messages that en.json has`).toEqual([]);
  });

  // npm run translation-review saves locale files with formatLocaleFile, so a file in another
  // format would get changes that have nothing to do with its messages.
  test.each(Object.keys(LOCALE_FILES))('%s.json is formatted like the script saves it', (code) => {
    expect(LOCALE_FILES[code] === formatLocaleFile(JSON.parse(LOCALE_FILES[code])),
        `${code}.json isn't formatted with 2 space indentation, like JSON.stringify(messages, ` +
        'null, 2) with a newline at the end').toBe(true);
  });

  test.each(CODES)('%s has an Ant Design locale', (code) => {
    expect(baseLanguage(getAntdLocale(code).locale)).toBe(baseLanguage(code));
  });

  test.each(CODES)('%s has a dayjs locale', (code) => {
    setDayjsLocale(code);
    expect(baseLanguage(dayjs.locale())).toBe(baseLanguage(code));
  });

});

describe('a language that is not in LANGUAGE_OPTIONS', () => {
  test('uses the fallback language, with one warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fallback = LANGUAGE_OPTIONS.find((option) => option.code === FALLBACK_LANGUAGE)!;
    setBlocklyLocale('es', t);
    setDayjsLocale('es');

    expect(getAntdLocale('xx')).toBe(fallback.antdLocale);
    setDayjsLocale('xx');
    expect(dayjs.locale()).toBe(fallback.dayjsLocale.name);
    setBlocklyLocale('xx', t);
    expect(Blockly.Msg.DELETE_BLOCK).toBe(fallback.blocklyMessages.DELETE_BLOCK);

    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0][0]).toContain("'xx'");
    warn.mockRestore();
    setDayjsLocale(FALLBACK_LANGUAGE);
    setBlocklyLocale(FALLBACK_LANGUAGE, t);
  });
});
