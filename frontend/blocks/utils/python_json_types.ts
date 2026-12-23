// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author lizlooney@google.com (Liz Looney)
 */

// Types and functions used when reading generated/*.json

export class PythonData {
  modules: ModuleData[] = [];
  classes: ClassData[] = [];
  aliases: {[key: string]: string} = {};
  subclasses: {[key: string]: string[]} = {};
}

export class ModuleData {
  moduleName: string = '';
  moduleVariables: VarData[] = [];
  functions: FunctionData[] = [];
  enums: EnumData[] = [];
  hide?: boolean = false;
}

/**
 * The third party library that a class or function comes from. The version is the one that was
 * installed when the data was loaded.
 */
export class LibraryInfo {
  name: string = '';
  version: string = '';
}

/**
 * Returns the library as one string, name@version, to save in blocks. Library names can't contain
 * '@', so the string can be split again by parseLibraryInfo.
 */
export function libraryInfoToString(library: LibraryInfo): string {
  return library.name + '@' + library.version;
}

/** Returns the library from a string made by libraryInfoToString. */
export function parseLibraryInfo(text: string): LibraryInfo {
  const at = text.indexOf('@');
  return at === -1
      ? {name: text, version: ''}
      : {name: text.substring(0, at), version: text.substring(at + 1)};
}

export class ClassData {
  className: string = '';
  moduleName: string = '';
  classVariables: VarData[] = [];
  instanceVariables: VarData[] = [];
  constructors: FunctionData[] = [];
  instanceMethods: FunctionData[] = [];
  staticMethods: FunctionData[] = [];
  enums: EnumData[] = [];
  isComponent: boolean = false;
  /**
   * The snake_case name that suggested names, like my_cancoder, are made from. Specified only if
   * the one made from the class name would be wrong, like my_ca_ncoder for CANcoder.
   */
  defaultName?: string;
  isCommon?: boolean = false;
  hide?: boolean = false;
  /** Specified only if the class comes from a third party library. */
  library?: LibraryInfo;
}

export class VarData {
  name: string = '';
  type: string = '';
  writable: boolean = false;
  tooltip: string = '';
  isCommon?: boolean = false;
}

export class FunctionData {
  functionName: string = '';
  tooltip: string = '';
  returnType: string = '';
  args: ArgData[] = [];
  declaringClassName?: string = '';
  isComponent?: boolean = false;
  componentArgs?: ArgData[] = [];
  isCommon?: boolean = false;
  /** Specified only if the function comes from a third party library. */
  library?: LibraryInfo;
}

export class ArgData {
  name: string = '';
  type: string = '';
  defaultValue: string = '';
}


export class EnumData {
  enumClassName: string = '';
  moduleName: string = '';
  enumValues: string[] = [];
  tooltip: string = '';
  isCommon?: boolean = false;
}

export class VariableGettersAndSetters {
  varNamesForGetter: string[] = [];
  tooltipsForGetter: string[] = [];
  varNamesForSetter: string[] = [];
  tooltipsForSetter: string[] = [];
  isCommon?: boolean = false;
}

export function organizeVarDataByType(vars: VarData[]): {[key: string]: VariableGettersAndSetters} {
  const varsByType: {[key: string]: VariableGettersAndSetters} = {}
  for (const varData of vars) {
    let variableGettersAndSetters: VariableGettersAndSetters;
    if (varData.type in varsByType) {
       variableGettersAndSetters = varsByType[varData.type];
    } else {
       variableGettersAndSetters = new VariableGettersAndSetters();
       varsByType[varData.type] = variableGettersAndSetters;
    }
    variableGettersAndSetters.varNamesForGetter.push(varData.name);
    variableGettersAndSetters.tooltipsForGetter.push(varData.tooltip);
    if (varData.writable) {
      variableGettersAndSetters.varNamesForSetter.push(varData.name);
      variableGettersAndSetters.tooltipsForSetter.push(varData.tooltip);
    }
  }
  return varsByType;
}

function isSuperFunction(f1: FunctionData, f2: FunctionData): boolean {
  if (f1.functionName !== f2.functionName ||
      f1.returnType !== f2.returnType ||
      f1.args.length !== f2.args.length) {
    return false;
  }

  for (let i = 0; i < f1.args.length; i++) {
    if (f1.args[i].name !== f2.args[i].name) {
      return false;
    }
    if (f1.args[i].name === 'self') {
      // Don't compare the types of the self arguments.
      continue;
    }
    if (f1.args[i].type !== f2.args[i].type) {
      return false;
    }
  }
  return true;
}

export function findSuperFunctionData(functionData: FunctionData, superClassFunctions: FunctionData[]): FunctionData | null {
  for (const superClassFunctionData of superClassFunctions) {
    if (isSuperFunction(superClassFunctionData, functionData)) {
      return superClassFunctionData;
    }
  }
  return null;
}

export enum PortType {
  // Ports on the Systemcore.
  // Note that SYSTEMCORE_CAN_PORT covers the CAN buses provided by a Motioncore as well as
  // the Systemcore's own CAN buses. They are one kind of port so that a mechanism doesn't
  // have to say which of the two its components are on.
  SYSTEMCORE_CAN_PORT,
  // One of the Systemcore's own CAN buses, for devices that can't be on a MotionCore CAN bus,
  // like a Spark Max.
  SYSTEMCORE_BUILTIN_CAN_PORT,
  // The device id of a device on a CAN bus. It is not shown when the bus is provided by a
  // Motioncore, because a Motioncore detects the device id itself.
  CAN_DEVICE_ID,
  SYSTEMCORE_SMART_IO_PORT,
  SYSTEMCORE_I2C_PORT,
  SYSTEMCORE_USB_PORT,
  // A USB port with a camera that the Systemcore processes as a Limelight. It is one of the same
  // ports as SYSTEMCORE_USB_PORT, but wpilib_drivers.limelight.Limelight needs the name of the
  // port, like SYSTEMCORE_USB_0, instead of the port number.
  SYSTEMCORE_LIMELIGHT_USB_PORT,
  // Ports on other devices that can be connected to the Systemcore.
  EXPANSION_HUB_MOTOR_PORT,
  EXPANSION_HUB_SERVO_PORT,
  MOTIONCORE_DEVICE_PORT,
  MOTIONCORE_ENCODER_PORT,
  USB_HUB_PORT,
}

export const PORT_TYPE_DELIMITER = '__';

export function stringToPortType(s: string): PortType | null {
  return Object.prototype.hasOwnProperty.call(PortType, s)
      ? (PortType as any)[s] as PortType
      : null;
}

export function portTypeToString(portType: PortType): string {
  return PortType[portType];
}

export function isPortType(str: string): boolean {
  let hasAtLeastOnePortType = false;
  for (const s of str.split(PORT_TYPE_DELIMITER)) {
    // Note that stringToPortType can return 0, which is a valid PortType.
    if (stringToPortType(s) !== null) {
      hasAtLeastOnePortType = true;
    } else {
      return false;
    }
  }
  return hasAtLeastOnePortType;
}

/**
 * Parses the given string into an array of PortType.
 *
 * @param str A single string consisting of one or more port types.
 * Multiple port types are separated by __ (two underscores). Each port type
 * matches one of the PortType enum values.
 */
export function stringToPortTypeArray(str: string): PortType[] {
  const portTypeArray: PortType[] = [];
  for (const s of str.split(PORT_TYPE_DELIMITER)) {
    const portType = stringToPortType(s);
    // Note that stringToPortType can return 0, which is a valid PortType.
    if (portType !== null) {
      portTypeArray.push(portType);
    }
  }
  return portTypeArray;
}

export function portTypeArrayToString(portTypeArray: PortType[]): string {
  return portTypeArray
      .map(portType => PortType[portType])
      .join(PORT_TYPE_DELIMITER);
}

/**
 * Upgrades the given port type string.
 *
 * @param str a port type string stored in version 0.0.8 and earlier.
 * @returns A single string consisting of one or more port types.
 * Multiple port types are separated by __ (two underscores). Each port type
 * matches one of the PortType enum values.
 */
export function upgradePortTypeString(str: string): string {
  switch (str) {
    case 'CAN_PORT':
      return portTypeArrayToString([PortType.SYSTEMCORE_CAN_PORT]);
    case 'SMART_IO_PORT':
      return portTypeArrayToString([PortType.SYSTEMCORE_SMART_IO_PORT]);
    case 'I2C_PORT':
      return portTypeArrayToString([PortType.SYSTEMCORE_I2C_PORT]);
    case 'USB_PORT':
      return portTypeArrayToString([PortType.SYSTEMCORE_USB_PORT]);
    case 'USB_HUB':
      return portTypeArrayToString([PortType.SYSTEMCORE_USB_PORT, PortType.USB_HUB_PORT]);
    case 'EXPANSION_HUB_MOTOR':
      return portTypeArrayToString([PortType.SYSTEMCORE_USB_PORT, PortType.EXPANSION_HUB_MOTOR_PORT]);
    case 'EXPANSION_HUB_SERVO':
      return portTypeArrayToString([PortType.SYSTEMCORE_USB_PORT, PortType.EXPANSION_HUB_SERVO_PORT]);
    case 'SMART_MOTOR_PORT':
      return portTypeArrayToString([PortType.SYSTEMCORE_USB_PORT, PortType.MOTIONCORE_DEVICE_PORT]);
  }
  return str;
}
