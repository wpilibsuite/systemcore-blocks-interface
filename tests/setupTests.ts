import 'vitest-browser-react'
import robotPyData from '../frontend/blocks/utils/generated/robotpy_data.json';
import { setRobotPyData } from '../frontend/blocks/utils/python';
import { PythonData } from '../frontend/blocks/utils/python_json_types';

// The app fetches this when it starts (see frontend/index.tsx).
setRobotPyData(robotPyData as PythonData);
