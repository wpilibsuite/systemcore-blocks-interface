// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author alan@porpoiseful.com (Alan Smith)
 */

import { beforeAll, describe, expect, test } from 'vitest';
import * as Blockly from 'blockly';
import 'blockly/blocks';
import { pythonGenerator } from 'blockly/python';
import * as customBlocks from '../frontend/blocks/setup_custom_blocks';
import { getAllPossibleComponents } from '../frontend/blocks/mrc_component';
import { createPort, describePortBlockJson } from '../frontend/blocks/mrc_port';
import { customTokens } from '../frontend/blocks/tokens';
import { initialize as initializePythonBlocks } from '../frontend/blocks/utils/python';
import * as workspaces from '../frontend/blocks/utils/workspaces';
import { extendedPythonGenerator } from '../frontend/editor/extended_python_generator';
import * as storageModule from '../frontend/storage/module';

const ROBOT: storageModule.Module = {
  modulePath: 'projects/P/Robot.robot.json',
  moduleType: storageModule.ModuleType.ROBOT,
  moduleId: 'robotId',
  projectName: 'P',
  className: 'Robot',
};

/**
 * Returns the python code for the robot's toolbox block for the given component class, and the
 * name of its first arg if the class has more than one block.
 */
function generatePython(className: string, argName?: string): string {
  const toolboxBlock = getAllPossibleComponents(storageModule.ModuleType.ROBOT, true)
      .find((item: any) => item.extraState?.className === className &&
          (!argName || item.extraState.params[0].name === argName));
  expect(toolboxBlock).toBeDefined();

  const workspace = workspaces.createHeadlessWorkspace(storageModule.ModuleType.ROBOT);
  try {
    // Only the components in the component holder are generated.
    Blockly.serialization.blocks.append({
      type: 'mrc_mechanism_component_holder',
      extraState: { hidePrivateComponents: true },
      inputs: { COMPONENTS: { block: toolboxBlock as any } },
    }, workspace);
    return extendedPythonGenerator.mrcWorkspaceToCode(workspace, ROBOT);
  } finally {
    workspaces.destroyHeadlessWorkspace(workspace);
  }
}

describe('wpilib_drivers components', () => {
  beforeAll(() => {
    Object.assign(Blockly.Msg, customTokens((key: string) => key));
    initializePythonBlocks();
    const forBlock = Object.create(null);
    customBlocks.setup(forBlock);
    Object.assign(pythonGenerator.forBlock, forBlock);
    Object.assign(extendedPythonGenerator.forBlock, pythonGenerator.forBlock);
  });

  test('REV Color Sensor V2 only needs an I2C port', () => {
    const code = generatePython('wpilib_drivers.RevColorSensorV2');
    expect(code).toMatch(/^import wpilib_drivers$/m);
    expect(code).toMatch(
        /self\.my_rev_color_sensor_v2 = wpilib_drivers\.RevColorSensorV2\(\n\s*wpilib\.I2C\.Port\.PORT_0, # .*\n\s*\)/);
  });

  test('Limelight can be chosen by its USB port', () => {
    const code = generatePython('wpilib_drivers.limelight.Limelight', 'usb_port');
    expect(code).toMatch(/^import wpilib_drivers\.limelight$/m);
    expect(code).toMatch(
        /self\.my_limelight = wpilib_drivers\.limelight\.Limelight\(\n\s*wpilib_drivers\.limelight\.Limelight\.SYSTEMCORE_USB_0, # .*\n\s*\)/);
  });

  test('Limelight blocks have different tooltips', () => {
    const tooltips = getAllPossibleComponents(storageModule.ModuleType.ROBOT, true)
        .filter((item: any) => item.extraState?.className === 'wpilib_drivers.limelight.Limelight')
        .map((item: any) => item.extraState.tooltip);
    expect(tooltips).toEqual([
      expect.stringContaining('USB port'),
      expect.stringContaining('name'),
    ]);
  });

  test('Limelight USB port is the same physical port as any other USB port', () => {
    const describePort = (portType: string, portNumber: string) =>
        describePortBlockJson(createPort(portType, portNumber).shadow);
    expect(describePort('SYSTEMCORE_LIMELIGHT_USB_PORT', '2'))
        .toEqual(describePort('SYSTEMCORE_USB_PORT', '2'));
  });

  test('Limelight can be chosen by its name', () => {
    const code = generatePython('wpilib_drivers.limelight.Limelight', 'name');
    expect(code).toMatch(/^import wpilib_drivers\.limelight$/m);
    expect(code).toMatch(
        /self\.my_limelight = wpilib_drivers\.limelight\.Limelight\(\n\s*'limelight', # name\n\s*\)/);
  });

  test('goBILDA Pinpoint only needs an I2C port', () => {
    expect(generatePython('wpilib_drivers.GoBildaPinpoint')).toMatch(
        /self\.my_\w+ = wpilib_drivers\.GoBildaPinpoint\(\n\s*wpilib\.I2C\.Port\.PORT_0, # .*\n\s*\)/);
  });

  test.each([
    'Koors40', 'PWMSparkFlex', 'PWMSparkMax', 'PWMTalonFX', 'PWMTalonSRX', 'PWMVenom',
    'PWMVictorSPX', 'Spark', 'SparkMini',
  ])('%s only needs a Smart IO port', simpleClassName => {
    expect(generatePython('wpilib_drivers.' + simpleClassName)).toMatch(new RegExp(
        `self\\.my_\\w+ = wpilib_drivers\\.${simpleClassName}\\(\\n\\s*0, # .*\\n\\s*\\)`));
  });
});
