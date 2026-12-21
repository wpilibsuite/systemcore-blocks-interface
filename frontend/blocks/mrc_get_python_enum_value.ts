// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author lizlooney@google.com (Liz Looney)
 */


import * as Blockly from 'blockly';
import { Order } from 'blockly/python';

import { classNameToShowOnBlocks, getEnumData, getOutputCheck } from './utils/python';
import {
    EnumData,
    LibraryInfo,
    libraryInfoToString,
    parseLibraryInfo } from './utils/python_json_types';
import {
    addLibraryToExtraState,
    getBlockLibrary,
    getMissingLibrary,
    getMissingLibraryWarning,
    updateLibrarySpotColor } from './utils/library_blocks';
import { Editor } from '../editor/editor';
import { ExtendedPythonGenerator } from '../editor/extended_python_generator';
import { createFieldDropdown } from '../fields/FieldDropdown';
import { createFieldNonEditableText, replaceNonEditableTextField } from '../fields/FieldNonEditableText';
import { MRC_STYLE_ENUM } from '../themes/styles'
import * as toolboxItems from '../toolbox/items';
import { replaceTokens } from './tokens';


// A block to access a python enum.

export const BLOCK_NAME = 'mrc_get_python_enum_value';

const FIELD_ENUM_CLASS_NAME = 'ENUM_TYPE';
const FIELD_ENUM_VALUE = 'ENUM_VALUE';

const WARNING_ID_ENUM_CHANGED = 'enum changed';

// Variables and functions used for populating the drop down field for the enum values.

const PythonEnumValues = Object.create(null);
const PythonEnumTooltips = Object.create(null);

export function initializeEnum(
    enumClassName: string, enumValues: string[], tooltips: string[] | string): void {
  PythonEnumValues[enumClassName] = enumValues;
  PythonEnumTooltips[enumClassName] = tooltips;
}

type GetPythonEnumValueBlock = Blockly.Block & GetPythonEnumValueMixin;
interface GetPythonEnumValueMixin extends GetPythonEnumValueMixinType {
  mrcEnumType: string,
  mrcImportModule: string,
  mrcLibrary: LibraryInfo | null,
}
type GetPythonEnumValueMixinType = typeof GET_PYTHON_ENUM_VALUE;

/** Extra state for serialising mrc_get_python_enum_value blocks. */
type GetPythonEnumValueExtraState = {
  enumType: string,
  importModule: string,
  /**
   * The third party library that the enum comes from, as name@version (see libraryInfoToString).
   * Specified only if the enum comes from a library.
   */
  library?: string,
};

const GET_PYTHON_ENUM_VALUE = {
  /**
   * Block initialization.
   */
  init: function(this: GetPythonEnumValueBlock): void {
    this.mrcLibrary = null;
    this.appendDummyInput('ENUM')
        .appendField(createFieldNonEditableText(''), FIELD_ENUM_CLASS_NAME)
        .appendField('.');
    this.setStyle(MRC_STYLE_ENUM);
    this.setTooltip(() => {
      const enumClassName = this.mrcEnumType;
      const enumValue = this.getFieldValue(FIELD_ENUM_VALUE);
      let tooltip = replaceTokens(Blockly.Msg['GET_ENUM_VALUE_TOOLTIP'], {
        enumName: enumClassName,
        valueName: enumValue
      });
      const enumTooltip = PythonEnumTooltips[enumClassName]
      if (enumTooltip) {
        if (typeof enumTooltip === 'string') {
          tooltip += '\n\n' + enumTooltip;
        } else if (typeof enumTooltip === "object") {
          if (enumValue in enumTooltip) {
            tooltip += '\n\n' + enumTooltip[enumValue];
          }
        }
      }
      return tooltip;
    });
  },
  /**
   * Returns the state of this block as a JSON serializable object.
   */
  saveExtraState: function(
      this: GetPythonEnumValueBlock): GetPythonEnumValueExtraState {
    const extraState: GetPythonEnumValueExtraState = {
      enumType: this.mrcEnumType,
      importModule: '',
    };
    if (this.mrcImportModule) {
      extraState.importModule = this.mrcImportModule;
    }
    // Blocks in a library's toolbox are defined without the library, and a block dragged from the
    // flyout is copied by saving it, so this is where those blocks get their library. This also
    // updates the saved version when the library is upgraded.
    this.mrcLibrary = getBlockLibrary(this.mrcEnumType, this.mrcLibrary);
    if (this.mrcLibrary) {
      extraState.library = libraryInfoToString(this.mrcLibrary);
    }
    return extraState;
  },
  /**
   * Applies the given state to this block.
   */
  loadExtraState: function(
      this: GetPythonEnumValueBlock,
      extraState: GetPythonEnumValueExtraState
  ): void {
    this.mrcEnumType = extraState.enumType;
    this.mrcImportModule = extraState.importModule ? extraState.importModule : '';
    this.mrcLibrary = extraState.library ? parseLibraryInfo(extraState.library) : null;
    this.updateBlock_();
  },
  /**
   * Update the block to reflect the newly loaded extra state.
   */
  updateBlock_: function(this: GetPythonEnumValueBlock): void {
    // Set the output plug.
    this.setPreviousStatement(false, null);
    this.setNextStatement(false, null);
    const outputCheck = getOutputCheck(this.mrcEnumType);
    if (outputCheck) {
      this.setOutput(true, outputCheck);
    } else {
      this.setOutput(true);
    }
    // Create the drop-down with the enum values.
    let enumValues = PythonEnumValues[this.mrcEnumType];
    if (enumValues) {
      this.getInput('ENUM')!
          .appendField(createFieldDropdown(enumValues), FIELD_ENUM_VALUE);
    } else {
      // This enum no longer exists. Create a field to hold the enum value.
      // In checkBlock, we'll put a warning on the block.
      this.getInput('ENUM')!
        .appendField(createFieldNonEditableText(''), FIELD_ENUM_VALUE)
    }
    updateLibrarySpotColor(this, this.mrcEnumType, this.mrcLibrary, 'ENUM');
  },

  /**
   * mrcOnLoad is called for each GetPythonEnumValueBlock when the blocks are loaded in the blockly
   * workspace.
   */
  mrcOnLoad: function(this: GetPythonEnumValueBlock, _editor: Editor): void {
    this.checkBlock();
  },
  /**
   * mrcOnModuleCurrent is called for each GetPythonEnumValueBlock when the module becomes the
   * current module. The enum may have been added or removed by installing or removing a library.
   */
  mrcOnModuleCurrent: function(this: GetPythonEnumValueBlock, _editor: Editor): void {
    replaceNonEditableTextField(
        this, FIELD_ENUM_VALUE, getEnumData(this.mrcEnumType)?.enumValues,
        () => createFieldDropdown(PythonEnumValues[this.mrcEnumType]));
    updateLibrarySpotColor(this, this.mrcEnumType, this.mrcLibrary, 'ENUM');
    this.checkBlock();
  },
  /**
   * mrcGetMissingLibrary is called by the editor to find the libraries that need to be installed.
   * Returns the library that the enum comes from if it isn't installed, otherwise null.
   */
  mrcGetMissingLibrary: function(this: GetPythonEnumValueBlock): LibraryInfo | null {
    return getMissingLibrary(this.mrcEnumType, this.mrcLibrary);
  },
  checkBlock: function(this: GetPythonEnumValueBlock): void {
    const warnings: string[] = [];

    const missingLibrary = this.mrcGetMissingLibrary();
    const enumClassName = this.mrcEnumType;
    const enumData = getEnumData(enumClassName);
    if (missingLibrary) {
      warnings.push(getMissingLibraryWarning(missingLibrary));
    } else if (enumData) {
      const blockEnumValue = this.getFieldValue(FIELD_ENUM_VALUE);
      if (!enumData.enumValues.includes(blockEnumValue)) {
        warnings.push(Blockly.Msg.WARNING_GET_ENUM_VALUE_MISSING_VALUE);
      }
    } else {
      warnings.push(Blockly.Msg.WARNING_GET_ENUM_VALUE_MISSING_ENUM);
    }

    if (warnings.length) {
      // Add a warnings to the block.
      const warningText = warnings.join('\n\n');
      this.setWarningText(warningText, WARNING_ID_ENUM_CHANGED);
      const icon = this.getIcon(Blockly.icons.IconType.WARNING);
      if (icon) {
        icon.setBubbleVisible(true);
      }
      if (this.rendered) {
        (this as unknown as Blockly.BlockSvg).bringToFront();
      }
    } else {
      // Clear the existing warning on the block.
      this.setWarningText(null, WARNING_ID_ENUM_CHANGED);
    }
  },

  /**
   * mrcShowSimpleClassNames is called for each GetPythonEnumValueBlock:
   * 1. after a block is loaded in the blockly workspace
   * 2. after a block is created
   * 3. when showSimpleClassNames has been changed
   */
  mrcShowSimpleClassNames: function(this: GetPythonEnumValueBlock, _editor: Editor, showSimpleClassNames: boolean): void {
      this.setFieldValue(
          classNameToShowOnBlocks(this.mrcEnumType, showSimpleClassNames), FIELD_ENUM_CLASS_NAME);
  },
};

export const setup = function() {
  Blockly.Blocks[BLOCK_NAME] = GET_PYTHON_ENUM_VALUE;
};

export const pythonFromBlock = function(
    block: GetPythonEnumValueBlock,
    generator: ExtendedPythonGenerator,
) {
  const enumClassName = block.mrcEnumType;
  const enumValue = block.getFieldValue(FIELD_ENUM_VALUE);
  if (block.mrcImportModule) {
    generator.importModule(block.mrcImportModule);
  }
  const code = enumClassName + '.' + enumValue;
  return [code, Order.MEMBER];
};

// Functions used for creating blocks for the toolbox.

export function addEnumBlocks(
    enums: EnumData[],
    commonContents: toolboxItems.ContentsType[],
    moreContents: toolboxItems.ContentsType[],
    showSimpleClassNames: boolean) {
  for (const enumData of enums) {
    for (const enumValue of enumData.enumValues) {
      const block = createEnumBlock(enumValue, enumData, showSimpleClassNames);
      // TODO: perhaps later, we could look at each value to allow for common and 
      // infrequent values within the same enum, but for now we'll just put the 
      // entire enum in common or more based on the isCommon property of the EnumData.
      if (enumData.isCommon) {
        commonContents.push(block);
      } else {
        moreContents.push(block);
      }
    }
  }
}

export function createEnumBlock(
    enumValue: string,
    enumData: EnumData,
    showSimpleClassNames: boolean): toolboxItems.Block {
  const extraState: GetPythonEnumValueExtraState = {
    enumType: enumData.enumClassName,
    importModule: enumData.moduleName,
  };
  const fields: {[key: string]: any} = {};
  fields[FIELD_ENUM_CLASS_NAME] = classNameToShowOnBlocks(enumData.enumClassName, showSimpleClassNames);
  fields[FIELD_ENUM_VALUE] = enumValue;
  return new toolboxItems.Block(BLOCK_NAME, extraState, fields, null);
}

/**
 * Upgrades a block saved before 0.11.0: if its enum comes from an installed library, adds the
 * library and its version. Returns true if the block was changed.
 */
export function upgradeBlockJsonTo_0_11_0(blockJson: any): boolean {
  return addLibraryToExtraState(blockJson.extraState, blockJson.extraState?.enumType);
}
