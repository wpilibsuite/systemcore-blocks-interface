// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author lizlooney@google.com (Liz Looney)
 */

import {
    ClassData,
    EnumData,
    FunctionData,
    isPortType,
    ModuleData,
    organizeVarDataByType,
    PythonData,
    VariableGettersAndSetters } from './python_json_types';
import generatedRuntimePython from './generated/runtime_python.json';

import * as PythonEnum from "../mrc_get_python_enum_value";
import * as GetPythonVariable from "../mrc_get_python_variable";
import * as SetPythonVariable from "../mrc_set_python_variable";


// Utilities related to blocks for python modules and classes, including those from RobotPy.

// The module for classes used by blocks that don't exist in wpilib.
export const MODULE_NAME_WPILIB_BLOCKS = 'wpilib_blocks';

// TODO(lizlooney): Update these constants if necessary when we update wpilib.

export const OPMODE_START_METHOD_NAME = 'opmode_start';
export const OPMODE_PERIODIC_METHOD_NAME = 'opmode_periodic';
export const OPMODE_END_METHOD_NAME = 'opmode_end';
export const OPMODE_DISABLED_PERIODIC_METHOD_NAME = 'disabled_periodic';
export const CLASS_NAME_ROBOT_BASE = 'wpilib.OpModeRobot';
export const ROBOT_DRIVER_STATION_CONNECTED_METHOD_NAME = 'driver_station_connected';
export const ROBOT_NONE_PERIODIC_METHOD_NAME = 'none_periodic';
// opmode_start, opmode_periodic, and opmode_end do not actually existing in wpilib.OpModeRobot,
// so we provide FunctionData for them here:
export const ROBOT_OPMODE_START_METHOD: FunctionData = {
  args: [{
    defaultValue: '',
    name: 'self',
    type: CLASS_NAME_ROBOT_BASE
  }],
  functionName: OPMODE_START_METHOD_NAME,
  returnType: 'None',
  tooltip: '',
};
export const ROBOT_OPMODE_PERIODIC_METHOD: FunctionData = {
  args: [{
    defaultValue: '',
    name: 'self',
    type: CLASS_NAME_ROBOT_BASE
  }],
  functionName: OPMODE_PERIODIC_METHOD_NAME,
  returnType: 'None',
  tooltip: '',
};
export const ROBOT_OPMODE_END_METHOD: FunctionData = {
  args: [{
    defaultValue: '',
    name: 'self',
    type: CLASS_NAME_ROBOT_BASE
  }],
  functionName: OPMODE_END_METHOD_NAME,
  returnType: 'None',
  tooltip: '',
};
export const ROBOT_SPECIAL_INSTANCE_METHODS: FunctionData[] = [
  ROBOT_OPMODE_START_METHOD,
  ROBOT_OPMODE_PERIODIC_METHOD,
  ROBOT_OPMODE_END_METHOD,
];
// In the toolbox, the methods in the *_PRIMARY lists are shown before the label for more methods,
// and the methods in the *_MORE lists are shown after it, in the order they are listed.
export const ROBOT_METHOD_NAMES_PRIMARY: string[] = [
  OPMODE_PERIODIC_METHOD_NAME,
];
export const ROBOT_METHOD_NAMES_MORE: string[] = [
  OPMODE_START_METHOD_NAME,
  OPMODE_END_METHOD_NAME,
  ROBOT_DRIVER_STATION_CONNECTED_METHOD_NAME,
  ROBOT_NONE_PERIODIC_METHOD_NAME,
];

export const CLASS_NAME_MECHANISM = MODULE_NAME_WPILIB_BLOCKS + '.Mechanism';
export const MECHANISM_METHOD_NAMES_PRIMARY: string[] = [
  OPMODE_PERIODIC_METHOD_NAME,
];
export const MECHANISM_METHOD_NAMES_MORE: string[] = [
  OPMODE_START_METHOD_NAME,
  OPMODE_END_METHOD_NAME,
];

export const CLASS_NAME_OPMODE = 'wpilib.PeriodicOpMode';
export const START_METHOD_NAME = 'start';
export const PERIODIC_METHOD_NAME = 'periodic';
export const END_METHOD_NAME = 'end';
export const OPMODE_METHOD_NAMES_PRIMARY: string[] = [
  PERIODIC_METHOD_NAME,
];
export const OPMODE_METHOD_NAMES_MORE: string[] = [
  START_METHOD_NAME,
  END_METHOD_NAME,
  OPMODE_DISABLED_PERIODIC_METHOD_NAME,
];


export const CLASS_NAME_DRIVER_STATION_DISPLAY = MODULE_NAME_WPILIB_BLOCKS + '.DriverStationDisplay';

export const TELEOP_DECORATOR_CLASS = MODULE_NAME_WPILIB_BLOCKS + '.Teleop';
export const AUTO_DECORATOR_CLASS = MODULE_NAME_WPILIB_BLOCKS + '.Auto';
export const UTILITY_DECORATOR_CLASS = MODULE_NAME_WPILIB_BLOCKS + '.Utility';
export const NAME_DECORATOR_CLASS = MODULE_NAME_WPILIB_BLOCKS + '.Name';
export const GROUP_DECORATOR_CLASS = MODULE_NAME_WPILIB_BLOCKS + '.Group';

// Modules and classes from RobotPy. This is empty until setRobotPyData is called.
// The app does this with loadRobotPyData in robotpy_data_loader.ts, so that the data isn't in the
// app's JavaScript. This is because the data is large, and would be almost half of the app's 
// JavaScript.  This improves startup performance, because the browser can download the data at the 
// same time as the JavaScript.
export const robotPyData = new PythonData();
export const runtimePyData = generatedRuntimePython as PythonData;

// Modules and classes from third party libraries. See setLibraryPythonData.
const libraryPyData = new PythonData();

const allPythonData: PythonData[] = [];
allPythonData.push(robotPyData);
allPythonData.push(runtimePyData);
allPythonData.push(libraryPyData);

export const componentClasses: ClassData[] = []

// Sets the modules and classes from RobotPy (generated/robotpy_data.json). This has to be called
// before initialize. The app does this with loadRobotPyData in robotpy_data_loader.ts, so that the
// data isn't in the app's JavaScript. Tests and scripts import the JSON file instead.
export function setRobotPyData(pythonData: PythonData) {
  robotPyData.modules = pythonData.modules;
  robotPyData.classes = pythonData.classes;
  robotPyData.aliases = pythonData.aliases;
  robotPyData.subclasses = pythonData.subclasses;
}

// Initializes enum and variable blocks for python modules and classes.
export function initialize() {
  componentClasses.length = 0;

  for (const pythonData of allPythonData) {
    // Process modules.
    pythonData.modules.forEach(initializeModule);

    // Process classes.
    for (const classData of pythonData.classes) {
      initializeClass(classData);

      // Check whether this class is a component. Components from third party libraries are
      // provided separately, because the user can choose whether they are shown.
      if (classData.isComponent && pythonData !== libraryPyData) {
        componentClasses.push(classData);
      }
    }
  }
}

// Initializes enum and variable blocks for a python module.
function initializeModule(moduleData: ModuleData) {
  // Initialize enums.
  for (const enumData of moduleData.enums) {
    PythonEnum.initializeEnum(enumData.enumClassName, enumData.enumValues, enumData.tooltip);
  }

  // Initialize module variables.
  const varsByType: {[key: string]: VariableGettersAndSetters} =
      organizeVarDataByType(moduleData.moduleVariables);
  for (const varType in varsByType) {
    const variableGettersAndSetters = varsByType[varType];
    GetPythonVariable.initializeModuleVariableGetter(
        moduleData.moduleName,
        varType,
        variableGettersAndSetters.varNamesForGetter,
        variableGettersAndSetters.tooltipsForGetter);
    if (variableGettersAndSetters.varNamesForSetter.length) {
      SetPythonVariable.initializeModuleVariableSetter(
          moduleData.moduleName,
          varType,
          variableGettersAndSetters.varNamesForSetter,
          variableGettersAndSetters.tooltipsForSetter);
    }
  }
}

// Initializes enum and variable blocks for a python class.
function initializeClass(classData: ClassData) {
  // Initialize enums.
  for (const enumData of classData.enums) {
    PythonEnum.initializeEnum(enumData.enumClassName, enumData.enumValues, enumData.tooltip);
  }

  // Initialize instance variables.
  if (classData.instanceVariables.length) {
    const varsByType: {[key: string]: VariableGettersAndSetters} =
        organizeVarDataByType(classData.instanceVariables);
    for (const varType in varsByType) {
      const variableGettersAndSetters = varsByType[varType];
      GetPythonVariable.initializeInstanceVariableGetter(
          classData.className,
          varType,
          variableGettersAndSetters.varNamesForGetter,
          variableGettersAndSetters.tooltipsForGetter);
      if (variableGettersAndSetters.varNamesForSetter.length) {
        SetPythonVariable.initializeInstanceVariableSetter(
            classData.className,
            varType,
            variableGettersAndSetters.varNamesForSetter,
            variableGettersAndSetters.tooltipsForSetter);
      }
    }
  }

  // Initialize class variables.
  if (classData.classVariables.length) {
    const varsByType: {[key: string]: VariableGettersAndSetters} =
        organizeVarDataByType(classData.classVariables);
    for (const varType in varsByType) {
      const variableGettersAndSetters = varsByType[varType];
      GetPythonVariable.initializeClassVariableGetter(
          classData.className,
          varType,
          variableGettersAndSetters.varNamesForGetter,
          variableGettersAndSetters.tooltipsForGetter);
      if (variableGettersAndSetters.varNamesForSetter.length) {
        SetPythonVariable.initializeClassVariableSetter(
            classData.className,
            varType,
            variableGettersAndSetters.varNamesForSetter,
            variableGettersAndSetters.tooltipsForSetter);
      }
    }
  }
}

// Sets the modules and classes provided by installed third party libraries. The component classes
// are included in the classes.
export function setLibraryPythonData(pythonData: PythonData) {
  libraryPyData.modules = pythonData.modules;
  libraryPyData.classes = pythonData.classes;
  libraryPyData.aliases = pythonData.aliases;
  libraryPyData.subclasses = pythonData.subclasses;
  pythonData.modules.forEach(initializeModule);
  pythonData.classes.forEach(initializeClass);
}

// Returns the modules and classes provided by installed third party libraries.
export function getLibraryPythonData(): PythonData {
  return libraryPyData;
}

// Returns the ClassData for the given class name.
export function getClassData(className: string): ClassData | null {
  for (const pythonData of allPythonData) {
    for (const classData of pythonData.classes) {
      if (classData.className === className) {
        return classData;
      }
    }
  }
  return null;
}

export function getInstanceMethod(className: string, methodName: string): FunctionData | null {
  const classData = getClassData(className);
  if (classData) {
    for (const functionData of classData.instanceMethods) {
      if (functionData.functionName === methodName) {
        return functionData;
      }
    }
  }
  return null;
}

// Returns the EnumData for the given enum class name.
export function getEnumData(enumClassName: string): EnumData | null {
  for (const pythonData of allPythonData) {
    for (const moduleData of pythonData.modules) {
      for (const enumData of moduleData.enums) {
        if (enumData.enumClassName === enumClassName) {
          return enumData;
        }
      }
    }
    for (const classData of pythonData.classes) {
      for (const enumData of classData.enums) {
        if (enumData.enumClassName === enumClassName) {
          return enumData;
        }
      }
    }
  }
  return null;
}

// Returns the ModuleData for the given module name.
export function getModuleData(moduleName: string): ModuleData | null {
  for (const pythonData of allPythonData) {
    for (const moduleData of pythonData.modules) {
      if (moduleData.moduleName === moduleName) {
        return moduleData;
      }
    }
  }
  return null;
}

// If the given type is a type alias, returns the value of the type alias.
// For example, if type is 'wpimath.units.nanoseconds', this function will return 'float'
export function getAlias(type: string): string | null {
  for (const pythonData of allPythonData) {
    const aliases: {[key: string]: string} = pythonData.aliases;
    for (const className in aliases) {
      if (type === className) {
        return aliases[className];
      }
    }
  }
  return null;
}

// Returns the list of subclass names for the given type.
// For example, if type is 'wpilib.drive.RobotDriveBase', this function will
// return ['wpilib.drive.DifferentialDrive', 'wpilib.drive.MecanumDrive'].
// A library can add subclasses of a built-in class, so the subclasses from all of the python data
// are returned.
export function getSubclassNames(type: string): string[] {
  const subclassNames: string[] = [];
  for (const pythonData of allPythonData) {
    if (Object.prototype.hasOwnProperty.call(pythonData.subclasses, type)) {
      subclassNames.push(...pythonData.subclasses[type]);
    }
  }
  return subclassNames;
}

// Returns the array of allowed types for the given string.
// This function is used by multiple blocks to set the check for an input socket.
// The python type that any value can be used for.
const PYTHON_TYPE_OBJECT = 'object';

export function getAllowedTypesForSetCheck(type: string): string[] | null {
  // For the given python type, returns an array of compatible input types.
  // Returns null (no check) for object, since any value can be used.
  if (type === PYTHON_TYPE_OBJECT) {
    return null;
  }
  const allowedTypes: string[] = [];
  collectAllowedTypesForSetCheck(type, allowedTypes);
  return allowedTypes;
}

function collectAllowedTypesForSetCheck(type: string, allowedTypes: string[]) {
  if (isPortType(type)) {
    allowedTypes.push(type);
    return;
  }

  // Built-in python types.
  const check = getCheckForBuiltInType(type);
  if (check) {
    allowedTypes.push(check);
    return;
  }

  // Not a built-in python type.
  allowedTypes.push(type);

  // Type Aliases
  const alias = getAlias(type);
  if (alias) {
    collectAllowedTypesForSetCheck(alias, allowedTypes);
  }

  // Subclasses
  const subclassNames = getSubclassNames(type);
  if (subclassNames) {
    for (const subclassName of subclassNames) {
      collectAllowedTypesForSetCheck(subclassName, allowedTypes);
    }
  }
}

// If type is a built-in python type, this function returns the blockly check for it.
function getCheckForBuiltInType(type: string): string {
  if (type === 'bool') {
    return 'Boolean';
  }
  if (type === 'str') {
    return 'String';
  }
  if (type === 'float' || type === 'int') {
    return 'Number';
  }
  if (type.startsWith('tuple[') && type.endsWith(']')) {
    return 'Tuple';
  }
  if (type.startsWith('dict[') && type.endsWith(']')) {
    return 'Dict';
  }
  if (type.startsWith('Optional[') && type.endsWith(']')) {
    return type.substring('Optional['.length, type.length-1);
  }
  // If type is not a built-in python type, return empty string.
  return '';
}

// Returns the output check for the given type.
export function getOutputCheck(type: string): string {
  // For the given python type, returns the output type.
  if (type === 'None') {
    return '';
  }
  // An object can be any value, so it has no output type.
  if (type === PYTHON_TYPE_OBJECT) {
    return '';
  }

  // Type Aliases
  const alias = getAlias(type);
  if (alias) {
    return getOutputCheck(alias);
  }

  // Built-in python types.
  const check = getCheckForBuiltInType(type);
  if (check) {
    return check;
  }

  return type;
}

export function isExistingPythonModule(moduleName: string): boolean {
  for (const pythonData of allPythonData) {
    // Process modules.
    for (const moduleData of pythonData.modules) {
      if (moduleData.moduleName === moduleName) {
        return true;
      }
    }
  }
  return false;
}

export function classNameToShowOnBlocks(className: string, showSimpleClassNames: boolean): string {
  return showSimpleClassNames ? simpleClassName(className) : className;
}

export function simpleClassName(className: string): string {
  const lastDot = className.lastIndexOf('.')
  return (lastDot !== -1)
    ? className.substring(lastDot + 1)
    : className;
}
