// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Block that starts a steps block, if it isn't already running.
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as Blockly from 'blockly';

import { ExtendedPythonGenerator } from '../editor/extended_python_generator';
import * as storageModule from '../storage/module';
import { INPUT_STACK, getOrAddOverrideBlock } from './mrc_class_method_def';
import { BLOCK_NAME as MRC_STEPS, StepsBlock, getStartStepsCode } from './mrc_steps';
import {
  CLASS_NAME_MECHANISM,
  CLASS_NAME_OPMODE,
  OPMODE_START_METHOD_NAME,
  ROBOT_OPMODE_START_METHOD,
  START_METHOD_NAME,
  getInstanceMethod,
} from './utils/python';
import { FunctionData } from './utils/python_json_types';
import {
  FIELD_STEPS_NAME,
  START_STEPS_BLOCK_NAME,
  createStepsControlBlock,
  getControlledStepsBlock,
} from './utils/steps_control';
import { getModuleTypeForWorkspace } from './utils/workspaces';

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

/** Returns the method that runs when an opmode starts, for the given module type. */
function getStartMethod(moduleType: storageModule.ModuleType): FunctionData | null {
  switch (moduleType) {
    case storageModule.ModuleType.ROBOT:
      return ROBOT_OPMODE_START_METHOD;
    case storageModule.ModuleType.MECHANISM:
      return getInstanceMethod(CLASS_NAME_MECHANISM, OPMODE_START_METHOD_NAME);
    case storageModule.ModuleType.OPMODE:
      return getInstanceMethod(CLASS_NAME_OPMODE, START_METHOD_NAME);
  }
  return null;
}

/**
 * Upgrades the given workspace to 0.12.0. Steps blocks used to start automatically; now they
 * start only when a start steps block starts them. A start steps block is added at the top of the
 * method that runs when an opmode starts for each enabled steps block, so they still start at the
 * start of each opmode. The method is added if it isn't in the workspace.
 * This function should only be called when upgrading old projects.
 */
export function upgradeTo_0_12_0(workspace: Blockly.Workspace): void {
  const stepsBlocks = (workspace.getBlocksByType(MRC_STEPS, true) as StepsBlock[])
      .filter(stepsBlock => stepsBlock.isEnabled());
  if (stepsBlocks.length === 0) {
    return;
  }
  const startMethod = getStartMethod(getModuleTypeForWorkspace(workspace));
  if (!startMethod) {
    throw new Error('Could not find the start method for the steps blocks.');
  }
  const stackConnection =
      getOrAddOverrideBlock(workspace, startMethod).getInput(INPUT_STACK)?.connection;
  if (!stackConnection) {
    throw new Error(`The ${startMethod.functionName} method has no statement input.`);
  }
  // Add them in reverse, since each one goes at the top, so they are in the steps blocks' order.
  stepsBlocks.reverse().forEach(stepsBlock => {
    const startStepsBlock = workspace.newBlock(BLOCK_NAME);
    startStepsBlock.setFieldValue(stepsBlock.mrcGetName(), FIELD_STEPS_NAME);
    // Connecting to the top of the method moves the blocks that were there below this one.
    stackConnection.connect(startStepsBlock.previousConnection!);
  });
}
