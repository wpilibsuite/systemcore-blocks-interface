// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author alan@porpoiseful.com (Alan Smith)
 */
import { describe, expect, test } from 'vitest';
import * as storageNames from '../frontend/storage/names';

describe('makeValidProjectName', () => {
  test.each([
    ['MyRobot', 'MyRobot'],
    ['My_Robot2', 'My_Robot2'],
    ['MyRobot (1)', 'MyRobot1'],
    ['my-robot', 'MyRobot'],
    ['myRobot', 'MyRobot'],
    ['robot.v2', 'RobotV2'],
    ['2027 robot', 'Robot'],
    ['2027robot', 'Robot'],
    ['_robot', 'Robot'],
    ['Équipe', 'Equipe'],
    ['רובוט', 'MyProject'],
    ['123', 'MyProject'],
    ['', 'MyProject'],
  ])('changes "%s" to "%s"', (name, expected) => {
    const validName = storageNames.makeValidProjectName(name);
    expect(validName).toBe(expected);
    expect(storageNames.isValidClassName(validName)).toBe(true);
  });
});
