// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Keeps track of the python modules, component classes, and python data provided by
 * installed third party libraries, so that blocks can tell whether the modules and classes they use
 * exist.
 */

import { setLibraryPythonData } from '../blocks/utils/python';
import { LibraryInfo, PythonData } from '../blocks/utils/python_json_types';
import {
    getLibraryInfo,
    Library,
    normalizeComponentClass,
    normalizePythonData } from './blocks_lib';

// The installed libraries, by the names of the top level python packages and modules they provide.
const librariesByPythonModule: Map<string, Library> = new Map();
const librariesByName: Map<string, Library> = new Map();
// Colors for libraries that aren't installed, by library name. Used by scripts that render blocks
// without installing the libraries they come from.
let libraryColors: {[libraryName: string]: string} = {};

export function setInstalledLibraries(libraries: Library[]): void {
  librariesByPythonModule.clear();
  librariesByName.clear();
  for (const library of libraries) {
    library.pythonModules.forEach(m => librariesByPythonModule.set(m, library));
    librariesByName.set(library.metadata.name, library);
  }
  // All installed component classes are registered, even the ones the user has hidden, so that
  // component blocks that are already in the user's projects keep working.
  setLibraryPythonData(collectPythonData(libraries));
}

/**
 * Returns the component classes and python data of the given libraries, combined into one
 * PythonData.
 */
export function collectPythonData(libraries: Library[]): PythonData {
  const pythonData = new PythonData();
  for (const library of libraries) {
    const libraryInfo = getLibraryInfo(library.metadata);
    for (const component of Object.values(library.components || {})) {
      pythonData.classes.push(normalizeComponentClass(component, libraryInfo));
    }
    for (const data of Object.values(library.pythonData || {})
        .map(data => normalizePythonData(data, libraryInfo))) {
      pythonData.modules.push(...data.modules);
      pythonData.classes.push(...data.classes);
      Object.assign(pythonData.aliases, data.aliases);
      for (const [className, subclassNames] of Object.entries(data.subclasses)) {
        pythonData.subclasses[className] = [...(pythonData.subclasses[className] || []), ...subclassNames];
      }
    }
  }
  return pythonData;
}

/** Returns all installed libraries. */
export function getInstalledLibraries(): Library[] {
  return [...librariesByName.values()];
}

/** Returns the installed library with the given name, or undefined if it isn't installed. */
export function getInstalledLibrary(name: string): Library | undefined {
  return librariesByName.get(name);
}

/**
 * Sets the colors, as #RRGGBB, of libraries that aren't installed, by library name. An installed
 * library's own color is used instead of the one given here.
 */
export function setLibraryColors(colors: {[libraryName: string]: string}): void {
  libraryColors = { ...colors };
}

/**
 * Returns the color of the library with the given name: the installed library's color, or else
 * the one given to setLibraryColors, or undefined if neither has a color for it.
 */
export function getLibraryColor(name: string): string | undefined {
  const library = librariesByName.get(name);
  return library ? library.metadata.color : libraryColors[name];
}

/**
 * Returns true if the given module name, or dotted module/class name, belongs to a python package
 * or module provided by an installed library.
 */
export function isLibraryPythonModule(name: string): boolean {
  return librariesByPythonModule.has(name.split('.')[0]);
}

/**
 * Returns the name and version of the installed library that provides the python package or
 * module of the given module name, or dotted module/class name, or null if no installed library
 * provides it.
 */
export function getLibraryForPythonName(name: string): LibraryInfo | null {
  const library = librariesByPythonModule.get(name.split('.')[0]);
  return library ? getLibraryInfo(library.metadata) : null;
}
