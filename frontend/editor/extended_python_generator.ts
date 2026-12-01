// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author lizlooney@google.com (Liz Looney)
 */

import * as Blockly from 'blockly/core';
import { Order, PythonGenerator } from 'blockly/python';
import { createGeneratorContext, GeneratorContext } from './generator_context';
import * as mechanismContainerHolder from '../blocks/mrc_mechanism_component_holder';
import * as eventHandler from '../blocks/mrc_event_handler';
import { STEPS_METHOD_NAME } from '../blocks/mrc_steps';
import { OPMODE_TYPE_AUTO, OPMODE_TYPE_TELEOP, OPMODE_TYPE_UTILITY } from '../blocks/mrc_opmode_details';
import { pascalCaseToSnakeCase } from '../storage/names';

import { FunctionData } from '../blocks/utils/python_json_types';
import {
    MODULE_NAME_WPILIB_BLOCKS,
    CLASS_NAME_MECHANISM,
    CLASS_NAME_OPMODE,
    TELEOP_DECORATOR_CLASS,
    AUTO_DECORATOR_CLASS,
    UTILITY_DECORATOR_CLASS,
    NAME_DECORATOR_CLASS,
    GROUP_DECORATOR_CLASS,
    ROBOT_OPMODE_START_METHOD,
    ROBOT_OPMODE_PERIODIC_METHOD,
    ROBOT_OPMODE_END_METHOD,
    OPMODE_START_METHOD_NAME,
    OPMODE_PERIODIC_METHOD_NAME,
    OPMODE_END_METHOD_NAME,
    START_METHOD_NAME,
    PERIODIC_METHOD_NAME,
    END_METHOD_NAME,
    getClassData,
    getInstanceMethod,
} from '../blocks/utils/python';
import * as storageModule from '../storage/module';
import * as storageProject from '../storage/project';
import { GAMEPAD_TYPE_NONE, GamepadType, GamepadTypeUtils } from '../types/GamepadType';
import { getGamepadAttributeName } from '../fields/field_gamepads';

type BlockExecutionDetails = {
  className: string,
  blockId: string,
  blockType: string,
  blockLabel: string,
};

export interface OpModeDetailsParams {
  className: string;
  name: string;
  group: string;
  description: string;
  enabled: boolean;
  type: string;
  // The python code for wpiutil.Color values, for example 'wpiutil.Color.WHITE'.
  foregroundColor: string | null;
  backgroundColor: string | null;
}

export class OpModeDetails {
  private className: string;
  private name: string;
  private group: string;
  private description: string;
  private enabled: boolean;
  private type: string;
  private foregroundColor: string | null;
  private backgroundColor: string | null;

  constructor({ className, name, group, description, enabled, type, foregroundColor, backgroundColor }: OpModeDetailsParams) {
    this.className = className;
    this.name = name;
    this.group = group;
    this.description = description;
    this.enabled = enabled;
    this.type = type;
    this.foregroundColor = foregroundColor;
    this.backgroundColor = backgroundColor;
  }
  getName(): string { return this.name; }
  getGroup(): string { return this.group; }
  getDescription(): string { return this.description; }
  getEnabled(): boolean { return this.enabled; }
  getType(): string { return this.type; }
  getForegroundColor(): string | null { return this.foregroundColor; }
  getBackgroundColor(): string | null { return this.backgroundColor; }
  getClassName(): string { return this.className; }
  generateDecorators(generator: ExtendedPythonGenerator, className: string): string {
    let code = '';

    if (this.enabled) {
      let typeDecoratorClass: string = '';
      switch (this.type) {
        case OPMODE_TYPE_TELEOP:
          typeDecoratorClass = TELEOP_DECORATOR_CLASS;
          break;
        case OPMODE_TYPE_AUTO:
          typeDecoratorClass = AUTO_DECORATOR_CLASS;
          break;
        case OPMODE_TYPE_UTILITY:
          typeDecoratorClass = UTILITY_DECORATOR_CLASS;
          break;
      }
      // Import the module for the decorator, not the decorator class itself
      // because otherwise the Teleop decorator collides with the class name of
      // the OpMode module that is created automatically when a new project is
      // created. Similarly, it is likely that the user might make an opmode
      // named Utility or Auto.
      const lastDot = typeDecoratorClass.lastIndexOf('.');
      if (lastDot === -1) {
        throw new Error(`The decorator class ${typeDecoratorClass} should contain a '.'`);
      }
      const moduleName = typeDecoratorClass.substring(0, lastDot);
      generator.importModule(moduleName);
      code += `@${typeDecoratorClass}\n`;

      if (this.name) {
        const nameDecorator = generator.importModuleDotClass(NAME_DECORATOR_CLASS);
        code += `@${nameDecorator}(${className}, '${this.name}')\n`;
      }
      if (this.group) {
        const groupDecorator = generator.importModuleDotClass(GROUP_DECORATOR_CLASS);
        code += `@${groupDecorator}(${className}, '${this.group}')\n`;
      }
    }

    return code;
  }
}

// Extends the python generator to collect some information about functions and
// variables that have been defined so they can be used in other modules.

/** The resource name that the robot reports usage with, using wpiutil.report_usage. */
const USAGE_REPORT_RESOURCE = 'Blocks';

export class ExtendedPythonGenerator extends PythonGenerator {
  private readonly context: GeneratorContext;
  private workspace: Blockly.Workspace | null = null;

  // Fields related to generating the __init__ for a mechanism.
  private hasAnyComponents = false;
  private mechanismInitArgNames: string[] = [];

  // Has event handlers (ie, needs to call self.register_event_handlers in __init__)
  private hasAnyEventHandlers = false;

  private classMethods: {[key: string]: string} = Object.create(null);
  private registerEventHandlerStatements: string[] = [];
  private whenMethodNames: string[] = [];

  private importedNames: {[name: string]: string} = Object.create(null); // value is an import statement
  private fromModuleImportNames: {[module: string]: string[]} = Object.create(null); // value is an array of names being imported from the module.

  // Opmode details
  private opModeDetails: OpModeDetails | null  = null;

  // All opmodes in the project (used when generating robot code)
  private allOpModeDetails: OpModeDetails[] = [];

  // The usage report (as JSON) that the robot's __init__ sends with wpiutil.report_usage, or null
  // if the robot shouldn't report usage.
  private usageReportJson: string | null = null;

  // The controllers the user has configured for the project (used when generating robot code).
  private gamepadConfig: storageProject.GamepadConfig = {};

  private generateErrorHandling: boolean = false;

  constructor() {
    super('Python');
    this.context = createGeneratorContext();
  }

  init(workspace: Blockly.Workspace) {
    super.init(workspace);

    // super.init will have put all variables in this.definitions_['variables'] but we need to make
    // it contain only the developer variables.
    delete this.definitions_['variables'];
    const defvars = [];
    // Add developer variables (not created or named by the user).
    const devVarList = Blockly.Variables.allDeveloperVariables(workspace);
    for (let i = 0; i < devVarList.length; i++) {
      defvars.push(
        this.nameDB_!.getName(devVarList[i], Blockly.Names.DEVELOPER_VARIABLE_TYPE) + ' = None',
      );
    }
    this.definitions_['variables'] = defvars.join('\n');
  }

  addErrorHandlingCode(block: Blockly.Block, blockLabel: string, originalCode: string | [string, number]): string | [string, number] {
    if (!this.generateErrorHandling) {
      return originalCode;
    }

    const blockExecutionDetails: BlockExecutionDetails = {
      className: this.context.getClassName(),
      blockId: block.id,
      blockType: block.type,
      blockLabel: blockLabel,
    };
    const startBlockExecution = 'BlockExecution.startBlockExecution(' +
        "'" + JSON.stringify(blockExecutionDetails) + "')";

    // originalCode might be an array, for value blocks, or a string, for statement blocks.
    if (Array.isArray(originalCode)) {
      // Handle value blocks, where originalCode[0] is the generated code.

      // BlockExecution.startBlockExecution always returns True and
      // BlockExecution.endBlockExecution returns whatever is passed to it.
      // This allows us to wrap the original code, which is a value, not a
      // statement.
      const code = '(BlockExecution.endBlockExecution(' + originalCode[0] + ') ' +
          'if ' + startBlockExecution + ' else None)';
      return [code, Order.CONDITIONAL];
    } else {
      // Handle statement blocks, where originalCode is the generated code.
      return startBlockExecution + '\n' +
          originalCode +
          'BlockExecution.endBlockExecution(None)\n';
    }
  }

  /*
   * This is called from the python generator for the mrc_class_method_def for the
   * init method
   */
  generateInitStatements(): string {
    let initStatements = '';

    switch (this.getModuleType()) {
      case storageModule.ModuleType.ROBOT:
        if (this.usageReportJson !== null) {
          this.importModule('wpiutil');
          initStatements += this.INDENT + 'wpiutil.report_usage(' +
              this.quote_(USAGE_REPORT_RESOURCE) + ', ' + this.quote_(this.usageReportJson) + ')\n';
        }
        initStatements += this.INDENT + 'self.mechanisms = []\n';
        initStatements += this.INDENT + 'self.event_handlers = {}\n';
        initStatements += this.INDENT + 'self.define_hardware()\n';
        for (const opModeDetails of this.allOpModeDetails) {
          this.fromModuleImportName('hal', 'RobotMode');
          const name = opModeDetails.getName();
          const group = opModeDetails.getGroup();
          const description = opModeDetails.getDescription();
          let robotMode: string = '';  
          switch (opModeDetails.getType()) {  
            case OPMODE_TYPE_TELEOP:  
              robotMode = 'RobotMode.TELEOPERATED';  
              break;  
            case OPMODE_TYPE_AUTO:  
              robotMode = 'RobotMode.AUTONOMOUS';  
              break;  
            case OPMODE_TYPE_UTILITY:  
              robotMode = 'RobotMode.UTILITY';  
              break;  
           }  
          const opModeClassName = opModeDetails.getClassName();
          const opModeModuleName = pascalCaseToSnakeCase(opModeClassName);
          this.importModule(opModeModuleName);
          let colorArgs = '';
          const foregroundColor = opModeDetails.getForegroundColor();
          const backgroundColor = opModeDetails.getBackgroundColor();
          // add_opmode ignores the colors unless both are given.
          if (foregroundColor && backgroundColor) {
            this.importModule('wpiutil');
            colorArgs = `, ${foregroundColor}, ${backgroundColor}`;
          }
          const call = `self.add_opmode(${opModeModuleName}.${opModeClassName}, ${robotMode}, '${name}', '${group}', '${description}'${colorArgs})`;
          if (opModeDetails.getEnabled()) {
            initStatements += this.INDENT + call + '\n';
          } else {
            initStatements += this.INDENT + '# ' + call + '\n';
          }
        }
        initStatements += this.INDENT + 'self.publish_opmodes()\n';
        // Instantiate the controller for each port the user has configured. The gamepad blocks
        // access them as self.robot.gamepad_<port>.
        for (const port of GamepadTypeUtils.getPortsWithControllers(this.gamepadConfig)) {
          const wpilibClass = GamepadTypeUtils.getWpilibClassName(this.getGamepadType(port));
          if (!wpilibClass) {
            continue;
          }
          this.importModule('wpilib');
          initStatements += this.INDENT + `self.${getGamepadAttributeName(port)} = wpilib.${wpilibClass}(${port})\n`;
        }
        break;
      case storageModule.ModuleType.MECHANISM:
        if (this.hasAnyComponents) {
          initStatements += this.INDENT + 'self.define_hardware(' +
              this.mechanismInitArgNames.join(', ') + ')\n';
        }
        break;
      case storageModule.ModuleType.OPMODE:
        initStatements += this.INDENT + 'self.robot = robot\n';
        break;
    }

    if (this.hasAnyEventHandlers) {
      initStatements += this.INDENT + "self.register_event_handlers()\n";
    }

    return initStatements;
  }

  getVariableName(nameOrId: string): string {
    const varName = super.getVariableName(nameOrId);
    return "self." + varName;
  }

  mrcWorkspaceToCode(workspace: Blockly.Workspace, module: storageModule.Module, opt_generateErrorHandling?: boolean): string {
    this.workspace = workspace;

    this.context.setModule(module);
    if (opt_generateErrorHandling) {
      this.generateErrorHandling = true;
      this.fromModuleImportName(MODULE_NAME_WPILIB_BLOCKS, 'BlockExecution');
    }
    this.init(workspace);

    if (this.getModuleType() ===  storageModule.ModuleType.MECHANISM) {
      this.hasAnyComponents = mechanismContainerHolder.hasAnyComponents(workspace);
      mechanismContainerHolder.getMechanismInitArgNames(workspace, this.mechanismInitArgNames);
    }
    this.hasAnyEventHandlers = eventHandler.getHasAnyEnabledEventHandlers(workspace);

    const code = super.workspaceToCode(workspace);

    // Clean up.
    this.context.setModule(null);
    this.workspace = null;
    this.hasAnyComponents = false;
    this.mechanismInitArgNames = [];
    this.hasAnyEventHandlers = false;
    this.classMethods = Object.create(null);
    this.registerEventHandlerStatements = [];
    this.whenMethodNames = [];
    this.importedNames = Object.create(null);
    this.fromModuleImportNames = Object.create(null);
    this.opModeDetails = null;
    this.allOpModeDetails = [];
    this.generateErrorHandling = false;

    return code;
  }

  getModuleType(): storageModule.ModuleType | null {
    if (this.context) {
      return this.context.getModuleType();
    }
    return null;
  }

  /**
   * Import a python module.
   */
  importModule(module: string): void {
    const key = 'import_' + module;
    const importStatement = 'import ' + module;
    // Note(lizlooney): We can't really handle name collisions for "import <module>" statements.
    // For the user's code, we could try to do "import <module> as <unique name>", but that would be
    // more difficulat to do for robotpy modules.
    this.definitions_[key] = importStatement;
    this.importedNames[module] = importStatement;
  }

  /**
   * Add an import statement of the form "from <module> import <name>".
   * Returns true if successful.
   */
  private fromModuleImportName(module: string, name: string): boolean {
    const importStatement = 'from ' + module + ' import ' + name;
    if (name in this.importedNames) {
      // This name is already in the importedNames map.
      // If the previously stored value is the same import statement, we don't need to do anything; return true.
      // Otherwise, we can't import this because the name will collide; return false.
      return (this.importedNames[name] === importStatement);
    }
    this.importedNames[name] = importStatement;

    if (!(module in this.fromModuleImportNames)) {
      this.fromModuleImportNames[module] = [];
    }
    this.fromModuleImportNames[module].push(name);

    return true;
  }

  /**
   * Import a name from a python module.
   * If possible, a "from <module> import <name>" import will be used, otherwise a "import <module>"
   * import will be used.
   * Returns the name, which may be qualified with the module, that can be used in generated python
   * code.
   */
  importModuleName(module: string, name: string): string {
    if (this.fromModuleImportName(module, name)) {
      return name;
    }
    this.importModule(module);
    return module + '.' + name;
  }

  importModuleDotClass(moduleDotClass: string): string {
    const lastDot = moduleDotClass.lastIndexOf('.');
    if (lastDot !== -1) {
      const moduleName = moduleDotClass.substring(0, lastDot);
      const className = moduleDotClass.substring(lastDot + 1);
      if (this.fromModuleImportName(moduleName, className)) {
        return className;
      }
      this.importModule(moduleName);
    }
    return moduleDotClass;
  }

  /**
   * Add a class method definition.
   */
  addClassMethodDefinition(methodName: string, code: string): void {
    this.classMethods[methodName] = code;
  }

  addRegisterEventHandlerStatement(registerEventHandlerStatement: string): void {
    this.registerEventHandlerStatements.push(registerEventHandlerStatement);
  }

  addWhenMethodName(whenMethodName: string): void {
    this.whenMethodNames.push(whenMethodName);
  }

  getMechanismInitArgNames(): string[] {
    return this.mechanismInitArgNames;
  }

  /**
   * Returns the names of the parameters (after self) of the __init__ method for the current module.
   */
  getInitParameterNames(): string[] {
    switch (this.getModuleType()) {
      case storageModule.ModuleType.MECHANISM:
        return this.mechanismInitArgNames;
      case storageModule.ModuleType.OPMODE:
        return ['robot'];
    }
    return [];
  }

  finish(code: string): string {
    if (this.workspace) {
      const className = this.context.getClassName();
      const decorators = this.opModeDetails
          ? this.opModeDetails.generateDecorators(this, className)
          : '';

      let baseClassName = this.context.getBaseClassName();
      baseClassName = this.importModuleDotClass(baseClassName);

      code = decorators + 'class ' + className + '(' + baseClassName + '):\n';

      if (!('__init__' in this.classMethods)) {
        // The user has not defined the init method. We will define it now.
        this.classMethods['__init__'] =
            'def __init__(' + ['self', ...this.getInitParameterNames()].join(', ') + '):\n' +
            this.INDENT + 'super().__init__(' + this.getSuperInitParameters() + ')\n' +
            this.generateInitStatements();
      }

      if (this.getModuleType() === storageModule.ModuleType.ROBOT) {
        // Define methods that we use for blocks, but are not in wpilib.OpModeRobot.
        this.fromModuleImportName('typing', 'Callable');
        this.classMethods['register_event_handler'] = (
            'def register_event_handler(self, event_name: str, event_handler: Callable) -> None:\n' +
            this.INDENT + 'if event_name in self.event_handlers:\n' +
            this.INDENT.repeat(2) + 'self.event_handlers[event_name].append(event_handler)\n' +
            this.INDENT + 'else:\n' +
            this.INDENT.repeat(2) + 'self.event_handlers[event_name] = [event_handler]\n'
        );
        this.classMethods['unregister_event_handler'] = (
            'def unregister_event_handler(self, event_name: str, event_handler: Callable) -> None:\n' +
            this.INDENT + 'if event_name in self.event_handlers:\n' +
            this.INDENT.repeat(2) + 'if event_handler in self.event_handlers[event_name]:\n' +
            this.INDENT.repeat(3) + 'self.event_handlers[event_name].remove(event_handler)\n' +
            this.INDENT.repeat(3) + 'if not self.event_handlers[event_name]:\n' +
            this.INDENT.repeat(4) + 'del self.event_handlers[event_name]\n'
        )
        this.classMethods['fire_event'] = (
            'def fire_event(self, event_name: str, *args) -> None:\n' +
            this.INDENT + 'if event_name in self.event_handlers:\n' +
            this.INDENT.repeat(2) + 'for event_handler in self.event_handlers[event_name]:\n' +
            this.INDENT.repeat(3) + 'event_handler(*args)\n'
        )
        const opmodeStartMethod = ROBOT_OPMODE_START_METHOD;
        const opmodeStartCode = (
            this.INDENT + 'for mechanism in self.mechanisms:\n' +
            this.INDENT.repeat(2) + 'mechanism.opmode_start()\n'
        );
        this.classMethods[opmodeStartMethod.functionName] = this.insertCodeIntoMethod(
            opmodeStartMethod, opmodeStartCode);
        // TODO: This is here only until WPILib makes it part of every opmode.
        this.fromModuleImportName('wpilib', 'DriverStationDisplay');
        const opmodePeriodicMethod = ROBOT_OPMODE_PERIODIC_METHOD;
        const opmodePeriodicCode = (
            // Generate code to call each when_ method. This goes at the top, so that the when
            // conditions are checked before anything else happens on this tick.
            this.getWhenCalls() +
            this.INDENT + 'for mechanism in self.mechanisms:\n' +
            this.INDENT.repeat(2) + 'mechanism.opmode_periodic()\n' +
            // TODO: This is here only until WPILib makes it part of every opmode.
            this.INDENT + 'DriverStationDisplay.update_lines()\n'
        );
        this.classMethods[opmodePeriodicMethod.functionName] = this.insertCodeIntoMethod(
            opmodePeriodicMethod, opmodePeriodicCode);
        const opmodeEndMethod = ROBOT_OPMODE_END_METHOD;
        const opmodeEndCode = (
            this.INDENT + 'for mechanism in self.mechanisms:\n' +
            this.INDENT.repeat(2) + 'mechanism.opmode_end()\n'
        );
        this.classMethods[opmodeEndMethod.functionName] = this.insertCodeIntoMethod(
            opmodeEndMethod, opmodeEndCode);
      }

      if (this.getModuleType() === storageModule.ModuleType.MECHANISM) {
        // Generate code to call each when_ method, at the top of opmode_periodic, so that the
        // when conditions are checked before anything else happens on this tick.
        const whenCalls = this.getWhenCalls();
        if (whenCalls) {
          const opmodePeriodicMethod = getInstanceMethod(CLASS_NAME_MECHANISM, OPMODE_PERIODIC_METHOD_NAME);
          if (!opmodePeriodicMethod) {
            throw new Error(`Could not find method ${OPMODE_PERIODIC_METHOD_NAME} in class ${CLASS_NAME_MECHANISM}`);
          }
          this.classMethods[opmodePeriodicMethod.functionName] = this.insertCodeIntoMethod(
              opmodePeriodicMethod, whenCalls);
        }
      }

      if (this.getModuleType() === storageModule.ModuleType.OPMODE) {
        // Add code to the opmode's start method to call robot.opmode_start.
        const startMethod = getInstanceMethod(CLASS_NAME_OPMODE, START_METHOD_NAME);
        if (!startMethod) {
          throw new Error(`Could not find method ${START_METHOD_NAME} in class ${CLASS_NAME_OPMODE}`);
        }
        this.classMethods[startMethod.functionName] = this.insertCodeIntoMethod(
            startMethod, '', OPMODE_START_METHOD_NAME);

        // Add code to the periodic method to call robot.opmode_periodic. The when_ method calls
        // go at the top, before that, so that the when conditions are checked before anything
        // else happens on this tick.
        const periodicMethod = getInstanceMethod(CLASS_NAME_OPMODE, PERIODIC_METHOD_NAME);
        if (!periodicMethod) {
          throw new Error(`Could not find method ${PERIODIC_METHOD_NAME} in class ${CLASS_NAME_OPMODE}`);
        }
        let periodicCode = this.insertCodeIntoMethod(
            periodicMethod, this.getWhenCalls(), OPMODE_PERIODIC_METHOD_NAME);
        if (STEPS_METHOD_NAME in this.classMethods) {
          // Generate code to call the steps method after the user's code.
          periodicCode += this.INDENT + `self.${STEPS_METHOD_NAME}()\n`;
        }
        this.classMethods[periodicMethod.functionName] = periodicCode;

        // Add code to the End method to call robot.opmode_end.
        const endMethod = getInstanceMethod(CLASS_NAME_OPMODE, END_METHOD_NAME);
        if (!endMethod) {
          throw new Error(`Could not find method ${END_METHOD_NAME} in class ${CLASS_NAME_OPMODE}`);
        }
        this.classMethods[endMethod.functionName] = this.insertCodeIntoMethod(
            endMethod, '', OPMODE_END_METHOD_NAME);
      }

      const classMethods = [];

      // Generate the __init__ method first.
      if ('__init__' in this.classMethods) {
        classMethods.push(this.classMethods['__init__'])
      }

      // Generate the define_hardware method next.
      if ('define_hardware' in this.classMethods) {
        classMethods.push(this.classMethods['define_hardware'])
      }

      // Generate the register_event_handlers method next.
      if (this.registerEventHandlerStatements && this.registerEventHandlerStatements.length > 0) {
        let registerEventHandlers = 'def register_event_handlers(self):\n';
        for (const registerEventHandlerStatement of this.registerEventHandlerStatements) {
          registerEventHandlers += this.INDENT + registerEventHandlerStatement;
        }
        classMethods.push(registerEventHandlers);
      }

      // Generate the remaining methods.
      for (const name in this.classMethods) {
        if (name === '__init__' || name === 'define_hardware') {
          continue;
        }
        classMethods.push(this.classMethods[name])
      }

      code += this.prefixLines(classMethods.join('\n\n'), this.INDENT);

      if (this.getModuleType() === storageModule.ModuleType.ROBOT) {
        // Add code to run wpilib
        code += '\n\nif __name__ == "__main__":\n' +
            this.INDENT + 'try:\n' +
            this.INDENT.repeat(2) + 'wpilib.run(' + className + ')\n' +
            this.INDENT + 'except Exception as e:\n' +
            this.INDENT.repeat(2) + 'BlockExecution.handleFatalError(e)\n';
      }
    }

    // Process the fromModuleImportNames to generate "from <module> import <name1>, <name2>, ..." statements.
    for (const module in this.fromModuleImportNames) {
      const names = this.fromModuleImportNames[module];
      const key = 'import_from_' + module;
      const importStatement = 'from ' + module + ' import ' + names.sort().join(', ');
      this.definitions_[key] = importStatement;
    }

    return super.finish(code);
  }

  /**
   * Returns code to call each registered when_ method, one call per line, each indented one
   * level. Returns '' if there are no when_ methods.
   */
  private getWhenCalls(): string {
    let whenCalls = '';
    for (const whenMethodName of this.whenMethodNames) {
      whenCalls += this.INDENT + `self.${whenMethodName}()\n`;
    }
    return whenCalls;
  }

  /**
   * Builds (or rebuilds) the given method's code, inserting prefixCode immediately after the
   * def line and the call to super().<methodName>() (if any is needed), and, if robotMethodName
   * is given, a call to self.robot.<robotMethodName>() immediately after prefixCode. Any code
   * already registered for this method (e.g., from the user's blocks) is preserved after that.
   */
  private insertCodeIntoMethod(
      functionData: FunctionData,
      prefixCode: string,
      robotMethodName?: string): string {
    const methodName = functionData.functionName;
    let defAndSuper = `def ${methodName}(self)`;
    if (functionData.returnType) {
      defAndSuper += ` -> ${functionData.returnType}`;
    }
    defAndSuper += ':\n';
    if (this.shouldGenerateSuperCall(methodName)) {
      defAndSuper += this.INDENT + `super().${methodName}()\n`;
    }
    let code: string;
    if (methodName in this.classMethods) {
      code = this.classMethods[methodName];
      // Make sure code starts with defAndSuper.
      if (!code.startsWith(defAndSuper)) {
        throw new Error(`The generated code for the ${methodName} method should start with ${defAndSuper}`);
      }
      code = code.substring(defAndSuper.length);
    } else {
      // The user has not defined the method. We will define it now.
      code = '';
    }
    const robotCall = robotMethodName ? this.INDENT + `self.robot.${robotMethodName}()\n` : '';
    return defAndSuper + prefixCode + robotCall + code;
  }

  setOpModeDetails(opModeDetails: OpModeDetails) {
    this.opModeDetails = opModeDetails;
  }

  setAllOpModeDetails(details: OpModeDetails[]) {
    this.allOpModeDetails = details;
  }

  /** Sets the project's saved gamepad config, which says which controllers the robot creates. */
  setGamepadConfig(gamepadConfig: storageProject.GamepadConfig) {
    this.gamepadConfig = GamepadTypeUtils.getEffectiveGamepadConfig(gamepadConfig);
  }

  /**
   * Returns the type of the controller that the robot creates on the given port, or
   * GAMEPAD_TYPE_NONE if it doesn't create one there. The gamepad blocks use this rather than the
   * config shown in the editor, so that they never generate code for a controller that doesn't
   * exist (for example, a block whose port was changed to None after it was added, or whose port
   * field shows '---').
   */
  getGamepadType(port: number | string): GamepadType {
    const type = GamepadTypeUtils.getGamepad(Number(port), this.gamepadConfig);
    return GamepadTypeUtils.getWpilibClassName(type) ? type : GAMEPAD_TYPE_NONE;
  }

  /** Sets the usage report (as JSON) for the robot to report, or null to not report usage. */
  setUsageReportJson(usageReportJson: string | null) {
    this.usageReportJson = usageReportJson;
  }

  getClassName(): string {
    return this.context.getClassName();
  }

  getSuperInitParameters(): string {
    // wpilib.OpModeRobot, Mechanism, and wpilib.PeriodicOpMode all have no argument __init__ methods.
    return '';
  }

  /**
   * Returns true if the call to super().<MethodName>(<args>) should be generated.
   * @param methodName the name of the method to check
   */
  shouldGenerateSuperCall(methodName: string): boolean {
    const baseClassName = this.context?.getBaseClassName();

    // Special case for OpMode.periodic(), which is PeriodicOpMode's abstract method.
    if (baseClassName == CLASS_NAME_OPMODE && methodName == PERIODIC_METHOD_NAME) {
      return false;
    }

    const baseMethods: string[] = [];
    if (baseClassName) {
      const classData = getClassData(baseClassName);
      if (classData) {
        classData.instanceMethods.forEach(functionData => {
            baseMethods.push(functionData.functionName);
        });
      } else {
        console.error('ClassData not found for ' + baseClassName);
      }
    }

    return baseMethods.includes(methodName);
  }
}

export const extendedPythonGenerator = new ExtendedPythonGenerator();
