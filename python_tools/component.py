# Copyright (c) FIRST and other WPILib contributors.

__author__ = "lizlooney@google.com (Liz Looney)"

# Python Standard Library
import copy
import sys


_NAME = 'name'
_TYPE = 'type'
_DEFAULT = 'defaultValue'
# Separates the port types in a port type string. Matches PORT_TYPE_DELIMITER in
# frontend/blocks/utils/python_json_types.ts.
_PORT_TYPE_DELIMITER = '__'

class Component:
  def __init__(self, class_name: str, expected_constructor_arg_names: [str], component_args: [], common_method_names: [str],
               alternative_component_args: [] = [], tooltip: str = '',
               default_name: str = ''):
    """alternative_component_args is a list of other component_args for the same constructor. Each
    one makes another component block, for a constructor arg that can be filled in in more than one
    way, like a camera that is chosen by its USB port or by its name.

    tooltip replaces the constructor's tooltip on the block for component_args. The blocks for
    alternative_component_args keep the constructor's tooltip.

    default_name is the snake_case name that Blocks makes suggested names from, like cancoder for
    my_cancoder. It is only needed if the one made from the class name would be wrong, like
    ca_ncoder for CANcoder."""
    self._class_name = class_name
    self._expected_constructor_arg_names = expected_constructor_arg_names
    self._list_of_component_args = [component_args, *alternative_component_args]
    self._common_method_names = common_method_names
    self._tooltip = tooltip
    self._default_name = default_name

  def matches_constructor_args(self, actual_args: []) -> bool:
    if len(actual_args) != len(self._expected_constructor_arg_names):
      return False
    for index_a in range(len(actual_args)):
      if actual_args[index_a][_NAME] != self._expected_constructor_arg_names[index_a]:
        return False
    return True

  def get_expected_constructor_arg_names(self) -> [str]:
    return self._expected_constructor_arg_names

  def get_list_of_component_args(self, actual_args: []) -> [[]]:
    return [self._reconcile_component_args(component_args, actual_args)
            for component_args in self._list_of_component_args]

  def _reconcile_component_args(self, component_args: [], actual_args: []) -> []:
    # Make a copy of component_args and reconcile the component arg types
    # and default values with the actual constructor args.
    component_args = copy.deepcopy(component_args)
    index_a = len(actual_args) - 1
    index_c = len(component_args) - 1
    while index_a >= 0 and index_c >= 0:
      actual_arg = actual_args[index_a]
      component_arg = component_args[index_c]
      if component_arg[_TYPE] != '':
        # A component arg with its own type is a port, like SYSTEMCORE_SMART_IO_PORT. It is named
        # for the port rather than for the actual args, and it stands for one actual arg for each
        # of its port types, like the CAN bus and the device id of
        # SYSTEMCORE_CAN_PORT__CAN_DEVICE_ID. Its default value is the port numbers, so it isn't
        # reconciled with the actual args' default values.
        index_a = index_a - len(component_arg[_TYPE].split(_PORT_TYPE_DELIMITER))
        index_c = index_c - 1
        continue
      if component_arg[_NAME] != actual_arg[_NAME]:
        print(f'WARNING: component {self._class_name} argument named "{component_arg[_NAME]}" '
            f'does not match actual argument named "{actual_arg[_NAME]}"',
            file=sys.stderr)
      # Empty type is filled in from the actual arg.
      component_arg[_TYPE] = actual_arg[_TYPE]
      # The default value in a component arg is overridden by the actual arg's default
      # value, but we print a warning if the component argu's default value was non-empty.
      if actual_arg[_DEFAULT] != '':
        if component_arg[_DEFAULT] != '':
          print(f'WARNING: component {self._class_name}, for argument named '
              f'"{component_arg[_NAME]}", suggested default value {component_arg[_DEFAULT]} '
              f'is being overrridden by the actual argument\'s default value '
              f'{actual_arg[_DEFAULT]}.',
              file=sys.stderr)
        component_arg[_DEFAULT] = actual_arg[_DEFAULT]
      index_a = index_a - 1
      index_c = index_c - 1
    return component_args
    
  def get_tooltip(self) -> str:
    return self._tooltip

  def get_common_method_names(self) -> [str]:
    return self._common_method_names

  def get_default_name(self) -> str:
    return self._default_name
    
