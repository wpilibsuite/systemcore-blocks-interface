// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Keeps track of the third party library that a block using python code from a
 * library comes from, so that the user can be told which library to install if it isn't
 * installed. The block saves the library, as name@version, in the library property of its extra
 * state.
 */

import * as Blockly from 'blockly';
import { getLibraryForPythonName, isLibraryPythonModule } from '../../libraries/library_registry';
import { LibraryInfo, libraryInfoToString } from './python_json_types';

/**
 * Returns the library that a block using the given python module name, or dotted module/class
 * name, comes from: the installed library that provides it, or else the library that was saved in
 * the block, which is null if it isn't known or the python code isn't from a library.
 */
export function getBlockLibrary(
    pythonName: string, savedLibrary: LibraryInfo | null): LibraryInfo | null {
  return (pythonName ? getLibraryForPythonName(pythonName) : null) || savedLibrary;
}

/**
 * Returns the library that was saved in a block using the given python module name, or dotted
 * module/class name, if no installed library provides it, otherwise null.
 */
export function getMissingLibrary(
    pythonName: string, savedLibrary: LibraryInfo | null): LibraryInfo | null {
  return savedLibrary && pythonName && !isLibraryPythonModule(pythonName) ? savedLibrary : null;
}

/** Returns the warning for a block that comes from the given library, which isn't installed. */
export function getMissingLibraryWarning(library: LibraryInfo): string {
  return Blockly.Msg.WARNING_MISSING_LIBRARY
      .replace('{{libraryName}}', library.name)
      .replace('{{libraryVersion}}', library.version);
}

/**
 * Upgrades the extra state of a block saved before 0.11.0 that uses the given python module name,
 * or dotted module/class name: if an installed library provides it, adds the library and its
 * version. Returns true if the extra state was changed.
 */
export function addLibraryToExtraState(extraState: any, pythonName: string): boolean {
  if (!extraState || extraState.library || !pythonName) {
    return false;
  }
  const library = getLibraryForPythonName(pythonName);
  if (!library) {
    return false;
  }
  extraState.library = libraryInfoToString(library);
  return true;
}
