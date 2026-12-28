// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Blocks for class method definition
 * @author alan@porpoiseful.com (Alan Smith)
 */

import * as Blockly from 'blockly';
import { Order } from 'blockly/python';

import { MRC_STYLE_CLASS_BLOCKS } from '../themes/styles';
import { createFieldNonEditableText } from '../fields/FieldNonEditableText'
import { createParameterFieldFlydown, createReturnFieldFlydown } from '../fields/field_flydown';
import { ExtendedPythonGenerator } from '../editor/extended_python_generator';
import * as storageModuleContent from '../storage/module_content';
import { renameMethodCallers, mutateMethodCallers } from './mrc_call_python_function'
import * as toolboxItems from '../toolbox/items';
import {
    END_METHOD_NAME,
    OPMODE_END_METHOD_NAME,
    ENABLED_PERIODIC_METHOD_NAME,
    OPMODE_START_METHOD_NAME,
    DISABLED_PERIODIC_METHOD_NAME,
    PERIODIC_METHOD_NAME,
    START_METHOD_NAME,
    ROBOT_DRIVER_STATION_CONNECTED_METHOD_NAME,
    ROBOT_NONE_PERIODIC_METHOD_NAME,
    ROBOT_PERIODIC_METHOD_NAME,
    getClassData,
} from './utils/python';
import { getModuleTypeForWorkspace } from './utils/workspaces';
import * as storageModule from '../storage/module';
import { FunctionData } from './utils/python_json_types';
import { findConnectedBlocksOfType } from './utils/find_connected_blocks';
import { makeLegalName } from './utils/validator';
import { scrollToBlock } from './utils/scroll_to_block';
import { NONCOPYABLE_BLOCK } from './noncopyable_block';
import { checkParameterBlocks, BLOCK_NAME as MRC_GET_PARAMETER_BLOCK_NAME } from './mrc_get_parameter';
import * as paramContainer from './mrc_param_container'

export const BLOCK_NAME = 'mrc_class_method_def';

const BUTTON_CALLBACK_KEY = 'CLASS_METHOD_DEF_ALREADY_ON_WORKSPACE';
const BUTTON_STYLE_PREFIX = 'classMethodDefButtonStyle_';

const INIT_METHOD_NAME = 'init';
const INIT_PYTHON_METHOD_NAME = '__init__';

/**
 * The keys of the Blockly.Msg tooltips for the methods that override a base class method, other
 * than init, whose tooltip depends on the module type.
 */
const INHERITED_METHOD_TOOLTIP_KEYS: {[methodName: string]: string} = {
  [OPMODE_START_METHOD_NAME]: 'OPMODE_START_METHOD_TOOLTIP',
  [ENABLED_PERIODIC_METHOD_NAME]: 'ENABLED_PERIODIC_METHOD_TOOLTIP',
  [OPMODE_END_METHOD_NAME]: 'OPMODE_END_METHOD_TOOLTIP',
  [ROBOT_DRIVER_STATION_CONNECTED_METHOD_NAME]: 'DRIVER_STATION_CONNECTED_METHOD_TOOLTIP',
  [ROBOT_NONE_PERIODIC_METHOD_NAME]: 'NONE_PERIODIC_METHOD_TOOLTIP',
  [ROBOT_PERIODIC_METHOD_NAME]: 'ROBOT_PERIODIC_METHOD_TOOLTIP',
  [DISABLED_PERIODIC_METHOD_NAME]: 'DISABLED_PERIODIC_METHOD_TOOLTIP',
  [START_METHOD_NAME]: 'START_METHOD_TOOLTIP',
  [PERIODIC_METHOD_NAME]: 'PERIODIC_METHOD_TOOLTIP',
  [END_METHOD_NAME]: 'END_METHOD_TOOLTIP',
};

const NO_RETURN_VALUE = 'None';
const UNTYPED_RETURN_VALUE = '';

const INPUT_TITLE = 'TITLE';
const FIELD_METHOD_NAME = 'NAME';
const FIELD_PARAM_PREFIX = 'PARAM_';
export const INPUT_STACK = 'STACK';
export const INPUT_RETURN = 'RETURN';

export interface Parameter {
  name: string;
  type?: string;
}

export type ClassMethodDefBlock = Blockly.Block & ClassMethodDefMixin;
interface ClassMethodDefMixin extends ClassMethodDefMixinType {
  mrcMethodId: string,
  mrcCanChangeSignature: boolean,
  mrcCanBeCalledWithinClass: boolean,
  mrcCanBeCalledOutsideClass: boolean,
  mrcReturnType: string,
  mrcParameters: Parameter[],
  mrcPythonMethodName: string,
  mrcFuncName: string | null,
  mrcUpdateReturnInput(): void,
}
type ClassMethodDefMixinType = typeof CLASS_METHOD_DEF;

/** Extra state for serialising mrc_class_method_def blocks. */
type ClassMethodDefExtraState = {
  /**
   * The id that identifies this method definition.
   */
  methodId?: string,
  /**
   * Can change name and parameters and return type
   */
  canChangeSignature: boolean,
  /**
   * Can be called from within the class.
   */
  canBeCalledWithinClass: boolean,
  /**
   * Can be called from outside the class.
   */
  canBeCalledOutsideClass: boolean,
  /**
   * The return type of the function.
   * Use NO_RETURN_VALUE for no return value.
   * Use UNTYPED_RETURN_VALUE for an untyped return value.
   */
  returnType: string,
  /**
   * The arguments of the method.
   */
  params: Parameter[],

  /**
   * Specified if the python method name is different than the name given in
   * the NAME field.
   */
  pythonMethodName?: string,
};

const CLASS_METHOD_DEF = {
  /**
   * Block initialization.
   */
  init: function (this: ClassMethodDefBlock): void {
    this.mrcParameters = [];
    this.appendDummyInput(INPUT_TITLE)
        .appendField('', FIELD_METHOD_NAME);
    this.setOutput(false);
    this.setStyle(MRC_STYLE_CLASS_BLOCKS);
    this.appendStatementInput(INPUT_STACK).appendField('');
    this.setPreviousStatement(false);
    this.setNextStatement(false);
    this.setTooltip(() => this.mrcGetTooltip());
    this.updateBlock_();
  },
  /**
   * Returns the tooltip, which says what the method does if it overrides a base class method.
   */
  mrcGetTooltip: function (this: ClassMethodDefBlock): string {
    if (this.mrcCanChangeSignature) {
      return '';
    }
    if (this.mrcPythonMethodName === INIT_PYTHON_METHOD_NAME) {
      // In the toolbox, the block is in a flyout workspace, which doesn't have a module type.
      let workspace: Blockly.Workspace = this.workspace;
      if (workspace instanceof Blockly.WorkspaceSvg && workspace.isFlyout && workspace.targetWorkspace) {
        workspace = workspace.targetWorkspace;
      }
      switch (getModuleTypeForWorkspace(workspace)) {
        case storageModule.ModuleType.ROBOT:
          return Blockly.Msg.ROBOT_INIT_METHOD_TOOLTIP;
        case storageModule.ModuleType.MECHANISM:
          return Blockly.Msg.MECHANISM_INIT_METHOD_TOOLTIP;
        case storageModule.ModuleType.OPMODE:
          return Blockly.Msg.OPMODE_INIT_METHOD_TOOLTIP;
      }
      return '';
    }
    const methodName = this.getFieldValue(FIELD_METHOD_NAME);
    // Unlike an opmode's disabled_periodic, the robot's doesn't depend on which opmode is selected.
    if (methodName === DISABLED_PERIODIC_METHOD_NAME &&
        getModuleTypeForWorkspace(this.workspace) === storageModule.ModuleType.ROBOT) {
      return Blockly.Msg.ROBOT_DISABLED_PERIODIC_METHOD_TOOLTIP;
    }
    const tooltipKey = INHERITED_METHOD_TOOLTIP_KEYS[methodName];
    return tooltipKey ? Blockly.Msg[tooltipKey] : '';
  },
  ...NONCOPYABLE_BLOCK,
  /**
   * Returns the state of this block as a JSON serializable object.
   */
  saveExtraState: function (
    this: ClassMethodDefBlock): ClassMethodDefExtraState {
    const extraState: ClassMethodDefExtraState = {
      methodId: this.mrcMethodId,
      canChangeSignature: this.mrcCanChangeSignature,
      canBeCalledWithinClass: this.mrcCanBeCalledWithinClass,
      canBeCalledOutsideClass: this.mrcCanBeCalledOutsideClass,
      returnType: this.mrcReturnType,
      params: [],
    };
    this.mrcParameters.forEach((param) => {
      extraState.params.push({
        name: param.name,
        type: param.type,
      });
    });
    if (this.mrcPythonMethodName) {
      extraState.pythonMethodName = this.mrcPythonMethodName;
    }
    return extraState;
  },
  /**
   * Applies the given state to this block.
   */
  loadExtraState: function (this: ClassMethodDefBlock, extraState: ClassMethodDefExtraState): void {
    this.mrcMethodId = extraState.methodId ? extraState.methodId : this.id;
    this.mrcCanChangeSignature = extraState.canChangeSignature;
    this.mrcCanBeCalledWithinClass = extraState.canBeCalledWithinClass;
    this.mrcCanBeCalledOutsideClass = extraState.canBeCalledOutsideClass;
    this.mrcPythonMethodName = extraState.pythonMethodName ? extraState.pythonMethodName : '';
    this.mrcFuncName = null; // Set during python code generation.
    this.mrcReturnType = extraState.returnType;
    this.mrcParameters = [];
    extraState.params.forEach((param) => {
      this.mrcParameters.push({
        name: param.name,
        type: param.type,
      });
    });
    this.updateBlock_();
  },
  /**
   * Update the block to reflect the newly loaded extra state.
   */
  updateBlock_: function (this: ClassMethodDefBlock): void {
    const name = this.getFieldValue(FIELD_METHOD_NAME);
    const input = this.getInput(INPUT_TITLE);
    if (!input) {
      return;
    }
    input.removeField(FIELD_METHOD_NAME);

    if (this.mrcCanChangeSignature) {
      const nameField = new Blockly.FieldTextInput(name);
      input.insertFieldAt(0, nameField, FIELD_METHOD_NAME);
      if (this.rendered) {
        this.setMutator(paramContainer.getMutatorIcon(this as unknown as Blockly.BlockSvg));
      }
      nameField.setValidator(this.mrcNameFieldValidator.bind(this, nameField));
    } else {
      input.insertFieldAt(0, createFieldNonEditableText(name), FIELD_METHOD_NAME);
      // Block.setMutator is defined as setMutator(_mutator: MutatorIcon) and BlockSvg.setMutator
      // is defined as setMutator(mutator: MutatorIcon | null).
      // Therefore, to call setMutator(null), this must be casted to BlockSvg.
      if (this.rendered) {
        (this as unknown as Blockly.BlockSvg).setMutator(null);
      }
    }
    this.mrcUpdateParams();
    this.mrcUpdateReturnInput();
  },
  compose: function (this: ClassMethodDefBlock, containerBlock: Blockly.Block) {
    if (containerBlock.type !== paramContainer.PARAM_CONTAINER_BLOCK_NAME) {
      throw new Error('compose: containerBlock.type should be ' + paramContainer.PARAM_CONTAINER_BLOCK_NAME);
    }
    const paramContainerBlock = containerBlock as paramContainer.ParamContainerBlock;
    const paramItemBlocks: paramContainer.ParamItemBlock[] = paramContainerBlock.getParamItemBlocks();

    this.mrcParameters = [];

    paramItemBlocks.forEach(paramItemBlock => {
      const itemName = paramItemBlock.getName();
      const param: Parameter = {
        name: itemName,
        type: ''
      };
      this.mrcRenameParameter(paramItemBlock.getOriginalName(), itemName);
      paramItemBlock.setOriginalName(itemName);
      this.mrcParameters.push(param);
    });

    this.mrcUpdateParams();
    if (this.mrcCanBeCalledWithinClass) {
      const methodForWithin = this.getMethodForWithin();
      if (methodForWithin) {
        mutateMethodCallers(this.workspace, this.mrcMethodId, methodForWithin);
      }
    }
    
    // Update all mrc_get_parameter blocks to recheck validity
    checkParameterBlocks(this.getInputTargetBlock(INPUT_STACK));
    checkParameterBlocks(this.getInputTargetBlock(INPUT_RETURN));
  },
  decompose: function (this: ClassMethodDefBlock, workspace: Blockly.Workspace) {
    const parameterNames: string[] = [];
    this.mrcParameters.forEach(parameter => {
      parameterNames.push(parameter.name);
    });
    return paramContainer.createMutatorBlocks(workspace, parameterNames);
  },
  /**
   * mrcOnMutatorOpen is called when the mutator on a ClassMethodDefBlock is opened.
   */
  mrcOnMutatorOpen: function(this: ClassMethodDefBlock): void {
    if (this.rendered) {
      paramContainer.onMutatorOpen(this as unknown as Blockly.BlockSvg);
    }
  },
  mrcRenameParameter: function (this: ClassMethodDefBlock, oldName: string, newName: string) {
    [INPUT_STACK, INPUT_RETURN].forEach((inputName) => {
      const targetBlock = this.getInputTargetBlock(inputName);
      if (!targetBlock) {
        return;
      }
      findConnectedBlocksOfType(targetBlock, MRC_GET_PARAMETER_BLOCK_NAME).forEach((block) => {
        // TODO(lizlooney): add methods getParameterName and setParameterName to GetParameterBlock
        // in mrc_get_parameter.ts and call them here.
        if (block.getFieldValue('PARAMETER_NAME') === oldName) {
          block.setFieldValue(newName, 'PARAMETER_NAME');
        }
      });
    });
  },
  mrcUpdateParams: function (this: ClassMethodDefBlock) {
    if (this.mrcParameters.length > 0) {
      const input = this.getInput(INPUT_TITLE);
      if (input) {
        this.removeParameterFields(input);
        this.mrcParameters.forEach((param) => {
          const paramName = FIELD_PARAM_PREFIX + param.name;
          input.appendField(createParameterFieldFlydown(param.name, false), paramName);
        });
      }
    }
  },
  mrcUpdateReturnInput: function (this: ClassMethodDefBlock) {
    // Remove existing return input if it exists
    if (this.getInput(INPUT_RETURN)) {
      this.removeInput(INPUT_RETURN);
    }
        
    // Add return input if return type is not NO_RETURN_VALUE
    if (this.mrcReturnType !== undefined && this.mrcReturnType !== NO_RETURN_VALUE) {
      this.appendValueInput(INPUT_RETURN)
          .setAlign(Blockly.inputs.Align.RIGHT)
          .appendField(createReturnFieldFlydown());
      // Move the return input to be after the statement input
      this.moveInputBefore(INPUT_STACK, INPUT_RETURN);
    }
  },
  removeParameterFields: function (input: Blockly.Input) {
    const fieldsToRemove = input.fieldRow
        .filter(field => field.name?.startsWith(FIELD_PARAM_PREFIX))
        .map(field => field.name!);

    fieldsToRemove.forEach(fieldName => {
      input.removeField(fieldName);
    });
  },
  mrcNameFieldValidator(this: ClassMethodDefBlock, nameField: Blockly.FieldTextInput, name: string): string {
    // When the user changes the method name on the block, clear the mrcPythonMethodName field.
    this.mrcPythonMethodName = '';

    if (this.isInFlyout) {
      // Flyouts can have multiple methods with identical names.
      return name;
    }

    const otherNames: string[] = [];
    this.workspace.getBlocksByType(BLOCK_NAME)
        .filter(block => block.id !== this.id)
        .forEach((block) => {
          otherNames.push(block.getFieldValue(FIELD_METHOD_NAME));
          const classMethodDefBlock = block as ClassMethodDefBlock;
          if (classMethodDefBlock.mrcPythonMethodName) {
            otherNames.push(classMethodDefBlock.mrcPythonMethodName);
          }
        });

    const legalName = makeLegalName(name, otherNames, /* mustBeValidPythonIdentifier */ true);
    const oldName = nameField.getValue();
    if (oldName && oldName !== name && oldName !== legalName) {
      // Rename any callers.
      renameMethodCallers(this.workspace, this.mrcMethodId, legalName);
    }
    return legalName;
  },
  getMethod: function (this: ClassMethodDefBlock): storageModuleContent.Method | null {
    const method: storageModuleContent.Method = {
      methodId: this.mrcMethodId,
      visibleName: this.getFieldValue(FIELD_METHOD_NAME),
      pythonName: this.mrcFuncName ? this.mrcFuncName : '',
      returnType: this.mrcReturnType,
      args: [{
        name: 'self',
        type: '',
      }],
    };
    if (!method.pythonName) {
      method.pythonName = method.visibleName;
    }
    this.mrcParameters.forEach(param => {
      method.args.push({
        name: param.name,
        type: param.type ? param.type : '',
      });
    });
    return method;
  },
  getMethodForWithin: function (this: ClassMethodDefBlock): storageModuleContent.Method | null {
    if (this.mrcCanBeCalledWithinClass) {
      return this.getMethod();
    }
    return null;
  },
  getMethodForOutside: function (this: ClassMethodDefBlock): storageModuleContent.Method | null {
    if (this.mrcCanBeCalledOutsideClass) {
      return this.getMethod();
    }
    return null;
  },
  canChangeSignature: function (this: ClassMethodDefBlock): boolean {
    return this.mrcCanChangeSignature;
  },
  /**
   * mrcGetReasonCannotMoveToOtherModule is called when this block is dragged onto another tab.
   * Custom methods can be moved to another module, where the name field's validator renames them
   * if their name is already used. Methods that override a base class method can't be moved,
   * because the other module's base class may not have them.
   */
  mrcGetReasonCannotMoveToOtherModule: function (this: ClassMethodDefBlock): string | null {
    return this.mrcCanChangeSignature ? null : Blockly.Msg.CANNOT_MOVE_METHOD_OVERRIDE_TO_OTHER_TAB;
  },
  getMethodName: function (this: ClassMethodDefBlock): string {
    return this.getFieldValue(FIELD_METHOD_NAME);
  },
  /**
   * mrcChangeIds is called when a module is copied so that the copy has different ids than the original.
   */
  mrcChangeIds: function (this: ClassMethodDefBlock, oldIdToNewId: { [oldId: string]: string }): void {
    if (this.mrcMethodId in oldIdToNewId) {
      this.mrcMethodId = oldIdToNewId[this.mrcMethodId];
    }
  },
  mrcGetParameterNames: function(this: ClassMethodDefBlock): string[] {
    const parameterNames: string[] = [];
    this.mrcParameters.forEach(parameter => {
      parameterNames.push(parameter.name);
    });
    return parameterNames;
  },
  upgradeTo_0_4_0: function(this: ClassMethodDefBlock) {
    // Change opmodeStart to opmode_start
    // Change opmodePeriodic to opmode_periodic
    // Change opmodeEnd to opmode_end
    if (!this.mrcCanChangeSignature &&
        !this.mrcCanBeCalledWithinClass &&
        !this.mrcCanBeCalledOutsideClass &&
        this.mrcReturnType === 'None' &&
        this.mrcParameters.length === 0) {
      if (this.getFieldValue('NAME') === 'opmodeStart') {
        this.setFieldValue('opmode_start', FIELD_METHOD_NAME);
      } else if (this.getFieldValue('NAME') === 'opmodePeriodic') {
        this.setFieldValue('opmode_periodic', FIELD_METHOD_NAME);
      } else if (this.getFieldValue('NAME') === 'opmodeEnd') {
        this.setFieldValue('opmode_end', FIELD_METHOD_NAME);
      }
    }
  },
};

export const setup = function () {
  Blockly.Blocks[BLOCK_NAME] = CLASS_METHOD_DEF;
};

export const pythonFromBlock = function (
    block: ClassMethodDefBlock,
    generator: ExtendedPythonGenerator,
) {
  const blocklyName = block.mrcPythonMethodName ? block.mrcPythonMethodName : block.getFieldValue(FIELD_METHOD_NAME);

  // Call generator.getProcedureName so our function name is not a reserved word such as "while".
  const funcName = generator.getProcedureName(blocklyName);

  let xfix1 = '';
  if (generator.STATEMENT_PREFIX) {
    xfix1 += generator.injectId(generator.STATEMENT_PREFIX, block);
  }
  if (generator.STATEMENT_SUFFIX) {
    xfix1 += generator.injectId(generator.STATEMENT_SUFFIX, block);
  }
  if (xfix1) {
    xfix1 = generator.prefixLines(xfix1, generator.INDENT);
  }
  let loopTrap = '';
  if (generator.INFINITE_LOOP_TRAP) {
    loopTrap = generator.prefixLines(
      generator.injectId(generator.INFINITE_LOOP_TRAP, block),
      generator.INDENT,
    );
  }
  let branch = '';
  if (block.getInput(INPUT_STACK)) {
    branch = generator.statementToCode(block, INPUT_STACK);
  }
  let returnValue = '';
  if (block.getInput(INPUT_RETURN)) {
    returnValue = generator.valueToCode(block, INPUT_RETURN, Order.NONE) || '';
  }
  let xfix2 = '';
  if (branch && returnValue) {
    // After executing the function body, revisit this block for the return.
    xfix2 = xfix1;
  }
  if (block.mrcPythonMethodName === INIT_PYTHON_METHOD_NAME) {
    const superInitParameters = generator.getSuperInitParameters();
    branch = generator.INDENT + 'super().__init__(' + superInitParameters + ')\n' +
        generator.generateInitStatements() + branch;
  }
  else if (generator.shouldGenerateSuperCall(blocklyName)) {
    // Special case for methods inherited from the based class: generate the
    // call to the method in the base class.
    branch = generator.INDENT + `super().${blocklyName}()\n` + branch;
  }
  if (returnValue) {
    returnValue = generator.INDENT + 'return ' + returnValue + '\n';
  } else if (!branch) {
    branch = generator.PASS;
  }

  let paramString = 'self';

  if (block.mrcPythonMethodName === INIT_PYTHON_METHOD_NAME) {
    generator.getInitParameterNames().forEach(name => {
      paramString += ', ' + name;
    });
  }

  if (block.mrcParameters.length != 0) {
    block.mrcParameters.forEach(param => {
      paramString += ', ' + param.name;
    });
  }

  let code = 'def ' + funcName + '(' + paramString + ')';
  if (block.mrcReturnType) {
    code += ' -> ' + block.mrcReturnType;
  }
  code += ':\n';

  code +=
      xfix1 +
      loopTrap +
      branch +
      xfix2 +
      returnValue;
  code = generator.scrub_(block, code);
  generator.addClassMethodDefinition(funcName, code);

  // Save the name of the function we just generated so we can use it to create the storageModuleContent.Method.
  // in the getMethod function.
  block.mrcFuncName = funcName;

  return '';
}

/**
 * Returns the methodId of the method defined by the given mrc_class_method_def block JSON, or null
 * if the JSON isn't a mrc_class_method_def block. This is used when blocks are moved from one
 * module to another.
 */
export function getMethodIdFromBlockJson(blockJson: {[key: string]: any}): string | null {
  if (blockJson.type !== BLOCK_NAME || !blockJson.extraState) {
    return null;
  }
  // loadExtraState uses the block id when there is no methodId.
  return (blockJson.extraState as ClassMethodDefExtraState).methodId || blockJson.id || null;
}

// Functions used for creating blocks for the toolbox.

export function createCustomMethodBlock(): toolboxItems.Block {
  const extraState: ClassMethodDefExtraState = {
    canChangeSignature: true,
    canBeCalledWithinClass: true,
    canBeCalledOutsideClass: true,
    returnType: NO_RETURN_VALUE,
    params: [],
  };
  const fields: {[key: string]: any} = {};
  fields[FIELD_METHOD_NAME] = 'my_method';
  return new toolboxItems.Block(BLOCK_NAME, extraState, fields, null);
}

export function createCustomMethodBlockWithReturn(): toolboxItems.Block {
  const extraState: ClassMethodDefExtraState = {
      canChangeSignature: true,
      canBeCalledWithinClass: true,
      canBeCalledOutsideClass: true,
      returnType: UNTYPED_RETURN_VALUE,
      params: [],
  };
  const fields: {[key: string]: any} = {};
  fields[FIELD_METHOD_NAME] = 'my_method_with_return';
  const inputs: {[key: string]: any} = {};
  inputs[INPUT_RETURN] = {
    type: 'input_value',
  };
  return new toolboxItems.Block(BLOCK_NAME, extraState, fields, inputs);
}

/**
 * Returns the block for defining the init method (__init__ in python), or, if the init method is
 * already in the workspace, a button that says so.
 */
export function getInitBlockOrButton(
    workspace: Blockly.WorkspaceSvg,
    methodNamesAlreadyOverridden: string[]): toolboxItems.ContentsType {
  if (methodNamesAlreadyOverridden.includes(INIT_METHOD_NAME)) {
    return createButton(workspace, INIT_METHOD_NAME);
  }
  const extraState: ClassMethodDefExtraState = {
    canChangeSignature: false,
    canBeCalledWithinClass: false,
    canBeCalledOutsideClass: false,
    returnType: NO_RETURN_VALUE,
    params: [],
    pythonMethodName: INIT_PYTHON_METHOD_NAME,
  };
  const fields: {[key: string]: any} = {};
  fields[FIELD_METHOD_NAME] = INIT_METHOD_NAME;
  return new toolboxItems.Block(BLOCK_NAME, extraState, fields, null);
}

/**
 * Returns the blocks for overriding the given methods of the given base class, in the order of
 * methodNames. specialInstanceMethods are methods that aren't in the base class's python data.
 */
export function getBaseClassBlocks(
    workspace: Blockly.WorkspaceSvg, baseClassName: string, methodNames: string[],
    methodNamesAlreadyOverridden: string[],
    specialInstanceMethods: FunctionData[] = []): toolboxItems.ContentsType[] {
  const instanceMethods = [
    ...(getClassData(baseClassName)?.instanceMethods ?? []),
    ...specialInstanceMethods,
  ];
  return getBlocksForInstanceMethods(
      workspace,
      methodNames.flatMap(methodName => instanceMethods.filter(
          functionData => functionData.functionName === methodName)),
      methodNamesAlreadyOverridden);
}

export function getBlocksForInstanceMethods(
    workspace: Blockly.WorkspaceSvg, instanceMethods: FunctionData[],
    methodNamesAlreadyOverridden: string[]): toolboxItems.ContentsType[] {
  const contents: toolboxItems.ContentsType[] = [];
  instanceMethods
      .forEach(functionData => {
          if (methodNamesAlreadyOverridden.includes(functionData.functionName)) {
            contents.push(createButton(workspace, functionData.functionName));
          } else {
            contents.push(createClassMethodDefBlock(functionData));
          }
      });
  return contents;
}

function createClassMethodDefBlock(functionData: FunctionData): toolboxItems.Block {
  const extraState: ClassMethodDefExtraState = {
    canChangeSignature: false,
    canBeCalledWithinClass: false,
    canBeCalledOutsideClass: false,
    returnType: functionData.returnType,
    params: [],
  };
  for (let i = 1; i < functionData.args.length; i++) {
    extraState.params.push({
      name: functionData.args[i].name,
      type: functionData.args[i].type,
    });
  }
  const fields: {[key: string]: any} = {};
  fields[FIELD_METHOD_NAME] = functionData.functionName;
  return new toolboxItems.Block(BLOCK_NAME, extraState, fields, null);
}

function createButton(
    workspace: Blockly.WorkspaceSvg, methodName: string): toolboxItems.Button {
  return createAlreadyOnWorkspaceButton(workspace, methodName, BUTTON_CALLBACK_KEY);
}

/**
 * Returns a toolbox button, styled like a method definition block, for a block that is already
 * on the workspace. The callback for callbackKey should scroll the workspace to that block; the
 * button text it gets is the given text surrounded by non-breakable spaces, which trim removes.
 */
export function createAlreadyOnWorkspaceButton(
    workspace: Blockly.WorkspaceSvg, text: string, callbackKey: string): toolboxItems.Button {
  // Use non-breakable spaces so it looks more like an class method def block.
  const spaces = '\u00A0\u00A0';
  const style = BUTTON_STYLE_PREFIX + workspace.getTheme().name;
  return new toolboxItems.Button(spaces + text + spaces, callbackKey, style);
}

// Misc

export function getMethodsForWithin(
    workspace: Blockly.Workspace,
    methods: storageModuleContent.Method[]): void {
  workspace.getBlocksByType(BLOCK_NAME).forEach(block => {
    const method = (block as ClassMethodDefBlock).getMethodForWithin();
    if (method) {
      methods.push(method);
    }
  });
}

export function getMethodsForOutside(
    workspace: Blockly.Workspace,
    methods: storageModuleContent.Method[]): void {
  workspace.getBlocksByType(BLOCK_NAME).forEach(block => {
    const method = (block as ClassMethodDefBlock).getMethodForOutside();
    if (method) {
      methods.push(method);
    }
  });
}

export function getMethodNamesAlreadyOverriddenInWorkspace(
    workspace: Blockly.Workspace,
    methodNamesAlreadyOverridden: string[]): void {
  workspace.getBlocksByType(BLOCK_NAME).forEach(block => {
    const methodDefBlock = block as ClassMethodDefBlock;
    // If the user cannot change the signature, it means the block defines a method that overrides a baseclass method.
    // That's what we are looking for here.
    if (!methodDefBlock.canChangeSignature()) {
      methodNamesAlreadyOverridden.push(methodDefBlock.getMethodName());
    }
  });
}

export function registerToolboxButton(workspace: Blockly.WorkspaceSvg) {
  workspace.registerButtonCallback(BUTTON_CALLBACK_KEY, function (button) {
    // Scroll the workspace to the block that defines the method. The button text is the method
    // name surrounded by non-breakable spaces, which trim removes.
    const methodName = button.getButtonText().trim();
    const targetWorkspace = button.getTargetWorkspace();
    const block = targetWorkspace.getBlocksByType(BLOCK_NAME).find(block => {
      const methodDefBlock = block as ClassMethodDefBlock;
      return !methodDefBlock.canChangeSignature() && methodDefBlock.getMethodName() === methodName;
    });
    if (block) {
      scrollToBlock(targetWorkspace, block);
    }
  });
}

/**
 * Upgrades the ClassMethodDefBlocks in the given workspace to 0.4.0.
 * This function should only be called when upgrading old projects.
 */
export function upgradeTo_0_4_0(workspace: Blockly.Workspace): void {
  workspace.getBlocksByType(BLOCK_NAME).forEach(block => {
    (block as ClassMethodDefBlock).upgradeTo_0_4_0();
  });
}

/**
 * Upgrades the given mrc_class_method_def block JSON in a robot or mechanism to 2027.1.0, by
 * renaming the inherited method opmode_periodic to enabled_periodic. A method that the user defined
 * is left alone. Returns whether the block was changed.
 * This function should only be called when upgrading old projects.
 */
export function upgradeBlockJsonTo_2027_1_0(blockJson: {[key: string]: any}): boolean {
  if (blockJson.extraState?.canChangeSignature ||
      blockJson.fields?.[FIELD_METHOD_NAME] !== 'opmode_periodic') {
    return false;
  }
  blockJson.fields[FIELD_METHOD_NAME] = ENABLED_PERIODIC_METHOD_NAME;
  return true;
}
