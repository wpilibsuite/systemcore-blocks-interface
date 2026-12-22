// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author lizlooney@google.com (Liz Looney)
 */

import * as semver from 'semver';
import * as Blockly from 'blockly/core';

import * as commonStorage from './common_storage';
import * as callPythonFunctionBlock from '../blocks/mrc_call_python_function';
import * as classMethodDefBlock from '../blocks/mrc_class_method_def';
import * as componentBlock from '../blocks/mrc_component';
import * as getPythonEnumValueBlock from '../blocks/mrc_get_python_enum_value';
import * as getPythonVariableBlock from '../blocks/mrc_get_python_variable';
import * as fieldGamepads from '../fields/field_gamepads';
import * as gamepadAnalogBlock from '../blocks/mrc_gamepad_analog';
import * as gamepadBooleanBlock from '../blocks/mrc_gamepad_boolean';
import * as mechanismBlock from '../blocks/mrc_mechanism';
import * as mechanismComponentHolderBlock from '../blocks/mrc_mechanism_component_holder';
import * as opModeDetailsBlock from '../blocks/mrc_opmode_details';
import * as portBlock from '../blocks/mrc_port';
import * as setPythonVariableBlock from '../blocks/mrc_set_python_variable';
import * as storageModule from './module';
import * as storageModuleContent from './module_content';
import * as storageNames from './names';
import * as storageProject from './project';
import * as workspaces from '../blocks/utils/workspaces';
import { GamepadTypeUtils } from '../types/GamepadType';

declare const __APP_VERSION__: string;

export const CURRENT_VERSION: string = __APP_VERSION__;

/**
 * Thrown when a project was saved by a newer major.minor version of Blocks than this one. Its
 * files may use blocks or formats this version doesn't know, so it isn't loaded.
 */
export class ProjectTooNewError extends Error {
  constructor(readonly projectName: string, readonly projectVersion: string) {
    super(`The project ${projectName} was saved by Blocks ${projectVersion}, which is newer than ` +
        `this version (${CURRENT_VERSION}).`);
    this.name = 'ProjectTooNewError';
  }
}

/**
 * Throws a ProjectTooNewError if the given project version has a newer major.minor than this
 * version of Blocks. A newer patch version is fine, since patch versions don't change the format.
 */
export function checkProjectVersionIsNotTooNew(projectName: string, projectVersion: string): void {
  // ~X.Y.Z is every version with the same major.minor as this one, so gtr is true only if the
  // project's major.minor is newer.
  if (semver.gtr(projectVersion, `~${CURRENT_VERSION}`)) {
    throw new ProjectTooNewError(projectName, projectVersion);
  }
}

export async function upgradeProjectIfNecessary(
    storage: commonStorage.Storage, projectName: string): Promise<void> {
  const projectInfo = await storageProject.fetchProjectInfo(storage, projectName);

  // Don't load (or change) a project saved by a newer version of Blocks.
  checkProjectVersionIsNotTooNew(projectName, projectInfo.version);

  // If only the patch version changed (same major.minor), no migration needed.
  const sameMajorMinor =
      semver.major(projectInfo.version) === semver.major(CURRENT_VERSION) &&
      semver.minor(projectInfo.version) === semver.minor(CURRENT_VERSION);
  
  if (sameMajorMinor) {
    return;
  }

  // Major or minor version changed — add migration functions here for future transitions.
  if (semver.lt(projectInfo.version, '0.9.0')) {
    // Events were removed in 0.9.0. This is done before the other upgrades because some of them
    // load the blocks into a workspace, which fails if the blocks have mrc_event blocks or
    // mrc_mechanism_component_holder blocks with an EVENTS input.
    await upgradeBlocksFiles(
        storage, projectName,
        anyModuleType, upgradeTo_0_9_0,
        noModuleTypes, noUpgrade);
  }
  if (semver.lt(projectInfo.version, '0.3.0')) {
    await upgradeBlocksFiles(
        storage, projectName,
        anyModuleType, upgradeA301ToCanPort,
        noModuleTypes, noUpgrade);
  }
  if (semver.lt(projectInfo.version, '0.4.0')) {
    // Back to snake_case for python variable, function/method, and argument names.
    // mrc_class_method_def blocks for mechanism 'opmodeStart' method need to be changed to 'opmode_start'.
    // mrc_class_method_def blocks for mechanism 'opmodePeriodic' method need to be changed to 'opmode_periodic'.
    // mrc_class_method_def blocks for mechanism 'opmodeEnd' method need to be changed to 'opmode_end'.
    await upgradeBlocksFiles(
        storage, projectName,
        noModuleTypes, noPreupgrade,
        isMechanism, classMethodDefBlock.upgradeTo_0_4_0);
  }
  if (semver.lt(projectInfo.version, '0.6.0')) {
    await upgradeBlocksFiles(
        storage, projectName,
        anyModuleType, upgradeTo_0_6_0,
        noModuleTypes, noUpgrade);
  }
  if (semver.lt(projectInfo.version, '0.7.0')) {
    await upgradeBlocksFiles(
        storage, projectName,
        anyModuleType, upgradeTo_0_7_0,
        noModuleTypes, noUpgrade);
  }
  if (semver.lt(projectInfo.version, '0.8.0')) {
    await upgradeBlocksFiles(
        storage, projectName,
        isOpMode, upgradeTo_0_8_0,
        noModuleTypes, noUpgrade);
  }
  if (semver.lt(projectInfo.version, '0.10.0')) {
    await upgradeBlocksFiles(
        storage, projectName,
        anyModuleType, upgradeTo_0_10_0,
        noModuleTypes, noUpgrade);
    projectInfo.gamepadConfig = upgradeGamepadConfigTo_0_10_0(projectInfo.gamepadConfig);
  }
  if (semver.lt(projectInfo.version, '0.11.0')) {
    // This uses the installed libraries, so they must be registered before projects are fetched.
    await upgradeBlocksFiles(
        storage, projectName,
        anyModuleType, upgradeTo_0_11_0,
        noModuleTypes, noUpgrade);
  }
  if (semver.lt(projectInfo.version, '2027.1.0-beta.1')) {
    await upgradeBlocksFiles(
        storage, projectName,
        isRobotOrMechanism, upgradeTo_2027_1_0,
        noModuleTypes, noUpgrade);
  }

  projectInfo.version = CURRENT_VERSION;
  await storageProject.saveProjectInfo(storage, projectName, projectInfo);
}

async function upgradeBlocksFiles(
    storage: commonStorage.Storage,
    projectName: string,
    preupgradePredicate: (moduleType: storageModule.ModuleType) => boolean,
    preupgradeFunc: (moduleContentText: string) => string,
    upgradePredicate: (moduleType: storageModule.ModuleType) => boolean,
    upgradeFunc: (w: Blockly.Workspace) => void
): Promise<void> {
  const projectFileNames: string[] = await storage.list(
    storageNames.makeProjectDirectoryPath(projectName));
  for (const projectFileName of projectFileNames) {
    if (!storageNames.isValidModuleFileName(projectFileName)) {
      continue;
    }
    const modulePath = storageNames.makeFilePath(projectName, projectFileName);
    const moduleType = storageNames.getModuleType(modulePath);
    const originalModuleContentText = await storage.fetchFileContentText(modulePath);
    let moduleContentText = originalModuleContentText;

    if (preupgradePredicate(moduleType)) {
      moduleContentText = preupgradeFunc(moduleContentText);
    }

    if (upgradePredicate(moduleType)) {
      const moduleContent = storageModuleContent.parseModuleContentText(moduleContentText);
      let blocks = moduleContent.getBlocks();

      // Create a temporary workspace to upgrade the blocks.
      const headlessWorkspace = workspaces.createHeadlessWorkspace(moduleType);

      try {
        Blockly.serialization.workspaces.load(blocks, headlessWorkspace);
        upgradeFunc(headlessWorkspace);
        blocks = Blockly.serialization.workspaces.save(headlessWorkspace);
      } finally {
        workspaces.destroyHeadlessWorkspace(headlessWorkspace);
      }

      moduleContent.setBlocks(blocks);
      moduleContentText = moduleContent.getModuleContentText();
    }

    if (moduleContentText !== originalModuleContentText) {
      await storage.saveFile(modulePath, moduleContentText);
    }
  }
}

/** Predicate: all module types are affected. */
function anyModuleType(_moduleType: storageModule.ModuleType): boolean {
  return true;
}

/** Predicate: only OpMode modules are affected. */
function isOpMode(moduleType: storageModule.ModuleType): boolean {
  return moduleType === storageModule.ModuleType.OPMODE;
}

/** Predicate: only Mechanism modules are affected. */
function isMechanism(moduleType: storageModule.ModuleType): boolean {
  return moduleType === storageModule.ModuleType.MECHANISM;
}

/** Predicate: only Robot and Mechanism modules are affected. */
function isRobotOrMechanism(moduleType: storageModule.ModuleType): boolean {
  return moduleType === storageModule.ModuleType.ROBOT ||
      moduleType === storageModule.ModuleType.MECHANISM;
}

/** Predicate: only Robot modules are affected. */
// @ts-expect-error: declared but not used
function isRobot(moduleType: storageModule.ModuleType): boolean {
  return moduleType === storageModule.ModuleType.ROBOT;
}

/** Predicate: no modules are affected. */
function noModuleTypes(_moduleType: storageModule.ModuleType): boolean {
  return false;
}

/** Pre-upgrade passthrough: makes no changes to moduleContentText. */
function noPreupgrade(moduleContentText: string): string {
  return moduleContentText;
}

/** Upgrade passthrough: makes no changes to the workspace. */
function noUpgrade(_workspace: Blockly.Workspace): void {
}

// Upgrade from before 0.3.0: rev.A301 used to take two int arguments, busId and deviceId.
// It now takes a single port argument, so that A301s can be checked for using the same
// CAN bus and device id as another component.

const A301_CLASS_NAME = 'rev.A301';
const A301_ARG_NAME = 'a301';
const A301_ARG_TYPE = 'SYSTEMCORE_CAN_PORT__CAN_DEVICE_ID';
// The bus id defaults to 5, which is the first Motioncore CAN bus, shown as MC00. The
// device id defaults to 3, which is the device id an A301 has out of the factory.
const A301_ARG_DEFAULT_VALUE = '5__3';
const A301_OLD_BUS_ID_ARG_NAME = 'busId';
const A301_OLD_DEVICE_ID_ARG_NAME = 'deviceId';
const A301_OLD_ARG_TYPE = 'int';

const MATH_NUMBER_BLOCK_NAME = 'math_number';
const MATH_NUMBER_FIELD_NUM = 'NUM';
const INPUT_ARG_PREFIX = 'ARG';

/** The largest bus id that the CAN bus dropdown offers. */
const MAX_CAN_BUS_ID = 24;
/** The largest device id that the CAN device id dropdown offers. */
const MAX_CAN_DEVICE_ID = 15;

/** The single port argument that replaces the old busId and deviceId arguments. */
function makeA301Arg(): storageModuleContent.MethodArg {
  return {
    name: A301_ARG_NAME,
    type: A301_ARG_TYPE,
    defaultValue: A301_ARG_DEFAULT_VALUE,
  };
}

/** Returns whether the given args are the old busId and deviceId arguments. */
function isOldA301Args(args: any): boolean {
  return Array.isArray(args) && args.length === 2 &&
      args[0].name === A301_OLD_BUS_ID_ARG_NAME && args[0].type === A301_OLD_ARG_TYPE &&
      args[1].name === A301_OLD_DEVICE_ID_ARG_NAME && args[1].type === A301_OLD_ARG_TYPE;
}

/**
 * Returns whether the given mechanism block parameters are the old busId and deviceId
 * arguments of a single A301 component. The robot module doesn't say which class each of a
 * mechanism's components is, so we have to recognize the arguments themselves.
 */
function isOldA301ParameterPair(parameter: any, nextParameter: any): boolean {
  return parameter.componentId !== undefined &&
      parameter.componentId === nextParameter.componentId &&
      parameter.name === A301_OLD_BUS_ID_ARG_NAME && parameter.type === A301_OLD_ARG_TYPE &&
      parameter.componentArgsIndex === 0 &&
      nextParameter.name === A301_OLD_DEVICE_ID_ARG_NAME &&
      nextParameter.type === A301_OLD_ARG_TYPE &&
      nextParameter.componentArgsIndex === 1;
}

/**
 * Returns the value of the math_number block plugged into the given input, or null if the
 * input is empty or holds some other kind of block.
 */
function getMathNumberValue(input: any): string | null {
  if (!input || !input.block || input.block.type !== MATH_NUMBER_BLOCK_NAME) {
    return null;
  }
  const fields = input.block.fields;
  if (!fields || fields[MATH_NUMBER_FIELD_NUM] === undefined ||
      fields[MATH_NUMBER_FIELD_NUM] === null) {
    return null;
  }
  return String(fields[MATH_NUMBER_FIELD_NUM]);
}

/**
 * Returns the input holding the port block that replaces the old busId and deviceId
 * math_number blocks, or null if either of them is missing.
 */
function makeA301PortInput(busIdInput: any, deviceIdInput: any, where: string): any {
  const busId = getMathNumberValue(busIdInput);
  const deviceId = getMathNumberValue(deviceIdInput);
  if (busId === null || deviceId === null) {
    console.warn('upgrade to 0.3.0: could not read the bus id and device id of the A301 in ' +
        where + '. Its port will have to be filled in again.');
    return null;
  }
  // The dropdowns can only show values that they offer, so tell the user if we are about to
  // put a value into one that it doesn't have.
  if (Number(busId) < 0 || Number(busId) > MAX_CAN_BUS_ID) {
    console.warn('upgrade to 0.3.0: the A301 in ' + where + ' has bus id ' + busId +
        ', which is not a bus that can be selected.');
  }
  if (Number(deviceId) < 0 || Number(deviceId) > MAX_CAN_DEVICE_ID) {
    console.warn('upgrade to 0.3.0: the A301 in ' + where + ' has device id ' + deviceId +
        ', which is not a device id that can be selected.');
  }
  return portBlock.createPort(A301_ARG_TYPE, busId + '__' + deviceId);
}

/**
 * Changes the two int arguments of every rev.A301 component into a single port argument.
 */
export function upgradeA301ToCanPort(moduleContentText: string): string {
  const parsedContent = JSON.parse(moduleContentText);
  let changed = false;

  // Update the components metadata, which has its own copy of each component's args.
  ['components', 'privateComponents'].forEach(key => {
    const components = parsedContent[key];
    if (!Array.isArray(components)) {
      return;
    }
    components.forEach((component: any) => {
      if (component.className === A301_CLASS_NAME && isOldA301Args(component.args)) {
        component.args = [makeA301Arg()];
        changed = true;
      }
    });
  });

  // Upgrade the blocks.
  const visitBlockJson = (blockJson: {[key: string]: any}): void => {
    if (blockJson.type === componentBlock.BLOCK_NAME) {
      if (upgradeA301InComponentBlockJson(blockJson)) {
        changed = true;
      }
    } else if (blockJson.type === mechanismBlock.BLOCK_NAME) {
      if (upgradeA301InMechanismBlockJson(blockJson)) {
        changed = true;
      }
    }
  };

  storageModuleContent.visitAllBlockJson(parsedContent.blocks, visitBlockJson);

  return changed ? JSON.stringify(parsedContent, null, 2) : moduleContentText;
}

/**
 * Updates an mrc_component block for an A301. Only a component in the robot module has
 * inputs for its args. A component in a mechanism module gets its ports from the robot.
 */
function upgradeA301InComponentBlockJson(blockJson: any): boolean {
  const extraState = blockJson.extraState;
  if (!extraState || extraState.className !== A301_CLASS_NAME ||
      !isOldA301Args(extraState.params)) {
    return false;
  }
  extraState.params = [makeA301Arg()];

  if (blockJson.inputs) {
    const componentName = blockJson.fields
        ? blockJson.fields[componentBlock.FIELD_NAME] : A301_CLASS_NAME;
    const portInput = makeA301PortInput(
        blockJson.inputs[INPUT_ARG_PREFIX + 0],
        blockJson.inputs[INPUT_ARG_PREFIX + 1],
        componentName);
    if (portInput) {
      blockJson.inputs[INPUT_ARG_PREFIX + 0] = portInput;
    } else {
      delete blockJson.inputs[INPUT_ARG_PREFIX + 0];
    }
    delete blockJson.inputs[INPUT_ARG_PREFIX + 1];
  }
  return true;
}

/**
 * Updates an mrc_mechanism block, whose parameters are the args of all of the mechanism's
 * components, flattened into a single list. Each A301 contributes two parameters that
 * become one, so the parameters after it shift down and their inputs are renumbered.
 */
function upgradeA301InMechanismBlockJson(blockJson: any): boolean {
  const parameters = blockJson.extraState ? blockJson.extraState.parameters : null;
  if (!Array.isArray(parameters)) {
    return false;
  }
  const mechanismName = blockJson.fields
      ? blockJson.fields[mechanismBlock.FIELD_NAME] : '';
  const oldInputs = blockJson.inputs ? blockJson.inputs : {};
  const newParameters: any[] = [];
  const newInputs: {[key: string]: any} = {};
  let changed = false;

  let iOld = 0;
  while (iOld < parameters.length) {
    const parameter = parameters[iOld];
    const nextParameter = iOld + 1 < parameters.length ? parameters[iOld + 1] : null;
    const iNew = newParameters.length;
    if (nextParameter && isOldA301ParameterPair(parameter, nextParameter)) {
      newParameters.push({
        ...makeA301Arg(),
        componentId: parameter.componentId,
        componentName: parameter.componentName,
        componentArgsIndex: 0,
      });
      const portInput = makeA301PortInput(
          oldInputs[INPUT_ARG_PREFIX + iOld],
          oldInputs[INPUT_ARG_PREFIX + (iOld + 1)],
          mechanismName + '.' + parameter.componentName);
      if (portInput) {
        newInputs[INPUT_ARG_PREFIX + iNew] = portInput;
      }
      iOld += 2;
      changed = true;
    } else {
      newParameters.push(parameter);
      const oldInput = oldInputs[INPUT_ARG_PREFIX + iOld];
      if (oldInput) {
        newInputs[INPUT_ARG_PREFIX + iNew] = oldInput;
      }
      iOld += 1;
    }
  }

  if (!changed) {
    return false;
  }
  blockJson.extraState.parameters = newParameters;
  if (Object.keys(newInputs).length) {
    blockJson.inputs = newInputs;
  } else {
    delete blockJson.inputs;
  }
  return true;
}

// Upgrade from before 0.6.0:
// mrc_call_python_function blocks need to be upgraded.

function upgradeTo_0_6_0(moduleContentText: string): string {
  const parsedContent = JSON.parse(moduleContentText);
  let changed = false;

  // Update the blocks.
  const visitBlockJson = (blockJson: {[key: string]: any}): void => {
    if (blockJson.type === callPythonFunctionBlock.BLOCK_NAME) {
      if (callPythonFunctionBlock.upgradeBlockJsonTo_0_6_0(blockJson)) {
        changed = true;
      }
    }
  };

  storageModuleContent.visitAllBlockJson(parsedContent.blocks, visitBlockJson);

  return changed ? JSON.stringify(parsedContent, null, 2) : moduleContentText;
}

// Upgrade from before 0.7.0:
// mrc_port blocks are now shadow blocks, so that they can't be deleted.

function upgradeTo_0_7_0(moduleContentText: string): string {
  const parsedContent = JSON.parse(moduleContentText);
  let changed = false;

  // Update the blocks.
  const visitBlockJson = (blockJson: {[key: string]: any}): void => {
    if (!blockJson.inputs) {
      return;
    }
    for (const inputName in blockJson.inputs) {
      const input = blockJson.inputs[inputName];
      if (input && input.block && input.block.type === portBlock.BLOCK_NAME && !input.shadow) {
        input.shadow = input.block;
        delete input.block;
        changed = true;
      }
    }
  };

  storageModuleContent.visitAllBlockJson(parsedContent.blocks, visitBlockJson);

  return changed ? JSON.stringify(parsedContent, null, 2) : moduleContentText;
}

// Upgrade from before 0.8.0:
// mrc_opmode_details blocks now have foreground and background color inputs.

function upgradeTo_0_8_0(moduleContentText: string): string {
  const parsedContent = JSON.parse(moduleContentText);
  let changed = false;

  // Update the blocks.
  const visitBlockJson = (blockJson: {[key: string]: any}): void => {
    if (blockJson.type === opModeDetailsBlock.BLOCK_NAME) {
      if (opModeDetailsBlock.upgradeBlockJsonTo_0_8_0(blockJson)) {
        changed = true;
      }
    }
  };

  storageModuleContent.visitAllBlockJson(parsedContent.blocks, visitBlockJson);

  return changed ? JSON.stringify(parsedContent, null, 2) : moduleContentText;
}

// Upgrade from before 0.9.0:
// Events were removed. The events in the module content, the mrc_event blocks that defined them,
// and the EVENTS input of mrc_mechanism_component_holder blocks are removed.
// mrc_event_handler blocks and mrc_call_python_function blocks that fired events are kept, so that
// the blocks in them aren't lost, but they are disabled and don't generate any code.

const OBSOLETE_EVENT_BLOCK_NAME = 'mrc_event';

function upgradeTo_0_9_0(moduleContentText: string): string {
  const parsedContent = JSON.parse(moduleContentText);
  let changed = false;

  if ('events' in parsedContent) {
    delete parsedContent.events;
    changed = true;
  }

  // Remove mrc_event blocks that weren't in a mrc_mechanism_component_holder block.
  const topLevelBlocks = storageModuleContent.getTopLevelBlocksJson(parsedContent.blocks);
  const remainingTopLevelBlocks = topLevelBlocks.filter(
      blockJson => blockJson.type !== OBSOLETE_EVENT_BLOCK_NAME);
  if (remainingTopLevelBlocks.length !== topLevelBlocks.length) {
    parsedContent.blocks.blocks.blocks = remainingTopLevelBlocks;
    changed = true;
  }

  // Update the blocks.
  const visitBlockJson = (blockJson: {[key: string]: any}): void => {
    if (blockJson.type === mechanismComponentHolderBlock.BLOCK_NAME) {
      if (mechanismComponentHolderBlock.upgradeBlockJsonTo_0_9_0(blockJson)) {
        changed = true;
      }
    }
  };

  storageModuleContent.visitAllBlockJson(parsedContent.blocks, visitBlockJson);

  return changed ? JSON.stringify(parsedContent, null, 2) : moduleContentText;
}

// Upgrade from before 0.10.0:
// The buttons and axes of gamepad blocks are now saved as their indexes (the same for the same
// physical position on every controller) instead of names like SOUTH_FACE.

// The old gamepad names, in the order of their indexes.
const OLD_GAMEPAD_BUTTON_NAMES = [
  'SOUTH_FACE', 'EAST_FACE', 'WEST_FACE', 'NORTH_FACE', 'BACK', 'GUIDE', 'START',
  'LEFT_STICK', 'RIGHT_STICK', 'LEFT_BUMPER', 'RIGHT_BUMPER',
  'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT',
  'MISC1', 'RIGHT_PADDLE_1', 'LEFT_PADDLE_1', 'RIGHT_PADDLE_2', 'LEFT_PADDLE_2',
  'TOUCHPAD', 'MISC2', 'MISC3', 'MISC4', 'MISC5', 'MISC6',
];
const OLD_GAMEPAD_AXIS_NAMES = [
  'LEFT_STICK_X', 'LEFT_STICK_Y', 'RIGHT_STICK_X', 'RIGHT_STICK_Y', 'LEFT_TRIGGER', 'RIGHT_TRIGGER',
];

/**
 * Replaces the old name in the given field with its index. Returns whether it was changed. A value
 * that is not an old name (for example, the button number of a generic HID) is left alone.
 */
function upgradeGamepadField(blockJson: any, fieldName: string, oldNames: string[]): boolean {
  const index = blockJson.fields ? oldNames.indexOf(blockJson.fields[fieldName]) : -1;
  if (index === -1) {
    return false;
  }
  blockJson.fields[fieldName] = String(index);
  return true;
}

export function upgradeTo_0_10_0(moduleContentText: string): string {
  const parsedContent = JSON.parse(moduleContentText);
  let changed = false;

  // Update the blocks.
  const visitBlockJson = (blockJson: {[key: string]: any}): void => {
    switch (blockJson.type) {
      case gamepadBooleanBlock.BLOCK_NAME:
        changed = upgradeGamepadField(
            blockJson, fieldGamepads.BUTTON_FIELD_NAME, OLD_GAMEPAD_BUTTON_NAMES) || changed;
        break;
      case gamepadAnalogBlock.BLOCK_NAME:
        changed = upgradeGamepadField(
            blockJson, fieldGamepads.AXIS_FIELD_NAME, OLD_GAMEPAD_AXIS_NAMES) || changed;
        break;
    }
  };

  storageModuleContent.visitAllBlockJson(parsedContent.blocks, visitBlockJson);

  return changed ? JSON.stringify(parsedContent, null, 2) : moduleContentText;
}

/**
 * Before 0.10.0, the editor used the default gamepad config when the saved config was empty. Now an
 * empty config means that there are no controllers, so an empty config is replaced with the
 * default to keep the controllers the project had.
 */
export function upgradeGamepadConfigTo_0_10_0(
    gamepadConfig: storageProject.GamepadConfig): storageProject.GamepadConfig {
  return Object.keys(gamepadConfig).length === 0
      ? GamepadTypeUtils.getDefaultGamepadConfig()
      : gamepadConfig;
}

// Upgrade from before 0.11.0:
// Blocks that use python code from a third party library now save the library and its version, so
// that the user can be told which library to install if it isn't installed: mrc_component blocks,
// mrc_call_python_function blocks that call component methods or functions in library modules or
// classes, mrc_get_python_enum_value blocks, and mrc_get_python_variable and
// mrc_set_python_variable blocks. They are added for the libraries that are installed now.

function upgradeTo_0_11_0(moduleContentText: string): string {
  const parsedContent = JSON.parse(moduleContentText);
  let changed = false;
  // Update the blocks.
  const visitBlockJson = (blockJson: {[key: string]: any}): void => {
    if (blockJson.type === componentBlock.BLOCK_NAME) {
      if (componentBlock.upgradeBlockJsonTo_0_11_0(blockJson)) {
        changed = true;
      }
    } else if (blockJson.type === callPythonFunctionBlock.BLOCK_NAME) {
      if (callPythonFunctionBlock.upgradeBlockJsonTo_0_11_0(blockJson)) {
        changed = true;
      }
    } else if (blockJson.type === getPythonEnumValueBlock.BLOCK_NAME) {
      if (getPythonEnumValueBlock.upgradeBlockJsonTo_0_11_0(blockJson)) {
        changed = true;
      }
    } else if (blockJson.type === getPythonVariableBlock.BLOCK_NAME) {
      if (getPythonVariableBlock.upgradeBlockJsonTo_0_11_0(blockJson)) {
        changed = true;
      }
    } else if (blockJson.type === setPythonVariableBlock.BLOCK_NAME) {
      if (setPythonVariableBlock.upgradeBlockJsonTo_0_11_0(blockJson)) {
        changed = true;
      }
    }
  };

  storageModuleContent.visitAllBlockJson(parsedContent.blocks, visitBlockJson);

  return changed ? JSON.stringify(parsedContent, null, 2) : moduleContentText;
}

// Upgrade from before 2027.1.0:
// The opmode_periodic method of robots and mechanisms was replaced with enabled_periodic, which
// WPILib calls on the robot.

function upgradeTo_2027_1_0(moduleContentText: string): string {
  const parsedContent = JSON.parse(moduleContentText);
  let changed = false;

  // Update the blocks.
  const visitBlockJson = (blockJson: {[key: string]: any}): void => {
    if (blockJson.type === classMethodDefBlock.BLOCK_NAME) {
      if (classMethodDefBlock.upgradeBlockJsonTo_2027_1_0(blockJson)) {
        changed = true;
      }
    }
  };

  storageModuleContent.visitAllBlockJson(parsedContent.blocks, visitBlockJson);

  return changed ? JSON.stringify(parsedContent, null, 2) : moduleContentText;
}
