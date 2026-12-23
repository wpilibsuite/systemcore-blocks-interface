// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author lizlooney@google.com (Liz Looney)
 */

import { getAlias, getClassData, simpleClassName } from './python';
import { pascalCaseToSnakeCase } from '../../storage/names';
import { ClassData } from './python_json_types';
import * as toolboxItems from '../../toolbox/items';


/** Returns a variable getter block that can be used as an input of another block. */
export function createVariableGetterBlockValue(varName: string): any {
  return {
    'block': {
      'type': 'variables_get',
      'fields': {
        'VAR': {
          'name': varName,
        },
      },
    },
  };
}

/** Returns a variable setter block. */
export function createVariableSetterBlock(varName: string, block: toolboxItems.Block): toolboxItems.Block {
  return {
    'kind': 'block',
    'type': 'variables_set',
    'fields': {
      'VAR': {
        'name': varName,
      },
    },
    'inputs': {
      'VALUE': {
        'block': block,
      },
    },
  }
}

/** Returns a reasonable variable name for the given type */
export function varNameForType(type: string): string {
  const alias = getAlias(type);
  if (alias) {
    type = alias;
  }

  // TODO(lizlooney): Should the prefix "my" in my_tuple, my_dict, ... be localized?

  if (type.startsWith('tuple[') || type.startsWith('Tuple[')) {
    return 'my_tuple';
  }
  if (type.startsWith('dict[') || type.startsWith('Dict[')) {
    return 'my_dict';
  }
  if (type.startsWith('list[') || type.startsWith('List[')) {
    return 'my_list';
  }
  if (type.startsWith('callable[') || type.startsWith('Callable[')) {
    return 'my_callable';
  }
  if (type.includes('[')) {
    // The type is an array.
    return 'my_array';
  }
  // If the type has a dot, it is an object and we should provide a variable
  // block for this type.
  if (type.includes('.')) {
    return defaultNameForClass(type, getClassData(type));
  }
  // Otherwise, we don't provide a variable block for this type.
  return ''
}

/**
 * Returns the suggested name for an object of the given class, like my_digital_input. It is made from
 * the class data's defaultName, if it has one, or else from the class name.
 */
export function defaultNameForClass(className: string, classData: ClassData | null): string {
  return 'my_' + (classData?.defaultName || pascalCaseToSnakeCase(simpleClassName(className)));
}

/** Returns a reasonable name for a label of a self argument of a block that calls an instance method. */
export function getSelfArgName(className: string): string {
  const simpleClassNameClassName = simpleClassName(className);
  return simpleClassNameClassName.charAt(0).toLowerCase() + simpleClassNameClassName.substring(1);
}
