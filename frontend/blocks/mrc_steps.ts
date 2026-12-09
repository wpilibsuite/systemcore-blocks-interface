// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Block for defining steps.
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as Blockly from 'blockly';
import { Order } from 'blockly/python';

import { MRC_STYLE_STEPS } from '../themes/styles';
import { ExtendedPythonGenerator } from '../editor/extended_python_generator';
import { createStepFieldFlydown } from '../fields/field_flydown';
import { NONCOPYABLE_BLOCK } from './noncopyable_block';
import { renameSteps as updateJumpToStepBlocks, BLOCK_NAME as MRC_JUMP_TO_STEP } from './mrc_jump_to_step';
import * as stepContainer from './mrc_step_container'
import { findConnectedBlocksOfType } from './utils/find_connected_blocks';
import { createBooleanShadowValue } from './utils/value';
import { makeLegalName } from './utils/validator';
import * as toolboxItems from '../toolbox/items';

export const BLOCK_NAME = 'mrc_steps';

const FIELD_NAME = 'NAME';

/** The name of a new steps block, and of steps blocks saved before they had names. */
const DEFAULT_STEPS_NAME = 'steps';

/**
 * The attribute holding a dict of the current step of each steps block, keyed by its name. A
 * steps block that isn't in the dict starts at its first step, and one whose current step is None
 * has finished. Robots and mechanisms are not recreated for each opmode, so their opmode_start
 * sets it to an empty dict to restart all of their steps.
 */
export const CURRENT_STEP_ATTRIBUTE = '_current_step';

const INPUT_CONDITION_PREFIX = 'CONDITION_';
const INPUT_STATEMENT_PREFIX = 'STATEMENT_';
const INPUT_THEN_PREFIX = 'THEN_';
const FIELD_THEN_PREFIX = 'THEN_';

const WARNING_ID_JUMP_TARGET = 'jump target';

/** Extra state for serialising mrc_steps blocks. */
type StepsExtraState = {
  /**
   * The step names.
   */
  stepNames: string[],
  /**
   * For each step, the name of the step it jumps to when it is done, or null if it goes on to the
   * next step. Omitted if no step jumps.
   */
  jumpTargets?: (string | null)[],
};

export type StepsBlock = Blockly.Block & StepsMixin;
interface StepsMixin extends StepsMixinType {
  mrcStepNames: string[];
  mrcJumpTargets: (string | null)[];
}
type StepsMixinType = typeof STEPS;

const STEPS = {
  /**
   * Block initialization.
   */
  init: function (this: StepsBlock): void {
    this.mrcStepNames = [];
    this.mrcJumpTargets = [];
    const nameField = new Blockly.FieldTextInput(DEFAULT_STEPS_NAME);
    nameField.setValidator(this.mrcMakeNameLegal.bind(this));
    this.appendDummyInput()
      .appendField(Blockly.Msg.STEPS)
      .appendField(nameField, FIELD_NAME);
    this.setInputsInline(false);
    this.setStyle(MRC_STYLE_STEPS);
    if (this.rendered) {
      this.setMutator(stepContainer.getMutatorIcon(this as unknown as Blockly.BlockSvg));
    }
  },
  ...NONCOPYABLE_BLOCK,
  /**
   * Returns a name, based on newName, that is a valid python identifier and is not the name of
   * another steps block in this workspace. The name is used in the generated python code.
   */
  mrcMakeNameLegal: function (this: StepsBlock, newName: string): string {
    const otherNames = this.workspace.getBlocksByType(BLOCK_NAME, false)
        .filter(block => block !== this)
        .map(block => block.getFieldValue(FIELD_NAME));
    return makeLegalName(newName, otherNames, true);
  },
  mrcGetName: function (this: StepsBlock): string {
    return this.getFieldValue(FIELD_NAME);
  },
  /**
   * mrcGetReasonCannotMoveToOtherModule is called when this block is dragged onto another tab.
   */
  mrcGetReasonCannotMoveToOtherModule: function (this: StepsBlock): string {
    return Blockly.Msg.CANNOT_MOVE_STEPS_TO_OTHER_TAB;
  },
  saveExtraState: function (this: StepsBlock): StepsExtraState {
    const extraState: StepsExtraState = {
      stepNames: [...this.mrcStepNames],
    };
    if (this.mrcJumpTargets.some(jumpTarget => jumpTarget !== null)) {
      extraState.jumpTargets = [...this.mrcJumpTargets];
    }
    return extraState;
  },
  loadExtraState: function (this: StepsBlock, state: StepsExtraState): void {
    this.mrcStepNames = [...state.stepNames];
    this.mrcJumpTargets = this.mrcStepNames.map((_name, i) => state.jumpTargets?.[i] ?? null);
    this.updateShape_();
    this.mrcCheckJumpTargets();
  },
  /**
   * Populate the mutator's dialog with this block's components.
   */
  decompose: function (this: StepsBlock, workspace: Blockly.Workspace): stepContainer.StepContainerBlock {
    return stepContainer.createMutatorBlocks(workspace, this.mrcStepNames, this.mrcJumpTargets);
  },
  /**
   * Store condition and statement connections on the StepItemBlocks
   */
  saveConnections: function (this: StepsBlock, containerBlock: stepContainer.StepContainerBlock) {
    const stepItemBlocks: stepContainer.StepItemBlock[] = containerBlock.getStepItemBlocks();
    for (let i = 0; i < stepItemBlocks.length; i++) {
      const stepItemBlock = stepItemBlocks[i];
      const conditionInput = this.getInput(INPUT_CONDITION_PREFIX + i);
      stepItemBlock.conditionShadowState = 
          conditionInput && conditionInput.connection!.getShadowState(true);
      stepItemBlock.conditionTargetConnection =
          conditionInput && conditionInput.connection!.targetConnection;
      const statementInput = this.getInput(INPUT_STATEMENT_PREFIX + i);
      stepItemBlock.statementTargetConnection =
          statementInput && statementInput.connection!.targetConnection;
      // Keep the step item's THEN dropdown in step with this block, where the step names may
      // have been renamed or the THEN dropdown changed.
      stepItemBlock.setJumpTarget(this.mrcJumpTargets[i] ?? null);
    }
  },
  /**
   * Reconfigure this block based on the mutator dialog's components.
   */
  compose: function (this: StepsBlock, containerBlock: stepContainer.StepContainerBlock) {
    const mapOldStepNameToNewStepName: {[newStepName: string]: string} = {};
    const conditionShadowStates: Array<any> = [];
    const conditionTargetConnections: Array<Blockly.Connection | null> = [];
    const statementTargetConnections: Array<Blockly.Connection | null> = [];
    // Jump targets use the step names from before the mutator changed; they are renamed below.
    const oldJumpTargets: (string | null)[] = [];

    const stepItemBlocks: stepContainer.StepItemBlock[] = containerBlock.getStepItemBlocks();

    // Iterate through the step item blocks to:
    // - Update this.mrcStepNames
    // - Keep track of steps that were renamed
    // - Collect the condition and statement connections that were saved on the StepItemBlocks.
    // - Collect the jump targets chosen on the StepItemBlocks.
    this.mrcStepNames = [];
    stepItemBlocks.forEach((stepItemBlock) => {
      const oldStepName = stepItemBlock.getOriginalName();
      const newStepName = stepItemBlock.getName();
      stepItemBlock.setOriginalName(newStepName);
      this.mrcStepNames.push(newStepName);
      if (oldStepName !== newStepName) {
        mapOldStepNameToNewStepName[oldStepName] = newStepName;
      }
      conditionShadowStates.push(stepItemBlock.conditionShadowState);
      conditionTargetConnections.push(stepItemBlock.conditionTargetConnection as Blockly.Connection | null);
      statementTargetConnections.push(stepItemBlock.statementTargetConnection as Blockly.Connection | null);
      oldJumpTargets.push(stepItemBlock.getJumpTarget());
    });

    this.mrcJumpTargets = oldJumpTargets.map(
        jumpTarget => (jumpTarget !== null && jumpTarget in mapOldStepNameToNewStepName)
            ? mapOldStepNameToNewStepName[jumpTarget]
            : jumpTarget);

    this.updateShape_();

    // Reconnect blocks.
    for (let i = 0; i < this.mrcStepNames.length; i++) {
      // Reconnect the condition.
      conditionTargetConnections[i]?.reconnect(this, INPUT_CONDITION_PREFIX + i);
      // Add the boolean shadow block to the condition input. This must be done after the condition
      // has been reconnected. If it is done before the condition is reconnected, the shadow will
      // become disconnected.
      const conditionShadowState = conditionShadowStates[i] || createBooleanShadowValue(true).shadow;
      const conditionInput = this.getInput(INPUT_CONDITION_PREFIX + i);
      conditionInput?.connection?.setShadowState(conditionShadowState as any);
      // Reconnect the statement.
      statementTargetConnections[i]?.reconnect(this, INPUT_STATEMENT_PREFIX + i);
    }

    if (Object.keys(mapOldStepNameToNewStepName).length) {
      // Update jump blocks for any renamed steps.
      updateJumpToStepBlocks(this, mapOldStepNameToNewStepName);
    }
    
    // Update all mrc_jump_to_step blocks to recheck validity
    this.mrcCheckJumpBlocks();
    this.mrcCheckJumpTargets();
  },
  /**
   * Adds a warning to this block if any of its jumps goes to a step that doesn't exist, or
   * removes the warning if they are all good.
   */
  mrcCheckJumpTargets: function(this: StepsBlock): void {
    const missingStepName = this.mrcJumpTargets.find(
        (jumpTarget): jumpTarget is string =>
            jumpTarget !== null && !this.mrcStepNames.includes(jumpTarget));
    if (missingStepName === undefined) {
      this.setWarningText(null, WARNING_ID_JUMP_TARGET);
    } else {
      this.setWarningText(
          Blockly.Msg.STEP_DOES_NOT_EXIST_IN_STEPS.replace('%1', missingStepName),
          WARNING_ID_JUMP_TARGET);
    }
  },
  mrcUpdateThen: function (this: StepsBlock, step: number, newValue: string): string {
    this.mrcJumpTargets[step] = stepContainer.jumpTargetFromThenValue(newValue);
    this.mrcCheckJumpTargets();
    return newValue;
  },
  /**
   * Checks all mrc_jump_to_step blocks within this steps block to revalidate
   * that their step names are still valid.
   */
  mrcCheckJumpBlocks: function(this: StepsBlock): void {
    // Check each statement input for jump blocks
    for (let i = 0; i < this.mrcStepNames.length; i++) {
      const statementInput = this.getInput(INPUT_STATEMENT_PREFIX + i);
      const nextBlock = statementInput?.connection?.targetBlock();
      if (nextBlock) {
        const jumpBlocks = findConnectedBlocksOfType(nextBlock, MRC_JUMP_TO_STEP);
        jumpBlocks.forEach((block) => {
          if ('mrcCheckStep' in block && typeof block.mrcCheckStep === 'function') {
            block.mrcCheckStep();
          }
        });
      }
    }
  },
  /**
   * mrcOnMutatorOpen is called when the mutator on an StepsBlock is opened.
   */
  mrcOnMutatorOpen: function (this: StepsBlock): void {
    if (this.rendered) {
      stepContainer.onMutatorOpen(this as unknown as Blockly.BlockSvg);
    }
  },
  mrcUpdateStepName: function (this: StepsBlock, step: number, newName: string): string {
    const oldName = this.mrcStepNames[step];
    const otherNames = this.mrcStepNames.filter((_name, index) => index !== step);
    let currentName = newName;

    // Make name unique if it conflicts
    while (otherNames.includes(currentName)) {
      // Check if currentName ends with a number
      const match = currentName.match(/^(.*?)(\d+)$/);
      if (match) {
        // If it ends with a number, increment it
        const baseName = match[1];
        const number = parseInt(match[2], 10);
        currentName = baseName + (number + 1);
      } else {
        // If it doesn't end with a number, append 2
        currentName = currentName + '2';
      }
    }
    this.mrcStepNames[step] = currentName;

    if (oldName !== currentName) {
      // Update all mrc_jump_to_step blocks that reference the old name
      const mapOldStepNameToNewStepName: {[newStepName: string]: string} = {};
      mapOldStepNameToNewStepName[oldName] = currentName;
      updateJumpToStepBlocks(this, mapOldStepNameToNewStepName);
      // Update this block's jumps that go to the old name.
      this.mrcJumpTargets.forEach((jumpTarget, i) => {
        if (jumpTarget === oldName) {
          this.setFieldValue(
              stepContainer.thenValueFromJumpTarget(currentName), FIELD_THEN_PREFIX + i);
        }
      });
    }

    return currentName;
  },
  updateShape_: function (this: StepsBlock): void {
    // Remove all inputs.
    for (let i = 0; this.getInput(INPUT_CONDITION_PREFIX + i); i++) {
      this.removeInput(INPUT_CONDITION_PREFIX + i);
      this.removeInput(INPUT_STATEMENT_PREFIX + i);
      this.removeInput(INPUT_THEN_PREFIX + i, true);
    }
    // Add inputs for each step.
    for (let i = 0; i < this.mrcStepNames.length; i++) {
      const stepName = this.mrcStepNames[i];
      const fieldFlydown = createStepFieldFlydown(stepName, true);
      fieldFlydown.setValidator(this.mrcUpdateStepName.bind(this, i));
      this.appendValueInput(INPUT_CONDITION_PREFIX + i)
        .appendField(fieldFlydown)
        .setCheck('Boolean')
        .appendField(Blockly.Msg.REPEAT_UNTIL);
      const jumpTarget = this.mrcJumpTargets[i] ?? null;
      if (jumpTarget !== null) {
        // A step that jumps shows where it jumps to on a second line of its header, before its
        // statements. A step that goes on to the next step doesn't have this line; it is changed
        // to jump (and back) in the mutator, so next isn't an option here.
        const thenDropdown = stepContainer.createThenDropdown(
            () => this.mrcStepNames, jumpTarget, false);
        // The jump targets are saved in the extra state, so that they are part of the mutation
        // when the mutator changes them. Blockly saves this field too, since it is editable; when
        // it is loaded (after the extra state), its validator sets the same jump target again.
        thenDropdown.setValidator(this.mrcUpdateThen.bind(this, i));
        this.appendDummyInput(INPUT_THEN_PREFIX + i)
          .appendField(Blockly.Msg.THEN)
          .appendField(thenDropdown, FIELD_THEN_PREFIX + i);
      }
      this.appendStatementInput(INPUT_STATEMENT_PREFIX + i);
    }
  },
  mrcGetStepNames: function (this: StepsBlock): string[] {
    return this.mrcStepNames;
  }
};

export const setup = function () {
  Blockly.Blocks[BLOCK_NAME] = STEPS;
};

export function isStepsInWorkspace(workspace: Blockly.Workspace): boolean {
  const blocks = workspace.getBlocksByType(BLOCK_NAME);
  return blocks.length > 0;
};

/** Returns the name of the method that runs the given steps block. */
function getStepsMethodName(block: StepsBlock): string {
  return '_steps_' + block.mrcGetName();
}

/** Returns the python expression for the given steps block's current step. */
export function getCurrentStepCode(block: StepsBlock): string {
  return `self.${CURRENT_STEP_ATTRIBUTE}['${block.mrcGetName()}']`;
}


export const pythonFromBlock = function (
  block: StepsBlock,
  generator: ExtendedPythonGenerator,
) {
  const methodName = getStepsMethodName(block);
  const currentStep = getCurrentStepCode(block);

  let code = 'def ' + methodName + '(self):\n';
  // Create the dict the first time any steps method is called. It isn't created in __init__,
  // since the user may have defined __init__.
  code += generator.INDENT + `if not hasattr(self, '${CURRENT_STEP_ATTRIBUTE}'):\n`;
  code += generator.INDENT.repeat(2) + `self.${CURRENT_STEP_ATTRIBUTE} = {}\n`;
  // Start at the first step if this steps block hasn't started yet.
  code += generator.INDENT + `if '${block.mrcGetName()}' not in self.${CURRENT_STEP_ATTRIBUTE}:\n`;
  code += generator.INDENT.repeat(2) + currentStep + ' = \'' + block.mrcStepNames[0] + '\'\n\n';
  code += generator.INDENT + 'if ' + currentStep + ' == None:\n';
  code += generator.INDENT.repeat(2) + 'return\n';


  code += generator.INDENT + 'match ' + currentStep + ':\n';
  block.mrcStepNames.forEach((stepName, index) => {
    code += generator.INDENT.repeat(2) + `case '${stepName}':\n`;
    const stepCode = generator.statementToCode(block, INPUT_STATEMENT_PREFIX + index);
    if (stepCode !== '') {
      code += generator.prefixLines(stepCode, generator.INDENT.repeat(2));
    }
    const conditionCode = generator.valueToCode(block, INPUT_CONDITION_PREFIX + index, Order.NONE) || 'False';
    code += generator.INDENT.repeat(3) + 'if ' + conditionCode + ':\n';
    const jumpTarget = block.mrcJumpTargets[index];
    if (jumpTarget !== null && jumpTarget !== undefined) {
      code += generator.INDENT.repeat(4) + currentStep + ' = \'' + jumpTarget + '\'\n';
    } else if (index === block.mrcStepNames.length - 1) {
      code += generator.INDENT.repeat(4) + currentStep + ' = None\n';
    } else {
      code += generator.INDENT.repeat(4) + currentStep + ' = \'' + block.mrcStepNames[index + 1] + '\'\n';
    }
  });

  generator.addClassMethodDefinition(methodName, code);
  generator.addStepsMethodName(methodName);

  return ''
}

/**
 * Returns a block for defining steps, with a name that isn't used by another steps block in the
 * given workspace.
 */
export function createStepsBlock(workspace: Blockly.Workspace): toolboxItems.Block {
  const extraState: StepsExtraState = {
    stepNames: ['0'],
  };
  const existingNames = workspace.getBlocksByType(BLOCK_NAME, false)
      .map(block => block.getFieldValue(FIELD_NAME));
  const fields: {[key: string]: any} = {};
  fields[FIELD_NAME] = makeLegalName(DEFAULT_STEPS_NAME, existingNames, true);
  const inputs: {[key: string]: any} = {};
  inputs[INPUT_CONDITION_PREFIX + 0] = createBooleanShadowValue(true);
  return new toolboxItems.Block(BLOCK_NAME, extraState, fields, inputs);
}
