// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author alan@porpoiseful.com (Alan Smith)
 */

import { describe, expect, test } from 'vitest';
import { findStepsNeverStartedInBlocksJson } from '../frontend/blocks/utils/steps_never_started';

const DISABLED = { disabledReasons: ['MANUALLY_DISABLED'] };

function stepsBlock(name: string | null, extra: any = {}): any {
  const blockJson: any = { type: 'mrc_steps', extraState: { stepNames: ['1'] }, ...extra };
  if (name !== null) {
    blockJson.fields = { NAME: name };
  }
  return blockJson;
}

function startBlock(stepsName: string, extra: any = {}): any {
  return { type: 'mrc_start_steps', fields: { STEPS_NAME: stepsName }, ...extra };
}

/** A method definition block with the given blocks in it. */
function methodBlock(stack: any, extra: any = {}): any {
  return {
    type: 'mrc_class_method_def', fields: { NAME: 'start' },
    inputs: { STACK: { block: stack } }, ...extra,
  };
}

function printBlock(extra: any = {}): any {
  return { type: 'text_print', ...extra };
}

function makeBlocks(...topLevelBlocks: any[]): any {
  return { blocks: { languageVersion: 0, blocks: topLevelBlocks } };
}

describe('findStepsNeverStartedInBlocksJson', () => {
  test('finds steps blocks that no start block refers to', () => {
    expect(findStepsNeverStartedInBlocksJson(makeBlocks(
        stepsBlock('auto'),
        stepsBlock('arm'),
        methodBlock(startBlock('auto')),
    ))).toEqual(['arm']);
  });

  test('a start block counts even after other blocks, but not one that is not attached', () => {
    expect(findStepsNeverStartedInBlocksJson(makeBlocks(
        stepsBlock('auto'),
        stepsBlock('arm'),
        methodBlock(printBlock({ next: { block: startBlock('auto') } })),
        startBlock('arm'),
    ))).toEqual(['arm']);
  });

  test('a disabled start block, or one inside a disabled block, does not count', () => {
    expect(findStepsNeverStartedInBlocksJson(makeBlocks(
        stepsBlock('auto'),
        stepsBlock('arm'),
        methodBlock(startBlock('auto', DISABLED)),
        methodBlock(startBlock('arm'), DISABLED),
    ))).toEqual(['auto', 'arm']);
  });

  test('a start block after a disabled block counts', () => {
    expect(findStepsNeverStartedInBlocksJson(makeBlocks(
        stepsBlock('auto'),
        methodBlock(printBlock({ ...DISABLED, next: { block: startBlock('auto') } })),
    ))).toEqual([]);
  });

  test('disabled steps blocks are left out', () => {
    expect(findStepsNeverStartedInBlocksJson(makeBlocks(
        stepsBlock('auto', DISABLED),
    ))).toEqual([]);
  });

  test('steps blocks saved before they had names are named steps', () => {
    expect(findStepsNeverStartedInBlocksJson(makeBlocks(stepsBlock(null)))).toEqual(['steps']);
    expect(findStepsNeverStartedInBlocksJson(makeBlocks(
        stepsBlock(null),
        methodBlock(startBlock('steps')),
    ))).toEqual([]);
  });
});
