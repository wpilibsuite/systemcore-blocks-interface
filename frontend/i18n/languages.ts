// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview The app's languages, with the Ant Design, dayjs, and Blockly locales for each, so
 * that their own text (such as the date picker's months and Blockly's context menus) and the dates
 * they format are in the user's language. Each language also needs frontend/i18n/locales/<code>.json
 * and its name (nameKey) in every locale file; tests/languages.test.ts checks all of this.
 * @author alan@porpoiseful.com (Alan Smith)
 */
import dayjs from 'dayjs';
import dayjsEn from 'dayjs/locale/en';
import dayjsEs from 'dayjs/locale/es';
import dayjsFr from 'dayjs/locale/fr';
import dayjsHe from 'dayjs/locale/he';
import dayjsTr from 'dayjs/locale/tr';
import type { ConfigProviderProps } from 'antd';
import enUS from 'antd/locale/en_US';
import esES from 'antd/locale/es_ES';
import frFR from 'antd/locale/fr_FR';
import heIL from 'antd/locale/he_IL';
import trTR from 'antd/locale/tr_TR';
import * as Blockly from 'blockly/core';
import * as BlocklyEn from 'blockly/msg/en';
import * as BlocklyEs from 'blockly/msg/es';
import * as BlocklyFr from 'blockly/msg/fr';
import * as BlocklyHe from 'blockly/msg/he';
import * as BlocklyTr from 'blockly/msg/tr';
import { customTokens } from '../blocks/tokens';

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
    antdLocale: enUS,
    dayjsLocale: dayjsEn,
    blocklyMessages: BlocklyEn as unknown as BlocklyMessages,
  },
  {
    code: 'es',
    nameKey: 'SPANISH',
    antdLocale: esES,
    dayjsLocale: dayjsEs,
    blocklyMessages: BlocklyEs as unknown as BlocklyMessages,
  },
  {
    code: 'fr',
    nameKey: 'FRENCH',
    antdLocale: frFR,
    dayjsLocale: dayjsFr,
    blocklyMessages: BlocklyFr as unknown as BlocklyMessages,
  },
  {
    code: 'he',
    nameKey: 'HEBREW',
    antdLocale: heIL,
    dayjsLocale: dayjsHe,
    blocklyMessages: BlocklyHe as unknown as BlocklyMessages,
  },
  {
    code: 'tr',
    nameKey: 'TURKISH',
    antdLocale: trTR,
    dayjsLocale: dayjsTr,
    blocklyMessages: BlocklyTr as unknown as BlocklyMessages,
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
