// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author lizlooney@google.com (Liz Looney)
 */

import * as Blockly from 'blockly/core';

import * as toolboxItems from './items';
import * as storageModule from '../storage/module';
import { MRC_CATEGORY_STYLE_METHODS } from '../themes/styles';
import {
    CLASS_NAME_MECHANISM,
    CLASS_NAME_OPMODE,
    CLASS_NAME_ROBOT_BASE,
    MECHANISM_METHOD_NAMES_OVERRIDEABLE,
    OPMODE_METHOD_NAMES_OVERRIDEABLE,
    ROBOT_SPECIAL_INSTANCE_METHODS,
    ROBOT_METHOD_NAMES_OVERRIDEABLE } from '../blocks/utils/python';
import { addInstanceWithinBlocks } from '../blocks/mrc_call_python_function';
import {
    createCustomMethodBlock,
    createCustomMethodBlockWithReturn,
    getBaseClassBlocks,
    getBlocksForInstanceMethods,
    getInitBlockOrButton } from '../blocks/mrc_class_method_def';
import { createStepsBlock } from '../blocks/mrc_steps';
import { getStepsControlBlocks } from '../blocks/utils/steps_control';
import { createWhenBlock } from '../blocks/mrc_when';
import { Editor } from '../editor/editor';


const CUSTOM_CATEGORY_INHERITED_METHODS = 'MRC_INHERITED_METHODS';
const CUSTOM_CATEGORY_CUSTOM_METHODS = 'MRC_CUSTOM_METHODS';

/**
 * Returns the categories for methods: one for the inherited methods of the
 * current module (named for the module type) and one for custom methods.
 */
export function getCategories(editor: Editor): toolboxItems.Category[] {
  const blocklyWorkspace = editor.getBlocklyWorkspace();

  // If these categories haven't been registered yet, do it now.
  if (!blocklyWorkspace.getToolboxCategoryCallback(CUSTOM_CATEGORY_INHERITED_METHODS)) {
    const category = new MethodsCategory();
    blocklyWorkspace.registerToolboxCategoryCallback(
        CUSTOM_CATEGORY_INHERITED_METHODS, category.inheritedMethodsFlyout.bind(category));
    blocklyWorkspace.registerToolboxCategoryCallback(
        CUSTOM_CATEGORY_CUSTOM_METHODS, category.customMethodsFlyout.bind(category));
  }
  return [
    {
      kind: 'category',
      categorystyle: MRC_CATEGORY_STYLE_METHODS,
      name: getInheritedMethodsCategoryName(editor.getModuleType()),
      custom: CUSTOM_CATEGORY_INHERITED_METHODS,
    },
    {
      kind: 'category',
      categorystyle: MRC_CATEGORY_STYLE_METHODS,
      name: Blockly.Msg['MRC_CATEGORY_CUSTOM_METHODS'],
      custom: CUSTOM_CATEGORY_CUSTOM_METHODS,
    },
  ];
}

function getInheritedMethodsCategoryName(moduleType: storageModule.ModuleType): string {
  switch (moduleType) {
    case storageModule.ModuleType.ROBOT:
      return Blockly.Msg['MRC_CATEGORY_ROBOT_METHODS'];
    case storageModule.ModuleType.MECHANISM:
      return Blockly.Msg['MRC_CATEGORY_MECHANISM_METHODS'];
    case storageModule.ModuleType.OPMODE:
      return Blockly.Msg['MRC_CATEGORY_OPMODE_METHODS'];
  }
  return Blockly.Msg['MRC_CATEGORY_METHODS'];
}

class MethodsCategory {
  public inheritedMethodsFlyout(workspace: Blockly.WorkspaceSvg) {
    const editor = Editor.getEditorForBlocklyWorkspace(workspace);
    if (!editor) {
      throw new Error('No editor for blockly workspace');
    }

    const contents: toolboxItems.ContentsType[] = [];

    // Add blocks for defining any methods that can be defined in the current
    // module. For example, if the current module is an OpMode, add blocks to
    // define the methods declared in the OpMode class.

    // Collect the method names that are already overridden in the blockly workspace.
    const methodNamesAlreadyOverridden = editor.getMethodNamesAlreadyOverriddenInWorkspace();

    // The init method (__init__ in python) is allowed in the Robot, Mechanism, and OpMode modules.
    contents.push(getInitBlockOrButton(workspace, methodNamesAlreadyOverridden));

    // The when block is allowed in the Robot, Mechanism, and OpMode modules. In a Robot or
    // Mechanism, its when_ methods are called from opmode_periodic; in an OpMode, from periodic.
    contents.push(createWhenBlock());

    // Steps blocks are allowed in the Robot, Mechanism, and OpMode modules. Each one has its own
    // name and current step.
    contents.push(createStepsBlock(workspace));
    // Blocks to start and stop the steps blocks in this module, if there are any.
    contents.push(...getStepsControlBlocks(workspace));

    switch (editor.getModuleType()) {
      case storageModule.ModuleType.ROBOT:
        // Add the methods for a Robot.
        contents.push(...getBlocksForInstanceMethods(
            workspace, ROBOT_SPECIAL_INSTANCE_METHODS, methodNamesAlreadyOverridden));
        this.addBaseClassBlocksForCurrentModule(
            workspace, Blockly.Msg['MORE_ROBOT_METHODS_LABEL'], CLASS_NAME_ROBOT_BASE,
            ROBOT_METHOD_NAMES_OVERRIDEABLE, methodNamesAlreadyOverridden, contents);
        break;
      case storageModule.ModuleType.MECHANISM:
        // Add the methods for a Mechanism.
        this.addBaseClassBlocksForCurrentModule(
            workspace, Blockly.Msg['MORE_MECHANISM_METHODS_LABEL'], CLASS_NAME_MECHANISM,
            MECHANISM_METHOD_NAMES_OVERRIDEABLE, methodNamesAlreadyOverridden, contents);
        break;
      case storageModule.ModuleType.OPMODE:
        // Add the methods for an OpMode.
        this.addBaseClassBlocksForCurrentModule(
            workspace, Blockly.Msg['MORE_OPMODE_METHODS_LABEL'], CLASS_NAME_OPMODE,
            OPMODE_METHOD_NAMES_OVERRIDEABLE, methodNamesAlreadyOverridden, contents);
        break;
    }

    return {
      contents: contents,
    };
  }

  public customMethodsFlyout(workspace: Blockly.WorkspaceSvg) {
    const editor = Editor.getEditorForBlocklyWorkspace(workspace);
    if (!editor) {
      throw new Error('No editor for blockly workspace');
    }

    // Add blocks that let the user define a new method.
    const contents: toolboxItems.ContentsType[] = [
      createCustomMethodBlock(),
      createCustomMethodBlockWithReturn(),
    ];

    // Get blocks for calling methods defined in the current workspace.
    const methodsFromWorkspace = editor.getMethodsForWithinFromWorkspace();
    addInstanceWithinBlocks(methodsFromWorkspace, contents, editor.getShowSimpleClassNames());

    return {
      contents: contents,
    };
  }

  private addBaseClassBlocksForCurrentModule(
      workspace: Blockly.WorkspaceSvg, label: string, baseClassName: string,
      methodNamesOverrideable: string[], methodNamesAlreadyOverridden: string[],
      contents: toolboxItems.ContentsType[]) {
    const baseClassBlocks: toolboxItems.ContentsType[] = getBaseClassBlocks(
        workspace, baseClassName, methodNamesOverrideable, methodNamesAlreadyOverridden);
    if (baseClassBlocks.length) {
      contents.push(
          new toolboxItems.Label(label),
          ...baseClassBlocks);
    }
  }
}
