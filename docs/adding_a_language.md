# Adding a language

Adding a language takes three changes. The examples here add Icelandic, whose code is `is`.

## 1. Add the translations

Copy `frontend/i18n/locales/en.json` to `frontend/i18n/locales/is.json` and translate its values.
Leave the keys alone. A message that is missing from `is.json` is shown in English (the fallback
language, `FALLBACK_LANGUAGE` in `frontend/i18n/languages.ts`).

The file name is the language's code. Nothing else has to list the file: the build copies every
file in `frontend/i18n/locales/`, and the app loads the one for the user's language.

If the translations weren't written by a native speaker (for example, if they were made with AI
tools), add a `__TODO__` message saying so, like the other locale files have:

```json
  "__TODO__": "These strings were created with the assistance of various AI tools and need to be reviewed by a native Icelandic speaker.",
```

## 2. Add the language's name to every locale file

The settings dialog shows each language's name in the user's current language, so every locale
file, including the new one, needs a name for it. Add it next to the other language names
(`ENGLISH`, `SPANISH`, and so on):

| File       | Line                          |
|------------|-------------------------------|
| `en.json`  | `"ICELANDIC": "Icelandic",`   |
| `es.json`  | `"ICELANDIC": "Islandés",`    |
| `is.json`  | `"ICELANDIC": "Íslenska",`    |
| ...        | ...                           |

`is.json` also needs the names of all of the other languages, in Icelandic.

## 3. Add the language to `frontend/i18n/languages.ts`

Each language in `LANGUAGE_OPTIONS` has the Ant Design, dayjs, and Blockly locales for it, so the
text that those libraries show (such as the date picker's months and Blockly's context menus) is in
the user's language. Import the three locales at the top of the file, in a group of their own
like the other languages':

```ts
import antdIs from 'antd/locale/is_IS';
import dayjsIs from 'dayjs/locale/is';
import * as blocklyIs from 'blockly/msg/is';
```

Then add an entry to `LANGUAGE_OPTIONS`. The languages are shown in the settings dialog in the
order they are in the list.

```ts
  {
    code: 'is',
    nameKey: 'ICELANDIC',
    antdLocale: antdIs,
    dayjsLocale: dayjsIs,
    blocklyMessages: blocklyIs as unknown as BlocklyMessages,
  },
```

To find a library's name for the language, look in `node_modules/antd/es/locale/`,
`node_modules/dayjs/locale/`, and `node_modules/blockly/msg/`. Right now, all three libraries must
have the language.

## Checking

```bash
npm run tscheck
npx vitest run tests/languages.test.ts
```

TypeScript fails if the entry is missing a locale. The test fails if:
- a language in `LANGUAGE_OPTIONS` has no file in `frontend/i18n/locales/`, or a file there isn't
  in `LANGUAGE_OPTIONS`
- a locale file is missing the name of any language
- an entry's Ant Design or dayjs locale is for a different language

Then start the app, choose the language in the settings, and check that the menus, the toolbox,
and the blocks are in it.

## Notes

- Right-to-left languages need nothing more; they work like Hebrew does. i18next knows which
  languages are right-to-left, and the Blockly editor is recreated in that direction when the
  language changes. The rest of the app stays left-to-right.
- Third party libraries can have their own translations in `locales/<code>.json` (see
  `docs/blocks_lib_format.md`). A library without one for the new language shows its English
  messages.
- `scripts/blocks_to_svg` finds the new locale file by itself, so it accepts `--lang is`.
