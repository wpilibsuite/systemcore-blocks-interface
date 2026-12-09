// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author lizlooney@google.com (Liz Looney)
 */


import * as Blockly from 'blockly';
import { Order } from 'blockly/python';

import {
    classNameToShowOnBlocks,
    getAllowedTypesForSetCheck,
    getClassData,
    getModuleData,
    getOutputCheck } from './utils/python';
import {
    ArgData,
    ClassData,
    FunctionData,
    LibraryInfo,
    libraryInfoToString,
    ModuleData,
    parseLibraryInfo } from './utils/python_json_types';
import * as outputContainer from './mrc_output_container';
import * as value from './utils/value';
import * as variable from './utils/variable';
import { Editor } from '../editor/editor';
import { ExtendedPythonGenerator } from '../editor/extended_python_generator';
import { CustomDropdownWithoutValidation } from '../fields/FieldDropdown';
import {
    DEFAULT_OPTION_VALUE,
    FieldTypedVariable,
    FieldTypedVariableOrDefault,
    getAllowedVariableTypes } from '../fields/field_typed_variable';
import { createFieldNonEditableText } from '../fields/FieldNonEditableText';
import { MRC_STYLE_FUNCTIONS } from '../themes/styles'
import * as toolboxItems from '../toolbox/items';
import { localizeInstalledLibraryText } from '../libraries/library_i18n';
import { isLibraryPythonModule } from '../libraries/library_registry';
import * as storageModule from '../storage/module';
import * as storageModuleContent from '../storage/module_content';
import { makeOneContents } from '../toolbox/python_data_toolbox';
import { disableBlockBecauseEventsWereRemoved } from './utils/obsolete';
import {
    addLibraryToExtraState,
    getBlockLibrary,
    getMissingLibrary,
    getMissingLibraryWarning } from './utils/library_blocks';


// A block to call a python function.

export const BLOCK_NAME = 'mrc_call_python_function';

export enum FunctionKind {
  BUILT_IN = 'built-in',
  MODULE = 'module',
  STATIC = 'static',
  CONSTRUCTOR = 'constructor',
  INSTANCE = 'instance',
  INSTANCE_VARIABLE = 'instance_variable', // For calling a method on a variable of a specific type.
  INSTANCE_WITHIN = 'instance_within',
  INSTANCE_COMPONENT = 'instance_component',
  INSTANCE_ROBOT = 'instance_robot',
  INSTANCE_MECHANISM = 'instance_mechanism',
  // For firing an event. Events are no longer supported, but blocks that fire events can still be
  // loaded. They are always disabled, show a warning, and don't generate any code.
  EVENT = 'event',
}

const RETURN_TYPE_NONE = 'None';

const INPUT_TITLE = 'TITLE';
const FIELD_MODULE_OR_CLASS_NAME = 'MODULE_OR_CLASS';
const FIELD_FUNCTION_NAME = 'FUNC';
const FIELD_EVENT_NAME = 'EVENT';
const FIELD_COMPONENT_NAME = 'COMPONENT_NAME';
const FIELD_MECHANISM_NAME = 'MECHANISM_NAME';
const FIELD_VARIABLE = 'VAR';

type FunctionArg = {
  name: string,
  type: string,
};

const WARNING_ID_FUNCTION_CHANGED = 'function changed';
const WARNING_ID_EVENTS_REMOVED = 'events removed';

export type CallPythonFunctionBlock = Blockly.Block & CallPythonFunctionMixin;
interface CallPythonFunctionMixin extends CallPythonFunctionMixinType {
  mrcFunctionKind: FunctionKind,
  mrcReturnType: string,
  mrcArgs: FunctionArg[], // Include the self arg only if there is a socket for it.
  mrcTooltip: string,
  mrcImportModule: string,
  mrcActualFunctionName: string,
  mrcMethodId: string,
  mrcComponentId: string,
  mrcComponentName: string,
  mrcEventId: string,
  mrcMechanismId: string,
  mrcComponentClassName: string,
  mrcLibrary: LibraryInfo | null,
  mrcMechanismClassName: string,
  mrcModuleOrClassName: string,
  mrcMapComponentNameToId: {[componentName: string]: string},
  mrcHideOutput: boolean,
  mrcDefaultModuleName: string,
}
type CallPythonFunctionMixinType = typeof CALL_PYTHON_FUNCTION;

/** Extra state for serialising call_python_* blocks. */
type CallPythonFunctionExtraState = {
  /**
   * The kind of function. Must be one of the FunctionKind enum values as a string.
   */
  functionKind: string,
  /**
   * The return type of the function.
   * Use 'None' for no return value.
   * Use '' for an untyped return value.
   */
  returnType: string,
  /**
   * The arguments of the function.
   * For instance methods, args[0].name is the self label and args[0].type is
   * the self type.
   */
  args: FunctionArg[],
  /**
   * Specified for a custom tooltip.
   */
  tooltip?: string,
  /**
   * Specified if an import statement is needed for the generated python code.
   */
  importModule?: string,
  /**
   * Specified if the actual function name is different than the name given in
   * the FIELD_FUNCTION_NAME field.
   */
  actualFunctionName?: string,
  /**
   * The mrcMethodId of the mrc_class_method_def block that declares the method.
   * Specified only if the function kind is INSTANCE_WITHIN, INSTANCE_ROBOT, or INSTANCE_MECHANISM
   */
  methodId?: string,
  /**
   * The mrcComponentId of the mrc_component block that adds the component to the robot or a mechanism.
   * Specified only if the function kind is INSTANCE_COMPONENT.
   */
  componentId?: string,
  /**
   * The mrcEventId of the mrc_event block that defined the event.
   * Specified only if the function kind is EVENT, which is no longer supported.
   */
  eventId?: string,
  /**
   * The mrcMechanismId of the mrc_mechanism block that adds the mechanism to the robot.
   * Specified only if the function kind is INSTANCE_MECHANISM, or INSTANCE_COMPONENT if the
   * component belongs to a mechanism.
   */
  mechanismId?: string,
  /**
   * The component name. Specified only if the function kind is INSTANCE_COMPONENT.
   */
  componentName?: string,
  /**
   * The component class name. Specified only if the function kind is INSTANCE_COMPONENT.
   */
  componentClassName?: string,
  /**
   * The third party library that the called function comes from, as name@version (see
   * libraryInfoToString). Specified only if the function comes from a library: for
   * INSTANCE_COMPONENT, the library of the component class, and for MODULE, STATIC, CONSTRUCTOR,
   * INSTANCE, and INSTANCE_VARIABLE, the library that provides the module or class. It is saved
   * so that the user can be told which library to install if it isn't installed.
   */
  library?: string,
  /**
   * The mechanism class name. Specified only if the function kind is INSTANCE_MECHANISM.
   */
  mechanismClassName?: string,
  /**
   * The module or class name. Specified only if the function kind is MODULE, STATIC, CONSTRUCTOR,
   * INSTANCE, or INSTANCE_VARIABLE. For INSTANCE_VARIABLE, it is also the type of the variable.
   */
  moduleOrClassName?: string,
  /**
   * Whether the user has chosen to hide the output of a function that returns a value.
   * Specified only if the output is hidden.
   */
  hideOutput?: boolean,
  /**
   * The module whose function is called when the default option is chosen in the variable
   * dropdown. Specified only if the function kind is INSTANCE_VARIABLE and the module has a
   * function with the same name and arguments as the method.
   */
  defaultModuleName?: string,
}

const CALL_PYTHON_FUNCTION = {
  /**
   * Block initialization.
   */
  init: function(this: CallPythonFunctionBlock): void {
    this.mrcLibrary = null;
    this.setStyle(MRC_STYLE_FUNCTIONS);
    this.setTooltip(() => {
      this.updateComponentIdAndName();
      let tooltip: string;
      switch (this.mrcFunctionKind) {
        case FunctionKind.BUILT_IN: {
          const functionName = this.getFieldValue(FIELD_FUNCTION_NAME);
          tooltip = Blockly.Msg.CALL_BUILTIN_FUNCTION_TOOLTIP;
          tooltip = tooltip.replace('{{functionName}}', functionName);
          break;
        }
        case FunctionKind.MODULE: {
          const moduleName = this.mrcModuleOrClassName;
          const functionName = this.getFieldValue(FIELD_FUNCTION_NAME);
          tooltip = Blockly.Msg.CALL_MODULE_FUNCTION_TOOLTIP;
          tooltip = tooltip
              .replace('{{moduleName}}', moduleName)
              .replace('{{functionName}}', functionName);
          break;
        }
        case FunctionKind.STATIC: {
          const className = this.mrcModuleOrClassName;
          const functionName = this.getFieldValue(FIELD_FUNCTION_NAME);
          tooltip = Blockly.Msg.CALL_STATIC_METHOD_TOOLTIP;
          tooltip = tooltip
              .replace('{{className}}', className)
              .replace('{{functionName}}', functionName);
          break;
        }
        case FunctionKind.CONSTRUCTOR: {
          const className = this.mrcModuleOrClassName;
          tooltip = Blockly.Msg.CALL_CONSTRUCTOR_TOOLTIP;
          tooltip = tooltip.replace('{{className}}', className);
          break;
        }
        case FunctionKind.INSTANCE:
        case FunctionKind.INSTANCE_VARIABLE: {
          if (this.usesDefaultModule()) {
            tooltip = Blockly.Msg.CALL_MODULE_FUNCTION_TOOLTIP;
            tooltip = tooltip
                .replace('{{moduleName}}', this.mrcDefaultModuleName)
                .replace('{{functionName}}', this.getFieldValue(FIELD_FUNCTION_NAME));
            break;
          }
          const className = this.mrcModuleOrClassName;
          const functionName = this.getFieldValue(FIELD_FUNCTION_NAME);
          tooltip = Blockly.Msg.CALL_INSTANCE_METHOD_TOOLTIP;
          tooltip = tooltip
              .replace('{{className}}', className)
              .replace('{{functionName}}', functionName);
          break;
        }
        case FunctionKind.INSTANCE_WITHIN: {
          const functionName = this.getFieldValue(FIELD_FUNCTION_NAME);
          tooltip = Blockly.Msg.CALL_INSTANCE_METHOD_WITHIN_TOOLTIP;
          tooltip = tooltip.replace('{{functionName}}', functionName);
          break;
        }
        case FunctionKind.EVENT: {
          const eventName = this.getFieldValue(FIELD_EVENT_NAME);
          tooltip = Blockly.Msg.FIRE_EVENT_TOOLTIP;
          tooltip = tooltip.replace('{{eventName}}', eventName);
          break;
        }
        case FunctionKind.INSTANCE_COMPONENT: {
          const className = this.mrcComponentClassName;
          const functionName = this.getFieldValue(FIELD_FUNCTION_NAME);
          if (this.mrcMechanismId) {
            tooltip = Blockly.Msg.CALL_MECHANISM_COMPONENT_INSTANCE_METHOD_TOOLTIP;
            tooltip = tooltip
                .replace('{{className}}', className)
                .replace('{{functionName}}', functionName)
                .replace('{{componentName}}', this.getFieldValue(FIELD_COMPONENT_NAME))
                .replace('{{mechanismName}}', this.getFieldValue(FIELD_MECHANISM_NAME));
          } else {
            tooltip = Blockly.Msg.CALL_COMPONENT_INSTANCE_METHOD_TOOLTIP;
            tooltip = tooltip
                .replace('{{className}}', className)
                .replace('{{functionName}}', functionName)
                .replace('{{componentName}}', this.getFieldValue(FIELD_COMPONENT_NAME));
          }
          break;
        }
        case FunctionKind.INSTANCE_ROBOT: {
          const functionName = this.getFieldValue(FIELD_FUNCTION_NAME);
          tooltip = Blockly.Msg.CALL_ROBOT_INSTANCE_METHOD_TOOLTIP;
          tooltip = tooltip.replace('{{functionName}}', functionName);
          break;
        }
        case FunctionKind.INSTANCE_MECHANISM: {
          const className = this.mrcMechanismClassName;
          const functionName = this.getFieldValue(FIELD_FUNCTION_NAME);
          tooltip = Blockly.Msg.CALL_MECHANISM_INSTANCE_METHOD_TOOLTIP;
          tooltip = tooltip
              .replace('{{className}}', className)
              .replace('{{functionName}}', functionName)
              .replace('{{mechanismName}}', this.getFieldValue(FIELD_MECHANISM_NAME));
          break;
        }
        default:
          throw new Error('mrcFunctionKind has unexpected value: ' + this.mrcFunctionKind)
      }
      const funcTooltip = localizeInstalledLibraryText(this.mrcTooltip);
      if (funcTooltip) {
        tooltip += '\n\n' + funcTooltip;
      }
      return tooltip;
    });
  },
  /**
   * Returns the state of this block as a JSON serializable object.
   */
  saveExtraState: function(
      this: CallPythonFunctionBlock): CallPythonFunctionExtraState {
    this.updateComponentIdAndName();
    const extraState: CallPythonFunctionExtraState = {
      functionKind: this.mrcFunctionKind,
      returnType: this.mrcReturnType,
      args: [],
    };
    if (this.mrcArgs){
      this.mrcArgs.forEach((arg) => {
        extraState.args.push({
          name: arg.name,
          type: arg.type,
        });
      });
    }
    if (this.mrcTooltip) {
      extraState.tooltip = this.mrcTooltip;
    }
    if (this.mrcImportModule) {
      extraState.importModule = this.mrcImportModule;
    }
    if (this.mrcActualFunctionName) {
      extraState.actualFunctionName = this.mrcActualFunctionName;
    }
    if (this.mrcMethodId) {
      extraState.methodId = this.mrcMethodId;
    }
    if (this.mrcComponentId) {
      extraState.componentId = this.mrcComponentId;
    }
    if (this.mrcFunctionKind == FunctionKind.INSTANCE_COMPONENT) {
      extraState.componentName = this.getFieldValue(FIELD_COMPONENT_NAME);
    }
    if (this.mrcEventId) {
      extraState.eventId = this.mrcEventId;
    }
    if (this.mrcMechanismId) {
      extraState.mechanismId = this.mrcMechanismId;
    }
    if (this.mrcComponentClassName) {
      extraState.componentClassName = this.mrcComponentClassName;
    }
    const libraryPythonName = this.getLibraryPythonName();
    if (libraryPythonName) {
      this.mrcLibrary = getBlockLibrary(libraryPythonName, this.mrcLibrary);
    }
    if (this.mrcLibrary) {
      extraState.library = libraryInfoToString(this.mrcLibrary);
    }
    if (this.mrcMechanismClassName) {
      extraState.mechanismClassName = this.mrcMechanismClassName;
    }
    if (this.mrcModuleOrClassName) {
      extraState.moduleOrClassName = this.mrcModuleOrClassName;
    }
    if (this.mrcHideOutput) {
      extraState.hideOutput = true;
    }
    if (this.mrcDefaultModuleName) {
      extraState.defaultModuleName = this.mrcDefaultModuleName;
    }
    return extraState;
  },
  /**
   * Applies the given state to this block.
   */
  loadExtraState: function(
      this: CallPythonFunctionBlock,
      extraState: CallPythonFunctionExtraState
  ): void {
    this.mrcFunctionKind = extraState.functionKind as FunctionKind;
    this.mrcReturnType = extraState.returnType;
    this.mrcArgs = [];
    extraState.args.forEach((arg) => {
      this.mrcArgs.push({
        name: arg.name,
        type: arg.type,
      });
    });
    this.mrcTooltip = extraState.tooltip ? extraState.tooltip : '';
    this.mrcImportModule = extraState.importModule ? extraState.importModule : '';
    this.mrcActualFunctionName = extraState.actualFunctionName ? extraState.actualFunctionName : '';
    this.mrcMethodId = extraState.methodId ? extraState.methodId : '';
    this.mrcComponentId = extraState.componentId ? extraState.componentId : '';
    this.mrcComponentName = extraState.componentName ? extraState.componentName : '';
    this.mrcEventId = extraState.eventId ? extraState.eventId : '';
    this.mrcMechanismId = extraState.mechanismId ? extraState.mechanismId : '';
    this.mrcComponentClassName = extraState.componentClassName ? extraState.componentClassName : '';
    this.mrcLibrary = extraState.library ? parseLibraryInfo(extraState.library) : null;
    this.mrcMechanismClassName = extraState.mechanismClassName ? extraState.mechanismClassName : '';
    this.mrcModuleOrClassName = extraState.moduleOrClassName ? extraState.moduleOrClassName : '';
    this.mrcHideOutput = extraState.hideOutput === true;
    this.mrcDefaultModuleName = extraState.defaultModuleName ? extraState.defaultModuleName : '';
    // mrcMapComponentNameToId will be filled during checkBlock.
    this.mrcMapComponentNameToId = {};
    this.updateBlock_();
    if (this.mrcFunctionKind === FunctionKind.EVENT) {
      disableBlockBecauseEventsWereRemoved(this);
    }
  },
  /**
   * Update the block to reflect the newly loaded extra state.
   */
  updateBlock_: function(this: CallPythonFunctionBlock): void {
    // A function that doesn't return a value never has an output plug. A function that does
    // return a value has an output plug unless the user has hidden it with the mutator.
    const showOutput = this.mrcReturnType !== RETURN_TYPE_NONE && !this.mrcHideOutput;
    if (showOutput !== !!this.outputConnection) {
      // The shape of the block is changing. Disconnect it from any block it is attached to
      // because the connections it is using are about to be removed.
      // If it is in a stack of statements, heal the stack so the blocks after it move up.
      // If it is plugged into an input, don't heal: healing would move the block attached to
      // its first input into the parent's input, instead of leaving it attached to this block.
      this.unplug(!this.outputConnection);
    }
    if (showOutput) {
      // Set the output plug.
      this.setPreviousStatement(false, null);
      this.setNextStatement(false, null);
      const outputCheck = getOutputCheck(this.mrcReturnType);
      if (outputCheck) {
        this.setOutput(true, outputCheck);
      } else {
        this.setOutput(true);
      }
    } else {
      // No output plug.
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setOutput(false);
    }
    this.updateMutator_();

    if (!this.getInput(INPUT_TITLE)) {
      // Add the dummy input.
      switch (this.mrcFunctionKind) {
        case FunctionKind.BUILT_IN:
          this.appendDummyInput(INPUT_TITLE)
              .appendField(Blockly.Msg.CALL)
              .appendField(createFieldNonEditableText(''), FIELD_FUNCTION_NAME);
          break;
        case FunctionKind.MODULE:
          this.appendDummyInput(INPUT_TITLE)
              .appendField(Blockly.Msg.CALL)
              .appendField(createFieldNonEditableText(''), FIELD_MODULE_OR_CLASS_NAME)
              .appendField('.')
              .appendField(createFieldNonEditableText(''), FIELD_FUNCTION_NAME);
          break;
        case FunctionKind.STATIC:
          this.appendDummyInput(INPUT_TITLE)
              .appendField(Blockly.Msg.CALL)
              .appendField(createFieldNonEditableText(''), FIELD_MODULE_OR_CLASS_NAME)
              .appendField('.')
              .appendField(createFieldNonEditableText(''), FIELD_FUNCTION_NAME);
          break;
        case FunctionKind.CONSTRUCTOR:
          this.appendDummyInput(INPUT_TITLE)
              .appendField(Blockly.Msg.CREATE)
              .appendField(createFieldNonEditableText(''), FIELD_MODULE_OR_CLASS_NAME);
          break;
        case FunctionKind.INSTANCE:
          this.appendDummyInput(INPUT_TITLE)
              .appendField(Blockly.Msg.CALL)
              .appendField(createFieldNonEditableText(''), FIELD_MODULE_OR_CLASS_NAME)
              .appendField('.')
              .appendField(createFieldNonEditableText(''), FIELD_FUNCTION_NAME);
          break;
        case FunctionKind.INSTANCE_VARIABLE:
          // For the object, use a dropdown of the variables in this module whose type is the class.
          this.appendDummyInput(INPUT_TITLE)
              .appendField(Blockly.Msg.CALL)
              .appendField(
                  // If there is a default module, the dropdown also has the default option.
                  this.mrcDefaultModuleName
                      ? new FieldTypedVariableOrDefault(this.mrcModuleOrClassName)
                      : new FieldTypedVariable(this.mrcModuleOrClassName),
                  FIELD_VARIABLE)
              .appendField('.')
              .appendField(createFieldNonEditableText(''), FIELD_FUNCTION_NAME);
          break;
        case FunctionKind.INSTANCE_WITHIN: {
          const input = this.getInput(INPUT_TITLE);
          if (!input) {
            this.appendDummyInput(INPUT_TITLE)
                .appendField(Blockly.Msg.CALL)
                .appendField(createFieldNonEditableText(''), FIELD_FUNCTION_NAME);
          }
          break;
        }
        case FunctionKind.EVENT: {
          const input = this.getInput(INPUT_TITLE);
          if (!input) {
            this.appendDummyInput(INPUT_TITLE)
                .appendField(Blockly.Msg.FIRE)
                .appendField(createFieldNonEditableText(''), FIELD_EVENT_NAME);
          }
          break;
        }
        case FunctionKind.INSTANCE_COMPONENT: {
          const titleInput = this.appendDummyInput(INPUT_TITLE)
              .appendField(Blockly.Msg.CALL);
          if (this.mrcMechanismId) {
            titleInput
                .appendField(createFieldNonEditableText(''), FIELD_MECHANISM_NAME)
                .appendField('.');
          }
          // For the component name field, use a dropdown where the user can choose between different
          // components of the same type. For example, they can easily switch from a motor component name
          // "left_motor" to a motor component named "right_motor".
          const dropdown: Blockly.Field = new CustomDropdownWithoutValidation(this.getComponentNameMenuGenerator());
          titleInput
              .appendField(dropdown, FIELD_COMPONENT_NAME)
              .appendField('.')
              .appendField(createFieldNonEditableText(''), FIELD_FUNCTION_NAME);
          break;
        }
        case FunctionKind.INSTANCE_ROBOT: {
          this.appendDummyInput(INPUT_TITLE)
              .appendField(Blockly.Msg.CALL)
              .appendField(createFieldNonEditableText(Blockly.Msg.ROBOT_LOWER_CASE))
              .appendField('.')
              .appendField(createFieldNonEditableText(''), FIELD_FUNCTION_NAME);
          break;
        }
        case FunctionKind.INSTANCE_MECHANISM: {
          this.appendDummyInput(INPUT_TITLE)
              .appendField(Blockly.Msg.CALL)
              .appendField(createFieldNonEditableText(''), FIELD_MECHANISM_NAME)
              .appendField('.')
              .appendField(createFieldNonEditableText(''), FIELD_FUNCTION_NAME);
          break;
        }
        default:
          throw new Error('mrcFunctionKind has unexpected value: ' + this.mrcFunctionKind)
      }
    }

    // Update input sockets for the arguments.
    for (let i = 0; i < this.mrcArgs.length; i++) {
      const argName = this.mrcArgs[i].name;
      let argInput = this.getInput('ARG' + i);
      const argField = this.getField('ARGNAME' + i);
      if (argInput && argField) {
        // Ensure argument name is up to date. No need to fire a change event.
        Blockly.Events.disable();
        try {
          argField.setValue(argName);
        } finally {
          Blockly.Events.enable();
        }
      } else {
        // Add new input.
        argInput = this.appendValueInput('ARG' + i)
            .setAlign(Blockly.inputs.Align.RIGHT)
            .appendField(argName, 'ARGNAME' + i);
      }
      if (this.mrcArgs[i].type) {
        argInput.setCheck(getAllowedTypesForSetCheck(this.mrcArgs[i].type));
      }
    }
    // Remove deleted inputs.
    for (let i = this.mrcArgs.length; this.getInput('ARG' + i); i++) {
      this.removeInput('ARG' + i);
    }
  },
  getComponentNameMenuGenerator: function(this: CallPythonFunctionBlock): Blockly.MenuGeneratorFunction {
    const menuGenerator: Blockly.MenuGeneratorFunction = () => {
      const options: Blockly.MenuOption[] = [];
      for (const componentName in this.mrcMapComponentNameToId) {
        options.push([componentName, componentName]);
      }
      if (options.length > 0) {
        return options;
      }

      // Fall back on basic default options.
      return [[this.mrcComponentName, this.mrcComponentName]];
    };
    return menuGenerator;
  },
  updateComponentNameMenu: function(this: CallPythonFunctionBlock): void {
    const field = this.getField(FIELD_COMPONENT_NAME) as Blockly.FieldDropdown | null;
    // Call getOptions with false for useCache so it will refetch the menu items from our generator.
    field?.getOptions(false);
  },
  /**
   * Adds or removes the mutator that lets the user show or hide the output. Only a function
   * that returns a value has the mutator.
   */
  updateMutator_: function(this: CallPythonFunctionBlock): void {
    if (!this.rendered || this.isInFlyout) {
      // Blocks in a headless workspace don't have icons and blocks in a flyout don't need the
      // mutator. The block gets the mutator when it is dragged out of the flyout.
      return;
    }
    // Block.setMutator is defined as setMutator(_mutator: MutatorIcon) and BlockSvg.setMutator
    // is defined as setMutator(mutator: MutatorIcon | null).
    // Therefore, to call setMutator(null), this must be casted to BlockSvg.
    const blockSvg = this as unknown as Blockly.BlockSvg;
    const hasMutator = this.getIcon(Blockly.icons.IconType.MUTATOR) !== undefined;
    if (this.mrcReturnType !== RETURN_TYPE_NONE) {
      // Don't replace an existing mutator. That would dispose of the mutator's bubble while the
      // user has it open.
      if (!hasMutator) {
        blockSvg.setMutator(outputContainer.getMutatorIcon(blockSvg));
      }
    } else if (hasMutator) {
      blockSvg.setMutator(null);
    }
  },
  /**
   * Populates the mutator's dialog with this block's components.
   */
  decompose: function(
      this: CallPythonFunctionBlock,
      workspace: Blockly.Workspace
  ): outputContainer.OutputContainerBlock {
    return outputContainer.createMutatorBlocks(workspace, !this.mrcHideOutput);
  },
  /**
   * Reconfigures this block based on the mutator dialog's components.
   */
  compose: function(this: CallPythonFunctionBlock, containerBlock: Blockly.Block): void {
    if (containerBlock.type !== outputContainer.OUTPUT_CONTAINER_BLOCK_NAME) {
      throw new Error('compose: containerBlock.type should be ' +
          outputContainer.OUTPUT_CONTAINER_BLOCK_NAME);
    }
    const outputContainerBlock = containerBlock as outputContainer.OutputContainerBlock;
    this.mrcHideOutput = !outputContainerBlock.getShowOutput();
    this.updateBlock_();
  },
  updateComponentIdAndName: function(this: CallPythonFunctionBlock): void {
    // Since the user may have chosen a different component name from the dropdown, we need to get
    // the name and id of the component that the user has chosen.
    if (this.mrcFunctionKind === FunctionKind.INSTANCE_COMPONENT) {
      this.mrcComponentName = this.getFieldValue(FIELD_COMPONENT_NAME);
      if (this.mrcComponentName in this.mrcMapComponentNameToId) {
        this.mrcComponentId = this.mrcMapComponentNameToId[this.mrcComponentName];
      }
    }
  },
  renameMethodCaller: function(this: CallPythonFunctionBlock, id: string, newName: string): void {
    // renameMethodCaller is called when a component, mechanism, or method block in the same
    // module is modified.
    switch (this.mrcFunctionKind) {
      case FunctionKind.INSTANCE_WITHIN:
        if (id === this.mrcMethodId) {
          this.setFieldValue(newName, FIELD_FUNCTION_NAME);
          // mrcActualFunctionName does not need to be updated because it is not used for INSTANCE_WITHIN.
        }
        break;
      case FunctionKind.INSTANCE_COMPONENT:
        this.updateComponentIdAndName();

        // Update mrcMapComponentNameToId.
        let oldName: string | null = null;
        for (const [mappedName, mappedId] of Object.entries(this.mrcMapComponentNameToId)) {
          if (mappedId === id) {
            oldName = mappedName;
            break;
          }
        }
        if (oldName) {
          delete this.mrcMapComponentNameToId[oldName];
          this.mrcMapComponentNameToId[newName] = id;
          this.updateComponentNameMenu();
        }

        if (id === this.mrcComponentId) {
          this.setFieldValue(newName, FIELD_COMPONENT_NAME);
        }
        if (this.mrcMechanismId) {
          if (id === this.mrcMechanismId) {
            this.setFieldValue(newName, FIELD_MECHANISM_NAME);
          }
        }
        break;
      case FunctionKind.INSTANCE_ROBOT:
        if (id === this.mrcMethodId) {
          this.setFieldValue(newName, FIELD_FUNCTION_NAME);
        }
        break;
      case FunctionKind.INSTANCE_MECHANISM:
        if (id === this.mrcMethodId) {
          this.setFieldValue(newName, FIELD_FUNCTION_NAME);
        } else if (id === this.mrcMechanismId) {
          this.setFieldValue(newName, FIELD_MECHANISM_NAME);
        }
        break;
    }
  },
  mutateMethodCaller: function(
      this: CallPythonFunctionBlock,
      method: storageModuleContent.Method
  ): void {
    // mutateMethodCaller is called when the method definition block in the same module is modified.
    if (this.mrcFunctionKind === FunctionKind.INSTANCE_WITHIN) {
      this.mrcReturnType = method.returnType;
      this.mrcArgs = [];
      // We don't include the arg for the self argument because we don't need a socket for it.
      for (let i = 1; i < method.args.length; i++) {
        this.mrcArgs.push({
          name: method.args[i].name,
          type: method.args[i].type,
        });
      }
    }
    this.updateBlock_();
  },
  getComponents: function(this: CallPythonFunctionBlock, editor: Editor): storageModuleContent.Component[] {
    // Get the list of components whose type matches this.mrcComponentClassName.
    const components: storageModuleContent.Component[] = [];
    let componentsToConsider: storageModuleContent.Component[] = [];
    if (this.mrcMechanismId) {
      // Only consider components that belong to the mechanism.
      // this.mrcMechanismId is the mechanismId from the MechanismInRobot.
      // We need to get the MechanismInRobot with that id, then get the mechanism, and then get
      // the public components defined in that mechanism.
      for (const mechanismInRobot of editor.getMechanismsFromRobot()) {
        if (mechanismInRobot.mechanismId === this.mrcMechanismId) {
          for (const mechanism of editor.getMechanisms()) {
            if (mechanism.moduleId === mechanismInRobot.moduleId) {
              componentsToConsider = editor.getComponentsFromMechanism(mechanism);
              break;
            }
          }
          break;
        }
      }
    } else if (editor.getModuleType() === storageModule.ModuleType.MECHANISM) {
      // Only consider components (regular and private) in the current workspace.
      componentsToConsider = editor.getAllComponentsFromWorkspace();
    } else {
      // Only consider components in the robot.
      componentsToConsider = editor.getComponentsFromRobot();
    }
    componentsToConsider.forEach(component => {
      if (component.className === this.mrcComponentClassName) {
        components.push(component);
      }
    });
    return components;
  },

  /**
   * mrcOnModuleCurrent is called for each CallPythonFunctionBlock when the module becomes the current module.
   */
  mrcOnModuleCurrent: function(this: CallPythonFunctionBlock, editor: Editor): void {
    this.checkFunction(editor);
  },
  /**
   * mrcOnLoad is called for each CallPythonFunctionBlock when the blocks are loaded in the blockly
   * workspace.
   */
  mrcOnLoad: function(this: CallPythonFunctionBlock, editor: Editor): void {
    this.checkFunction(editor);
  },
  /**
   * mrcOnCreate is called for each CallPythonFunctionBlock when it is created.
   */
  mrcOnCreate: function(this: CallPythonFunctionBlock, editor: Editor): void {
    this.checkFunction(editor);
  },
  /**
   * mrcOnChange is called for each CallPythonFunctionBlock when it is changed.
   */
  mrcOnChange: function(this: CallPythonFunctionBlock, editor: Editor, blockChangeEvent: Blockly.Events.BlockChange): void {
    if (blockChangeEvent.element === 'field' &&
        (blockChangeEvent.name === FIELD_COMPONENT_NAME || blockChangeEvent.name === FIELD_VARIABLE)) {
      this.checkFunction(editor);
    }
  },
  /**
   * mrcOnVariableTypeChange is called for each CallPythonFunctionBlock when the type of a variable
   * that it uses is changed.
   */
  mrcOnVariableTypeChange: function(this: CallPythonFunctionBlock, editor: Editor): void {
    this.checkFunction(editor);
  },
  /**
   * checkFunction checks the block, updates it, and/or adds a warning balloon if necessary.
   * It is called from mrcOnModuleCurrent, mrcOnLoad, mrcOnCreate, mrcOnChange, and
   * mrcOnVariableTypeChange above.
   */
  checkFunction: function(this: CallPythonFunctionBlock, editor: Editor): void {
    if (this.mrcFunctionKind === FunctionKind.EVENT) {
      this.setWarningText(Blockly.Msg.FIRE_EVENT_EVENTS_REMOVED, WARNING_ID_EVENTS_REMOVED);
      const icon = this.getIcon(Blockly.icons.IconType.WARNING);
      if (icon) {
        icon.setBubbleVisible(true);
      }
      return;
    }

    const warnings: string[] = [];

    const libraryPythonName = this.getLibraryPythonName();
    if (libraryPythonName) {
      this.mrcLibrary = getBlockLibrary(libraryPythonName, this.mrcLibrary);
    }

    switch (this.mrcFunctionKind) {
      case FunctionKind.MODULE:
        this.checkModuleFunction(warnings);
        break;
      case FunctionKind.STATIC:
        this.checkStaticMethod(warnings);
        break;
      case FunctionKind.CONSTRUCTOR:
        this.checkConstructor(warnings);
        break;
      case FunctionKind.INSTANCE:
        this.checkInstanceMethod(warnings);
        break;
      case FunctionKind.INSTANCE_VARIABLE:
        // The self argument is chosen with the variable dropdown, so the block doesn't have it.
        this.checkInstanceMethod(warnings, false);
        if (this.mrcDefaultModuleName) {
          this.checkDefaultModuleFunction(warnings);
        }
        this.checkVariableType(warnings);
        break;
      case FunctionKind.INSTANCE_WITHIN:
        this.checkInstanceMethodWithin(editor, warnings);
        break;
      case FunctionKind.INSTANCE_COMPONENT:
        this.checkComponentInstanceMethod(editor, warnings);
        break;
      case FunctionKind.INSTANCE_ROBOT:
        this.checkRobotInstanceMethod(editor, warnings);
        break;
      case FunctionKind.INSTANCE_MECHANISM:
        this.checkMechanismInstanceMethod(editor, warnings);
        break;
    }
    const missingLibrary = libraryPythonName ? this.mrcGetMissingLibrary() : null;
    if (missingLibrary) {
      // The module or class can't be found because its library isn't installed, so say that
      // instead.
      warnings.splice(0, warnings.length, getMissingLibraryWarning(missingLibrary));
    }

    if (warnings.length) {
      // Add a warnings to the block.
      const warningText = warnings.join('\n\n');
      this.setWarningText(warningText, WARNING_ID_FUNCTION_CHANGED);
      const icon = this.getIcon(Blockly.icons.IconType.WARNING);
      if (icon) {
        icon.setBubbleVisible(true);
      }
      if (this.rendered) {
        (this as unknown as Blockly.BlockSvg).bringToFront();
      }
    } else {
      // Clear the existing warning on the block.
      this.setWarningText(null, WARNING_ID_FUNCTION_CHANGED);
    }
  },
  /**
   * Returns the python module or class name whose library this block comes from, or '' if this
   * block doesn't call python code from a module or class. Component methods are handled
   * separately, using the library of the component class.
   */
  getLibraryPythonName: function(this: CallPythonFunctionBlock): string {
    switch (this.mrcFunctionKind) {
      case FunctionKind.MODULE:
      case FunctionKind.STATIC:
      case FunctionKind.CONSTRUCTOR:
      case FunctionKind.INSTANCE:
      case FunctionKind.INSTANCE_VARIABLE:
        return this.mrcModuleOrClassName || this.mrcDefaultModuleName;
      default:
        return '';
    }
  },
  /**
   * mrcGetMissingLibrary is called by the editor to find the libraries that need to be installed.
   * Returns the library that this block comes from if it is known and the library isn't
   * installed, otherwise null. For a component method, that is when the component class doesn't
   * exist.
   */
  mrcGetMissingLibrary: function(this: CallPythonFunctionBlock): LibraryInfo | null {
    if (this.mrcFunctionKind === FunctionKind.INSTANCE_COMPONENT) {
      return this.mrcLibrary && !getClassData(this.mrcComponentClassName) ? this.mrcLibrary : null;
    }
    return getMissingLibrary(this.getLibraryPythonName(), this.mrcLibrary);
  },
  checkModuleFunction: function(this: CallPythonFunctionBlock, warnings: string[]): void {
    // If this block is calling a module function, check whether the module and function still
    // exist. If the module or function doesn't exist, put a visible warning on this block.
    const moduleName = this.mrcModuleOrClassName;
    const moduleData = getModuleData(moduleName);
    if (moduleData) {
      let foundFunction = false;
      const blockFunctionName = this.getFieldValue(FIELD_FUNCTION_NAME);
      for (const functionData of moduleData.functions) {
        if (blockFunctionName === functionData.functionName &&
            blockArgsMatchFunctionDataArgs(this.mrcArgs, functionData)) {
          foundFunction = true;
          break;
        }
      }
      if (!foundFunction) {
        warnings.push(Blockly.Msg.WARNING_CALL_MODULE_FUNCTION_MISSING_FUNCTION);
      }
    } else if (!isLibraryPythonModule(moduleName)) {
      // Third party libraries don't provide data about their python code, so if the module
      // belongs to an installed library, assume it exists.
      warnings.push(Blockly.Msg.WARNING_CALL_MODULE_FUNCTION_MISSING_MODULE);
    }
  },
  checkStaticMethod: function(this: CallPythonFunctionBlock, warnings: string[]): void {
    // If this block is calling a static method, check whether the class and method still
    // exist. If the class or method doesn't exist, put a visible warning on this block.
    const className = this.mrcModuleOrClassName;
    const classData = getClassData(className);
    if (classData) {
      let foundFunction = false;
      const blockFunctionName = this.getFieldValue(FIELD_FUNCTION_NAME);
      for (const functionData of classData.staticMethods) {
        if (blockFunctionName === functionData.functionName &&
            blockArgsMatchFunctionDataArgs(this.mrcArgs, functionData)) {
          foundFunction = true;
          break;
        }
      }
      if (!foundFunction) {
        warnings.push(Blockly.Msg.WARNING_CALL_STATIC_METHOD_MISSING_METHOD);
      }
    } else if (!isLibraryPythonModule(className)) {
      // Third party libraries don't provide data about their python code, so if the module
      // belongs to an installed library, assume it exists.
      warnings.push(Blockly.Msg.WARNING_CALL_STATIC_METHOD_MISSING_CLASS);
    }
  },
  checkConstructor: function(this: CallPythonFunctionBlock, warnings: string[]): void {
    // If this block is calling a constructor defined in a class, check whether the class and
    // constructor still exist.
    // If the class or constructor doesn't exist, put a visible warning on this block.
   const className = this.mrcModuleOrClassName;
    const classData = getClassData(className);
    if (classData) {
      let foundFunction = false;
      for (const functionData of classData.constructors) {
        if (blockArgsMatchFunctionDataArgs(this.mrcArgs, functionData)) {
          foundFunction = true;
          break;
        }
      }
      if (!foundFunction) {
        warnings.push(Blockly.Msg.WARNING_CALL_CONSTRUCTOR_MISSING_CONSTRUCTOR);
      }
    } else if (!isLibraryPythonModule(className)) {
      // Third party libraries don't provide data about their python code, so if the module
      // belongs to an installed library, assume it exists.
      warnings.push(Blockly.Msg.WARNING_CALL_CONSTRUCTOR_MISSING_CLASS);
    }
  },
  checkInstanceMethod: function(
      this: CallPythonFunctionBlock, warnings: string[], blockHasSelfArg: boolean = true): void {
    // If this block is calling a class method, check whether the class and method still exist.
    // If the class or method doesn't exist, put a visible warning on this block.
    // If blockHasSelfArg is false, the block's args don't include self, so self is left out of
    // the args it is compared with.
   const className = this.mrcModuleOrClassName;
    const classData = getClassData(className);
    if (classData) {
      let foundFunction = false;
      const blockFunctionName = this.getFieldValue(FIELD_FUNCTION_NAME);
      for (const functionData of classData.instanceMethods) {
        const functionDataToMatch = blockHasSelfArg
            ? functionData
            : {...functionData, args: functionData.args.slice(1)};
        if (blockFunctionName === functionData.functionName &&
            blockArgsMatchFunctionDataArgs(this.mrcArgs, functionDataToMatch)) {
          foundFunction = true;
          break;
        }
      }
      if (!foundFunction) {
        warnings.push(Blockly.Msg.WARNING_CALL_INSTANCE_METHOD_MISSING_METHOD);
      }
    } else if (!isLibraryPythonModule(className)) {
      // Third party libraries don't provide data about their python code, so if the module
      // belongs to an installed library, assume it exists.
      warnings.push(Blockly.Msg.WARNING_CALL_INSTANCE_METHOD_MISSING_CLASS);
    }
  },
  checkDefaultModuleFunction: function(this: CallPythonFunctionBlock, warnings: string[]): void {
    // If this block can call a function in the default module, check whether the module and
    // function still exist.
    const moduleData = getModuleData(this.mrcDefaultModuleName);
    if (moduleData) {
      const blockFunctionName = this.getFieldValue(FIELD_FUNCTION_NAME);
      const foundFunction = moduleData.functions.some(functionData =>
          blockFunctionName === functionData.functionName &&
          blockArgsMatchFunctionDataArgs(this.mrcArgs, functionData));
      if (!foundFunction) {
        warnings.push(Blockly.Msg.WARNING_CALL_MODULE_FUNCTION_MISSING_FUNCTION);
      }
    } else if (!isLibraryPythonModule(this.mrcDefaultModuleName)) {
      warnings.push(Blockly.Msg.WARNING_CALL_MODULE_FUNCTION_MISSING_MODULE);
    }
  },
  checkVariableType: function(this: CallPythonFunctionBlock, warnings: string[]): void {
    // Variables get their types from the values assigned to them, so the chosen variable might
    // not be the class whose method this block calls. If it isn't, put a visible warning on this
    // block.
    if (this.usesDefaultModule()) {
      return;
    }
    const variable = this.workspace.getVariableMap().getVariableById(this.getFieldValue(FIELD_VARIABLE));
    if (variable &&
        !getAllowedVariableTypes(this.mrcModuleOrClassName).includes(variable.getType())) {
      warnings.push(Blockly.Msg.WARNING_CALL_INSTANCE_VARIABLE_WRONG_TYPE
          .replace('{{variableName}}', variable.getName())
          .replace('{{className}}', this.mrcModuleOrClassName));
    }
  },
  /**
   * Returns true if this block calls a function in the default module instead of a method on a
   * variable.
   */
  usesDefaultModule: function(this: CallPythonFunctionBlock): boolean {
    return !!this.mrcDefaultModuleName &&
        this.getFieldValue(FIELD_VARIABLE) === DEFAULT_OPTION_VALUE;
  },
  checkInstanceMethodWithin: function(this: CallPythonFunctionBlock, editor: Editor, warnings: string[]): void {
    // If this block is calling a method defined in this module, check whether the method still
    // exists and whether it has been changed.
    // If the method doesn't exist, put a visible warning on this block.
    // If the robot method has changed, update the block if possible or put a
    // visible warning on it.
    let foundMethod = false;
    const methodsFromWorkspace = editor.getMethodsForWithinFromWorkspace();
    for (const method of methodsFromWorkspace) {
      if (method.methodId === this.mrcMethodId) {
        foundMethod = true;
        if (this.mrcActualFunctionName !== method.pythonName) {
          this.mrcActualFunctionName = method.pythonName;
        }
        if (this.getFieldValue(FIELD_FUNCTION_NAME) !== method.visibleName) {
          this.setFieldValue(method.visibleName, FIELD_FUNCTION_NAME);
        }

        this.mrcReturnType = method.returnType;
        this.mrcArgs = [];
        // We don't include the arg for the self argument because we don't need a socket for it.
        for (let i = 1; i < method.args.length; i++) {
          this.mrcArgs.push({
            name: method.args[i].name,
            type: method.args[i].type,
          });
        }
        this.updateBlock_();

        // Since we found the method, we can break out of the loop.
        break;
      }
    }
    if (!foundMethod) {
      warnings.push(Blockly.Msg.WARNING_CALL_INSTANCE_WITHIN_METHOD_MISSING_METHOD);
    }
  },
  checkComponentInstanceMethod: function(this: CallPythonFunctionBlock, editor: Editor, warnings: string[]): void {
    // If this block is calling a component method, check whether the component
    // still exists and whether it has been changed.
    // If the component doesn't exist, put a visible warning on this block.
    // If the component has changed, update the block if possible or put a
    // visible warning on it.
    // If the component belongs to a mechanism, also check whether the mechanism
    // still exists and whether it has been changed.
    this.updateComponentIdAndName();
    const componentNames: string[] = [];
    this.mrcMapComponentNameToId = {}
    this.getComponents(editor).forEach(component => {
      componentNames.push(component.name);
      this.mrcMapComponentNameToId[component.name] = component.componentId;
    });
    this.updateComponentNameMenu();

    let warnedAboutMissingMechanism = false;
    if (this.mrcMechanismId) {
      let foundMechanism = false;
      const mechanismsInRobot = editor.getMechanismsFromRobot();
      for (const mechanismInRobot of mechanismsInRobot) {
        if (mechanismInRobot.mechanismId === this.mrcMechanismId) {
          foundMechanism = true;

          // If the mechanism name has changed, we can handle that.
          if (this.getFieldValue(FIELD_MECHANISM_NAME) !== mechanismInRobot.name) {
            this.setFieldValue(mechanismInRobot.name, FIELD_MECHANISM_NAME);
          }
          break;
        }
      }
      if (!foundMechanism) {
        warnings.push(Blockly.Msg.WARNING_CALL_MECHANISM_COMPONENT_INSTANCE_METHOD_MISSING_MECHANISM);
        warnedAboutMissingMechanism = true;
      }
    }

    if (!warnedAboutMissingMechanism) {
      let foundComponent = false;
      for (const componentName of componentNames) {
        const componentId = this.mrcMapComponentNameToId[componentName];
        if (componentId === this.mrcComponentId) {
          foundComponent = true;
          this.setFieldValue(componentName, FIELD_COMPONENT_NAME);
          // Since we found the component, we can break out of the loop.
          break;
        }
      }
      if (!foundComponent) {
        if (this.mrcMechanismId) {
          // Check whether the the component still exists, but is a private component in the mechanism.
          for (const mechanismInRobot of editor.getMechanismsFromRobot()) {
            if (mechanismInRobot.mechanismId === this.mrcMechanismId) {
              for (const mechanism of editor.getMechanisms()) {
                if (mechanism.moduleId === mechanismInRobot.moduleId) {
                  for (const privateComponent of editor.getPrivateComponentsFromMechanism(mechanism)) {
                    if (privateComponent.className === this.mrcComponentClassName &&
                        privateComponent.componentId === this.mrcComponentId) {
                      foundComponent = true;
                      let warning = Blockly.Msg.WARNING_CALL_COMPONENT_INSTANCE_METHOD_PRIVATE_COMPONENT;
                      warning = warning.replace('{{mechanismClassName}}', mechanism.className);
                      warnings.push(warning);
                      break
                    }
                  }
                  break;
                }
                if (foundComponent) {
                  break;
                }
              }
              break;
            }
            if (foundComponent) {
              break;
            }
          }
        }
      }

      if (!foundComponent) {
        warnings.push(Blockly.Msg.WARNING_CALL_COMPONENT_INSTANCE_METHOD_MISSING_COMPONENT);
      }
    }

    const classData = getClassData(this.mrcComponentClassName);
    if (classData) {
      // Remember the library that the class comes from, and its version, so that the user can be
      // told which library to install if the class isn't available later. This also adds them to
      // blocks that were saved before they were kept.
      this.mrcLibrary = classData.library ? {...classData.library} : null;
      let foundComponentMethod = false;
      for (const functionData of classData.instanceMethods) {
        if (this.getFieldValue(FIELD_FUNCTION_NAME) === functionData.functionName) {
          foundComponentMethod = true;
          this.mrcReturnType = functionData.returnType;
          this.mrcTooltip = functionData.tooltip;
          this.mrcArgs = [];
          // We don't include the arg for the self argument because we don't need a socket for it.
          for (let i = 1; i < functionData.args.length; i++) {
            this.mrcArgs.push({
              name: functionData.args[i].name,
              type: functionData.args[i].type,
            });
          }
          this.updateBlock_();

          // Since we found the method, we can break out of the loop.
          break;
        }
      }
      if (!foundComponentMethod) {
        warnings.push(Blockly.Msg.WARNING_CALL_COMPONENT_INSTANCE_METHOD_MISSING_METHOD);
      }
    } else if (this.mrcLibrary) {
      warnings.push(
          Blockly.Msg.WARNING_CALL_COMPONENT_INSTANCE_METHOD_MISSING_COMPONENT_CLASS_FROM_LIBRARY
              .replace('{{libraryName}}', this.mrcLibrary.name)
              .replace('{{libraryVersion}}', this.mrcLibrary.version));
    } else {
      warnings.push(Blockly.Msg.WARNING_CALL_COMPONENT_INSTANCE_METHOD_MISSING_COMPONENT_CLASS);
    }
  },
  checkRobotInstanceMethod: function(this: CallPythonFunctionBlock, editor: Editor, warnings: string[]): void {
    // If this block is calling a robot method, check whether the robot method
    // still exists and whether it has been changed.
    // If the robot method doesn't exist, put a visible warning on this block.
    // If the robot method has changed, update the block if possible or put a
    // visible warning on it.
    if (editor.getModuleType() === storageModule.ModuleType.MECHANISM) {
      warnings.push(Blockly.Msg.WARNING_CALL_ROBOT_INSTANCE_METHOD_INSIDE_MECHANISM);
    } else {
      let foundRobotMethod = false;
      const robotMethods = editor.getMethodsFromRobot();
      for (const robotMethod of robotMethods) {
        if (robotMethod.methodId === this.mrcMethodId) {
          foundRobotMethod = true;
          if (this.mrcActualFunctionName !== robotMethod.pythonName) {
            this.mrcActualFunctionName = robotMethod.pythonName;
          }
          if (this.getFieldValue(FIELD_FUNCTION_NAME) !== robotMethod.visibleName) {
            this.setFieldValue(robotMethod.visibleName, FIELD_FUNCTION_NAME);
          }

          this.mrcReturnType = robotMethod.returnType;
          this.mrcArgs = [];
          // We don't include the arg for the self argument because we don't need a socket for it.
          for (let i = 1; i < robotMethod.args.length; i++) {
            this.mrcArgs.push({
              name: robotMethod.args[i].name,
              type: robotMethod.args[i].type,
            });
          }
          this.updateBlock_();

          // Since we found the robot method, we can break out of the loop.
          break;
        }
      }
      if (!foundRobotMethod) {
        warnings.push(Blockly.Msg.WARNING_CALL_ROBOT_INSTANCE_METHOD_MISSING_METHOD);
      }
    }
  },
  checkMechanismInstanceMethod: function(this: CallPythonFunctionBlock, editor: Editor, warnings: string[]): void {
    // If this block is calling a mechanism method, check whether the mechanism
    // still exists, whether it has been changed, whether the method still
    // exists, and whether the method has been changed.
    // If the mechanism doesn't exist, put a visible warning on this block.
    // If the mechanism has changed, update the block if possible or put a
    // visible warning on it.
    // If the method doesn't exist, put a visible warning on this block.
    // If the method has changed, update the block if possible or put a
    // visible warning on it.
    if (editor.getModuleType() === storageModule.ModuleType.MECHANISM) {
      warnings.push(Blockly.Msg.WARNING_CALL_MECHANISM_INSTANCE_METHOD_INSIDE_MECHANISM);
    } else {
      let foundMechanism = false;
      const mechanismsInRobot = editor.getMechanismsFromRobot();
      for (const mechanismInRobot of mechanismsInRobot) {
        if (mechanismInRobot.mechanismId === this.mrcMechanismId) {
          foundMechanism = true;

          // If the mechanism name has changed, we can handle that.
          if (this.getFieldValue(FIELD_MECHANISM_NAME) !== mechanismInRobot.name) {
            this.setFieldValue(mechanismInRobot.name, FIELD_MECHANISM_NAME);
          }

          let foundMechanismMethod = false;
          const mechanism = editor.getMechanism(mechanismInRobot);
          const mechanismMethods: storageModuleContent.Method[] = mechanism
              ? editor.getMethodsFromMechanism(mechanism) : [];
          for (const mechanismMethod of mechanismMethods) {
            if (mechanismMethod.methodId === this.mrcMethodId) {
              foundMechanismMethod = true;
              if (this.mrcActualFunctionName !== mechanismMethod.pythonName) {
                this.mrcActualFunctionName = mechanismMethod.pythonName;
              }
              if (this.getFieldValue(FIELD_FUNCTION_NAME) !== mechanismMethod.visibleName) {
                this.setFieldValue(mechanismMethod.visibleName, FIELD_FUNCTION_NAME);
              }
              this.mrcReturnType = mechanismMethod.returnType;
              this.mrcArgs = [];
              // We don't include the arg for the self argument because we don't need a socket for it.
              for (let i = 1; i < mechanismMethod.args.length; i++) {
                this.mrcArgs.push({
                  name: mechanismMethod.args[i].name,
                  type: mechanismMethod.args[i].type,
                });
              }
              this.updateBlock_();

              // Since we found the mechanism method, we can break out of the loop.
              break;
            }
          }
          if (!foundMechanismMethod) {
            warnings.push(Blockly.Msg.WARNING_CALL_MECHANISM_INSTANCE_METHOD_MISSING_METHOD);
          }

          // Since we found the mechanism, we can break out of the loop.
          break;
        }
      }
      if (!foundMechanism) {
        warnings.push(Blockly.Msg.WARNING_CALL_MECHANISM_INSTANCE_METHOD_MISSING_MECHANISM);
      }
    }
  },
  /**
   * mrcShowSimpleClassNames is called for each CallPythonFunctionBlock:
   * 1. after a block is loaded in the blockly workspace
   * 2. after a block is created
   * 3. when showSimpleClassNames has been changed
   */
  mrcShowSimpleClassNames: function(this: CallPythonFunctionBlock, _editor: Editor, showSimpleClassNames: boolean): void {
    if (this.mrcFunctionKind === FunctionKind.STATIC ||
        this.mrcFunctionKind === FunctionKind.CONSTRUCTOR ||
        this.mrcFunctionKind === FunctionKind.INSTANCE) {
      this.setFieldValue(
          classNameToShowOnBlocks(this.mrcModuleOrClassName, showSimpleClassNames),
          FIELD_MODULE_OR_CLASS_NAME);
    }
  },

  /**
   * mrcChangeIds is called when a module is copied so that the copy has different ids than the original.
   */
  mrcChangeIds: function (this: CallPythonFunctionBlock, oldIdToNewId: { [oldId: string]: string }): void {
    if (this.mrcMethodId && this.mrcMethodId in oldIdToNewId) {
      this.mrcMethodId = oldIdToNewId[this.mrcMethodId];
    }
    this.updateComponentIdAndName();
    if (this.mrcComponentId && this.mrcComponentId in oldIdToNewId) {
      this.mrcComponentId = oldIdToNewId[this.mrcComponentId];
    }
    if (this.mrcMechanismId && this.mrcMechanismId in oldIdToNewId) {
      this.mrcMechanismId = oldIdToNewId[this.mrcMechanismId];
    }
  },
  mrcGetFullLabel: function(this: CallPythonFunctionBlock): string {
    switch (this.mrcFunctionKind) {
      case FunctionKind.BUILT_IN:
        return Blockly.Msg.CALL + ' ' +
            this.getFieldValue(FIELD_FUNCTION_NAME);
      case FunctionKind.MODULE:
        return Blockly.Msg.CALL + ' ' +
            this.mrcModuleOrClassName + '.' +
            this.getFieldValue(FIELD_FUNCTION_NAME);
      case FunctionKind.STATIC:
        return Blockly.Msg.CALL + ' ' +
            this.mrcModuleOrClassName + '.' +
            this.getFieldValue(FIELD_FUNCTION_NAME);
      case FunctionKind.CONSTRUCTOR:
        return Blockly.Msg.CREATE + ' ' +
            this.mrcModuleOrClassName;
      case FunctionKind.INSTANCE:
        return Blockly.Msg.CALL + ' ' +
            this.mrcModuleOrClassName + '.' +
            this.getFieldValue(FIELD_FUNCTION_NAME);
      case FunctionKind.INSTANCE_VARIABLE:
        return Blockly.Msg.CALL + ' ' +
            this.getField(FIELD_VARIABLE)?.getText() + '.' +
            this.getFieldValue(FIELD_FUNCTION_NAME);
      case FunctionKind.INSTANCE_WITHIN:
        return Blockly.Msg.CALL + ' ' +
            this.getFieldValue(FIELD_FUNCTION_NAME);
      case FunctionKind.EVENT:
        return Blockly.Msg.FIRE + ' ' +
            this.getFieldValue(FIELD_EVENT_NAME);
      case FunctionKind.INSTANCE_COMPONENT:
        if (this.mrcMechanismId) {
          return Blockly.Msg.CALL + ' ' +
              this.getFieldValue(FIELD_MECHANISM_NAME) + '.' +
              this.getFieldValue(FIELD_COMPONENT_NAME) + '.' +
              this.getFieldValue(FIELD_FUNCTION_NAME);
        } else {
          return Blockly.Msg.CALL + ' ' +
              this.getFieldValue(FIELD_COMPONENT_NAME) + '.' +
              this.getFieldValue(FIELD_FUNCTION_NAME);
        }
      case FunctionKind.INSTANCE_ROBOT:
        return Blockly.Msg.CALL + ' ' +
            Blockly.Msg.ROBOT_LOWER_CASE + '.' +
            this.getFieldValue(FIELD_FUNCTION_NAME);
      case FunctionKind.INSTANCE_MECHANISM:
        return Blockly.Msg.CALL + ' ' +
            this.getFieldValue(FIELD_MECHANISM_NAME) + '.' +
            this.getFieldValue(FIELD_FUNCTION_NAME);
    }
    return '';
  },
};

export function setup(): void {
  Blockly.Blocks[BLOCK_NAME] = CALL_PYTHON_FUNCTION;
}

export function pythonFromBlock(
    block: CallPythonFunctionBlock,
    generator: ExtendedPythonGenerator,
) {
  if (block.mrcImportModule) {
    generator.importModule(block.mrcImportModule);
  }
  let code = '';
  let needOpenParen = true;
  let delimiterBeforeArgs = '';
  let argStartIndex = 0;
  switch (block.mrcFunctionKind) {
    case FunctionKind.BUILT_IN: {
      const functionName = (block.mrcActualFunctionName)
          ? block.mrcActualFunctionName
          : block.getFieldValue(FIELD_FUNCTION_NAME);
      code = functionName;
      break;
    }
    case FunctionKind.MODULE: {
      const moduleName = block.mrcModuleOrClassName;
      const functionName = (block.mrcActualFunctionName)
          ? block.mrcActualFunctionName
          : block.getFieldValue(FIELD_FUNCTION_NAME);
      code = moduleName + '.' + functionName;
      break;
    }
    case FunctionKind.STATIC: {
      const className = block.mrcModuleOrClassName;
      const functionName = (block.mrcActualFunctionName)
          ? block.mrcActualFunctionName
          : block.getFieldValue(FIELD_FUNCTION_NAME);
      code = className + '.' + functionName;
      break;
    }
    case FunctionKind.CONSTRUCTOR: {
      const className = block.mrcModuleOrClassName;
      code = className;
      break;
    }
    case FunctionKind.INSTANCE: {
      const selfValue = generator.valueToCode(block, 'ARG0', Order.MEMBER);
      const functionName = (block.mrcActualFunctionName)
          ? block.mrcActualFunctionName
          : block.getFieldValue(FIELD_FUNCTION_NAME);
      code = selfValue + '.' + functionName;
      argStartIndex = 1; // Skip the self argument.
      break;
    }
    case FunctionKind.INSTANCE_VARIABLE: {
      let objectCode: string;
      if (block.usesDefaultModule()) {
        generator.importModule(block.mrcDefaultModuleName);
        objectCode = block.mrcDefaultModuleName;
      } else {
        objectCode = generator.getVariableName(block.getFieldValue(FIELD_VARIABLE));
      }
      const functionName = (block.mrcActualFunctionName)
          ? block.mrcActualFunctionName
          : block.getFieldValue(FIELD_FUNCTION_NAME);
      code = objectCode + '.' + functionName;
      break;
    }
    case FunctionKind.INSTANCE_WITHIN: {
      const blocklyName = block.getFieldValue(FIELD_FUNCTION_NAME);
      const functionName = generator.getProcedureName(blocklyName);
      code = 'self.' + functionName;
      break;
    }
    case FunctionKind.EVENT:
      // Events are no longer supported. Blocks that fire events never have an output.
      return '';
    case FunctionKind.INSTANCE_COMPONENT: {
      // Generate the correct code depending on the module type.
      switch (generator.getModuleType()) {
        case storageModule.ModuleType.ROBOT:
        case storageModule.ModuleType.MECHANISM:
          code = 'self.';
          break;
        case storageModule.ModuleType.OPMODE:
          code = 'self.robot.';
          break;
      }
      if (block.mrcMechanismId) {
        const mechanismName = block.getFieldValue(FIELD_MECHANISM_NAME);
        code += mechanismName + '.';
      }
      const componentName = block.getFieldValue(FIELD_COMPONENT_NAME);
      const functionName = block.mrcActualFunctionName
          ? block.mrcActualFunctionName
          : block.getFieldValue(FIELD_FUNCTION_NAME);
      code += componentName + '.' + functionName;
      break;
    }
    case FunctionKind.INSTANCE_ROBOT: {
      const functionName = block.mrcActualFunctionName
          ? block.mrcActualFunctionName
          : block.getFieldValue(FIELD_FUNCTION_NAME);
      code = 'self.robot.' + functionName;
      break;
    }
    case FunctionKind.INSTANCE_MECHANISM: {
      const mechanismName = block.getFieldValue(FIELD_MECHANISM_NAME);
      const functionName = block.mrcActualFunctionName
          ? block.mrcActualFunctionName
          : block.getFieldValue(FIELD_FUNCTION_NAME);
      // Generate the correct code depending on the module type.
      switch (generator.getModuleType()) {
        case storageModule.ModuleType.ROBOT:
          code = 'self.' + mechanismName;
          break;
        case storageModule.ModuleType.OPMODE:
          code = 'self.robot.' + mechanismName;
          break;
        case storageModule.ModuleType.MECHANISM:
          // The INSTANCE_MECHANISM version should not be used in a mechanism.
          // TODO(lizlooney): What if the user copies a block from an robot or opmode and pastes
          // it into a mechanism?
          break;
      }
      code += '.' + functionName;
      break;
    }
    default:
      throw new Error('mrcFunctionKind has unexpected value: ' + block.mrcFunctionKind)
  }
  if (needOpenParen) {
    code += '(';
  }
  const codeForArgs = generateCodeForArguments(block, generator, argStartIndex);
  if (codeForArgs) {
    code += delimiterBeforeArgs + codeForArgs;
  }
  code += ')';
  let result: string | [string, number];
  if (block.outputConnection) {
    result = [code, Order.FUNCTION_CALL];
  } else {
    result = code + '\n';
  }
  return generator.addErrorHandlingCode(block, block.mrcGetFullLabel(), result);
};

function generateCodeForArguments(
    block: CallPythonFunctionBlock,
    generator: ExtendedPythonGenerator,
    startIndex: number) {
  let code = '';
  if (block.mrcArgs.length - startIndex === 1) {
    // If there is only one input, put it on the same line as the function name.
    code += generator.valueToCode(block, 'ARG' + startIndex, Order.NONE) || 'None';
  } else {
    let delimiter = '';
    for (let i = startIndex; i < block.mrcArgs.length; i++) {
      code += delimiter + '\n' + generator.INDENT + generator.INDENT;
      code += generator.valueToCode(block, 'ARG' + i, Order.NONE) || 'None';
      delimiter = ',';
    }
  }
  return code;
}

function getMethodCallers(workspace: Blockly.Workspace, id: string): Blockly.Block[] {
  return workspace.getBlocksByType(BLOCK_NAME).filter((block) => {
    const callPythonFunctionBlock = block as CallPythonFunctionBlock;
    return (
        callPythonFunctionBlock.mrcMethodId === id ||
        callPythonFunctionBlock.mrcComponentId === id ||
        callPythonFunctionBlock.mrcMechanismId === id);
  });
}

export function checkMethodCallers(workspace: Blockly.Workspace, editor: Editor): void {
  workspace.getBlocksByType(BLOCK_NAME).forEach(block => {
    (block as CallPythonFunctionBlock).checkFunction(editor);
  });
}

export function renameMethodCallers(workspace: Blockly.Workspace, id: string, newName: string): void {
  // We need to look at all CallPythonFunctionBlocks, not just ones with a matching id, because if
  // the thing being renamed is a component, we need to update the component name dropdown fields.
  workspace.getBlocksByType(BLOCK_NAME).forEach(block => {
    (block as CallPythonFunctionBlock).renameMethodCaller(id, newName);
  });
}

export function mutateMethodCallers(
    workspace: Blockly.Workspace, id: string, method: storageModuleContent.Method) {
  const oldRecordUndo = Blockly.Events.getRecordUndo();

  getMethodCallers(workspace, id).forEach(block => {
    const callBlock = block as CallPythonFunctionBlock;
    // Get the extra state before changing the call block.
    const oldExtraState = callBlock.saveExtraState();

    // Apply the changes.
    callBlock.mutateMethodCaller(method);

    // Get the extra state after changing the call block.
    const newExtraState = callBlock.saveExtraState();
    if (oldExtraState !== newExtraState) {
      // Fire a change event, but don't record it as an undoable action.
      Blockly.Events.setRecordUndo(false);
      Blockly.Events.fire(
        new (Blockly.Events.get(Blockly.Events.BLOCK_CHANGE))(
          callBlock,
          'mutation',
          null,
          oldExtraState,
          newExtraState,
        ),
      );
      Blockly.Events.setRecordUndo(oldRecordUndo);
    }
  });
}

// Functions used for creating blocks for the toolbox.

export function addBuiltInFunctionBlocks(
    functions: FunctionData[],
    contents: toolboxItems.ContentsType[],
    showSimpleClassNames: boolean) {
  withShortFunctions(functions, showSimpleClassNames).forEach(functionData => {
    contents.push(createBuiltInMethodBlock(functionData, showSimpleClassNames));
  });
}

function createBuiltInMethodBlock(
    functionData: FunctionData, showSimpleClassNames: boolean): toolboxItems.Block  {
  const extraState: CallPythonFunctionExtraState = {
    functionKind: FunctionKind.BUILT_IN,
    returnType: functionData.returnType,
    args: [],
    tooltip: functionData.tooltip,
  };
  const fields: {[key: string]: any} = {};
  fields[FIELD_FUNCTION_NAME] = functionData.functionName;
  const inputs: {[key: string]: any} = {};
  processArgs(functionData.args, extraState, inputs, showSimpleClassNames, functionData.declaringClassName);
  return createBlock(extraState, fields, inputs);
}

function processArgs(
    args: ArgData[],
    extraState: CallPythonFunctionExtraState,
    inputs: {[key: string]: any},
    showSimpleClassNames: boolean,
    declaringClassName?: string) {
  for (let i = 0; i < args.length; i++) {
    let argName = args[i].name;
    if (i === 0 && argName === 'self' && declaringClassName) {
      argName = variable.getSelfArgName(declaringClassName);
    }
    extraState.args.push({
      name: argName,
      type: args[i].type,
    });
    // Plug a block (or shadow block) into the argument input socket, if appropriate.
    const input = value.valueForFunctionArgInput(args[i].type, args[i].defaultValue, showSimpleClassNames);
    if (input) {
      inputs['ARG' + i] = input;
    }
  }
}

/**
 * Returns the given functions, with a copy of each function without its last arguments if they
 * have defaults that a block can't show, like a Pose2d. A block for the copy leaves those
 * arguments out of the call, so that python uses their defaults. Defaults that a block can show,
 * like numbers and enum values, are plugged in as shadow blocks, so they don't need a copy.
 *
 * The functions with the same name (overloads, like the constructors of a class, and the copies)
 * are put together where the first of them was, from the fewest arguments to the most.
 */
function withShortFunctions(
    functions: FunctionData[], showSimpleClassNames: boolean): FunctionData[] {
  const functionsByName = new Map<string, FunctionData[]>();
  for (const functionData of functions) {
    let sameName = functionsByName.get(functionData.functionName);
    if (!sameName) {
      sameName = [];
      functionsByName.set(functionData.functionName, sameName);
    }
    const firstHiddenDefault = functionData.args.findIndex(arg => arg.defaultValue &&
        !value.valueForFunctionArgInput(arg.type, arg.defaultValue, showSimpleClassNames)?.shadow);
    if (firstHiddenDefault !== -1 &&
        functionData.args.slice(firstHiddenDefault).every(arg => arg.defaultValue)) {
      sameName.push({...functionData, args: functionData.args.slice(0, firstHiddenDefault)});
    }
    sameName.push(functionData);
  }
  // Array.prototype.sort is stable, so functions with the same number of arguments keep their
  // order.
  return [...functionsByName.values()].flatMap(
      sameName => sameName.sort((a, b) => a.args.length - b.args.length));
}

/**
 * Returns whether a block with the given args calls the given function. The block can leave out
 * the function's last arguments if they have defaults (see withShortFunctions).
 */
function blockArgsMatchFunctionDataArgs(
    blockArgs: FunctionArg[],
    functionData: FunctionData) {
  return argsMatchWithDefaults(functionData.args, blockArgs, (arg, i) =>
      (i === 0 && arg.name === 'self' && functionData.declaringClassName) ?
          variable.getSelfArgName(functionData.declaringClassName) : arg.name);
}

/**
 * Returns whether args are the first of functionArgs, with the same names and types, and the rest
 * of functionArgs have defaults. argName returns the name to compare for an arg of functionArgs.
 */
function argsMatchWithDefaults(
    functionArgs: ArgData[],
    args: {name: string, type: string}[],
    argName: (arg: ArgData, i: number) => string = arg => arg.name): boolean {
  return args.length <= functionArgs.length &&
      args.every((arg, i) =>
          argName(functionArgs[i], i) === arg.name && functionArgs[i].type === arg.type) &&
      functionArgs.slice(args.length).every(arg => arg.defaultValue);
}


function createBlock(
    extraState: CallPythonFunctionExtraState,
    fields: {[key: string]: any},
    inputs: {[key: string]: any}): toolboxItems.Block  {
  let block = new toolboxItems.Block(BLOCK_NAME, extraState, fields, Object.keys(inputs).length ? inputs : null);
  if (extraState.returnType && extraState.returnType != RETURN_TYPE_NONE) {
    const varName = variable.varNameForType(extraState.returnType);
    if (varName) {
      block = variable.createVariableSetterBlock(varName, block);
    }
  }
  return block;
}

export function addModuleFunctionBlocks(
    moduleData: ModuleData,
    commonContents: toolboxItems.ContentsType[],
    moreContents: toolboxItems.ContentsType[],
    showSimpleClassNames: boolean) {
  withShortFunctions(moduleData.functions, showSimpleClassNames).forEach(functionData => {
    const block = createModuleFunctionOrStaticMethodBlock(
        FunctionKind.MODULE,
        moduleData.moduleName,
        moduleData.moduleName,
        functionData,
        showSimpleClassNames);
    if (functionData.isCommon) {
      commonContents.push(block);
    } else {
      moreContents.push(block);
    }
  });
}

export function addStaticMethodBlocks(
    classData: ClassData,
    commonContents: toolboxItems.ContentsType[],
    moreContents: toolboxItems.ContentsType[],
    showSimpleClassNames: boolean) {
  withShortFunctions(classData.staticMethods, showSimpleClassNames).forEach(functionData => {
    if (functionData.declaringClassName) {
      const block = createModuleFunctionOrStaticMethodBlock(
          FunctionKind.STATIC,
          classData.moduleName,
          functionData.declaringClassName,
          functionData,
          showSimpleClassNames);      
      if (functionData.isCommon) {
        commonContents.push(block);
      } else {
        moreContents.push(block);
      }
    }
  });
}

function createModuleFunctionOrStaticMethodBlock(
    functionKind: FunctionKind,
    importModule: string,
    moduleOrClassName: string,
    functionData: FunctionData,
    showSimpleClassNames: boolean): toolboxItems.Block {
  const extraState: CallPythonFunctionExtraState = {
    functionKind: functionKind,
    moduleOrClassName: moduleOrClassName,
    returnType: functionData.returnType,
    args: [],
    tooltip: functionData.tooltip,
    importModule: importModule,
  };
  const fields: {[key: string]: any} = {};
  if (functionKind === FunctionKind.MODULE) {
    fields[FIELD_MODULE_OR_CLASS_NAME] = moduleOrClassName;
  } else {
    fields[FIELD_MODULE_OR_CLASS_NAME] = classNameToShowOnBlocks(moduleOrClassName, showSimpleClassNames);
  }
  fields[FIELD_FUNCTION_NAME] = functionData.functionName;
  const inputs: {[key: string]: any} = {};
  processArgs(functionData.args, extraState, inputs, showSimpleClassNames, functionData.declaringClassName);
  return createBlock(extraState, fields, inputs);
}

export function addConstructorBlocks(
    classData: ClassData,
    commonContents: toolboxItems.ContentsType[],
    moreContents: toolboxItems.ContentsType[],
    showSimpleClassNames: boolean) {
  withShortFunctions(classData.constructors, showSimpleClassNames).forEach(functionData => {
    const block = createConstructorBlock(classData.moduleName, functionData, showSimpleClassNames);
    if (functionData.isCommon) {
      commonContents.push(block);
    } else {
      moreContents.push(block);
    }
  });
}

function createConstructorBlock(
    importModule: string,
    functionData: FunctionData,
    showSimpleClassNames: boolean): toolboxItems.Block {
  const extraState: CallPythonFunctionExtraState = {
    functionKind: FunctionKind.CONSTRUCTOR,
    moduleOrClassName: functionData.declaringClassName,
    returnType: functionData.returnType,
    args: [],
    tooltip: functionData.tooltip,
    importModule: importModule,
  };
  if (!functionData.declaringClassName) {
    throw new Error('functionData.declaringClassName is missing');
  }
  const fields: {[key: string]: any} = {};
  fields[FIELD_MODULE_OR_CLASS_NAME] = classNameToShowOnBlocks(functionData.declaringClassName, showSimpleClassNames);
  const inputs: {[key: string]: any} = {};
  processArgs(functionData.args, extraState, inputs, showSimpleClassNames, functionData.declaringClassName);
  return createBlock(extraState, fields, inputs);
}

/**
 * Adds blocks that call the instance methods of the given class on an object plugged into a self
 * socket, for the methods that include returns true. This is for methods that are also wanted
 * without a variable, for example called on the result of another block. Most instance methods
 * use the blocks of addInstanceVariableMethodBlocks instead.
 */
export function addInstanceMethodBlocks(
    classData: ClassData,
    commonContents: toolboxItems.ContentsType[],
    moreContents: toolboxItems.ContentsType[],
    showSimpleClassNames: boolean,
    include: (functionData: FunctionData) => boolean = () => true) {
  const functions = classData.instanceMethods.filter(include);
  withShortFunctions(functions, showSimpleClassNames).forEach(functionData => {
    const block = createInstanceMethodBlock(functionData, showSimpleClassNames);
    if (functionData.isCommon) {
      commonContents.push(block);
    } else {
      moreContents.push(block);
    }
  });
}

function createInstanceMethodBlock(
    functionData: FunctionData,
    showSimpleClassNames: boolean): toolboxItems.Block {
  if (!functionData.declaringClassName) {
    throw new Error('functionData.declaringClassName is missing');
  }
  const extraState: CallPythonFunctionExtraState = {
    functionKind: FunctionKind.INSTANCE,
    moduleOrClassName: functionData.declaringClassName,
    returnType: functionData.returnType,
    args: [],
    tooltip: functionData.tooltip,
  };
  const fields: {[key: string]: any} = {};
  fields[FIELD_MODULE_OR_CLASS_NAME] = classNameToShowOnBlocks(functionData.declaringClassName, showSimpleClassNames);
  fields[FIELD_FUNCTION_NAME] = functionData.functionName;
  const inputs: {[key: string]: any} = {};
  // We include the arg for the self argument for INSTANCE methods because we want a socket that
  // the user can plug the object into.
  processArgs(functionData.args, extraState, inputs, showSimpleClassNames, functionData.declaringClassName);
  return createBlock(extraState, fields, inputs);
}

/**
 * Adds blocks that call the instance methods of the given class on a variable. Each block has a
 * dropdown of the variables in the module whose type is the class.
 * If defaultModuleData is given, methods that match a function in that module (same name and
 * arguments, without self) also have a default option in the dropdown, which calls the module
 * function. The blocks start with the default option chosen.
 */
export function addInstanceVariableMethodBlocks(
    classData: ClassData,
    commonContents: toolboxItems.ContentsType[],
    moreContents: toolboxItems.ContentsType[],
    showSimpleClassNames: boolean,
    defaultModuleData?: ModuleData) {
  withShortFunctions(classData.instanceMethods, showSimpleClassNames).forEach(functionData => {
    const argsWithoutSelf = functionData.args.slice(1);
    const hasDefault = !!defaultModuleData && defaultModuleData.functions.some(moduleFunction =>
        moduleFunction.functionName === functionData.functionName &&
        argsMatchWithDefaults(moduleFunction.args, argsWithoutSelf));
    const block = createInstanceVariableMethodBlock(
        classData.className, functionData, hasDefault ? defaultModuleData!.moduleName : '',
        showSimpleClassNames);
    if (functionData.isCommon) {
      commonContents.push(block);
    } else {
      moreContents.push(block);
    }
  });
}

function createInstanceVariableMethodBlock(
    className: string,
    functionData: FunctionData,
    defaultModuleName: string,
    showSimpleClassNames: boolean): toolboxItems.Block {
  const extraStateForSelf: Partial<CallPythonFunctionExtraState> = {
    moduleOrClassName: className,
  };
  const fields: {[key: string]: any} = {};
  if (defaultModuleName) {
    extraStateForSelf.defaultModuleName = defaultModuleName;
    fields[FIELD_VARIABLE] = DEFAULT_OPTION_VALUE;
  } else {
    fields[FIELD_VARIABLE] = {
      name: variable.varNameForType(className),
      type: className,
    };
  }
  return createInstanceMethodBlockWithSelfField(
      FunctionKind.INSTANCE_VARIABLE,
      extraStateForSelf,
      fields,
      functionData,
      showSimpleClassNames);
}

/**
 * Creates a block that calls an instance method where self is represented by fields (like the
 * component or variable dropdown) instead of a socket.
 */
function createInstanceMethodBlockWithSelfField(
    functionKind: FunctionKind,
    extraStateForSelf: Partial<CallPythonFunctionExtraState>,
    fieldsForSelf: {[key: string]: any},
    functionData: FunctionData,
    showSimpleClassNames: boolean): toolboxItems.Block {
  const extraState: CallPythonFunctionExtraState = {
    functionKind: functionKind,
    returnType: functionData.returnType,
    args: [],
    tooltip: functionData.tooltip,
    ...extraStateForSelf,
  };
  const fields: {[key: string]: any} = {...fieldsForSelf};
  fields[FIELD_FUNCTION_NAME] = functionData.functionName;
  const inputs: {[key: string]: any} = {};
  // The 0 argument is 'self', but self is represented by fields.
  // We don't include the arg for the self argument because we don't need a socket for it.
  const argsWithoutSelf = functionData.args.slice(1);
  processArgs(argsWithoutSelf, extraState, inputs, showSimpleClassNames);
  return createBlock(extraState, fields, inputs);
}

export function addInstanceWithinBlocks(
    methods: storageModuleContent.Method[],
    contents: toolboxItems.ContentsType[],
    showSimpleClassNames: boolean) {
  methods.forEach(method => {
    contents.push(createInstanceWithinBlock(method, showSimpleClassNames));
  });
}

function createInstanceWithinBlock(
    method: storageModuleContent.Method, showSimpleClassNames: boolean): toolboxItems.Block {
  const extraState: CallPythonFunctionExtraState = {
    functionKind: FunctionKind.INSTANCE_WITHIN,
    returnType: method.returnType,
    actualFunctionName: method.pythonName,
    args: [],
    methodId: method.methodId,
  };
  const fields: {[key: string]: any} = {};
  fields[FIELD_FUNCTION_NAME] = method.visibleName;
  const inputs: {[key: string]: any} = {};
  // Convert method.args from storageModuleContent.MethodArg[] to ArgData[].
  const args: ArgData[] = [];
  // We don't include the arg for the self argument because we don't need a socket for it.
  for (let i = 1; i < method.args.length; i++) {
    args.push({
      name: method.args[i].name,
      type: method.args[i].type,
      defaultValue: '',
    });
  }
  processArgs(args, extraState, inputs, showSimpleClassNames);
  return createBlock(extraState, fields, inputs);
}

export function getInstanceComponentBlocks(
    component: storageModuleContent.Component,
    showSimpleClassNames: boolean): toolboxItems.ContentsType[] {
  const commonContents: toolboxItems.ContentsType[] = [];
  const moreContents: toolboxItems.ContentsType[] = [];

  const classData = getClassData(component.className);
  if (classData) {
    const functions = withShortFunctions(classData.instanceMethods, showSimpleClassNames);
    for (const functionData of functions) {
      const block = createInstanceComponentBlock(component, functionData, showSimpleClassNames);
      if (functionData.isCommon) {
        commonContents.push(block);
      } else {
        moreContents.push(block);
      }
    }
  }
  return makeOneContents(commonContents, moreContents);
}

export function getInstanceMechanismComponentBlocks(
    component: storageModuleContent.Component,
    mechanismInRobot: storageModuleContent.MechanismInRobot,
    showSimpleClassNames: boolean): toolboxItems.ContentsType[] {
  const commonContents: toolboxItems.ContentsType[] = [];
  const moreContents: toolboxItems.ContentsType[] = [];

  const classData = getClassData(component.className);
  if (classData) {
    const functions = withShortFunctions(classData.instanceMethods, showSimpleClassNames);
    for (const functionData of functions) {
      const block = createInstanceMechanismComponentBlock(
          component, functionData, mechanismInRobot, showSimpleClassNames);
      if (functionData.isCommon) {
        commonContents.push(block);
      } else {
        moreContents.push(block);
      }
    }
  }

  return makeOneContents(commonContents, moreContents);
}

function createInstanceComponentBlock(
    component: storageModuleContent.Component,
    functionData: FunctionData,
    showSimpleClassNames: boolean): toolboxItems.Block {
  const fields: {[key: string]: any} = {};
  fields[FIELD_COMPONENT_NAME] = component.name;
  return createInstanceMethodBlockWithSelfField(
      FunctionKind.INSTANCE_COMPONENT,
      {
        importModule: '',
        componentClassName: component.className,
        componentName: component.name,
        componentId: component.componentId,
        ...(functionData.library ? {library: libraryInfoToString(functionData.library)} : {}),
      },
      fields,
      functionData,
      showSimpleClassNames);
}

function createInstanceMechanismComponentBlock(
    component: storageModuleContent.Component,
    functionData: FunctionData,
    mechanismInRobot: storageModuleContent.MechanismInRobot,
    showSimpleClassNames: boolean): toolboxItems.Block {
  const fields: {[key: string]: any} = {};
  fields[FIELD_MECHANISM_NAME] = mechanismInRobot.name;
  fields[FIELD_COMPONENT_NAME] = component.name;
  return createInstanceMethodBlockWithSelfField(
      FunctionKind.INSTANCE_COMPONENT,
      {
        importModule: '',
        componentClassName: component.className,
        componentName: component.name,
        componentId: component.componentId,
        ...(functionData.library ? {library: libraryInfoToString(functionData.library)} : {}),
        mechanismId: mechanismInRobot.mechanismId,
      },
      fields,
      functionData,
      showSimpleClassNames);
}

export function addInstanceRobotBlocks(
    methods: storageModuleContent.Method[],
    contents: toolboxItems.ContentsType[],
    showSimpleClassNames: boolean) {
  methods.forEach(method => {
    contents.push(createInstanceRobotBlock(method, showSimpleClassNames));
  });
}

function createInstanceRobotBlock(
    method: storageModuleContent.Method, showSimpleClassNames: boolean): toolboxItems.Block {
  const extraState: CallPythonFunctionExtraState = {
    functionKind: FunctionKind.INSTANCE_ROBOT,
    returnType: method.returnType,
    actualFunctionName: method.pythonName,
    args: [],
    methodId: method.methodId,
  };
  const fields: {[key: string]: any} = {};
  fields[FIELD_FUNCTION_NAME] = method.visibleName;
  const inputs: {[key: string]: any} = {};
  // Convert method.args from storageModuleContent.MethodArg[] to ArgData[].
  const args: ArgData[] = [];
  // We don't include the arg for the self argument because we don't need a socket for it.
  for (let i = 1; i < method.args.length; i++) {
    args.push({
      name: method.args[i].name,
      type: method.args[i].type,
      defaultValue: '',
    });
  }
  processArgs(args, extraState, inputs, showSimpleClassNames);
  return createBlock(extraState, fields, inputs);
}

export function addInstanceMechanismBlocks(
    mechanismInRobot: storageModuleContent.MechanismInRobot,
    methods: storageModuleContent.Method[],
    contents: toolboxItems.ContentsType[],
    showSimpleClassNames: boolean) {
  methods.forEach(method => {
    contents.push(createInstanceMechanismBlock(mechanismInRobot, method, showSimpleClassNames));
  });
}

function createInstanceMechanismBlock(
    mechanismInRobot: storageModuleContent.MechanismInRobot,
    method: storageModuleContent.Method,
    showSimpleClassNames: boolean): toolboxItems.Block {
  const extraState: CallPythonFunctionExtraState = {
    functionKind: FunctionKind.INSTANCE_MECHANISM,
    returnType: method.returnType,
    actualFunctionName: method.pythonName,
    args: [],
    methodId: method.methodId,
    mechanismClassName: mechanismInRobot.className,
    mechanismId: mechanismInRobot.mechanismId,
  };
  const fields: {[key: string]: any} = {};
  fields[FIELD_MECHANISM_NAME] = mechanismInRobot.name;
  fields[FIELD_FUNCTION_NAME] = method.visibleName;
  const inputs: {[key: string]: any} = {};
  // Convert method.args from storageModuleContent.MethodArg[] to ArgData[].
  const args: ArgData[] = [];
  // For INSTANCE_MECHANISM functions, the 0 argument is 'self', but
  // self is represented by the FIELD_MECHANISM_NAME field.
  // We don't include the arg for the self argument because we don't need a socket for it.
  for (let i = 1; i < method.args.length; i++) {
    args.push({
      name: method.args[i].name,
      type: method.args[i].type,
      defaultValue: '',
    });
  }
  processArgs(args, extraState, inputs, showSimpleClassNames);
  return createBlock(extraState, fields, inputs);
}

/**
 * Plugs a reference to one of the given components into each argument of the given toolbox
 * mrc_call_python_function block that takes a component. A different component is chosen for
 * each argument if there are enough, and selfComponent (the component whose method the block
 * calls) is only chosen if no other component fits.
 */
export function plugComponentArgsInCallBlock(
    block: toolboxItems.Block,
    components: storageModuleContent.Component[],
    createComponentReferenceBlock: (component: storageModuleContent.Component) => toolboxItems.Block,
    selfComponent?: storageModuleContent.Component) {
  const args = block.extraState?.args as FunctionArg[] | undefined;
  const usedComponentIds = new Set<string>(selfComponent ? [selfComponent.componentId] : []);
  args?.forEach((arg, i) => {
    if (i === 0 && block.extraState?.functionKind === FunctionKind.INSTANCE) {
      // The first argument is self, the object whose method is called.
      return;
    }
    const allowedTypes = getAllowedTypesForSetCheck(arg.type);
    if (!allowedTypes) {
      // Any value can be used, so don't choose a component for it.
      return;
    }
    const matchingComponents = components.filter(c => allowedTypes.includes(c.className));
    const component =
        matchingComponents.find(c => !usedComponentIds.has(c.componentId)) ??
        matchingComponents.find(c => c.componentId !== selfComponent?.componentId) ??
        matchingComponents[0];
    if (component) {
      usedComponentIds.add(component.componentId);
      block.inputs = block.inputs ?? {};
      block.inputs['ARG' + i] = {
        block: createComponentReferenceBlock(component),
      };
    }
  });
}

/**
 * Repoints the mrc_call_python_function blocks that call a method on the given component so that
 * they call it on the component within the given mechanism. This is used when a component is
 * moved out of the robot and into a mechanism: a call that used to be self.myMotor.set(...)
 * becomes self.myMechanism.myMotor.set(...).
 *
 * This works on the JSON produced by Blockly.serialization.workspaces.save, rather than on a live
 * workspace, so that it can also be applied to modules that aren't currently open.
 *
 * @param blocks The JSON produced by Blockly.serialization.workspaces.save that we are looking through
 * @param componentId The componentId of the component that is being moved into a mechanism.
 * @param mechanismId The mechanismId of the mechanism that the component is being moved into.
 * @param mechanismName The name of the mechanism that the component is being moved into.
 * 
 * @returns true if any block was changed.
 */
export function repointComponentCallsIntoMechanism(
    blocks: {[key: string]: any},
    componentId: string,
    mechanismId: string,
    mechanismName: string): boolean {
  let changed = false;

  const visitBlockJson = (blockJson: {[key: string]: any}): void => {
    // If this is a mrc_call_python_function block, and it is calling a method on the given component,
    // then update it to call the method on the component within the given mechanism.
    if (blockJson.type === BLOCK_NAME) {
      const extraState = blockJson.extraState;
      if (extraState &&
          extraState.functionKind === FunctionKind.INSTANCE_COMPONENT &&
          extraState.componentId === componentId &&
          !extraState.mechanismId) {
        extraState.mechanismId = mechanismId;
        if (!blockJson.fields) {
          blockJson.fields = {};
        }
        blockJson.fields[FIELD_MECHANISM_NAME] = mechanismName;
        changed = true;
      }
    }
  };

  storageModuleContent.visitAllBlockJson(blocks, visitBlockJson);
  return changed;
}

/**
 * Where a block that calls a method in this project finds the method: in the module the block is
 * in, in the robot, or in a mechanism in the robot.
 */
export type MethodCallTarget =
    {kind: 'within'} |
    {kind: 'robot'} |
    {kind: 'mechanism', mechanismInRobot: storageModuleContent.MechanismInRobot};

/**
 * What a mrc_call_python_function block refers to in this project. Blocks that call python
 * functions (for example wpilib functions) don't refer to anything in the project.
 */
export type CallReference =
    {kind: 'method', methodId: string, target: 'within' | 'robot' | 'mechanism', mechanismId: string, label: string} |
    {kind: 'component', componentId: string, mechanismId: string, label: string};

/**
 * Returns what the given mrc_call_python_function block JSON refers to in this project, or null
 * if the JSON isn't a mrc_call_python_function block that refers to something in the project.
 * This is used when blocks are moved from one module to another.
 */
export function getCallReferenceFromBlockJson(blockJson: {[key: string]: any}): CallReference | null {
  if (blockJson.type !== BLOCK_NAME || !blockJson.extraState) {
    return null;
  }
  const extraState = blockJson.extraState as CallPythonFunctionExtraState;
  const fields = blockJson.fields || {};
  const functionName = fields[FIELD_FUNCTION_NAME] || '';
  const mechanismName = fields[FIELD_MECHANISM_NAME] || '';
  switch (extraState.functionKind) {
    case FunctionKind.INSTANCE_WITHIN:
      return {kind: 'method', methodId: extraState.methodId || '', target: 'within', mechanismId: '',
          label: functionName + '()'};
    case FunctionKind.INSTANCE_ROBOT:
      return {kind: 'method', methodId: extraState.methodId || '', target: 'robot', mechanismId: '',
          label: Blockly.Msg.ROBOT_LOWER_CASE + '.' + functionName + '()'};
    case FunctionKind.INSTANCE_MECHANISM:
      return {kind: 'method', methodId: extraState.methodId || '', target: 'mechanism',
          mechanismId: extraState.mechanismId || '', label: mechanismName + '.' + functionName + '()'};
    case FunctionKind.INSTANCE_COMPONENT: {
      const componentName = fields[FIELD_COMPONENT_NAME] || extraState.componentName || '';
      const mechanismId = extraState.mechanismId || '';
      return {kind: 'component', componentId: extraState.componentId || '', mechanismId: mechanismId,
          label: (mechanismId ? mechanismName + '.' : '') + componentName + '.' + functionName + '()'};
    }
  }
  return null;
}

/**
 * Changes where the given method call block JSON finds the method it calls. This is used when
 * blocks are moved from one module to another. The block's checks update the method name and
 * arguments when the block is loaded.
 */
export function setMethodCallTargetInBlockJson(
    blockJson: {[key: string]: any}, target: MethodCallTarget): void {
  const extraState = blockJson.extraState as CallPythonFunctionExtraState;
  if (!blockJson.fields) {
    blockJson.fields = {};
  }
  switch (target.kind) {
    case 'within':
      extraState.functionKind = FunctionKind.INSTANCE_WITHIN;
      break;
    case 'robot':
      extraState.functionKind = FunctionKind.INSTANCE_ROBOT;
      break;
    case 'mechanism':
      extraState.functionKind = FunctionKind.INSTANCE_MECHANISM;
      extraState.mechanismId = target.mechanismInRobot.mechanismId;
      extraState.mechanismClassName = target.mechanismInRobot.className;
      blockJson.fields[FIELD_MECHANISM_NAME] = target.mechanismInRobot.name;
      return;
  }
  delete extraState.mechanismId;
  delete extraState.mechanismClassName;
  delete blockJson.fields[FIELD_MECHANISM_NAME];
}

/**
 * Changes which mechanism, if any, the component called by the given component method call block
 * JSON belongs to. Use null for a component in the module the block is in, or in the robot when the
 * block is in an opmode. This is used when blocks are moved from one module to another.
 */
export function setComponentCallMechanismInBlockJson(
    blockJson: {[key: string]: any},
    mechanismInRobot: storageModuleContent.MechanismInRobot | null): void {
  const extraState = blockJson.extraState as CallPythonFunctionExtraState;
  if (!blockJson.fields) {
    blockJson.fields = {};
  }
  if (mechanismInRobot) {
    extraState.mechanismId = mechanismInRobot.mechanismId;
    blockJson.fields[FIELD_MECHANISM_NAME] = mechanismInRobot.name;
  } else {
    delete extraState.mechanismId;
    delete blockJson.fields[FIELD_MECHANISM_NAME];
  }
}

/**
 * If the given mrc_call_python_function block JSON calls a constructor,
 * returns the class name and the input JSON for each argument (undefined if the input
 * isn't in the block JSON). Otherwise, returns null.
 */
export function getConstructorCallFromBlockJson(
    blockJson: {[key: string]: any}
): {className: string, argInputJsons: ({[key: string]: any} | undefined)[]} | null {
  if (blockJson.extraState?.functionKind !== FunctionKind.CONSTRUCTOR ||
      !blockJson.extraState?.moduleOrClassName) {
    return null;
  }
  const args: FunctionArg[] = blockJson.extraState.args ?? [];
  return {
    className: blockJson.extraState.moduleOrClassName,
    argInputJsons: args.map((_arg, i) => blockJson.inputs?.['ARG' + i]),
  };
}

export function upgradeBlockJsonTo_0_6_0(blockJson: any): boolean {
  if (blockJson.extraState && blockJson.extraState.functionKind === FunctionKind.INSTANCE_COMPONENT) {
    if (!blockJson.extraState.componentName) {
      if (blockJson.fields && blockJson.fields[FIELD_COMPONENT_NAME]) {
        blockJson.extraState.componentName = blockJson.fields[FIELD_COMPONENT_NAME];
        return true;
      }
    }
  }
  return false;
}

/**
 * Upgrades a block saved before 0.11.0: if it calls a method on a component whose class comes
 * from an installed library, or calls a function in a module or class from an installed library,
 * adds the library and its version. Returns true if the block was changed. If the library isn't
 * installed, the block is left alone, since the library is unknown.
 */
export function upgradeBlockJsonTo_0_11_0(blockJson: any): boolean {
  const extraState = blockJson.extraState;
  if (!extraState || extraState.library) {
    return false;
  }
  switch (extraState.functionKind) {
    case FunctionKind.INSTANCE_COMPONENT: {
      const library = extraState.componentClassName
          ? getClassData(extraState.componentClassName)?.library
          : undefined;
      if (library) {
        extraState.library = libraryInfoToString(library);
        return true;
      }
      return false;
    }
    case FunctionKind.MODULE:
    case FunctionKind.STATIC:
    case FunctionKind.CONSTRUCTOR:
    case FunctionKind.INSTANCE:
    case FunctionKind.INSTANCE_VARIABLE:
      return addLibraryToExtraState(
          extraState, extraState.moduleOrClassName || extraState.defaultModuleName);
    default:
      return false;
  }
}
