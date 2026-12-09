// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Code shared by the blocks that start and stop a steps block.
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as Blockly from 'blockly';

import { MRC_STYLE_STEPS } from '../../themes/styles';
import { CustomDropdownWithoutValidation } from '../../fields/FieldDropdown';
import { BLOCK_NAME as MRC_STEPS, StepsBlock } from '../mrc_steps';
import * as toolboxItems from '../../toolbox/items';

export const START_STEPS_BLOCK_NAME = 'mrc_start_steps';
export const STOP_STEPS_BLOCK_NAME = 'mrc_stop_steps';
const STEPS_CONTROL_BLOCK_NAMES = [START_STEPS_BLOCK_NAME, STOP_STEPS_BLOCK_NAME];

export const FIELD_STEPS_NAME = 'STEPS_NAME';

const WARNING_ID_STEPS_DO_NOT_EXIST = 'steps do not exist';

export type StepsControlBlock = Blockly.Block & StepsControlMixin;
interface StepsControlMixin {
  mrcHasWarning: boolean;
}

/**
 * Returns the steps blocks in the given block's workspace, or, for a block in a flyout, in the
 * workspace that the flyout belongs to.
 */
function getStepsBlocks(block: Blockly.Block): StepsBlock[] {
  const workspace = block.workspace.isFlyout
      ? (block.workspace as Blockly.WorkspaceSvg).targetWorkspace
      : block.workspace;
  return (workspace?.getBlocksByType(MRC_STEPS, false) ?? []) as StepsBlock[];
}

/**
 * Returns the enabled steps block that the given start or stop block controls, or null if there
 * isn't one.
 */
export function getControlledStepsBlock(block: Blockly.Block): StepsBlock | null {
  const stepsName = block.getFieldValue(FIELD_STEPS_NAME);
  return getStepsBlocks(block).find(
      stepsBlock => stepsBlock.mrcGetName() === stepsName && stepsBlock.isEnabled()) ?? null;
}

/**
 * Creates the definition of a block that starts or stops a steps block.
 *
 * @param getLabel Returns the text before the dropdown of steps names.
 * @param getTooltip Returns the tooltip, in which {{stepsName}} is replaced with the steps name.
 */
export function createStepsControlBlock(getLabel: () => string, getTooltip: () => string) {
  return {
    init: function (this: StepsControlBlock): void {
      this.mrcHasWarning = false;
      const dropdown: Blockly.Field = new CustomDropdownWithoutValidation(
          function (this: Blockly.FieldDropdown) {
            const block = this.getSourceBlock();
            const stepsNames = block
                ? getStepsBlocks(block).map(stepsBlock => stepsBlock.mrcGetName())
                : [];
            // Always include the current value so the dropdown can show it.
            const currentValue = this.getValue();
            if (currentValue && !stepsNames.includes(currentValue)) {
              stepsNames.unshift(currentValue);
            }
            if (stepsNames.length === 0) {
              return [[Blockly.Msg.NO_STEPS, '']];
            }
            return stepsNames.map(name => [name, name]);
          });
      this.appendDummyInput()
        .appendField(getLabel())
        .appendField(dropdown, FIELD_STEPS_NAME);
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle(MRC_STYLE_STEPS);
      this.setTooltip(() =>
          getTooltip().replace('{{stepsName}}', this.getFieldValue(FIELD_STEPS_NAME)));
    },
    /**
     * Adds a warning if there are no steps with this block's steps name in the workspace, or
     * removes it if there are.
     */
    onchange: function (this: StepsControlBlock, _event: Blockly.Events.Abstract): void {
      if (this.isInFlyout) {
        return;
      }
      const stepsName = this.getFieldValue(FIELD_STEPS_NAME);
      const exists = getStepsBlocks(this).some(stepsBlock => stepsBlock.mrcGetName() === stepsName);
      if (exists && this.mrcHasWarning) {
        this.setWarningText(null, WARNING_ID_STEPS_DO_NOT_EXIST);
        this.mrcHasWarning = false;
      } else if (!exists && !this.mrcHasWarning) {
        this.setWarningText(
            Blockly.Msg.STEPS_DO_NOT_EXIST.replace('%1', stepsName), WARNING_ID_STEPS_DO_NOT_EXIST);
        this.mrcHasWarning = true;
      }
    },
  };
}

/**
 * Returns whether a start block in the given steps block's workspace can start it: one that names
 * it, is attached to other blocks, and isn't disabled. Other start blocks don't generate code.
 */
export function isStartedByAStartBlock(stepsBlock: StepsBlock): boolean {
  const stepsName = stepsBlock.mrcGetName();
  return stepsBlock.workspace.getBlocksByType(START_STEPS_BLOCK_NAME, false).some(block =>
      block.getFieldValue(FIELD_STEPS_NAME) === stepsName &&
      block.getParent() !== null &&
      block.isEnabled() &&
      !block.getInheritedDisabled());
}

/**
 * Changes the start and stop blocks in the given workspace that control the steps named oldName
 * so that they control the steps named newName.
 */
export function renameStepsInControlBlocks(
    workspace: Blockly.Workspace, oldName: string, newName: string): void {
  STEPS_CONTROL_BLOCK_NAMES.forEach(blockType => {
    workspace.getBlocksByType(blockType, false).forEach(block => {
      if (block.getFieldValue(FIELD_STEPS_NAME) === oldName) {
        block.setFieldValue(newName, FIELD_STEPS_NAME);
      }
    });
  });
}

/**
 * Returns the start and stop blocks for the toolbox, controlling the first steps block in the
 * given workspace, or nothing if there are no steps blocks.
 */
export function getStepsControlBlocks(workspace: Blockly.Workspace): toolboxItems.Block[] {
  const stepsBlocks = workspace.getBlocksByType(MRC_STEPS, false) as StepsBlock[];
  if (stepsBlocks.length === 0) {
    return [];
  }
  const fields: {[key: string]: any} = {};
  fields[FIELD_STEPS_NAME] = stepsBlocks[0].mrcGetName();
  return STEPS_CONTROL_BLOCK_NAMES.map(
      blockType => new toolboxItems.Block(blockType, null, {...fields}, null));
}
