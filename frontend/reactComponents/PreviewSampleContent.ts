// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview A small sample block layout, wrapped as module content text, used by
 * ThemeSettings and RendererSettings to preview how blocks look with a given theme/renderer via
 * ReadOnlyBlocklyPreview.
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as storageModule from '../storage/module';
import * as storageModuleContent from '../storage/module_content';

// Returns an mrc_gamepad_analog block for the left stick X axis of gamepad 0. Axis '0' is the left
// stick X axis of a generic gamepad, which is what is used when no gamepad type is configured.
function leftStickXBlock(): {[key: string]: any} {
  return {
    type: 'mrc_gamepad_analog',
    fields: { GAMEPAD_PORT: '0', GAMEPAD_AXIS: '0' },
  };
}

const SAMPLE_PREVIEW_BLOCKS: {[key: string]: any} = {
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: 'mrc_class_method_def',
        id: 'sample_preview_method',
        x: 20,
        y: 20,
        extraState: {
          methodId: 'sample_preview_method',
          canChangeSignature: true,
          canBeCalledWithinClass: true,
          canBeCalledOutsideClass: true,
          returnType: 'None',
          params: [],
        },
        fields: { NAME: 'sample' },
        inputs: {
          STACK: {
            block: {
              type: 'controls_if',
              inputs: {
                IF0: {
                  block: {
                    type: 'logic_compare',
                    fields: { OP: 'NEQ' },
                    inputs: {
                      A: { block: leftStickXBlock() },
                      B: { block: { type: 'math_number', fields: { NUM: 0 } } },
                    },
                  },
                },
                DO0: {
                  block: {
                    type: 'mrc_call_python_function',
                    extraState: {
                      functionKind: 'static',
                      moduleOrClassName: 'wpilib_blocks.DriverStationDisplay',
                      returnType: 'None',
                      args: [
                        { name: 'caption', type: 'str' },
                        { name: 'color', type: 'wpiutil.Color' },
                        { name: 'data', type: 'object' },
                      ],
                      tooltip: '',
                      importModule: 'wpilib_blocks',
                    },
                    fields: { MODULE_OR_CLASS: 'DriverStationDisplay', FUNC: 'add_data' },
                    inputs: {
                      ARG0: { block: { type: 'text', fields: { TEXT: 'Left X' } } },
                      ARG1: {
                        block: {
                          type: 'mrc_get_python_variable',
                          extraState: {
                            varKind: 'class',
                            moduleOrClassName: 'wpiutil.Color',
                            varType: 'wpiutil.Color',
                            importModule: 'wpiutil',
                          },
                          fields: { MODULE_OR_CLASS: 'Color', VAR: 'GREEN' },
                        },
                      },
                      ARG2: { block: leftStickXBlock() },
                    },
                  },
                },
              },
            },
          },
        },
      },
    ],
  },
};

/**
 * Module content text wrapping SAMPLE_PREVIEW_BLOCKS, suitable for ReadOnlyBlocklyPreview.
 * There is no real module behind this preview, so mechanisms/components/methods are all empty.
 */
export const SAMPLE_PREVIEW_MODULE_CONTENT_TEXT: string = new storageModuleContent.ModuleContent(
    storageModule.ModuleType.OPMODE, 'preview', SAMPLE_PREVIEW_BLOCKS, [], [], [], [])
    .getModuleContentText();
