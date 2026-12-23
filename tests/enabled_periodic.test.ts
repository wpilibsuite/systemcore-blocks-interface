// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author alan@porpoiseful.com (Alan Smith)
 */

import { beforeAll, describe, expect, test } from 'vitest';
import * as Blockly from 'blockly';
import 'blockly/blocks';
import { pythonGenerator } from 'blockly/python';
import { getBaseClassBlocks } from '../frontend/blocks/mrc_class_method_def';
import * as customBlocks from '../frontend/blocks/setup_custom_blocks';
import { customTokens } from '../frontend/blocks/tokens';
import {
    CLASS_NAME_ROBOT_BASE,
    initialize as initializePythonBlocks,
    ROBOT_METHOD_NAMES_MORE,
    ROBOT_METHOD_NAMES_PRIMARY,
    ROBOT_SPECIAL_INSTANCE_METHODS } from '../frontend/blocks/utils/python';
import * as workspaces from '../frontend/blocks/utils/workspaces';
import { extendedPythonGenerator } from '../frontend/editor/extended_python_generator';
import { MemoryStorage } from '../frontend/storage/memory_storage';
import * as storageModule from '../frontend/storage/module';
import * as storageNames from '../frontend/storage/names';
import * as storageProject from '../frontend/storage/project';
import { upgradeProjectIfNecessary } from '../frontend/storage/upgrade_project';

const PROJECT_NAME = 'MyRobot';

function methodBlock(id: string, name: string, canChangeSignature: boolean): any {
  return {
    type: 'mrc_class_method_def', id,
    extraState: {
      methodId: id, canChangeSignature, canBeCalledWithinClass: canChangeSignature,
      canBeCalledOutsideClass: canChangeSignature, returnType: 'None', params: [],
    },
    fields: { NAME: name },
  };
}

function generatePython(moduleType: storageModule.ModuleType, blocks: any[] = []): string {
  const workspace = workspaces.createHeadlessWorkspace(moduleType);
  try {
    blocks.forEach(block => Blockly.serialization.blocks.append(block, workspace));
    return extendedPythonGenerator.mrcWorkspaceToCode(workspace, {
      modulePath: `projects/P/Example.${moduleType}.json`,
      moduleType,
      moduleId: 'id',
      projectName: 'P',
      className: 'Example',
    });
  } finally {
    workspaces.destroyHeadlessWorkspace(workspace);
  }
}

beforeAll(() => {
  Object.assign(Blockly.Msg, customTokens((key: string) => key));
  initializePythonBlocks();
  const forBlock = Object.create(null);
  customBlocks.setup(forBlock);
  Object.assign(pythonGenerator.forBlock, forBlock);
  Object.assign(extendedPythonGenerator.forBlock, pythonGenerator.forBlock);
});

describe('enabled_periodic', () => {
  test('of the robot calls enabled_periodic of each mechanism', () => {
    for (const blocks of [[], [methodBlock('periodic', 'enabled_periodic', false)]]) {
      const code = generatePython(storageModule.ModuleType.ROBOT, blocks);
      expect(code.match(/def enabled_periodic/g)).toHaveLength(1);
      expect(code).toMatch(
          /def enabled_periodic\(self\) -> None:\n\s*super\(\)\.enabled_periodic\(\)\n\s*for mechanism in self\.mechanisms:\n\s*mechanism\.enabled_periodic\(\)\n/);
      expect(code).not.toContain('opmode_periodic');
    }
  });

  test('is not called by the opmode, since WPILib calls it', () => {
    const code = generatePython(storageModule.ModuleType.OPMODE);
    expect(code).toContain('self.robot.opmode_start()');
    expect(code).not.toContain('enabled_periodic');
    expect(code).not.toContain('opmode_periodic');
  });
});

describe('periodic of the opmode', () => {
  test('is not generated if there is nothing to put in it', () => {
    expect(generatePython(storageModule.ModuleType.OPMODE)).not.toContain('def periodic');
  });

  test.each([
    ['a periodic block', [methodBlock('periodic', 'periodic', false)], ''],
    ['a when block', [{ type: 'mrc_when', id: 'when' }], '\\s*self\\.when_\\w+\\(\\)\\n'],
    ['periodic and when blocks',
      [methodBlock('periodic', 'periodic', false), { type: 'mrc_when', id: 'when' }],
      '\\s*self\\.when_\\w+\\(\\)\\n'],
  ])('calls super when there is %s', (_name, blocks, whenCall) => {
    const code = generatePython(storageModule.ModuleType.OPMODE, blocks);
    expect(code.match(/def periodic/g)).toHaveLength(1);
    expect(code).toMatch(new RegExp(
        'def periodic\\(self\\) -> None:\\n\\s*super\\(\\)\\.periodic\\(\\)\\n' + whenCall));
  });

  test('calls the steps', () => {
    const code = generatePython(storageModule.ModuleType.OPMODE, [
      { type: 'mrc_steps', id: 'steps', extraState: { stepNames: ['1'] }, fields: { NAME: 'steps' } },
    ]);
    expect(code).toMatch(
        /def periodic\(self\) -> None:\n\s*super\(\)\.periodic\(\)\n\s*self\.\w+\(\)\n/);
  });
});

test('all the methods in the robot methods category exist', () => {
  const workspace = workspaces.createHeadlessWorkspace(storageModule.ModuleType.ROBOT);
  try {
    const names = [...ROBOT_METHOD_NAMES_PRIMARY, ...ROBOT_METHOD_NAMES_MORE];
    const blocks = getBaseClassBlocks(
        workspace as Blockly.WorkspaceSvg, CLASS_NAME_ROBOT_BASE, names, [],
        ROBOT_SPECIAL_INSTANCE_METHODS);
    expect(blocks.map((block: any) => block.fields.NAME)).toEqual([
      'enabled_periodic', 'opmode_start', 'opmode_end', 'driver_station_connected',
      'none_periodic', 'disabled_periodic', 'robot_periodic',
    ]);
  } finally {
    workspaces.destroyHeadlessWorkspace(workspace);
  }
});

test('opmode_periodic is upgraded to enabled_periodic in robots and mechanisms', async () => {
  const storage = new MemoryStorage();
  await storageProject.createProject(storage, PROJECT_NAME);
  const robotPath = storageNames.makeRobotPath(PROJECT_NAME);
  const mechanismPath = storageNames.makeFilePath(PROJECT_NAME, 'Arm.mechanism.json');
  const robot = JSON.parse(await storage.fetchFileContentText(robotPath));
  robot.blocks.blocks.blocks.push(
      methodBlock('inherited', 'opmode_periodic', false),
      methodBlock('other', 'opmode_start', false),
      methodBlock('custom', 'opmode_periodic', true));
  await storage.saveFile(robotPath, JSON.stringify(robot, null, 2));
  await storage.saveFile(mechanismPath, JSON.stringify(robot, null, 2));
  const infoPath = storageNames.makeProjectInfoPath(PROJECT_NAME);
  const info = JSON.parse(await storage.fetchFileContentText(infoPath));
  await storage.saveFile(infoPath, JSON.stringify({ ...info, version: '0.13.0' }, null, 2));

  await upgradeProjectIfNecessary(storage, PROJECT_NAME);

  for (const path of [robotPath, mechanismPath]) {
    const upgraded = JSON.parse(await storage.fetchFileContentText(path));
    const name = (id: string) =>
        upgraded.blocks.blocks.blocks.find((block: any) => block.id === id).fields.NAME;
    expect(name('inherited')).toBe('enabled_periodic');
    expect(name('other')).toBe('opmode_start');
    // A method that the user made isn't the inherited one.
    expect(name('custom')).toBe('opmode_periodic');
  }
});
