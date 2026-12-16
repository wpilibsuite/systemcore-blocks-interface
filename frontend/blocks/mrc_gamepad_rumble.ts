// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview A block for interfacing with the gamepad rumble
 * @author alan@porpoiseful.com (Alan Smith)
 */

/* NOTE: This will likely go away when we can parse the gamepad class
 * but it doesn't exist yet, so this is a placeholder.
 */

import * as Blockly from 'blockly/core';
import { MRC_STYLE_DRIVER_STATION } from '../themes/styles';
import * as Gamepad from '../fields/field_gamepads';
import { ExtendedPythonGenerator } from '../editor/extended_python_generator';
import { GamepadTypeUtils } from '../types/GamepadType';

export const BLOCK_NAME = 'mrc_gamepad_rumble';

const VALUE_FIELD_NAME = 'VALUE';

/** The python module that must be imported for methodForRumble. */
const RUMBLE_MODULE = 'wpilib';
const RUMBLE_TYPE_ENUM = RUMBLE_MODULE + '.GenericHID.RumbleType';

export const setup = function() {
  Blockly.Blocks[BLOCK_NAME] = {
    init: function() {
      this.appendDummyInput()
          .appendField(Gamepad.createTitleField())
          .appendField(Gamepad.createPortField(Gamepad.GamepadOutput.RUMBLE), Gamepad.PORT_FIELD_NAME)
          .appendField(Gamepad.createRumbleField(), Gamepad.RUMBLE_FIELD_NAME)
          .appendField(Blockly.Msg.TO)
          .appendField(new Blockly.FieldNumber(1, 0, 1, 0.1), VALUE_FIELD_NAME);
      this.setOutput(false);
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle(MRC_STYLE_DRIVER_STATION);
    },
    ...Gamepad.makeGamepadBlockMethods(Gamepad.GamepadOutput.RUMBLE, Gamepad.RUMBLE_FIELD_NAME),
  };
};

export const pythonFromBlock = function(
    block: Blockly.Block,
    generator: ExtendedPythonGenerator,
) {
  return methodForRumble(
    generator,
    block.getFieldValue(Gamepad.PORT_FIELD_NAME),
    block.getFieldValue(Gamepad.RUMBLE_FIELD_NAME),
    block.getFieldValue(VALUE_FIELD_NAME));
}

function methodForRumble(
    generator: ExtendedPythonGenerator, gamepad: number, rumble: string, value : number): string {
  const gamepadType = generator.getGamepadType(gamepad);
  const config = GamepadTypeUtils.getRumbleConfig(gamepadType)?.get(rumble);

  if (config === undefined) {
    return 'pass # There is no controller with this rumble motor on this port, so this line does ' +
        'nothing.\n';
  }

  generator.importModule(RUMBLE_MODULE);
  return Gamepad.getPythonForGamepad(gamepad) + '.set_rumble(' +
      RUMBLE_TYPE_ENUM + '.' + config.rumbleType + ', ' + value + ')\n';
}
