// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview The Loops category. It is an advanced category that is only in the toolbox when
 * the user turns it on in the settings, because a loop that runs too long blocks the robot.
 * @author alan@porpoiseful.com (Alan Smith)
 */

import * as Blockly from 'blockly/core';

/** The most characters on one line of the warning, since flyout labels don't wrap. */
const WARNING_LINE_LENGTH = 40;

/** The gap, in pixels, between the lines of the warning. */
const WARNING_LINE_GAP = 4;

/**
 * The right-to-left mark. Blockly doesn't make the direction of a flyout label's text right to
 * left, so in a right-to-left workspace each line starts with this. Otherwise characters at the
 * start of a line that have no direction of their own (such as the warning sign) go on the left.
 */
const RLM = '\u200F';

/**
 * Returns the warning that is shown at the top of the category, as one label for each line,
 * with small gaps between them.
 */
function getWarningContents(isRtl: boolean): object[] {
  const contents: object[] = [];
  wrapText('\u26A0\uFE0F ' + Blockly.Msg['MRC_LOOPS_WARNING'], WARNING_LINE_LENGTH).forEach(
      (line, i) => {
        if (i > 0) {
          contents.push({kind: 'sep', gap: WARNING_LINE_GAP});
        }
        contents.push({kind: 'label', text: isRtl ? RLM + line : line});
      });
  return contents;
}

/**
 * Splits text into lines of at most maxLength characters, between words where it can. Words
 * longer than a line (or text in a language that doesn't put spaces between words) are split.
 */
function wrapText(text: string, maxLength: number): string[] {
  const lines: string[] = [];
  let line = '';
  const words: string[] = [];
  for (const word of text.split(/\s+/).filter(w => w)) {
    const chars = Array.from(word);
    for (let i = 0; i < chars.length; i += maxLength) {
      words.push(chars.slice(i, i + maxLength).join(''));
    }
  }
  for (const word of words) {
    if (line && line.length + 1 + word.length > maxLength) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) {
    lines.push(line);
  }
  return lines;
}

/** Returns the Loops category. isRtl is whether the workspace is right to left. */
export const getCategory = (isRtl: boolean) => ({
    kind: 'category',
    name: Blockly.Msg['MRC_CATEGORY_LOOPS'],
    categorystyle: 'loop_category',
    contents: [
      ...getWarningContents(isRtl),
      {
        kind: 'block',
        type: 'controls_repeat_ext',
        inputs: {
          TIMES: {
            shadow: {
              type: 'math_number',
              fields: {
                NUM: 10,
              },
            },
          },
        },
      },
      {
        kind: 'block',
        type: 'controls_whileUntil',
      },
      {
        kind: 'block',
        type: 'controls_for',
        inputs: {
          FROM: {
            shadow: {
              type: 'math_number',
              fields: {
                NUM: 1,
              },
            },
          },
          TO: {
            shadow: {
              type: 'math_number',
              fields: {
                NUM: 10,
              },
            },
          },
          BY: {
            shadow: {
              type: 'math_number',
              fields: {
                NUM: 1,
              },
            },
          },
        },
      },
      {
        kind: 'block',
        type: 'controls_flow_statements',
      },
    ],
  });