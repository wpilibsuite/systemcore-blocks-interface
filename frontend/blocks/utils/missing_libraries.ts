// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Finds the third party libraries that a project's blocks come from but that aren't
 * installed, so that the project isn't deployed without them.
 */

import * as Blockly from 'blockly';
import * as commonStorage from '../../storage/common_storage';
import * as storageModule from '../../storage/module';
import * as storageModuleContent from '../../storage/module_content';
import * as storageProject from '../../storage/project';
import { LibraryInfo, libraryInfoToString } from './python_json_types';
import * as workspaces from './workspaces';

const MRC_GET_MISSING_LIBRARY = 'mrcGetMissingLibrary';

/** A library that isn't installed, and the modules with blocks that come from it. */
export type MissingLibrary = {
  library: LibraryInfo,
  /** The class names of the modules that use the library, for example 'Robot'. */
  moduleClassNames: string[],
};

/** The blocks of one module, in the Blockly serialization format. */
export type ModuleBlocks = {
  /** The class name of the module, for example 'Robot'. */
  moduleClassName: string,
  moduleType: storageModule.ModuleType,
  blocks: {[key: string]: any},
};

/**
 * Returns the libraries that the given blocks come from but that aren't installed, as reported by
 * the blocks' mrcGetMissingLibrary methods. The blocks are loaded into a headless workspace.
 * Disabled blocks, and the blocks inside them, are left out, since they don't produce any code.
 */
export function collectMissingLibrariesFromBlocks(
    moduleType: storageModule.ModuleType, blocks: {[key: string]: any}): LibraryInfo[] {
  const missing = new Map<string, LibraryInfo>();
  const workspace = workspaces.createHeadlessWorkspace(moduleType);
  try {
    Blockly.serialization.workspaces.load(blocks, workspace);
    for (const block of workspace.getAllBlocks()) {
      if (!block.isEnabled() || block.getInheritedDisabled()) {
        continue;
      }
      if (MRC_GET_MISSING_LIBRARY in block &&
          typeof block[MRC_GET_MISSING_LIBRARY] === 'function') {
        const library = block[MRC_GET_MISSING_LIBRARY]() as LibraryInfo | null;
        if (library) {
          missing.set(libraryInfoToString(library), library);
        }
      }
    }
  } finally {
    workspaces.destroyHeadlessWorkspace(workspace);
  }
  return [...missing.values()];
}

/**
 * Returns the libraries that the given modules' blocks come from but that aren't installed, sorted
 * by name and version, with the modules that use each one.
 */
export function findMissingLibraries(modules: ModuleBlocks[]): MissingLibrary[] {
  const missing = new Map<string, MissingLibrary>();
  for (const module of modules) {
    for (const library of collectMissingLibrariesFromBlocks(module.moduleType, module.blocks)) {
      const key = libraryInfoToString(library);
      let missingLibrary = missing.get(key);
      if (!missingLibrary) {
        missingLibrary = { library, moduleClassNames: [] };
        missing.set(key, missingLibrary);
      }
      missingLibrary.moduleClassNames.push(module.moduleClassName);
    }
  }
  return [...missing.values()].sort((a, b) =>
      a.library.name.localeCompare(b.library.name) ||
      a.library.version.localeCompare(b.library.version));
}

/**
 * Returns the libraries that the given project's blocks come from but that aren't installed. The
 * modules are read from storage, so the caller must save any open modules before calling this, or
 * their unsaved changes are missed.
 */
export async function findProjectMissingLibraries(
    project: storageProject.Project,
    storage: commonStorage.Storage): Promise<MissingLibrary[]> {
  const modules: ModuleBlocks[] = [];
  for (const module of [project.robot, ...project.mechanisms, ...project.opModes]) {
    const moduleContentText = await storage.fetchFileContentText(module.modulePath);
    modules.push({
      moduleClassName: module.className,
      moduleType: module.moduleType,
      blocks: storageModuleContent.parseModuleContentText(moduleContentText).getBlocks(),
    });
  }
  return findMissingLibraries(modules);
}
