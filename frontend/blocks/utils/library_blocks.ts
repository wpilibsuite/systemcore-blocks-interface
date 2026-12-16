// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Keeps track of the third party library that a block using python code from a
 * library comes from, so that the user can be told which library to install if it isn't
 * installed. The block saves the library, as name@version, in the library property of its extra
 * state.
 */

import * as Blockly from 'blockly';
import { createFieldSpotColor } from '../../fields/field_spot_color';
import { getLocalizedDisplayName } from '../../libraries/library_i18n';
import {
    getInstalledLibrary,
    getLibraryColor,
    getLibraryForPythonName,
    isLibraryPythonModule } from '../../libraries/library_registry';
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

/** The name of the field that shows the color of the library that a block comes from. */
export const FIELD_LIBRARY_SPOT = 'LIBRARY_SPOT';

/**
 * Shows the color of the library that the given block comes from, as a spot at the start of the
 * given input, which is the block's first input if it isn't given. The spot is filled with the
 * library's color, or only outlined if the library isn't installed or doesn't have a color. The
 * spot's tooltip names the library and its version. Blocks that don't come from a library have no
 * spot. This can be called again to update the spot, for
 * example after a library is installed or removed.
 */
export function updateLibrarySpotColor(
    block: Blockly.Block, pythonName: string, savedLibrary: LibraryInfo | null,
    inputName?: string): void {
  const library = getBlockLibrary(pythonName, savedLibrary);
  const input = inputName ? block.getInput(inputName) : block.inputList[0];
  const existing = block.getField(FIELD_LIBRARY_SPOT);
  if (!library || !input) {
    existing?.getParentInput().removeField(FIELD_LIBRARY_SPOT, true);
    return;
  }
  const color = getLibraryColor(library.name) ?? '';
  const tooltip = () => getLibrarySpotTooltip(library);
  if (existing && existing.getParentInput() === input && input.fieldRow[0] === existing) {
    // The spot isn't saved, so changing it shouldn't fire a change event.
    Blockly.Events.disable();
    try {
      existing.setValue(color);
    } finally {
      Blockly.Events.enable();
    }
    existing.setTooltip(tooltip);
    return;
  }
  existing?.getParentInput().removeField(FIELD_LIBRARY_SPOT, true);
  const spot = createFieldSpotColor(color);
  spot.setTooltip(tooltip);
  input.insertFieldAt(0, spot, FIELD_LIBRARY_SPOT);
}

/**
 * Returns the tooltip for the spot of the given library's color: the library's name, which is its
 * display name if it is installed, and its version.
 */
function getLibrarySpotTooltip(library: LibraryInfo): string {
  const installed = getInstalledLibrary(library.name);
  return Blockly.Msg.LIBRARY_SPOT_TOOLTIP
      .replace('{{libraryName}}', installed ? getLocalizedDisplayName(installed) : library.name)
      .replace('{{libraryVersion}}', library.version);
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
