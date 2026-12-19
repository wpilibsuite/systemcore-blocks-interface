// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Makes toolbox categories for the python modules and classes that a third party
 * library chooses to show in its python_toolbox.json, like the ones that can be chosen in the
 * toolbox settings for the built-in RobotPy modules.
 *
 * Python data from libraries is never shown with the built-in RobotPy modules.
 */

import * as Blockly from 'blockly/core';
import { pascalCaseToSnakeCase } from '../storage/names';
import * as pythonDataToolbox from '../toolbox/python_data_toolbox';
import * as toolboxItems from '../toolbox/items';
import { Library, MORE_BLOCKS_LABEL_PLACEHOLDER } from './blocks_lib';
import { collectPythonData } from './library_registry';

/**
 * Returns a copy of the library that also has the toolboxes for its shownCategories. The library
 * has to be installed (see library_registry.setInstalledLibraries), because the default values of
 * the arguments of the blocks depend on the registered python data, for example for enum arguments.
 *
 * If the library has its own toolbox file with the same name, the library's file is used.
 */
export function addPythonDataToolboxes(library: Library): Library {
  if (!library.shownCategories?.length) {
    return library;
  }
  try {
    return {
      ...library,
      toolboxes: {
        ...makePythonDataToolboxes(library, library.shownCategories),
        ...library.toolboxes,
      },
    };
  } catch (e) {
    // Bad python data in one library shouldn't keep the others from being used.
    console.error(`Failed to make the toolbox categories of ${library.metadata.name}:`, e);
    return library;
  }
}

/**
 * Returns the toolboxes for the given python modules and classes of the library, keyed by
 * filename, as if they were files in the library. Each category directly under a module gets its
 * own file. The blocks of a module itself, like its enums, are put in a file named after the module.
 */
function makePythonDataToolboxes(
    library: Library, shownCategories: string[]): {[filename: string]: toolboxItems.Category} {
  const toolboxes: {[filename: string]: toolboxItems.Category} = {};
  const addCategory = (category: toolboxItems.Category) => {
    toolboxes[`${pascalCaseToSnakeCase(category.name)}.json`] = toLibraryCategory(category);
  };
  for (const topCategory of getCategories(library, shownCategories)) {
    const moduleName = (topCategory as toolboxItems.PythonModuleCategory).moduleName;
    if (!moduleName) {
      // A class whose module isn't in the python data.
      addCategory(topCategory);
      continue;
    }
    const moduleBlocks: toolboxItems.ContentsType[] = [];
    for (const item of topCategory.contents || []) {
      if (item.kind === 'category') {
        addCategory(item as toolboxItems.Category);
      } else {
        moduleBlocks.push(item);
      }
    }
    if (moduleBlocks.length) {
      toolboxes[`${moduleName.replace(/\./g, '_')}.json`] =
          toLibraryCategory({...topCategory, contents: moduleBlocks});
    }
  }
  return toolboxes;
}

/** Returns the categories, with a placeholder for the label that is translated when it is shown. */
function getCategories(library: Library, shownCategories: string[]): toolboxItems.Category[] {
  const previousMoreBlocksLabel = Blockly.Msg['MORE_BLOCKS_LABEL'];
  Blockly.Msg['MORE_BLOCKS_LABEL'] = MORE_BLOCKS_LABEL_PLACEHOLDER;
  try {
    return pythonDataToolbox.getToolboxCategories(
        collectPythonData([library]), new Set(shownCategories), true);
  } finally {
    if (previousMoreBlocksLabel === undefined) {
      delete Blockly.Msg['MORE_BLOCKS_LABEL'];
    } else {
      Blockly.Msg['MORE_BLOCKS_LABEL'] = previousMoreBlocksLabel;
    }
  }
}

/**
 * Returns a copy of the category with only the properties of a Blockly toolbox category, leaving
 * out the moduleName and className that the built-in RobotPy categories have.
 */
function toLibraryCategory(category: toolboxItems.Category): toolboxItems.Category {
  return {
    kind: 'category',
    name: category.name,
    contents: (category.contents || []).map(item =>
        item.kind === 'category' ? toLibraryCategory(item as toolboxItems.Category) : item),
  };
}
