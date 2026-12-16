// Copyright (c) FIRST and other WPILib contributors.

import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import * as Blockly from 'blockly';
import en from '../frontend/i18n/locales/en.json';
import { customTokens } from '../frontend/blocks/tokens';
import { extendedPythonGenerator } from '../frontend/editor/extended_python_generator';
import * as Gamepad from '../frontend/fields/field_gamepads';
import { upgradeGamepadConfigTo_0_10_0 } from '../frontend/storage/upgrade_project';
import { GAMEPAD_TYPE_NONE, GamepadTypeUtils } from '../frontend/types/GamepadType';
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
let colorGenerated = false;
const ledsGenerator = Object.assign(Object.create(extendedPythonGenerator), {
  valueToCode: () => {
    colorGenerated = true;
    return 'COLOR';
  },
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

  test('an empty config has no controllers', () => {
    extendedPythonGenerator.setGamepadConfig({});
    try {
      for (let port = 0; port < 6; port++) {
        expect(extendedPythonGenerator.getGamepadType(port)).toBe(GAMEPAD_TYPE_NONE);
      }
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

  // A statement block that can't use the gamepad generates a line that doesn't refer to it, with
  // a comment that says why.
  const expectDoesNothing = (code: string) => {
    expect(code).not.toMatch(/gamepad_\d/);
    expect(code).toMatch(/# .*does nothing/);
  };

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
      expectDoesNothing(rumble(port));
      expectDoesNothing(leds(port));
    }
  });

  test('blocks for something the controller does not have do not use it', () => {
    expect(boolean('0', '20')).toBe('False'); // XBOX controllers have no touchpad.
    expect(analog('0', '9')).toBe('0.0');
    expectDoesNothing(leds('0')); // XBOX controllers have no LEDs.
  });

  test('the LEDs block only generates its color if the controller has LEDs', () => {
    colorGenerated = false;
    leds('0');
    expect(colorGenerated).toBe(false);
    leds('1');
    expect(colorGenerated).toBe(true);
  });
});

describe('gamepad blocks in the editor', () => {
  const savedMsg = { ...Blockly.Msg };
  const PORT = Gamepad.PORT_FIELD_NAME;
  const BUTTON = Gamepad.BUTTON_FIELD_NAME;

  beforeAll(() => {
    Object.assign(Blockly.Msg, customTokens((key) => key.split('.').reduce<any>(
        (value, part) => value?.[part], en)));
    GamepadBoolean.setup();
    GamepadRumble.setup();
  });
  afterEach(() => Gamepad.updateGamepadConfig(GamepadTypeUtils.getDefaultGamepadConfig()));
  afterAll(() => {
    for (const key of Object.keys(Blockly.Msg)) {
      delete Blockly.Msg[key];
    }
    Object.assign(Blockly.Msg, savedMsg);
  });

  test('getPortWarning warns about ports without the controller or output', () => {
    Gamepad.updateGamepadConfig({ 0: 'XBOX Gamepad', 1: 'PlayStation 5 Gamepad' });
    expect(Gamepad.getPortWarning('0')).toBeNull();
    expect(Gamepad.getPortWarning('---')).toBeNull();
    expect(Gamepad.getPortWarning('3')).toBe(
        en.BLOCKLY.GAMEPAD.PORT_HAS_NO_CONTROLLER.replace('{{port}}', '3'));
    expect(Gamepad.getPortWarning('0', Gamepad.GamepadOutput.LEDS)).toBe(
        en.BLOCKLY.GAMEPAD.PORT_HAS_NO_LEDS.replace('{{port}}', '0'));
    expect(Gamepad.getPortWarning('1', Gamepad.GamepadOutput.LEDS)).toBeNull();
    expect(Gamepad.getPortWarning('1', Gamepad.GamepadOutput.RUMBLE)).toBeNull();
  });

  test('a block keeps its port and button while the port has no controller', () => {
    Gamepad.updateGamepadConfig({ 0: 'XBOX Gamepad' });
    const workspace = new Blockly.Workspace();
    try {
      const block = Blockly.serialization.blocks.append({
        type: GamepadBoolean.BLOCK_NAME,
        fields: { [PORT]: '4', [BUTTON]: '3', [Gamepad.ACTION_FIELD_NAME]: 'IS_DOWN' },
      }, workspace);
      expect(block.getFieldValue(PORT)).toBe('4');
      expect(block.getFieldValue(BUTTON)).toBe('3');

      const setWarningText = vi.spyOn(block, 'setWarningText');
      (block as any).mrcOnLoad();
      expect(setWarningText).toHaveBeenLastCalledWith(
          en.BLOCKLY.GAMEPAD.PORT_HAS_NO_CONTROLLER.replace('{{port}}', '4'));

      // When a controller is configured on the port, the button is still there and the warning
      // goes away.
      Gamepad.updateGamepadConfig({ 0: 'XBOX Gamepad', 4: 'PlayStation 5 Gamepad' });
      expect(block.getFieldValue(PORT)).toBe('4');
      expect(block.getFieldValue(BUTTON)).toBe('3');
      expect(setWarningText).toHaveBeenLastCalledWith(null);
    } finally {
      workspace.dispose();
    }
  });

  test('a block keeps a rumble motor that the new controller does not have, and warns', () => {
    const RUMBLE = Gamepad.RUMBLE_FIELD_NAME;
    Gamepad.updateGamepadConfig({ 0: 'PlayStation 5 Gamepad' });
    const workspace = new Blockly.Workspace();
    try {
      const block = Blockly.serialization.blocks.append({
        type: GamepadRumble.BLOCK_NAME,
        fields: { [PORT]: '0', [RUMBLE]: 'TRIGGER_LEFT_RUMBLE' },
      }, workspace);
      const setWarningText = vi.spyOn(block, 'setWarningText');
      (block as any).mrcOnLoad();
      expect(setWarningText).toHaveBeenLastCalledWith(null);

      // A PS4 controller has rumble motors, but not in its triggers.
      Gamepad.updateGamepadConfig({ 0: 'PlayStation 4 Gamepad' });
      expect(block.getFieldValue(RUMBLE)).toBe('TRIGGER_LEFT_RUMBLE');
      const field = block.getField(RUMBLE) as Blockly.FieldDropdown;
      expect(field.getOptions(false).map((option) => option[1])).toContain('TRIGGER_LEFT_RUMBLE');
      expect(field.getText()).toBe(en.BLOCKLY.GAMEPAD.RUMBLE_LEFT_TRIGGER);
      expect(setWarningText).toHaveBeenLastCalledWith(en.BLOCKLY.GAMEPAD.PORT_HAS_NO_INPUT
          .replace('{{port}}', '0')
          .replace('{{name}}', en.BLOCKLY.GAMEPAD.RUMBLE_LEFT_TRIGGER));

      // Changing back to a controller that has it removes the warning.
      Gamepad.updateGamepadConfig({ 0: 'PlayStation 5 Gamepad' });
      expect(block.getFieldValue(RUMBLE)).toBe('TRIGGER_LEFT_RUMBLE');
      expect(setWarningText).toHaveBeenLastCalledWith(null);
    } finally {
      workspace.dispose();
    }
  });

  test('a block keeps a button that the new controller does not have, and warns', () => {
    Gamepad.updateGamepadConfig({ 0: 'Steam Controller' });
    const workspace = new Blockly.Workspace();
    try {
      const block = Blockly.serialization.blocks.append({
        type: GamepadBoolean.BLOCK_NAME,
        fields: { [PORT]: '0', [BUTTON]: '16', [Gamepad.ACTION_FIELD_NAME]: 'IS_DOWN' },
      }, workspace);
      const setWarningText = vi.spyOn(block, 'setWarningText');

      // An XBOX controller has no paddles.
      Gamepad.updateGamepadConfig({ 0: 'XBOX Gamepad' });
      expect(block.getFieldValue(BUTTON)).toBe('16');
      expect(setWarningText).toHaveBeenLastCalledWith(en.BLOCKLY.GAMEPAD.PORT_HAS_NO_INPUT
          .replace('{{port}}', '0')
          .replace('{{name}}', en.BLOCKLY.GAMEPAD.BUTTON_RIGHT_PADDLE_1));
    } finally {
      workspace.dispose();
    }
  });
});

describe('upgradeGamepadConfigTo_0_10_0', () => {
  test('an empty config, which used to mean the default config, becomes the default', () => {
    expect(upgradeGamepadConfigTo_0_10_0({})).toEqual(GamepadTypeUtils.getDefaultGamepadConfig());
    expect(upgradeGamepadConfigTo_0_10_0({ 3: 'XBOX Gamepad' })).toEqual({ 3: 'XBOX Gamepad' });
  });
});
