// Copyright (c) FIRST and other WPILib contributors.

import * as CallPythonFunction from './mrc_call_python_function';
import * as ControlsForEach from './controls_for_each';
import * as ClassMethodDef from './mrc_class_method_def';
import * as Component from './mrc_component';
import * as ComponentReference from './mrc_component_reference';
import * as EventHandler from './mrc_event_handler';
import * as GetParameter from './mrc_get_parameter';
import * as GetPythonEnumValue from './mrc_get_python_enum_value';
import * as GetPythonVariable from './mrc_get_python_variable';
import * as ListAddItem from './mrc_list_add_item';
import * as MathMinMax from './mrc_math_min_max';
import * as Mechanism from './mrc_mechanism';
import * as MechanismComponentHolder from './mrc_mechanism_component_holder';
import * as MiscComment from './mrc_misc_comment';
import * as MiscEvaluateButIgnoreResult from './mrc_misc_evaluate_but_ignore_result';
import * as None from './mrc_none';
import * as OpModeDetails from './mrc_opmode_details';
import * as OutputContainer from './mrc_output_container';
import * as ParamContainer from './mrc_param_container'
import * as Port from './mrc_port';
import * as Return from './mrc_return';
import * as SetPythonVariable from './mrc_set_python_variable';
import * as Steps from './mrc_steps';
import * as When from './mrc_when';
import * as StepContainer from './mrc_step_container';
import * as JumpToStep from './mrc_jump_to_step';
import * as StartSteps from './mrc_start_steps';
import * as StopSteps from './mrc_stop_steps';
import * as GamepadBoolean from './mrc_gamepad_boolean';
import * as GamepadAnalog from './mrc_gamepad_analog';
import * as GamepadRumble from './mrc_gamepad_rumble';
import * as GamepadLeds from './mrc_gamepad_leds';
import * as TextFormatNumber from './mrc_text_format_number';
import { registerVariableMap } from './utils/variable_types';

const customBlocks = [
  CallPythonFunction,
  ControlsForEach,
  ClassMethodDef,
  Component,
  ComponentReference,
  EventHandler,
  GetParameter,
  GetPythonEnumValue,
  GetPythonVariable,
  ListAddItem,
  MathMinMax,
  Mechanism,
  MechanismComponentHolder,
  MiscComment,
  MiscEvaluateButIgnoreResult,
  None,
  OpModeDetails,
  OutputContainer,
  ParamContainer,
  Port,
  Return,
  SetPythonVariable,
  Steps,
  When,
  StepContainer,
  JumpToStep,
  StartSteps,
  StopSteps,
  GamepadBoolean,
  GamepadAnalog,
  GamepadRumble,
  GamepadLeds,
  TextFormatNumber,
];

export const setup = function(forBlock: any) {
  registerVariableMap();
  customBlocks.forEach(block => {
    block.setup();
    const maybeBlock = block as { pythonFromBlock?: any; BLOCK_NAME?: string };
    if (maybeBlock.pythonFromBlock && maybeBlock.BLOCK_NAME) {
      forBlock[maybeBlock.BLOCK_NAME] = maybeBlock.pythonFromBlock;
    }
  });
};
