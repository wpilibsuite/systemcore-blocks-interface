// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview The app's languages, with the Ant Design, dayjs, and Blockly locales for each, so
 * that their own text (such as the date picker's months and Blockly's context menus) and the dates
 * they format are in the user's language. Each language also needs frontend/i18n/locales/<code>.json
 * and its name (nameKey) in every locale file; tests/languages.test.ts checks all of this.
 * @author alan@porpoiseful.com (Alan Smith)
 */
import type { ConfigProviderProps } from 'antd';
import * as Blockly from 'blockly/core';
import dayjs from 'dayjs';
import { customTokens } from '../blocks/tokens';

import antdEn from 'antd/locale/en_US';
import dayjsEn from 'dayjs/locale/en';
import * as blocklyEn from 'blockly/msg/en';

import antdEs from 'antd/locale/es_ES';
import dayjsEs from 'dayjs/locale/es';
import * as blocklyEs from 'blockly/msg/es';

import antdFr from 'antd/locale/fr_FR';
import dayjsFr from 'dayjs/locale/fr';
import * as blocklyFr from 'blockly/msg/fr';

import antdHe from 'antd/locale/he_IL';
import dayjsHe from 'dayjs/locale/he';
import * as blocklyHe from 'blockly/msg/he';

import antdTr from 'antd/locale/tr_TR';
import dayjsTr from 'dayjs/locale/tr';
import * as blocklyTr from 'blockly/msg/tr';

type AntdLocale = NonNullable<ConfigProviderProps['locale']>;
type BlocklyMessages = {[key: string]: string};

export interface LanguageOption {
  /** The language's code, which is also the name of its file in frontend/i18n/locales/. */
  code: string;
  /** The key of the language's name in the locale files. */
  nameKey: string;
  antdLocale: AntdLocale;
  dayjsLocale: ILocale;
  blocklyMessages: BlocklyMessages;
}

/**
 * The language used when the user's language has no translation for a message, or no locale. It
 * must be in LANGUAGE_OPTIONS.
 */
export const FALLBACK_LANGUAGE = 'en';

/** The languages the user can choose, in the order they are shown in the settings. */
export const LANGUAGE_OPTIONS: LanguageOption[] = [
  {
    code: 'en',
    nameKey: 'ENGLISH',
    antdLocale: antdEn,
    dayjsLocale: dayjsEn,
    blocklyMessages: blocklyEn as unknown as BlocklyMessages,
  },
  {
    code: 'es',
    nameKey: 'SPANISH',
    antdLocale: antdEs,
    dayjsLocale: dayjsEs,
    blocklyMessages: blocklyEs as unknown as BlocklyMessages,
  },
  {
    code: 'fr',
    nameKey: 'FRENCH',
    antdLocale: antdFr,
    dayjsLocale: dayjsFr,
    blocklyMessages: blocklyFr as unknown as BlocklyMessages,
  },
  {
    code: 'he',
    nameKey: 'HEBREW',
    antdLocale: antdHe,
    dayjsLocale: dayjsHe,
    blocklyMessages: blocklyHe as unknown as BlocklyMessages,
  },
  {
    code: 'tr',
    nameKey: 'TURKISH',
    antdLocale: antdTr,
    dayjsLocale: dayjsTr,
    blocklyMessages: blocklyTr as unknown as BlocklyMessages,
  },
];

/** Returns the language with the given code, or undefined if there isn't one. */
function findLanguage(code: string): LanguageOption | undefined {
  return LANGUAGE_OPTIONS.find((language) => language.code === code);
}

/**
 * The codes that findLanguageOrFallback has warned about, so it warns once for each rather than
 * each time it's called (getAntdLocale is called whenever the app is rendered).
 */
const warnedCodes = new Set<string>();

/**
 * Returns the language with the given code, or, with a warning, the fallback language if there
 * isn't one (for example, a saved setting for a language that is no longer offered).
 */
function findLanguageOrFallback(code: string): LanguageOption {
  const language = findLanguage(code);
  if (language) {
    return language;
  }
  if (!warnedCodes.has(code)) {
    warnedCodes.add(code);
    console.warn(`There is no language '${code}'. Using '${FALLBACK_LANGUAGE}' instead.`);
  }
  const fallback = findLanguage(FALLBACK_LANGUAGE);
  if (!fallback) {
    throw new Error(`The fallback language '${FALLBACK_LANGUAGE}' isn't in LANGUAGE_OPTIONS.`);
  }
  return fallback;
}

/** Returns the Ant Design locale for a language, or the fallback language's if there isn't one. */
export function getAntdLocale(language: string): AntdLocale {
  return findLanguageOrFallback(language).antdLocale;
}

/**
 * Sets the language of the dates that dayjs formats and parses, which the date picker uses (for
 * example, the first day of the week). Unlike the Ant Design locale, this is global.
 */
export function setDayjsLocale(language: string): void {
  dayjs.locale(findLanguageOrFallback(language).dayjsLocale);
}

/**
 * Sets Blockly's messages for a language, or the fallback language's if there isn't one, and then
 * the custom block tokens. Blockly's messages are global, so this must be called before a
 * workspace is created.
 */
export function setBlocklyLocale(language: string, t: (key: string) => string): void {
  Blockly.setLocale(findLanguageOrFallback(language).blocklyMessages);
  Blockly.setLocale(customTokens(t));
}
