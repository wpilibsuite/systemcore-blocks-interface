// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Mutator for steps.
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as Blockly from 'blockly';
import { MRC_STYLE_CLASS_BLOCKS } from '../themes/styles';
import { CustomDropdownWithoutValidation } from '../fields/FieldDropdown';

export const STEP_CONTAINER_BLOCK_NAME = 'mrc_step_container';
const STEP_ITEM_BLOCK_NAME = 'mrc_step_item';

export const setup = function () {
  Blockly.Blocks[STEP_CONTAINER_BLOCK_NAME] = STEP_CONTAINER;
  Blockly.Blocks[STEP_ITEM_BLOCK_NAME] = STEP_ITEM;
};

// The step container block.

const INPUT_STACK = 'STACK';

export type StepContainerBlock = StepContainerMixin & Blockly.BlockSvg;
interface StepContainerMixin extends StepContainerMixinType { }
type StepContainerMixinType = typeof STEP_CONTAINER;

const STEP_CONTAINER = {
  init: function (this: StepContainerBlock) {
    this.appendDummyInput().appendField(Blockly.Msg.STEPS);
    this.appendStatementInput(INPUT_STACK);
    this.setStyle(MRC_STYLE_CLASS_BLOCKS);
    this.contextMenu = false;
  },
  getStepItemBlocks: function (this: StepContainerBlock): StepItemBlock[] {
    const stepItemBlocks: StepItemBlock[] = [];
    let block = this.getInputTargetBlock(INPUT_STACK);
    while (block && !block.isInsertionMarker()) {
      if (block.type !== STEP_ITEM_BLOCK_NAME) {
        throw new Error('getStepItemBlocks: unexpected block type ' + block.type);
      }
      stepItemBlocks.push(block as StepItemBlock);
      block = block.nextConnection && block.nextConnection.targetBlock();
    }
    return stepItemBlocks;
  },
};

// The step item block. Its dropdown chooses whether the step goes on to the next step when it is
// done or jumps to another step. Changing the dropdown keeps the same block, so the step's
// condition and statements stay with it.

const FIELD_NAME = 'NAME';
const FIELD_THEN = 'THEN';

/** The value of the THEN dropdown for going on to the next step. */
const THEN_NEXT = 'NEXT';
/** The prefix of the values of the THEN dropdown for jumping to a step, followed by its name. */
const THEN_JUMP_PREFIX = 'JUMP:';

/**
 * The THEN dropdown, used both here and in the steps block. It shows its value even if it isn't
 * one of the options, such as a jump to a step that has been removed.
 */
class FieldThenDropdown extends CustomDropdownWithoutValidation {
  override getText_(): string {
    return getThenText(this.getValue() ?? THEN_NEXT);
  }
}

function getThenText(value: string): string {
  const jumpTarget = jumpTargetFromThenValue(value);
  if (jumpTarget !== null) {
    return Blockly.Msg.JUMP_TO + ' ' + jumpTarget;
  }
  return Blockly.Msg.NEXT;
}

/**
 * Returns the name of the step that the given THEN dropdown value jumps to, or null if it goes on
 * to the next step.
 */
export function jumpTargetFromThenValue(value: string): string | null {
  return value.startsWith(THEN_JUMP_PREFIX) ? value.substring(THEN_JUMP_PREFIX.length) : null;
}

/**
 * Returns the THEN dropdown value for jumping to the given step, or for going on to the next step
 * if jumpTarget is null.
 */
export function thenValueFromJumpTarget(jumpTarget: string | null): string {
  return jumpTarget === null ? THEN_NEXT : THEN_JUMP_PREFIX + jumpTarget;
}

/**
 * Creates a THEN dropdown, whose options are a jump to each step and, if includeNext is true,
 * next.
 *
 * @param getStepNames Returns the names of the steps, when the dropdown is opened.
 * @param jumpTarget The name of the step to jump to, or null to go on to the next step.
 * @param includeNext Whether next is one of the options.
 */
export function createThenDropdown(
    getStepNames: () => string[], jumpTarget: string | null, includeNext: boolean): Blockly.Field {
  // The FieldDropdown constructor calls the menu generator, so the generator uses this (the field)
  // rather than referring to the field variable, which isn't initialized yet.
  const field: Blockly.Field = new FieldThenDropdown(function (this: Blockly.FieldDropdown) {
    const stepNames = [...getStepNames()];
    // Always include the current jump target so the dropdown can show it.
    const currentJumpTarget = jumpTargetFromThenValue(this.getValue() ?? THEN_NEXT);
    if (currentJumpTarget !== null && !stepNames.includes(currentJumpTarget)) {
      stepNames.unshift(currentJumpTarget);
    }
    const values = stepNames.map(name => THEN_JUMP_PREFIX + name);
    if (includeNext) {
      values.unshift(THEN_NEXT);
    }
    return values.map(value => [getThenText(value), value]);
  });
  field.setValue(thenValueFromJumpTarget(jumpTarget));
  return field;
}

export type StepItemBlock = StepItemMixin & Blockly.BlockSvg;
interface StepItemMixin extends StepItemMixinType {
  originalName: string,
  conditionShadowState?: any;
  conditionTargetConnection?: Blockly.Connection | null;
  statementTargetConnection?: Blockly.Connection | null;
}

type StepItemMixinType = typeof STEP_ITEM;

const STEP_ITEM = {
  init: function (this: StepItemBlock) {
    const thenDropdown = createThenDropdown(() => this.getMutatorStepNames(), null, true);
    this.appendDummyInput()
      .appendField(new Blockly.FieldTextInput(''), FIELD_NAME)
      .appendField(Blockly.Msg.THEN)
      .appendField(thenDropdown, FIELD_THEN);
    this.setPreviousStatement(true);
    this.setNextStatement(true);
    this.setStyle(MRC_STYLE_CLASS_BLOCKS);
    this.originalName = '';
    this.contextMenu = false;
  },
  makeNameLegal: function (this: StepItemBlock): void {
    const rootBlock: Blockly.Block | null = this.getRootBlock();
    if (rootBlock) {
      const otherNames: string[] = []
      rootBlock!.getDescendants(true)?.forEach(itemBlock => {
        if (itemBlock != this) {
          otherNames.push(itemBlock.getFieldValue(FIELD_NAME));
        }
      });
      let currentName = this.getFieldValue(FIELD_NAME);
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
      this.setFieldValue(currentName, FIELD_NAME);
      updateMutatorFlyout(this.workspace);
    }
  },
  getName: function (this: StepItemBlock): string {
    return this.getFieldValue(FIELD_NAME);
  },
  getOriginalName: function (this: StepItemBlock): string {
    return this.originalName;
  },
  setOriginalName: function (this: StepItemBlock, originalName: string): void {
    this.originalName = originalName;
  },
  /**
   * Returns the name of the step to jump to, or null if this step goes on to the next step.
   */
  getJumpTarget: function (this: StepItemBlock): string | null {
    return jumpTargetFromThenValue(this.getFieldValue(FIELD_THEN) ?? THEN_NEXT);
  },
  /**
   * Makes this step jump to the given step, or go on to the next step if jumpTarget is null.
   */
  setJumpTarget: function (this: StepItemBlock, jumpTarget: string | null): void {
    const value = thenValueFromJumpTarget(jumpTarget);
    if (this.getFieldValue(FIELD_THEN) !== value) {
      this.setFieldValue(value, FIELD_THEN);
    }
  },
  /**
   * Returns the names of the steps in the mutator.
   */
  getMutatorStepNames: function (this: StepItemBlock): string[] {
    // A block in the mutator's flyout gets the step names from the mutator's workspace.
    const workspace = this.workspace.isFlyout
        ? (this.workspace as Blockly.WorkspaceSvg).targetWorkspace
        : this.workspace;
    const stepNames: string[] = [];
    const containerBlock = workspace?.getBlocksByType(STEP_CONTAINER_BLOCK_NAME, false)[0];
    if (containerBlock) {
      (containerBlock as StepContainerBlock).getStepItemBlocks().forEach(stepItemBlock => {
        stepNames.push(stepItemBlock.getName());
      });
    }
    return stepNames;
  },
}


/**
 * Updates the mutator's flyout so that it contains a single step item block
 * whose name is not a duplicate of an existing step item.
 *
 * @param workspace The mutator's workspace. This workspace's flyout is what is being updated.
 */
function updateMutatorFlyout(workspace: Blockly.WorkspaceSvg) {
  const usedNames: string[] = [];
  workspace.getBlocksByType(STEP_ITEM_BLOCK_NAME, false).forEach(block => {
    usedNames.push(block.getFieldValue(FIELD_NAME));
  });

  // Find the first unused number starting from 0
  let counter = 0;
  let uniqueName = counter.toString();
  while (usedNames.includes(uniqueName)) {
    counter++;
    uniqueName = counter.toString();
  }

  const contents = [{
    kind: 'block',
    type: STEP_ITEM_BLOCK_NAME,
    fields: {
      [FIELD_NAME]: uniqueName,
    },
  }];

  workspace.updateToolbox({ contents });
}

/**
 * The blockly event listener function for the mutator's workspace.
 */
function onChange(mutatorWorkspace: Blockly.Workspace, event: Blockly.Events.Abstract) {
  if (event.type === Blockly.Events.BLOCK_MOVE) {
    const blockMoveEvent = event as Blockly.Events.BlockMove;
    const reason: string[] = blockMoveEvent.reason ?? [];
    if (reason.includes('connect') && blockMoveEvent.blockId) {
      const block = mutatorWorkspace.getBlockById(blockMoveEvent.blockId);
      if (block && block.type === STEP_ITEM_BLOCK_NAME) {
        (block as StepItemBlock).makeNameLegal();
      }
    }
  } else if (event.type === Blockly.Events.BLOCK_CHANGE) {
    const blockChangeEvent = event as Blockly.Events.BlockChange;
    if (blockChangeEvent.blockId && blockChangeEvent.name === FIELD_NAME) {
      const block = mutatorWorkspace.getBlockById(blockChangeEvent.blockId);
      if (block && block.type === STEP_ITEM_BLOCK_NAME) {
        (block as StepItemBlock).makeNameLegal();
      }
    }
  }
}

/**
 * Called for mrc_steps blocks when their mutator opesn.
 * Triggers a flyout update and adds an event listener to the mutator workspace.
 *
 * @param block The block whose mutator is open.
 */
export function onMutatorOpen(block: Blockly.BlockSvg) {
  const mutatorIcon = block.getIcon(Blockly.icons.MutatorIcon.TYPE) as Blockly.icons.MutatorIcon;
  const mutatorWorkspace = mutatorIcon.getWorkspace()!;
  updateMutatorFlyout(mutatorWorkspace);
  mutatorWorkspace.addChangeListener(event => onChange(mutatorWorkspace, event));
}

/**
 * Returns the MutatorIcon for the given block.
 */
export function getMutatorIcon(block: Blockly.BlockSvg): Blockly.icons.MutatorIcon {
  return new Blockly.icons.MutatorIcon([STEP_ITEM_BLOCK_NAME], block);
}

/**
 * Creates the blocks for the mutator's workspace.
 *
 * @param stepNames The step names.
 * @param jumpTargets For each step, the name of the step it jumps to, or null if it doesn't jump.
 */
export function createMutatorBlocks(
    workspace: Blockly.Workspace,
    stepNames: string[],
    jumpTargets: (string | null)[]): StepContainerBlock {
  // First create the container block.
  const containerBlock = workspace.newBlock(STEP_CONTAINER_BLOCK_NAME) as StepContainerBlock;
  containerBlock.initSvg();

  // Then add one step item block for each step.
  let connection = containerBlock!.getInput(INPUT_STACK)!.connection;
  stepNames.forEach((stepName, i) => {
    const itemBlock = workspace.newBlock(STEP_ITEM_BLOCK_NAME) as StepItemBlock;
    itemBlock.initSvg();
    itemBlock.setFieldValue(stepName, FIELD_NAME);
    itemBlock.originalName = stepName;
    itemBlock.setJumpTarget(jumpTargets[i] ?? null);
    connection!.connect(itemBlock.previousConnection!);
    connection = itemBlock.nextConnection;
  });
  return containerBlock;
}
