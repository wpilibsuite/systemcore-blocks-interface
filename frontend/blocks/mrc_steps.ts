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
import { CustomDropdownWithoutValidation } from '../fields/FieldDropdown';
import { NONCOPYABLE_BLOCK } from './noncopyable_block';
import { renameSteps as updateJumpToStepBlocks, BLOCK_NAME as MRC_JUMP_TO_STEP } from './mrc_jump_to_step';
import * as stepContainer from './mrc_step_container'
import { findConnectedBlocksOfType } from './utils/find_connected_blocks';
import { createBooleanShadowValue } from './utils/value';
import { scrollToBlock } from './utils/scroll_to_block';
import { createAlreadyOnWorkspaceButton } from './mrc_class_method_def';
import * as toolboxItems from '../toolbox/items';

export const BLOCK_NAME = 'mrc_steps';

export const STEPS_METHOD_NAME = '_steps';

const BUTTON_CALLBACK_KEY = 'STEPS_ALREADY_ON_WORKSPACE';

/**
 * The attribute that records whether the steps have been initialized. Robots and mechanisms
 * are not recreated for each opmode, so their opmode_start sets it to False to restart the steps.
 */
export const STEPS_INITIALIZED_ATTRIBUTE = '_initialized_steps';

const INPUT_CONDITION_PREFIX = 'CONDITION_';
const INPUT_STATEMENT_PREFIX = 'STATEMENT_';
const INPUT_JUMP_PREFIX = 'JUMP_';
const FIELD_JUMP_TARGET_PREFIX = 'JUMP_TARGET_';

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
    this.appendDummyInput()
      .appendField(Blockly.Msg.STEPS);
    this.setInputsInline(false);
    this.setStyle(MRC_STYLE_STEPS);
    if (this.rendered) {
      this.setMutator(stepContainer.getMutatorIcon(this as unknown as Blockly.BlockSvg));
    }
  },
  ...NONCOPYABLE_BLOCK,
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
      const jumpTarget = this.mrcJumpTargets[i];
      if (jumpTarget !== null && jumpTarget !== undefined) {
        // Keep the step item's jump target dropdown in step with this block, where the step names
        // may have been renamed or the jump target chosen.
        stepItemBlock.setJumpTarget(jumpTarget);
      }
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
      updateJumpToStepBlocks(this.workspace, mapOldStepNameToNewStepName);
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
  mrcUpdateJumpTarget: function (this: StepsBlock, step: number, newValue: string): string {
    this.mrcJumpTargets[step] = newValue;
    this.mrcCheckJumpTargets();
    return newValue;
  },
  getJumpTargetOptions: function (this: StepsBlock, step: number): [string, string][] {
    const stepNames = [...this.mrcStepNames];
    const currentValue = this.mrcJumpTargets[step];
    // Always include the current value so the dropdown can show it.
    if (currentValue && !stepNames.includes(currentValue)) {
      stepNames.unshift(currentValue);
    }
    return stepNames.map(name => [name, name]);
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
      updateJumpToStepBlocks(this.workspace, mapOldStepNameToNewStepName);
      // Update this block's jumps that go to the old name.
      this.mrcJumpTargets.forEach((jumpTarget, i) => {
        if (jumpTarget === oldName) {
          this.setFieldValue(currentName, FIELD_JUMP_TARGET_PREFIX + i);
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
      this.removeInput(INPUT_JUMP_PREFIX + i, true);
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
      const jumpTarget = this.mrcJumpTargets[i];
      if (jumpTarget !== null && jumpTarget !== undefined) {
        // The jump goes on a second line of the step's header, before its statements.
        const dropdown: Blockly.Field = new CustomDropdownWithoutValidation(
            () => this.getJumpTargetOptions(i));
        dropdown.setValue(jumpTarget);
        // The jump targets are saved in the extra state.
        dropdown.SERIALIZABLE = false;
        dropdown.setValidator(this.mrcUpdateJumpTarget.bind(this, i));
        this.appendDummyInput(INPUT_JUMP_PREFIX + i)
          .appendField(Blockly.Msg.THEN_JUMP_TO)
          .appendField(dropdown, FIELD_JUMP_TARGET_PREFIX + i);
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

export const pythonFromBlock = function (
  block: StepsBlock,
  generator: ExtendedPythonGenerator,
) {
  let code = 'def ' + STEPS_METHOD_NAME + '(self):\n';
  code += generator.INDENT + 'if not getattr(self, \'' + STEPS_INITIALIZED_ATTRIBUTE + '\', False):\n';
  code += generator.INDENT.repeat(2) + 'self._current_step = \'' + block.mrcStepNames[0] + '\'\n';
  code += generator.INDENT.repeat(2) + 'self.' + STEPS_INITIALIZED_ATTRIBUTE + ' = True\n\n';
  code += generator.INDENT + 'if self._current_step == None:\n';
  code += generator.INDENT.repeat(2) + 'return\n';


  code += generator.INDENT + 'match self._current_step:\n';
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
      code += generator.INDENT.repeat(4) + 'self._current_step = \'' + jumpTarget + '\'\n';
    } else if (index === block.mrcStepNames.length - 1) {
      code += generator.INDENT.repeat(4) + 'self._current_step = None\n';
    } else {
      code += generator.INDENT.repeat(4) + 'self._current_step = \'' + block.mrcStepNames[index + 1] + '\'\n';
    }
  });

  generator.addClassMethodDefinition(STEPS_METHOD_NAME, code);

  return ''
}

/**
 * Returns the block for defining steps, or, if a steps block is already in the workspace, a
 * button that scrolls the workspace to it.
 */
export function getStepsBlockOrButton(workspace: Blockly.WorkspaceSvg): toolboxItems.ContentsType {
  if (isStepsInWorkspace(workspace)) {
    return createAlreadyOnWorkspaceButton(workspace, Blockly.Msg.STEPS, BUTTON_CALLBACK_KEY);
  }
  return createStepsBlock();
}

export function registerToolboxButton(workspace: Blockly.WorkspaceSvg) {
  workspace.registerButtonCallback(BUTTON_CALLBACK_KEY, function (button) {
    const targetWorkspace = button.getTargetWorkspace();
    const block = targetWorkspace.getBlocksByType(BLOCK_NAME)[0];
    if (block) {
      scrollToBlock(targetWorkspace, block);
    }
  });
}

function createStepsBlock(): toolboxItems.Block {
  const extraState: StepsExtraState = {
    stepNames: ['0'],
  };
  const fields: {[key: string]: any} = {};
  const inputs: {[key: string]: any} = {};
  inputs[INPUT_CONDITION_PREFIX + 0] = createBooleanShadowValue(true);
  return new toolboxItems.Block(BLOCK_NAME, extraState, fields, inputs);
}
