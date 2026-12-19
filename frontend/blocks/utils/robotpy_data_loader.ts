// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Loads the python data for RobotPy. It is fetched when the app starts, instead of
 * being imported, because it is so large that it would be almost half of the app's JavaScript.
 * @author alan@porpoiseful.com (Alan Smith)
 */

import { setRobotPyData } from './python';
import { PythonData } from './python_json_types';
import robotPyDataUrl from './generated/robotpy_data.json?url';

/** Fetches the python data for RobotPy. This has to finish before the blocks are initialized. */
export async function loadRobotPyData(): Promise<void> {
  const response = await fetch(robotPyDataUrl);
  if (!response.ok) {
    throw new Error(`Failed to load ${robotPyDataUrl}: ${response.status} ${response.statusText}`);
  }
  setRobotPyData(await response.json() as PythonData);
}
