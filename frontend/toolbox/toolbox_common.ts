// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author lizlooney@google.com (Liz Looney)
 */

import * as robotPyToolbox from './robotpy_toolbox';
import * as runtimePyToolbox from './runtimepy_toolbox';
import * as toolboxItems from './items';
import { getCategory as getLogicCategory } from './logic_category';
import { getCategory as getLoopCategory } from './loop_category';
import { getCategory as getMathCategory } from './math_category';
import { getCategory as getTextCategory } from './text_category';
import { getCategory as getListsCategory } from './lists_category';
import { getCategories as getMethodsCategories } from './methods_category';
import { getCategory as getVariablesCategory } from './variables_category';
import { Editor } from '../editor/editor';
import { plugComponentArgsForEditor } from './component_args';


export function getToolboxItems(
    editor: Editor): toolboxItems.ContentsType[] {
  const contents: toolboxItems.ContentsType[] = [];

  contents.push.apply(contents, [
    ...getMethodsCategories(editor),
    {
      kind: 'sep',
    },
  ]);

  const robotPyCategories: toolboxItems.ContentsType[] = robotPyToolbox.getToolboxCategories(
      editor.getShownPythonToolboxCategories(), editor.getShowSimpleClassNames());
  // For example, a DifferentialDrive can be given the robot's motor components.
  plugComponentArgsForEditor(robotPyCategories, editor);
  const pythonCategories: toolboxItems.ContentsType[] = [
    ...robotPyCategories,
    ...runtimePyToolbox.getToolboxCategories(),
    ...editor.getLibraryToolboxCategories(),
  ];
  if (pythonCategories.length) {
    contents.push.apply(contents, pythonCategories);
    contents.push.apply(contents, [
      {
        kind: 'sep',
      },
    ]);
  }

  contents.push.apply(
    contents,
    [
      getLogicCategory(),
      ...(editor.getShowLoopBlocks() ? [getLoopCategory(editor.getBlocklyWorkspace().RTL)] : []),
      getMathCategory(),
      getTextCategory(),
      getListsCategory(),
      getVariablesCategory(editor),
    ],
  );
  return contents;
}
