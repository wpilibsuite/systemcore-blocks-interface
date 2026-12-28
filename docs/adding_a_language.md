# Adding a language

Adding a language takes three changes. The examples here add Icelandic, whose code is `is`.

## 1. Add the translations

Copy `frontend/i18n/locales/en.json` to `frontend/i18n/locales/is.json` and translate its values.
Leave the keys alone. A message that is missing from `is.json` is shown in English (the fallback
language, `FALLBACK_LANGUAGE` in `frontend/i18n/languages.ts`).

The file name is the language's code. Nothing else has to list the file: the build copies every
file in `frontend/i18n/locales/`, and the app loads the one for the user's language.

Keep the file in the format the other locale files are in: 2 space indentation, as
`JSON.stringify(messages, null, 2)` writes it, with a newline at the end, because
`npm run translation-review` rewrites locale files in that format.

A new language starts with none of its messages reviewed by a native speaker. Run
`npm run translation-review status` to add a `__TODO__` note to `is.json` saying so (see
[Reviewing translations](#reviewing-translations)).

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
`node_modules/dayjs/locale/`, and `node_modules/blockly/msg/`. All three libraries must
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

## Reviewing translations

Translations that weren't written by a native speaker should be reviewed by one. Each language's
review file, `frontend/i18n/review/<code>.json`, lists the messages that have been reviewed, with a
hash of the English text and the translation at the time. A message needs review if it isn't in the
file, or if its English text or its translation has changed since it was reviewed, so messages that
are added or changed later need review without anyone having to remember to say so.

To review a language, run `npm run translation-review` with its language code. It shows the messages 
that need review one at a time, with their English text:

```bash
npm run translation-review is
```

For each message, press a key:
- **a** (accept): the translation is right. It is marked as reviewed.
- **m** (modify): edit the translation and press Enter. It is saved in `is.json` and marked as
  reviewed. Newlines in a message are shown as `\n`.
- **s** (skip): leave it for later. It still needs review.
- **q** (quit): stop. What you've done so far is already saved.

A translation has to have the same placeholders as the English text, like `{{name}}` or `%1`. One
that doesn't can't be accepted, only modified or skipped, and a modified one isn't saved until its
placeholders are right. In plural forms (keys ending in `_one`, `_other`, and so on) `{{count}}`
can be left out or added, since some languages need that.

### Reviewing in a spreadsheet

To review in a spreadsheet instead, for example when more than one person is reviewing at the same
time, export the messages that need review to a CSV file:

```bash
npm run translation-review export is
```

This writes `translation-review-is.csv` (give a file name after the language code to write it
somewhere else; a file that already exists isn't replaced). Open it in a spreadsheet program such
as Excel or Google Sheets. For each message that is right, put `x` (or `yes`, `true`, or a check
mark) in its `reviewed` column. To fix a translation, edit it in the `translation` column and mark
it reviewed too. Leave `reviewed` empty (or `no`, `false`) for messages that still need review.
Other columns, like one for notes, can be added and are ignored. Don't change the `key`, `english`,
or `exported_hash` columns.

Save it as **CSV UTF-8** (in Excel, File > Save As > CSV UTF-8; Excel's semicolon-separated CSV
works too) and import it:

```bash
npm run translation-review import is translation-review-is.csv
```

Each row marked reviewed is saved in `is.json` and marked as reviewed. The placeholders are checked
as above. If any row has a problem, nothing is saved and every problem is listed with its row
number, so it can be fixed and imported again. Problems include a translation without the right
placeholders, a `reviewed` value that isn't one of the ones above, and a message whose English text
or translation has changed since the file was exported (for example, by someone else's import).
Such a row has to be reviewed again in a new export, so that an old file can't undo a newer
translation.

The changes to `is.json` and its review file go in the same PR. Who reviewed them is in the git
history. Only a native speaker should review translations.

`npm run translation-review status` shows how many messages in each language have been reviewed.
`status` and reviewing keep each locale file's `__TODO__` note up to date: they add one saying that
some strings need review to a language that has messages that need review, and remove it from one
that doesn't. A note that is already there is left as it is until everything has been reviewed.
After adding or changing English messages, run `status` and commit the notes it adds.

## Notes

- Right-to-left languages need nothing more; they work like Hebrew does. i18next knows which
  languages are right-to-left, and the Blockly editor is recreated in that direction when the
  language changes. The rest of the app stays left-to-right.

- `scripts/blocks_to_svg` finds the new locale file by itself, so it accepts `--lang is`.
