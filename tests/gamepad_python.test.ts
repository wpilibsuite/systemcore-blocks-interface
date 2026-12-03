// Copyright (c) FIRST and other WPILib contributors.

import { afterAll, describe, expect, test } from 'vitest';
import * as Blockly from 'blockly';
import { extendedPythonGenerator } from '../frontend/editor/extended_python_generator';
import * as Gamepad from '../frontend/fields/field_gamepads';
import { GAMEPAD_TYPE_NONE } from '../frontend/types/GamepadType';
import * as GamepadAnalog from '../frontend/blocks/mrc_gamepad_analog';
import * as GamepadBoolean from '../frontend/blocks/mrc_gamepad_boolean';
import * as GamepadLeds from '../frontend/blocks/mrc_gamepad_leds';
import * as GamepadRumble from '../frontend/blocks/mrc_gamepad_rumble';

/** Returns a block that only has the given field values, which is all the generators read. */
function fakeBlock(fields: Record<string, string>): Blockly.Block {
  return { getFieldValue: (name: string) => fields[name] } as unknown as Blockly.Block;
}

// The LEDs generator also reads its color input and provides a helper function, which need a real
// workspace, so those are replaced. Everything else, including getGamepadType, is the real one.
const ledsGenerator = Object.assign(Object.create(extendedPythonGenerator), {
  valueToCode: () => 'COLOR',
  provideFunction_: (name: string) => name,
});

// Port 0 is an XBOX controller, port 1 is a PS5 controller (which has LEDs), port 2 has a type
// that isn't known, and the other ports have no controller.
const CONFIG = { 0: 'XBOX Gamepad', 1: 'PlayStation 5 Gamepad', 2: 'Unknown Gamepad' };

// A port that is in no config, and the placeholder the port field shows when there are no ports.
const NO_CONTROLLER_PORTS = ['3', '---'];

describe('gamepad python', () => {
  extendedPythonGenerator.setGamepadConfig(CONFIG);
  afterAll(() => extendedPythonGenerator.setGamepadConfig({}));

  test('getGamepadType returns the controller the robot creates', () => {
    expect(extendedPythonGenerator.getGamepadType(0)).toBe('XBOX Gamepad');
    expect(extendedPythonGenerator.getGamepadType('1')).toBe('PlayStation 5 Gamepad');
    // An unknown type is created as a generic gamepad.
    expect(extendedPythonGenerator.getGamepadType(2)).toBe('Generic Gamepad');
    for (const port of NO_CONTROLLER_PORTS) {
      expect(extendedPythonGenerator.getGamepadType(port)).toBe(GAMEPAD_TYPE_NONE);
    }
  });

  test('an empty config is the default config, as in the editor', () => {
    extendedPythonGenerator.setGamepadConfig({});
    try {
      expect(extendedPythonGenerator.getGamepadType(0)).toBe('Logitech F310');
      expect(extendedPythonGenerator.getGamepadType(1)).toBe('Logitech F310');
      expect(extendedPythonGenerator.getGamepadType(2)).toBe(GAMEPAD_TYPE_NONE);
    } finally {
      extendedPythonGenerator.setGamepadConfig(CONFIG);
    }
  });

  const boolean = (port: string, button: string) => GamepadBoolean.pythonFromBlock(fakeBlock({
    [Gamepad.PORT_FIELD_NAME]: port,
    [Gamepad.BUTTON_FIELD_NAME]: button,
    [Gamepad.ACTION_FIELD_NAME]: Gamepad.GamepadAction.WAS_PRESSED,
  }), extendedPythonGenerator)[0];
  const analog = (port: string, axis: string) => GamepadAnalog.pythonFromBlock(fakeBlock({
    [Gamepad.PORT_FIELD_NAME]: port,
    [Gamepad.AXIS_FIELD_NAME]: axis,
  }), extendedPythonGenerator)[0];
  const rumble = (port: string) => GamepadRumble.pythonFromBlock(fakeBlock({
    [Gamepad.PORT_FIELD_NAME]: port,
    [Gamepad.RUMBLE_FIELD_NAME]: 'LEFT_RUMBLE',
    VALUE: '0.5',
  }), extendedPythonGenerator);
  const leds = (port: string) => GamepadLeds.pythonFromBlock(fakeBlock({
    [Gamepad.PORT_FIELD_NAME]: port,
  }), ledsGenerator);

  test('blocks on a port with a controller call it', () => {
    expect(boolean('0', '0')).toBe('self.robot.gamepad_0.get_a_button_pressed()');
    expect(analog('0', '4')).toBe('self.robot.gamepad_0.get_left_trigger()');
    expect(analog('2', '0')).toBe('self.robot.gamepad_2.get_left_x()');
    expect(rumble('0')).toMatch(/^self\.robot\.gamepad_0\.set_rumble\(/);
    expect(leds('1')).toBe('set_gamepad_leds(self.robot.gamepad_1, COLOR)\n');
  });

  test('blocks on a port without a controller do not use it', () => {
    for (const port of NO_CONTROLLER_PORTS) {
      expect(boolean(port, '0')).toBe('False');
      expect(analog(port, '0')).toBe('0.0');
      expect(rumble(port)).toMatch(/^# /);
      expect(leds(port)).toMatch(/^# /);
    }
  });

  test('blocks for something the controller does not have do not use it', () => {
    expect(boolean('0', '20')).toBe('False'); // XBOX controllers have no touchpad.
    expect(analog('0', '9')).toBe('0.0');
    expect(leds('0')).toMatch(/^# /); // XBOX controllers have no LEDs.
  });
});
