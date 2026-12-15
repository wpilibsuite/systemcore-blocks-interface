// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Block that stops a steps block and runs its "when stopped" blocks, if it is
 * running.
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as Blockly from 'blockly';

import { ExtendedPythonGenerator } from '../editor/extended_python_generator';
import { getStopStepsCode } from './mrc_steps';
import {
  STOP_STEPS_BLOCK_NAME,
  createStepsControlBlock,
  getControlledStepsBlock,
} from './utils/steps_control';

export const BLOCK_NAME = STOP_STEPS_BLOCK_NAME;

export const setup = function () {
  Blockly.Blocks[BLOCK_NAME] = createStepsControlBlock(
      () => Blockly.Msg.STOP_STEPS, () => Blockly.Msg.STOP_STEPS_TOOLTIP);
};

export const pythonFromBlock = function (
  block: Blockly.Block,
  generator: ExtendedPythonGenerator,
) {
  const stepsBlock = getControlledStepsBlock(block);
  if (!stepsBlock) {
    return '';
  }
  let code = getStopStepsCode(stepsBlock, generator);
  if (block.getRootBlock() === stepsBlock) {
    // This block is in the steps block that it stops, so return now, like a jump does, rather
    // than finishing the step and possibly going on to the next one.
    code += 'return\n';
  }
  return code;
};
