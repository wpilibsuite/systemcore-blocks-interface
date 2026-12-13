// Copyright (c) FIRST and other WPILib contributors.

import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import * as Blockly from 'blockly';
import 'blockly/blocks';
import { pythonGenerator } from 'blockly/python';
import * as customBlocks from '../frontend/blocks/setup_custom_blocks';
import { customTokens } from '../frontend/blocks/tokens';
import { findMissingLibraries } from '../frontend/blocks/utils/missing_libraries';
import { extendedPythonGenerator } from '../frontend/editor/extended_python_generator';
import * as blocksLib from '../frontend/libraries/blocks_lib';
import { setInstalledLibraries } from '../frontend/libraries/library_registry';
import * as storageModule from '../frontend/storage/module';

const DEMO_LIBRARY: blocksLib.Library = {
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
  components: {},
  wheels: [],
  pythonModules: ['demo_pkg'],
};

function enumBlock(id: string, enumType: string, library: string, extra: any = {}): any {
  return {
    type: 'mrc_get_python_enum_value', id, x: 10, y: 10,
    extraState: { enumType, importModule: enumType.split('.')[0], library },
    ...extra,
  };
}

function moduleFunctionBlock(id: string, moduleName: string, library: string): any {
  return {
    type: 'mrc_call_python_function', id, x: 10, y: 200,
    extraState: {
      functionKind: 'module', returnType: 'None', args: [],
      moduleOrClassName: moduleName, importModule: moduleName, library,
    },
    fields: { FUNC: 'do_something' },
  };
}

function makeBlocks(...topLevelBlocks: any[]): any {
  return { blocks: { languageVersion: 0, blocks: topLevelBlocks } };
}

describe('missing libraries', () => {
  beforeAll(() => {
    Object.assign(Blockly.Msg, customTokens((key: string) => key));
    const forBlock = Object.create(null);
    customBlocks.setup(forBlock);
    Object.assign(pythonGenerator.forBlock, forBlock);
    Object.assign(extendedPythonGenerator.forBlock, pythonGenerator.forBlock);
  });

  afterEach(() => {
    setInstalledLibraries([]);
  });

  test('finds the libraries that blocks come from that are not installed, and the modules', () => {
    const modules = [
      {
        moduleClassName: 'Teleop',
        moduleType: storageModule.ModuleType.OPMODE,
        blocks: makeBlocks(
            enumBlock('enum', 'demo_pkg.Color', 'demo@1.2.3'),
            // A second block from the same library doesn't list the module twice.
            enumBlock('enum2', 'demo_pkg.Shape', 'demo@1.2.3'),
            moduleFunctionBlock('call', 'other_pkg.util', 'other@2.0.0')),
      },
      {
        moduleClassName: 'Auto',
        moduleType: storageModule.ModuleType.OPMODE,
        blocks: makeBlocks(
            moduleFunctionBlock('call', 'demo_pkg.util', 'demo@1.2.3'),
            // Disabled blocks don't produce code, so they don't need their library.
            enumBlock('disabled', 'third_pkg.Color', 'third@1.0.0',
                { disabledReasons: ['MANUALLY_DISABLED'] })),
      },
    ];
    expect(findMissingLibraries(modules)).toEqual([
      { library: { name: 'demo', version: '1.2.3' }, moduleClassNames: ['Teleop', 'Auto'] },
      { library: { name: 'other', version: '2.0.0' }, moduleClassNames: ['Teleop'] },
    ]);

    setInstalledLibraries([DEMO_LIBRARY]);
    expect(findMissingLibraries(modules)).toEqual([
      { library: { name: 'other', version: '2.0.0' }, moduleClassNames: ['Teleop'] },
    ]);
  });
});
