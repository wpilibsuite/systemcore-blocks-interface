// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Create a component with a name of a certain type
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as Blockly from 'blockly';
import { Order } from 'blockly/python';
import ExportOutlinedSvg from '@ant-design/icons-svg/es/asn/ExportOutlined';
import { renderIconDefinitionToSVGElement } from '@ant-design/icons-svg/es/helpers';

import { MRC_STYLE_COMPONENTS } from '../themes/styles'
import { createFieldNonEditableText } from '../fields/FieldNonEditableText';
import { Editor } from '../editor/editor';
import { ExtendedPythonGenerator } from '../editor/extended_python_generator';
import { valueForComponentArgInput } from './utils/value';
import { getModuleTypeForWorkspace } from './utils/workspaces';
import { getMoveComponentHandler } from './utils/move_component_request';
import {
    classNameToShowOnBlocks,
    componentClasses,
    getAllowedTypesForSetCheck,
    getClassData,
    simpleClassName } from './utils/python';
import { makeLegalName } from './utils/validator';
import * as toolboxItems from '../toolbox/items';
import * as storageModule from '../storage/module';
import * as storageNames from '../storage/names';
import * as storageModuleContent from '../storage/module_content';
import { NONCOPYABLE_BLOCK } from './noncopyable_block';
import { NONDISABLEABLE_BLOCK } from './nondisableable_block';
import {
    BLOCK_NAME as MRC_MECHANISM_COMPONENT_HOLDER,
    MechanismComponentHolderBlock,
    mrcDescendantsMayHaveChanged } from './mrc_mechanism_component_holder';
import {
    ClassData,
    FunctionData,
    isPortType,
    LibraryInfo,
    libraryInfoToString,
    parseLibraryInfo,
    upgradePortTypeString } from './utils/python_json_types';
import { localizeInstalledLibraryText } from '../libraries/library_i18n';
import {
    addLibraryToExtraState,
    getBlockLibrary,
    getMissingLibrary,
    updateLibrarySpotColor } from './utils/library_blocks';
import { renameMethodCallers } from './mrc_call_python_function'
import { renameComponentOrMechanism as renameComponentNameInComponentReferenceBlocks } from './mrc_component_reference'


export const BLOCK_NAME = 'mrc_component';
export const OUTPUT_NAME = 'mrc_component';

export const FIELD_NAME = 'NAME';
export const FIELD_TYPE = 'TYPE';
const FIELD_MOVE_TO_MECHANISM = 'MOVE_TO_MECHANISM';

const INPUT_TITLE = 'TITLE';
export const INPUT_ARG_PREFIX = 'ARG';

/**
 * The icon for the field that lets the user move this component into a mechanism. It is ant
 * design's ExportOutlined icon, a box with an arrow leading out of it. Blockly's FieldImage needs
 * an image url rather than a react component, so we render the icon to an svg data url here. It
 * is drawn in white because component blocks have a dark background. Note that ant design's icons
 * don't include the xmlns attribute, which an svg data url needs.
 */
const MOVE_TO_MECHANISM_ICON =
    'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
        renderIconDefinitionToSVGElement(ExportOutlinedSvg, {
          extraSVGAttrs: {
            xmlns: 'http://www.w3.org/2000/svg',
            width: '16',
            height: '16',
            fill: 'white',
          },
        }));

const WARNING_ID_NOT_IN_HOLDER = 'not in holder';
const WARNING_ID_COMPONENT_MISSING_COMPONENT_CLASS = 'missing component class';

type ConstructorArg = {
  name: string,
  type: string,
  defaultValue: string,
};

type ComponentExtraState = {
  componentId?: string,
  importModule?: string,
  className?: string,
  tooltip?: string,
  params?: ConstructorArg[],
  /**
   * The third party library that the component class comes from, as name@version (see
   * libraryInfoToString). Specified only if the class comes from a library. It is saved so that
   * the user can be told which library to install if the class isn't available.
   */
  library?: string,
  /**
   * The module type. Note that this is only present when blocks are created for the toolbox. It is not
   * saved to the blocks file.
   */
  moduleType? : storageModule.ModuleType,
}

export type ComponentBlock = Blockly.Block & ComponentMixin;
interface ComponentMixin extends ComponentMixinType {
  mrcComponentId: string,
  mrcArgs: ConstructorArg[],
  mrcImportModule: string,
  mrcClassName: string,
  mrcTooltip: string,
  mrcLibrary: LibraryInfo | null,

  /**
   * mrcHasNotInHolderWarning is set to true if we set the NOT_IN_HOLDER warning text on the block.
   * It is checked to avoid adding a warning if there already is one. Otherwise, if we get two move
   * events (one for drag and one for snap), and we call setWarningText for both events, we get a
   * detached warning balloon.
   * See https://github.com/wpilibsuite/systemcore-blocks-interface/issues/248.
   */
  mrcHasNotInHolderWarning: boolean,
}
type ComponentMixinType = typeof COMPONENT;

const COMPONENT = {
  /**
   * Block initialization.
   */
  init: function (this: ComponentBlock): void {
    this.mrcHasNotInHolderWarning = false;
    this.mrcLibrary = null;
    this.setStyle(MRC_STYLE_COMPONENTS);
    this.setTooltip(() => {
      return localizeInstalledLibraryText(this.mrcTooltip);
    });
    const nameField = new Blockly.FieldTextInput('')
    nameField.setValidator(this.mrcNameFieldValidator.bind(this, nameField));
    this.appendDummyInput(INPUT_TITLE)
      .appendField(nameField, FIELD_NAME)
      .appendField(Blockly.Msg.OF_TYPE)
      .appendField(createFieldNonEditableText(''), FIELD_TYPE);
    this.setPreviousStatement(true, OUTPUT_NAME);
    this.setNextStatement(true, OUTPUT_NAME);
  },
  ...NONCOPYABLE_BLOCK,
  /**
   * mrcGetReasonCannotMoveToOtherModule is called when this block is dragged onto another tab.
   */
  mrcGetReasonCannotMoveToOtherModule: function (this: ComponentBlock): string {
    // A component in the robot can be moved into a mechanism another way, so say how.
    return this.canMoveToMechanism()
        ? Blockly.Msg.CANNOT_MOVE_ROBOT_COMPONENT_TO_OTHER_TAB
        : Blockly.Msg.CANNOT_MOVE_COMPONENT_TO_OTHER_TAB;
  },
  ...NONDISABLEABLE_BLOCK,

  /**
    * Returns the state of this block as a JSON serializable object.
    */
  saveExtraState: function (this: ComponentBlock): ComponentExtraState {
    const extraState: ComponentExtraState = {
      componentId: this.mrcComponentId,
    };
    extraState.params = [];
    if (this.mrcArgs){
      this.mrcArgs.forEach((arg) => {
        extraState.params!.push({
          name: arg.name,
          type: arg.type,
          defaultValue: arg.defaultValue,
        });
      });
    }
    if (this.mrcImportModule) {
      extraState.importModule = this.mrcImportModule;
    }
    if (this.mrcClassName) {
      extraState.className = this.mrcClassName;
    }
    if (this.mrcTooltip) {
      extraState.tooltip = this.mrcTooltip;
    }
    // Keep the library up to date, so the saved version changes when the library is upgraded.
    this.mrcLibrary = getBlockLibrary(this.mrcClassName, this.mrcLibrary);
    if (this.mrcLibrary) {
      extraState.library = libraryInfoToString(this.mrcLibrary);
    }
    return extraState;
  },
  /**
   * Applies the given state to this block.
   */
  loadExtraState: function (this: ComponentBlock, extraState: ComponentExtraState): void {
    this.mrcComponentId = extraState.componentId ? extraState.componentId : this.id;
    this.mrcImportModule = extraState.importModule ? extraState.importModule : '';
    this.mrcClassName = extraState.className ? extraState.className : '';
    this.mrcTooltip = extraState.tooltip ? extraState.tooltip : '';
    this.mrcLibrary = extraState.library ? parseLibraryInfo(extraState.library) : null;
    this.mrcArgs = [];

    if (extraState.params) {
      extraState.params.forEach((arg) => {
        const upgradedArgType = upgradePortTypeString(arg.type);
        this.mrcArgs.push({
          name: arg.name,
          type: upgradedArgType,
          defaultValue: arg.defaultValue,
        });
      });
    }

    // Update the block to reflect the newly loaded extra state.
    const moduleType = extraState.moduleType ? extraState.moduleType : getModuleTypeForWorkspace(this.workspace);
    if (moduleType === storageModule.ModuleType.ROBOT) {
      // Add input sockets for the arguments.
      for (let i = 0; i < this.mrcArgs.length; i++) {
        const input = this.appendValueInput(INPUT_ARG_PREFIX + i)
          .setAlign(Blockly.inputs.Align.RIGHT)
          .appendField(this.mrcArgs[i].name);
        if (this.mrcArgs[i].type) {
          input.setCheck(getAllowedTypesForSetCheck(this.mrcArgs[i].type));
        }
      }
    }
    updateLibrarySpotColor(this, this.mrcClassName, this.mrcLibrary, INPUT_TITLE);
  },
  mrcNameFieldValidator(this: ComponentBlock, nameField: Blockly.FieldTextInput, name: string): string {
    if (this.isInFlyout) {
      // Flyouts can have multiple methods with identical names.
      return name;
    }

    const otherNames: string[] = [];
    this.workspace.getBlocksByType(BLOCK_NAME)
        .filter(block => block.id !== this.id)
        .forEach((block) => {
          otherNames.push(block.getFieldValue(FIELD_NAME));
        });

    const legalName = makeLegalName(name, otherNames, /* mustBeValidPythonIdentifier */ true);
    const oldName = nameField.getValue();
    if (oldName && oldName !== name && oldName !== legalName) {
      // Rename any callers.
      renameMethodCallers(this.workspace, this.mrcComponentId, legalName);
      renameComponentNameInComponentReferenceBlocks(this.workspace, this.mrcComponentId, legalName);
      const editor = Editor.getEditorForBlocklyWorkspace(this.workspace);
      if (editor) {
        editor.updateToolboxAfterDelay();
      }
    }
    return legalName;
  },
  getComponent: function (this: ComponentBlock): storageModuleContent.Component | null {
    const componentName = this.getFieldValue(FIELD_NAME);
    const componentType = this.mrcClassName;
    const args: storageModuleContent.MethodArg[] = [];
    this.getComponentArgs(args);
    return {
      componentId: this.mrcComponentId,
      name: componentName,
      className: componentType,
      args: args,
    };
  },
  getMechanismInitArgName: function (this: ComponentBlock): string {
    // Return the name of the arg used to represent this component's arguments in a mechanism's
    // constructor or a mechanism's define_hardware method.
    return getMechanismInitArgName(this.getFieldValue(FIELD_NAME));
  },
  getComponentArgs: function (this: ComponentBlock, args: storageModuleContent.MethodArg[]): void {
    // Collect the args for this component block.
    for (let i = 0; i < this.mrcArgs.length; i++) {
      const arg: storageModuleContent.MethodArg = {
        name: this.mrcArgs[i].name,
        type: this.mrcArgs[i].type,
        defaultValue: this.mrcArgs[i].defaultValue,
      }
      args.push(arg);
    }
  },
  /**
   * mrcOnLoad is called for each ComponentBlock when the blocks are loaded in the blockly workspace.
   */
  mrcOnLoad: function(this: ComponentBlock, _editor: Editor): void {
    this.checkBlockIsInHolder();
    this.checkComponentClass();
  },
  /**
   * mrcOnModuleCurrent is called for each ComponentBlock when the module becomes the current module.
   * The component class may have been added or removed by installing or removing a library.
   */
  mrcOnModuleCurrent: function(this: ComponentBlock, _editor: Editor): void {
    updateLibrarySpotColor(this, this.mrcClassName, this.mrcLibrary, INPUT_TITLE);
    this.checkComponentClass();
  },
  /**
   * mrcOnCreate is called for each ComponentBlock when it is created.
   */
  mrcOnCreate: function(this: ComponentBlock, _editor: Editor): void {
    this.checkBlockIsInHolder();
  },
  /**
   * mrcOnMove is called when a ComponentBlock is moved.
   */
  mrcOnMove: function(this: ComponentBlock, editor: Editor, reason: string[]): void {
    this.checkBlockIsInHolder();
    if (reason.includes('connect')) {
      const rootBlock: Blockly.Block | null = this.getRootBlock();
      if (rootBlock && rootBlock.type === MRC_MECHANISM_COMPONENT_HOLDER) {
        (rootBlock as MechanismComponentHolderBlock).setNameOfChildBlock(this);
      }
    }
    mrcDescendantsMayHaveChanged(this.workspace, editor);
  },
  checkBlockIsInHolder: function(this: ComponentBlock): void {
    this.updateMoveToMechanismButton();
    const rootBlock: Blockly.Block | null = this.getRootBlock();
    if (rootBlock && rootBlock.type === MRC_MECHANISM_COMPONENT_HOLDER) {
      // If the root block is the mechanism_component_holder, the component block is allowed to stay.
      // Remove any previous warning.
      this.setWarningText(null, WARNING_ID_NOT_IN_HOLDER);
      this.mrcHasNotInHolderWarning = false;
    } else {
      // Otherwise, add a warning to the block.
      if (!this.mrcHasNotInHolderWarning) {
        this.setWarningText(Blockly.Msg.WARNING_COMPONENT_NOT_IN_HOLDER, WARNING_ID_NOT_IN_HOLDER);
        const icon = this.getIcon(Blockly.icons.IconType.WARNING);
        if (icon) {
          icon.setBubbleVisible(true);
        }
        this.mrcHasNotInHolderWarning = true;
      }
    }
  },
  /**
   * Returns whether this component block can be moved into a mechanism. Only a component that
   * belongs to the robot can be moved into a mechanism.
   */
  canMoveToMechanism: function(this: ComponentBlock): boolean {
    if (this.isInFlyout || this.isInMutator || this.workspace.isReadOnly()) {
      return false;
    }
    if (getModuleTypeForWorkspace(this.workspace) !== storageModule.ModuleType.ROBOT) {
      return false;
    }
    const rootBlock: Blockly.Block | null = this.getRootBlock();
    if (!rootBlock || rootBlock.type !== MRC_MECHANISM_COMPONENT_HOLDER) {
      return false;
    }
    // There is no handler when this workspace isn't showing in a tab, for example when it is a
    // headless workspace or a read-only preview of a sample.
    return getMoveComponentHandler(this.workspace) !== null;
  },
  /**
   * Adds or removes the field that the user clicks to move this component into a mechanism.
   */
  updateMoveToMechanismButton: function(this: ComponentBlock): void {
    const hasButton = this.getField(FIELD_MOVE_TO_MECHANISM) !== null;
    const shouldHaveButton = this.canMoveToMechanism();
    if (hasButton === shouldHaveButton) {
      return;
    }
    const titleInput = this.getInput(INPUT_TITLE);
    if (!titleInput) {
      return;
    }
    if (shouldHaveButton) {
      const field = new Blockly.FieldImage(
          MOVE_TO_MECHANISM_ICON, 16, 16, Blockly.Msg.MOVE_COMPONENT_TO_MECHANISM,
          () => {
            const handler = getMoveComponentHandler(this.workspace);
            if (handler) {
              handler(this);
            }
          });
      // Look up the message when the tooltip is shown, rather than now, so that the tooltip is in
      // the current language even if the user changes languages after this field is created.
      field.setTooltip(() => Blockly.Msg.MOVE_COMPONENT_TO_MECHANISM);
      titleInput.appendField(field, FIELD_MOVE_TO_MECHANISM);
    } else {
      titleInput.removeField(FIELD_MOVE_TO_MECHANISM);
    }
  },
  /**
   * mrcGetMissingLibrary is called by the editor to find the libraries that need to be installed.
   * Returns the library that the component class comes from if it is known and the library isn't
   * installed, otherwise null.
   */
  mrcGetMissingLibrary: function(this: ComponentBlock): LibraryInfo | null {
    if (!this.mrcLibrary) {
      return null;
    }
    return getMissingLibrary(this.mrcClassName, this.mrcLibrary);
  },
  /**
   * Checks whether the component class exists and if not, puts a warning on the block.
   */
  checkComponentClass: function(this: ComponentBlock): void {
    const componentType = this.mrcClassName;
    const classData = getClassData(componentType);
    if (classData) {
      // Remove previous warning.
      this.setWarningText(null, WARNING_ID_COMPONENT_MISSING_COMPONENT_CLASS);
    } else {
      // Otherwise, add a warning to the block, naming the library to install if that is why the
      // class is missing.
      const missingLibrary = this.mrcGetMissingLibrary();
      const warningText = missingLibrary
          ? Blockly.Msg.WARNING_COMPONENT_MISSING_COMPONENT_CLASS_FROM_LIBRARY
              .replace('{{libraryName}}', missingLibrary.name)
              .replace('{{libraryVersion}}', missingLibrary.version)
          : Blockly.Msg.WARNING_COMPONENT_MISSING_COMPONENT_CLASS;
      this.setWarningText(warningText, WARNING_ID_COMPONENT_MISSING_COMPONENT_CLASS);
      const icon = this.getIcon(Blockly.icons.IconType.WARNING);
      if (icon) {
        icon.setBubbleVisible(true);
      }
      if (this.rendered) {
        (this as unknown as Blockly.BlockSvg).bringToFront();
      }
    }
  },

  /**
   * mrcShowSimpleClassNames is called for each ComponentBlock:
   * 1. after a block is loaded in the blockly workspace
   * 2. after a block is created
   * 3. when showSimpleClassNames has been changed
   */
  mrcShowSimpleClassNames: function(this: ComponentBlock, _editor: Editor, showSimpleClassNames: boolean): void {
    this.setFieldValue(classNameToShowOnBlocks(this.mrcClassName, showSimpleClassNames), FIELD_TYPE);
  },

  /**
   * mrcChangeIds is called when a module is copied so that the copy has different ids than the original.
   */
  mrcChangeIds: function (this: ComponentBlock, oldIdToNewId: { [oldId: string]: string }): void {
    if (this.mrcComponentId in oldIdToNewId) {
      this.mrcComponentId = oldIdToNewId[this.mrcComponentId];
    }
  },
  mrcGetFullLabel: function(this: ComponentBlock): string {
    return this.getFieldValue(FIELD_NAME) + ' ' + Blockly.Msg.OF_TYPE + ' ' + this.mrcClassName;
  },
};

export const setup = function () {
  Blockly.Blocks[BLOCK_NAME] = COMPONENT;
}

export const pythonFromBlock = function (
  block: ComponentBlock,
  generator: ExtendedPythonGenerator,
) {
  if (block.mrcImportModule) {
    generator.importModule(block.mrcImportModule);
  }

  const componentName = block.getFieldValue(FIELD_NAME);
  const componentType = block.mrcClassName;
  let code = 'self.' + componentName + ' = ' + componentType + '(\n';

  if (generator.getModuleType() === storageModule.ModuleType.ROBOT) {
    // In a robot, a componet block has input sockets.
    for (let i = 0; i < block.mrcArgs.length; i++) {
      let argCode = generator.valueToCode(block, INPUT_ARG_PREFIX + i, Order.NONE);
      // mrc_port blocks generate python code where each port parameter is followed by a comma, a
      // comment, and a newline. But other blocks don't do that.
      if (!isPortType(block.mrcArgs[i].type)) {
        argCode += ', # ' + block.mrcArgs[i].name + '\n';
      }
      code += generator.prefixLines(argCode, generator.INDENT);
    }
  } else {
    // In a mechanism, a component block does not have input sockets.
    // Each argument of the mechanism's constructor (and the mechanism's define_hardware method) is
    // a tuple containing the constructor parameters of a component.
    // Use the * operator to unpack the elements of the tuple and pass each
    // element as a separate positional argument to the component constructor.
    code += generator.INDENT + '*' + block.getMechanismInitArgName() + ',\n';
  }
  code += ')\n';

  return generator.addErrorHandlingCode(block, block.mrcGetFullLabel(), code);
}

/**
 * Upgrades a block saved before 0.11.0: if its component class comes from an installed library,
 * adds the library and its version. Returns true if the block was changed. If the library isn't
 * installed, the block is left alone, since the library is unknown.
 */
export function upgradeBlockJsonTo_0_11_0(blockJson: any): boolean {
  const extraState = blockJson.extraState;
  return extraState ? addLibraryToExtraState(extraState, extraState.className) : false;
}

export function getAllPossibleComponents(
    moduleType: storageModule.ModuleType,
    showSimpleClassNames: boolean,
    classes: ClassData[] = componentClasses): toolboxItems.ContentsType[] {
  const contents: toolboxItems.ContentsType[] = [];
  // Iterate through the component classes, which are the built-in ones unless classes from a third
  // party library are given, and add definition blocks.
  classes.forEach(classData => {
    const componentName = 'my_' + storageNames.pascalCaseToSnakeCase(simpleClassName(classData.className));

    // Only a component in the robot has inputs for its args, so outside the robot two
    // constructors that take the same kinds of args produce blocks that look exactly alike.
    // Show only the first of those, since there would be no way to tell them apart.  This is for
    // inside the mechanism, where the component blocks don't have inputs for their args.  In the 
    // robot, show all the constructors, since they have different inputs for their args and can be 
    // told apart.
    const argTypesAlreadyAdded: string[] = [];
    classData.constructors.forEach(constructorData => {
       if (constructorData.isComponent) {
         if (moduleType !== storageModule.ModuleType.ROBOT) {
           const argTypes = getComponentArgTypes(constructorData);
           if (argTypesAlreadyAdded.includes(argTypes)) {
             return;
           }
           argTypesAlreadyAdded.push(argTypes);
         }
         contents.push(createComponentBlock(componentName, classData, constructorData, moduleType, showSimpleClassNames));
       }
    });
  });

  return contents;
}

/**
 * Returns the kinds of args the given constructor takes, as a single string, so that two
 * constructors that differ only in the default values of their args can be recognized.
 */
function getComponentArgTypes(constructorData: FunctionData): string {
  return (constructorData.componentArgs ?? [])
      .map(argData => argData.type)
      .join(', ');
}

export function getMechanismInitArgName(componentName: string): string {
  return componentName + '_args';
}

function createComponentBlock(
    componentName: string,
    classData: ClassData,
    constructorData: FunctionData,
    moduleType: storageModule.ModuleType,
    showSimpleClassNames: boolean): toolboxItems.Block {
  const extraState: ComponentExtraState = {
    importModule: classData.moduleName,
    className: classData.className,
    tooltip: constructorData.tooltip,
    params: [],
    moduleType: moduleType,
  };
  if (classData.library) {
    extraState.library = libraryInfoToString(classData.library);
  }
  if (!constructorData.componentArgs) {
    throw new Error('ConstructorData does not have componentArgs.');
  }
  const fields: {[key: string]: any} = {};
  fields[FIELD_NAME] = componentName;
  fields[FIELD_TYPE] = classNameToShowOnBlocks(classData.className, showSimpleClassNames);
  const inputs: {[key: string]: any} = {};

  let i = 0;
  constructorData.componentArgs.forEach((argData) => {
    extraState.params!.push({
      name: argData.name,
      type: argData.type,
      defaultValue: argData.defaultValue,
    });
    if (moduleType == storageModule.ModuleType.ROBOT) {
      const input = valueForComponentArgInput(argData.type, argData.defaultValue, showSimpleClassNames);
      if (input) {
        inputs[INPUT_ARG_PREFIX + i] = input;
      }
    }
    i++;
  });
  return new toolboxItems.Block(BLOCK_NAME, extraState, fields, Object.keys(inputs).length ? inputs : null);
}
