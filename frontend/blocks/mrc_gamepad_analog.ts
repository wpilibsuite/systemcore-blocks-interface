// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview A block for interfacing with the gamepad analog (sticks)
 * @author alan@porpoiseful.com (Alan Smith)
 */

/* NOTE: This will likely go away when we can parse the gamepad class
 * but it doesn't exist yet, so this is a placeholder.
 */

import * as Blockly from 'blockly/core';
import { Order } from 'blockly/python';
import { ExtendedPythonGenerator } from '../editor/extended_python_generator';
import { MRC_STYLE_DRIVER_STATION } from '../themes/styles';
import * as Gamepad from '../fields/field_gamepads';
import { GamepadTypeUtils } from '../types/GamepadType';

export const BLOCK_NAME = 'mrc_gamepad_analog';


export const setup = function() {
  Blockly.Blocks[BLOCK_NAME] = {
    init: function() {
      this.appendDummyInput()
          .appendField(Gamepad.createTitleField())
          .appendField(Gamepad.createPortField(), Gamepad.PORT_FIELD_NAME)
          .appendField(Gamepad.createAnalogAxisField(), Gamepad.AXIS_FIELD_NAME);
      this.setOutput(true, 'Number');
      this.setStyle(MRC_STYLE_DRIVER_STATION);
    },
    ...Gamepad.makeGamepadBlockMethods(undefined, Gamepad.AXIS_FIELD_NAME),
  };
};

export const pythonFromBlock = function(
    block: Blockly.Block,
    generator: ExtendedPythonGenerator,
) {
  return [methodForAxis(
    generator,
    block.getFieldValue(Gamepad.PORT_FIELD_NAME),
    block.getFieldValue(Gamepad.AXIS_FIELD_NAME)), Order.ATOMIC];
};

function methodForAxis(generator: ExtendedPythonGenerator, gamepad: number, axis: string): string {
  const gamepadType = generator.getGamepadType(gamepad);
  const config = GamepadTypeUtils.getAxisConfig(gamepadType)?.get(axis);

  // There is no controller on this port, or it doesn't have this axis, so use a centered axis.
  if (config === undefined) {
    return '0.0';
  }

  return Gamepad.getPythonForGamepad(gamepad) + '.' + config.method +
      '(' + (config.args ?? '') + ')';
}
