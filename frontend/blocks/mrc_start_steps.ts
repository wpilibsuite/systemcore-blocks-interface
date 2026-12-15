// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Block that starts a steps block, if it isn't already running.
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as Blockly from 'blockly';

import { ExtendedPythonGenerator } from '../editor/extended_python_generator';
import { getStartStepsCode } from './mrc_steps';
import {
  START_STEPS_BLOCK_NAME,
  createStepsControlBlock,
  getControlledStepsBlock,
} from './utils/steps_control';

export const BLOCK_NAME = START_STEPS_BLOCK_NAME;

export const setup = function () {
  Blockly.Blocks[BLOCK_NAME] = createStepsControlBlock(
      () => Blockly.Msg.START_STEPS, () => Blockly.Msg.START_STEPS_TOOLTIP);
};

export const pythonFromBlock = function (
  block: Blockly.Block,
  generator: ExtendedPythonGenerator,
) {
  const stepsBlock = getControlledStepsBlock(block);
  return stepsBlock ? getStartStepsCode(stepsBlock, generator) : '';
};
