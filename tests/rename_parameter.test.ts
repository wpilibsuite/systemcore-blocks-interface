// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author alan@porpoiseful.com (Alan Smith)
 */

import { beforeAll, describe, expect, test } from 'vitest';
import * as Blockly from 'blockly';
import 'blockly/blocks';
import * as ClassMethodDef from '../frontend/blocks/mrc_class_method_def';
import * as GetParameter from '../frontend/blocks/mrc_get_parameter';

function getParameter(id: string, name: string): any {
  return { type: GetParameter.BLOCK_NAME, id, fields: { PARAMETER_NAME: name } };
}

function print(value: any, next?: any): any {
  return {
    type: 'text_print',
    inputs: { TEXT: { block: value } },
    ...(next ? { next: { block: next } } : {}),
  };
}

function ifBlock(condition: any, body: any, next: any): any {
  return {
    type: 'controls_if',
    inputs: { IF0: { block: condition }, DO0: { block: body } },
    next: { block: next },
  };
}

describe('mrcRenameParameter', () => {
  beforeAll(() => {
    ClassMethodDef.setup();
    GetParameter.setup();
  });

  test('renames every use of the parameter in the method', () => {
    const workspace = new Blockly.Workspace();
    Blockly.serialization.workspaces.load({
      blocks: {
        languageVersion: 0,
        blocks: [{
          type: ClassMethodDef.BLOCK_NAME,
          id: 'method',
          extraState: {
            canChangeSignature: true,
            canBeCalledWithinClass: true,
            canBeCalledOutsideClass: true,
            returnType: 'Any',
            params: [{ name: 'speed', type: '' }, { name: 'angle', type: '' }],
          },
          fields: { NAME: 'my_method' },
          inputs: {
            STACK: {
              block: print(getParameter('first', 'speed'),
                  ifBlock(getParameter('condition', 'speed'),
                      print(getParameter('other', 'angle'), print(getParameter('nested', 'speed'))),
                      print(getParameter('last', 'speed')))),
            },
            RETURN: { block: getParameter('returned', 'speed') },
          },
        }],
      },
    }, workspace);

    const method = workspace.getBlockById('method') as ClassMethodDef.ClassMethodDefBlock;
    method.mrcRenameParameter('speed', 'velocity');

    const nameOf = (id: string) => workspace.getBlockById(id)!.getFieldValue('PARAMETER_NAME');
    for (const id of ['first', 'condition', 'nested', 'last', 'returned']) {
      expect(nameOf(id), id).toBe('velocity');
    }
    expect(nameOf('other')).toBe('angle');
  });
});
