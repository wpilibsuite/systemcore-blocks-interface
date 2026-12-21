// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Finds the steps blocks in a project that can never start, because no start steps
 * block refers to them. These are the steps blocks that have a "can never start" warning.
 * @author alan@porpoiseful.com (Alan Smith)
 */

import * as commonStorage from '../../storage/common_storage';
import * as storageModuleContent from '../../storage/module_content';
import * as storageProject from '../../storage/project';
import { BLOCK_NAME as MRC_STEPS, getName as getStepsName } from '../mrc_steps';
import { FIELD_STEPS_NAME, START_STEPS_BLOCK_NAME } from './steps_control';

/** The steps blocks in a module that can never start. */
export type StepsNeverStarted = {
  /** The class name of the module, for example 'Robot'. */
  moduleName: string,
  stepsNames: string[],
};

function isDisabledBlockJson(blockJson: {[key: string]: any}): boolean {
  return Array.isArray(blockJson.disabledReasons) && blockJson.disabledReasons.length > 0;
}

/**
 * Returns the names of the steps blocks in the given blocks, which are in the Blockly
 * serialization format, that can never start. As in the editor, a start steps block can start
 * steps only if it is attached to other blocks and neither it nor a block it is inside is
 * disabled, since otherwise it doesn't produce any code. Disabled steps blocks are left out,
 * since they don't produce any code either.
 */
export function findStepsNeverStartedInBlocksJson(blocks: {[key: string]: any}): string[] {
  const stepsNames: string[] = [];
  const startedStepsNames = new Set<string>();
  const walk = (blockJson: any, isTopLevel: boolean, isInDisabled: boolean): void => {
    if (!blockJson || typeof blockJson !== 'object') {
      return;
    }
    const isDisabled = isInDisabled || isDisabledBlockJson(blockJson);
    if (blockJson.type === MRC_STEPS && isTopLevel && !isDisabled) {
      stepsNames.push(getStepsName(blockJson));
    }
    if (blockJson.type === START_STEPS_BLOCK_NAME && !isTopLevel && !isDisabled &&
        blockJson.fields?.[FIELD_STEPS_NAME]) {
      startedStepsNames.add(blockJson.fields[FIELD_STEPS_NAME]);
    }
    for (const inputName in blockJson.inputs || {}) {
      walk(blockJson.inputs[inputName]?.block, false, isDisabled);
    }
    // The next block isn't inside this block, so it is only disabled if a block they are both
    // inside is disabled.
    walk(blockJson.next?.block, false, isInDisabled);
  };
  storageModuleContent.getTopLevelBlocksJson(blocks).forEach(
      blockJson => walk(blockJson, true, false));
  return stepsNames.filter(stepsName => !startedStepsNames.has(stepsName));
}

/**
 * Returns the steps blocks in the given project that can never start, for each module that has
 * any. The modules are read from storage, so save the open modules first.
 */
export async function findProjectStepsNeverStarted(
    project: storageProject.Project,
    storage: commonStorage.Storage): Promise<StepsNeverStarted[]> {
  const result: StepsNeverStarted[] = [];
  for (const module of [project.robot, ...project.mechanisms, ...project.opModes]) {
    const moduleContentText = await storage.fetchFileContentText(module.modulePath);
    const stepsNames = findStepsNeverStartedInBlocksJson(
        storageModuleContent.parseModuleContentText(moduleContentText).getBlocks());
    if (stepsNames.length > 0) {
      result.push({moduleName: module.className, stepsNames});
    }
  }
  return result;
}
