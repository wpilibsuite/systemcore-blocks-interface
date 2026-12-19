// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author lizlooney@google.com (Liz Looney)
 */

import { addEnumBlocks } from '../blocks/mrc_get_python_enum_value';
import {
    addClassVariableBlocks,
    addInstanceVariableBlocks,
    addModuleVariableBlocks } from '../blocks/mrc_get_python_variable';
import {
    addConstructorBlocks,
    addInstanceMethodBlocks,
    addInstanceVariableMethodBlocks,
    addModuleFunctionBlocks,
    addStaticMethodBlocks } from '../blocks/mrc_call_python_function';
import { ClassData, ModuleData, PythonData } from '../blocks/utils/python_json_types';
import * as toolboxItems from './items';
import * as Blockly from 'blockly/core';

/**
 * The instance methods that get a block with a socket for the object (see addInstanceMethodBlocks)
 * as well as the usual block with a dropdown of variables, keyed by the full class name, for
 * example {'wpimath.Pose2d': ['transform_by', 'relative_to']}. The socket block lets the
 * method be called on the result of another block without storing it in a variable first.
 */
const INSTANCE_METHODS_WITH_SOCKET_BLOCKS: {[className: string]: string[]} = {
  'wpiutil.Color': ['hex_string'],
};

export function getToolboxCategories(
    pythonData: PythonData,
    shownCategories: Set<string> | null,
    showSimpleClassNames: boolean): toolboxItems.Category[] {
  const contents: toolboxItems.Category[] = [];

  const allCategories: {[key: string]: toolboxItems.Category} = {};
  const moduleCategories: {[key: string]: toolboxItems.Category} = {};
  const classCategories: {[key: string]: toolboxItems.Category} = {};

  // Process modules.
  for (const moduleData of pythonData.modules) {
    if (moduleData.hide) {
      continue;
    }
    const path = moduleData.moduleName;
    const lastDot = path.lastIndexOf('.');
    const name = (lastDot != -1) ? path.substring(lastDot + 1) : path;

    const commonContents: toolboxItems.ContentsType[] = [];
    const moreContents: toolboxItems.ContentsType[] = [];
    addModuleBlocks(moduleData, commonContents, moreContents, showSimpleClassNames);

    const moduleCategory: toolboxItems.PythonModuleCategory = {
      kind: 'category',
      name: name,
      moduleName: moduleData.moduleName,
      contents: makeOneContents(commonContents, moreContents),
    };
    allCategories[path] = moduleCategory;
    moduleCategories[path] = moduleCategory;
  }

  // Process classes.
  for (const classData of pythonData.classes) {
    if (classData.hide) {
      continue;
    }
    const path = classData.className;
    const lastDot = path.lastIndexOf('.');
    const name = (lastDot != -1) ? path.substring(lastDot + 1) : path;

    const commonContents: toolboxItems.ContentsType[] = [];
    const moreContents: toolboxItems.ContentsType[] = [];
    addClassBlocks(classData, commonContents, moreContents, showSimpleClassNames);
    const classCategory: toolboxItems.PythonClassCategory = {
      kind: 'category',
      name: name,
      className: classData.className,
      contents: makeOneContents(commonContents, moreContents),
    };
    allCategories[path] = classCategory;
    classCategories[path] = classCategory;
  }

  // Build the tree.
  // First add each class category to its parent.
  addCategoriesToParents(classCategories, allCategories, contents);
  // Then add module categories.
  addCategoriesToParents(moduleCategories, allCategories, contents);

  recursivelyRemoveEmptyCategories(contents);

  // TODO: Maybe later there is a better way to do this...
  filterCategories(contents, shownCategories);

  return contents;
}

function addModuleBlocks(
    moduleData: ModuleData,
    commonContents: toolboxItems.ContentsType[],
    moreContents: toolboxItems.ContentsType[],
    showSimpleClassNames: boolean) {
  // Module variable blocks.
  addModuleVariableBlocks(moduleData, commonContents, moreContents);

  // Module function blocks
  addModuleFunctionBlocks(moduleData, commonContents, moreContents, showSimpleClassNames);

  // Enum blocks
  addEnumBlocks(moduleData.enums, commonContents, moreContents, showSimpleClassNames);
}

function addClassBlocks(
    classData: ClassData,
    commonContents: toolboxItems.ContentsType[],
    moreContents: toolboxItems.ContentsType[],
    showSimpleClassNames: boolean) {
  // Function blocks (constructors, instance methods, static methods)
  if (!classData.isComponent) {
    addConstructorBlocks(classData, commonContents, moreContents, showSimpleClassNames);
    // Instance methods are called on a variable chosen from a dropdown, like the methods of a
    // component are called on a component chosen from a dropdown.
    addInstanceVariableMethodBlocks(classData, commonContents, moreContents, showSimpleClassNames);
    // Some methods also get a block with a socket for the object, see
    // INSTANCE_METHODS_WITH_SOCKET_BLOCKS.
    const socketMethodNames = INSTANCE_METHODS_WITH_SOCKET_BLOCKS[classData.className];
    if (socketMethodNames) {
      addInstanceMethodBlocks(classData, commonContents, moreContents, showSimpleClassNames,
          functionData => socketMethodNames.includes(functionData.functionName));
    }
  }
  addStaticMethodBlocks(classData, commonContents, moreContents, showSimpleClassNames);

  // Instance variable blocks
  if (!classData.isComponent) {
    addInstanceVariableBlocks(classData, commonContents, moreContents, showSimpleClassNames);
  }

  // Class variable blocks.
  addClassVariableBlocks(classData, commonContents, moreContents, showSimpleClassNames);

  // Enum blocks
  addEnumBlocks(classData.enums, commonContents, moreContents, showSimpleClassNames);
}

function addCategoriesToParents(
    categoriesToProcess: {[key: string]: toolboxItems.Category},
    allCategories: {[key: string]: toolboxItems.Category},
    contents: toolboxItems.Category[]) {
  for (const path in categoriesToProcess) {
    const category = categoriesToProcess[path];
    // Python data from a library might not have the module or class that directly contains this one,
    // so use the closest one that it does have.
    let parentPath = path;
    do {
      parentPath = parentPath.substring(0, Math.max(parentPath.lastIndexOf('.'), 0));
    } while (parentPath && !allCategories[parentPath]);
    if (parentPath) {
      const parentCategory = allCategories[parentPath];
      if (parentCategory.contents) {
        parentCategory.contents.push(category);
      }
    } else {
      contents.push(category);
    }
  }
}

function recursivelyRemoveEmptyCategories(contents: toolboxItems.ContentsType[]) {
  for (let i = contents.length - 1; i >= 0; i--) {
    if (contents[i].kind === 'category') {
      const category = contents[i] as toolboxItems.Category;
      if (category.contents) {
        if (category.contents.length) {
          recursivelyRemoveEmptyCategories(category.contents);
        }
        if (category.contents.length == 0) {
          contents.splice(i, 1);
        }
      }
    }
  }
}

function filterCategories(
    contents: toolboxItems.ContentsType[], shownCategories: Set<string> | null) {
  contents.forEach((item) => {
    if (item.kind === 'category') {
      const category = item as toolboxItems.Category;
      // Traverse the tree depth-first so we can easily identify and remove empty categories.
      if (category.contents) {
        filterCategories(category.contents, shownCategories);
      }
      if ((category as toolboxItems.PythonModuleCategory).moduleName) {
        const moduleName = (item as toolboxItems.PythonModuleCategory).moduleName;
        if (shownCategories != null && !shownCategories.has(moduleName)) {
          if (category.contents) {
            removeBlocksSeparatorsAndLabels(category.contents);
          }
        }
      }
      if ((category as toolboxItems.PythonClassCategory).className) {
        const className = (item as toolboxItems.PythonClassCategory).className;
        if (shownCategories != null && !shownCategories.has(className)) {
          if (category.contents) {
            removeBlocksSeparatorsAndLabels(category.contents);
          }
        }
      }
    }
  });
  removeEmptyCategories(contents, shownCategories);
}

function removeBlocksSeparatorsAndLabels(contents: toolboxItems.ContentsType[]) {
  let i = 0;
  while (i < contents.length) {
    const remove = (contents[i].kind === 'block' || contents[i].kind === 'sep' || contents[i].kind === 'label');
    if (remove) {
      contents.splice(i, 1);
      continue;
    }
    i++;
  }
}

function removeEmptyCategories(
    contents: toolboxItems.ContentsType[], shownCategories: Set<string> | null) {
  let i = 0;
  while (i < contents.length) {
    let remove = false;
    if (contents[i].kind === 'category') {
      const category = contents[i] as toolboxItems.Category;
      let fullCategoryName = '';
      if ((category as toolboxItems.PythonModuleCategory).moduleName) {
        fullCategoryName = (category as toolboxItems.PythonModuleCategory).moduleName
      } else if ((category as toolboxItems.PythonClassCategory).className) {
        fullCategoryName = (category as toolboxItems.PythonClassCategory).className;
      }
      if (category.contents &&
          category.contents.length == 0 &&
          shownCategories != null && !shownCategories.has(fullCategoryName)) {
        remove = true;
      }
    }
    if (remove) {
      contents.splice(i, 1);
      continue;
    }
    i++;
  }
}

export function makeOneContents(
    commonContents: toolboxItems.ContentsType[],
    moreContents: toolboxItems.ContentsType[]): toolboxItems.ContentsType[] {
  // If only one of commonContents and moreContents has items, return that one.
  // If both have items, return a category with the commonContents and a "More" subcategory with the moreContents.
  if (commonContents.length > 0 && moreContents.length > 0) {
    return [
      ...commonContents,
      {
        kind: 'label',
        text: Blockly.Msg['MORE_BLOCKS_LABEL'],
      },
      ...moreContents
    ];
  }
  if (commonContents.length > 0) {
    return commonContents;
  } else {
    return moreContents;
  }
} 
