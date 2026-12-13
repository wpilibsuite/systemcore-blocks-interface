// Copyright (c) FIRST and other WPILib contributors.

import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import * as Blockly from 'blockly';
import 'blockly/blocks';
import { pythonGenerator } from 'blockly/python';
import * as customBlocks from '../frontend/blocks/setup_custom_blocks';
import { customTokens } from '../frontend/blocks/tokens';
import * as workspaces from '../frontend/blocks/utils/workspaces';
import { extendedPythonGenerator } from '../frontend/editor/extended_python_generator';
import * as blocksLib from '../frontend/libraries/blocks_lib';
import { setInstalledLibraries } from '../frontend/libraries/library_registry';
import * as storageModule from '../frontend/storage/module';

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
  components: {},
  wheels: [],
  pythonModules: ['demo_pkg'],
};

/** The blocks of a module that use python code from the demo library, in different ways. */
function makeBlocks(library?: string): any {
  const libraryState = library ? { library } : {};
  return {
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: 'mrc_get_python_enum_value', id: 'enum', x: 10, y: 10,
          extraState: { enumType: 'demo_pkg.Color', importModule: 'demo_pkg', ...libraryState },
        },
        {
          type: 'mrc_get_python_variable', id: 'getVariable', x: 10, y: 100,
          extraState: { varKind: 'module', moduleOrClassName: 'demo_pkg', varType: 'float', ...libraryState },
        },
        {
          type: 'mrc_call_python_function', id: 'call', x: 10, y: 200,
          extraState: {
            functionKind: 'module', returnType: 'None', args: [],
            moduleOrClassName: 'demo_pkg.util', importModule: 'demo_pkg.util', ...libraryState,
          },
          fields: { FUNC: 'do_something' },
        },
        {
          type: 'mrc_component', id: 'component', x: 10, y: 300,
          extraState: { componentId: 'component', className: 'demo_pkg.Sensor', params: [], ...libraryState },
          fields: { NAME: 'sensor' },
        },
        {
          type: 'mrc_call_python_function', id: 'componentMethod', x: 10, y: 400,
          extraState: {
            functionKind: 'instance_component', returnType: 'None', args: [],
            componentClassName: 'demo_pkg.Sensor', componentName: 'sensor', componentId: 'component',
            ...libraryState,
          },
          fields: { COMPONENT_NAME: 'sensor', FUNCTION_NAME: 'get_value' },
        },
      ],
    },
  };
}

/** Loads the blocks into a headless workspace, calls the given function, and destroys it. */
function withWorkspace(blocks: any, func: (workspace: Blockly.Workspace) => void): void {
  const workspace = workspaces.createHeadlessWorkspace(storageModule.ModuleType.OPMODE);
  try {
    Blockly.serialization.workspaces.load(blocks, workspace);
    func(workspace);
  } finally {
    workspaces.destroyHeadlessWorkspace(workspace);
  }
}

const BLOCK_IDS = ['enum', 'getVariable', 'call', 'component', 'componentMethod'];

describe('blocks that use python code from a library', () => {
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

  test('save the installed library that provides the python code', () => {
    setInstalledLibraries([LIBRARY]);
    withWorkspace(makeBlocks(), workspace => {
      for (const id of BLOCK_IDS) {
        const block = workspace.getBlockById(id)!;
        expect(Blockly.serialization.blocks.save(block)!.extraState.library, id).toBe('demo@1.2.3');
        expect((block as any).mrcGetMissingLibrary(), id).toBeNull();
      }
    });
  });

  test('know which library to install when it is not installed', () => {
    withWorkspace(makeBlocks('demo@1.2.3'), workspace => {
      for (const id of BLOCK_IDS) {
        const block = workspace.getBlockById(id)!;
        expect((block as any).mrcGetMissingLibrary(), id).toEqual({ name: 'demo', version: '1.2.3' });
        // The library is kept when the block is saved again.
        expect(Blockly.serialization.blocks.save(block)!.extraState.library, id).toBe('demo@1.2.3');
      }
      // Headless blocks ignore warnings, so check what the block asks for.
      const enumBlock = workspace.getBlockById('enum')! as any;
      const setWarningText = vi.spyOn(enumBlock, 'setWarningText');
      enumBlock.checkBlock();
      expect(setWarningText).toHaveBeenCalledWith('BLOCKLY.WARNING.MISSING_LIBRARY', expect.anything());
    });
  });

  test('do not need a library when they were saved without one', () => {
    withWorkspace(makeBlocks(), workspace => {
      for (const id of BLOCK_IDS) {
        expect((workspace.getBlockById(id) as any).mrcGetMissingLibrary(), id).toBeNull();
      }
    });
  });
});
