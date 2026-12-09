// Copyright (c) FIRST and other WPILib contributors.

import { describe, expect, test } from 'vitest';
import * as blocksLib from '../frontend/libraries/blocks_lib';
import { setInstalledLibraries } from '../frontend/libraries/library_registry';
import { MemoryStorage } from '../frontend/storage/memory_storage';
import * as storageNames from '../frontend/storage/names';
import * as storageProject from '../frontend/storage/project';
import { CURRENT_VERSION, upgradeProjectIfNecessary } from '../frontend/storage/upgrade_project';

const PROJECT_NAME = 'MyRobot';
const LIBRARY_CLASS_NAME = 'demo_pkg.Sensor';

const LIBRARY: blocksLib.Library = {
  metadata: {
    formatVersion: 1,
    name: 'demo',
    version: '1.2.3',
    author: 'Someone',
    summary: '',
    details: '',
    blocksVersion: '>=0.0.1',
  },
  toolboxes: {},
  components: {
    'sensor.json': {
      className: LIBRARY_CLASS_NAME,
      moduleName: 'demo_pkg',
      constructors: [{ functionName: '__init__', args: [], componentArgs: [], isComponent: true }],
      instanceMethods: [{ functionName: 'get_value', args: [{ name: 'self', type: LIBRARY_CLASS_NAME }] }],
    } as any,
  },
  wheels: [],
  pythonModules: ['demo_pkg'],
};

function componentBlock(id: string, className: string, next?: any): any {
  return {
    type: 'mrc_component', id,
    extraState: { componentId: id, className, params: [] },
    fields: { NAME: id },
    ...(next ? { next: { block: next } } : {}),
  };
}

function componentMethodBlock(id: string, componentClassName: string): any {
  return {
    type: 'mrc_call_python_function', id,
    extraState: {
      functionKind: 'instance_component', returnType: 'None', args: [],
      componentClassName, componentName: 'sensor', componentId: 'sensor',
    },
    fields: { COMPONENT_NAME: 'sensor', FUNCTION_NAME: 'get_value' },
  };
}

function moduleFunctionBlock(id: string, moduleName: string): any {
  return {
    type: 'mrc_call_python_function', id,
    extraState: { functionKind: 'module', returnType: 'None', args: [], moduleOrClassName: moduleName, importModule: moduleName },
    fields: { MODULE_OR_CLASS: moduleName, FUNC: 'do_something' },
  };
}

function enumBlock(id: string, enumType: string): any {
  return {
    type: 'mrc_get_python_enum_value', id,
    extraState: { enumType, importModule: enumType.split('.')[0] },
    fields: { ENUM_TYPE: enumType, ENUM_VALUE: 'kRed' },
  };
}

function variableBlock(id: string, type: string, moduleName: string): any {
  return {
    type, id,
    extraState: { varKind: 'module', moduleOrClassName: moduleName, varType: 'float', importModule: moduleName },
    fields: { MODULE_OR_CLASS: moduleName, VAR: 'speed' },
  };
}

/**
 * Changes the robot of the given project into one saved with 0.9.0, before the library of a
 * component class was saved in the blocks. It has components from an installed library, from a
 * library that isn't installed, and from RobotPy, and calls a method on the library component.
 * It also has blocks that use python code from the installed library and from RobotPy.
 */
async function makeRobotWithComponents(storage: MemoryStorage): Promise<void> {
  const robotPath = storageNames.makeRobotPath(PROJECT_NAME);
  const robot = JSON.parse(await storage.fetchFileContentText(robotPath));
  const holder = robot.blocks.blocks.blocks.find(
      (blockJson: any) => blockJson.type === 'mrc_mechanism_component_holder');
  holder.inputs = { COMPONENTS: { block: componentBlock('sensor', LIBRARY_CLASS_NAME,
      componentBlock('other', 'other_pkg.Other',
          componentBlock('motor', 'wpilib.ExpansionHubMotor'))) } };
  robot.blocks.blocks.blocks.push(
      { ...componentMethodBlock('call', LIBRARY_CLASS_NAME), x: 10, y: 300 },
      { ...moduleFunctionBlock('libraryFunction', 'demo_pkg.util'), x: 10, y: 400 },
      { ...moduleFunctionBlock('wpilibFunction', 'wpilib'), x: 10, y: 500 },
      { ...enumBlock('libraryEnum', 'demo_pkg.Color'), x: 10, y: 600 },
      { ...enumBlock('wpilibEnum', 'wpilib.Color'), x: 10, y: 700 },
      { ...variableBlock('getVariable', 'mrc_get_python_variable', 'demo_pkg'), x: 10, y: 800 },
      { ...variableBlock('setVariable', 'mrc_set_python_variable', 'demo_pkg'), x: 10, y: 900 });
  await storage.saveFile(robotPath, JSON.stringify(robot, null, 2));

  const infoPath = storageNames.makeProjectInfoPath(PROJECT_NAME);
  const info = JSON.parse(await storage.fetchFileContentText(infoPath));
  info.version = '0.9.0';
  await storage.saveFile(infoPath, JSON.stringify(info, null, 2));
}

/** Returns the blocks in the robot of the project, by id. */
async function getRobotBlocksById(storage: MemoryStorage): Promise<{[id: string]: any}> {
  const robot = JSON.parse(
      await storage.fetchFileContentText(storageNames.makeRobotPath(PROJECT_NAME)));
  const blocksById: {[id: string]: any} = {};
  const walk = (blockJson: any): void => {
    if (!blockJson || typeof blockJson !== 'object') {
      return;
    }
    if (blockJson.type && blockJson.id) {
      blocksById[blockJson.id] = blockJson;
    }
    Object.values(blockJson).forEach(walk);
  };
  walk(robot.blocks);
  return blocksById;
}

describe('projects saved before the library of a component class was saved', () => {
  test('are upgraded to have the library of the classes from installed libraries', async () => {
    const storage = new MemoryStorage();
    await storageProject.createProject(storage, PROJECT_NAME);
    await makeRobotWithComponents(storage);

    setInstalledLibraries([LIBRARY]);
    try {
      await upgradeProjectIfNecessary(storage, PROJECT_NAME);
    } finally {
      setInstalledLibraries([]);
    }

    const blocksById = await getRobotBlocksById(storage);
    expect(blocksById['sensor'].extraState.library).toBe('demo@1.2.3');
    expect(blocksById['call'].extraState.library).toBe('demo@1.2.3');
    // The library of a class that isn't available is unknown, and RobotPy isn't a library.
    expect(blocksById['other'].extraState.library).toBeUndefined();
    expect(blocksById['motor'].extraState.library).toBeUndefined();
    // Blocks that use python code from the library get it, by the library's python package.
    expect(blocksById['libraryFunction'].extraState.library).toBe('demo@1.2.3');
    expect(blocksById['libraryEnum'].extraState.library).toBe('demo@1.2.3');
    expect(blocksById['getVariable'].extraState.library).toBe('demo@1.2.3');
    expect(blocksById['setVariable'].extraState.library).toBe('demo@1.2.3');
    expect(blocksById['wpilibFunction'].extraState.library).toBeUndefined();
    expect(blocksById['wpilibEnum'].extraState.library).toBeUndefined();

    const info = await storageProject.fetchProjectInfo(storage, PROJECT_NAME);
    expect(info.version).toBe(CURRENT_VERSION);
  });
});
