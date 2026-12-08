// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview A block for interfacing with the gamepad boolean (button)
 * @author alan@porpoiseful.com (Alan Smith)
 */

/* NOTE: This will likely go away when we can parse the gamepad class
 * but it doesn't exist yet, so this is a placeholder.
 */

import * as Blockly from 'blockly/core';
import {Order} from 'blockly/python';
import { ExtendedPythonGenerator } from '../editor/extended_python_generator';
import { MRC_STYLE_DRIVER_STATION } from '../themes/styles';
import * as Gamepad from '../fields/field_gamepads';
import { GamepadTypeUtils } from '../types/GamepadType';

export const BLOCK_NAME = 'mrc_gamepad_boolean';

/** The suffix added to the button's method for each value of the action field. */
const ACTION_SUFFIXES: Record<Gamepad.GamepadAction, string> = {
  [Gamepad.GamepadAction.IS_DOWN]: '',
  [Gamepad.GamepadAction.WAS_PRESSED]: '_pressed',
  [Gamepad.GamepadAction.WAS_RELEASED]: '_released',
};

export const setup = function() {
  Blockly.Blocks[BLOCK_NAME] = {
    init: function() {
      this.appendDummyInput()
          .appendField(Gamepad.createTitleField())
          .appendField(Gamepad.createPortField(), Gamepad.PORT_FIELD_NAME)
          .appendField(Gamepad.createButtonField(), Gamepad.BUTTON_FIELD_NAME)
      this.appendDummyInput()
          .appendField(Gamepad.createActionField(), Gamepad.ACTION_FIELD_NAME);
      this.setOutput(true, 'Boolean');
      this.setStyle(MRC_STYLE_DRIVER_STATION);
    },
    ...Gamepad.makeGamepadBlockMethods(undefined, Gamepad.BUTTON_FIELD_NAME),
  };
};

export const pythonFromBlock = function(
    block: Blockly.Block,
    generator: ExtendedPythonGenerator,
) {
  return [methodForButton(
    generator,
    block.getFieldValue(Gamepad.PORT_FIELD_NAME),
    block.getFieldValue(Gamepad.BUTTON_FIELD_NAME),
    block.getFieldValue(Gamepad.ACTION_FIELD_NAME)), Order.ATOMIC];
}

function methodForButton(
    generator: ExtendedPythonGenerator,
    gamepad: number,
    button: string,
    action: Gamepad.GamepadAction): string {
  const gamepadType = generator.getGamepadType(gamepad);
  const config = GamepadTypeUtils.getButtonConfig(gamepadType)?.get(button);
  const suffix: string | undefined = ACTION_SUFFIXES[action];

  // There is no controller on this port, or it doesn't have this button, so it is never down.
  if (config === undefined || suffix === undefined) {
    return 'False';
  }

  return Gamepad.getPythonForGamepad(gamepad) + '.' + config.method + suffix + '(' + (config.args ?? '') + ')';
}
