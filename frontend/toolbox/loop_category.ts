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
 * Returns the warning that is shown at the top of the category, as one label for each line,
 * with small gaps between them.
 */
function getWarningContents(): object[] {
  const contents: object[] = [];
  wrapText('\u26A0\uFE0F ' + Blockly.Msg['MRC_LOOPS_WARNING'], WARNING_LINE_LENGTH).forEach(
      (line, i) => {
        if (i > 0) {
          contents.push({kind: 'sep', gap: WARNING_LINE_GAP});
        }
        contents.push({kind: 'label', text: line});
      });
  return contents;
}

/** Splits text into lines of at most maxLength characters, between words where it can. */
function wrapText(text: string, maxLength: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(w => w)) {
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

export const getCategory = () => ({
    kind: 'category',
    name: Blockly.Msg['MRC_CATEGORY_LOOPS'],
    categorystyle: 'loop_category',
    contents: [
      ...getWarningContents(),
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