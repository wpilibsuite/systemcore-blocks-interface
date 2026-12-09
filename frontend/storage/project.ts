// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author lizlooney@google.com (Liz Looney)
 */

import JSZip from 'jszip';
import * as Blockly from 'blockly';

import * as commonStorage from './common_storage';
import * as storageModule from './module';
import * as storageModuleContent from './module_content';
import * as storageNames from './names';
import * as userSettings from './user_settings';
import {
  upgradeProjectIfNecessary, checkProjectVersionIsNotTooNew, CURRENT_VERSION,
} from './upgrade_project';
import { GamepadTypeUtils } from '../types/GamepadType';
import { mrcAddMechanismBlockToRobotContent } from '../blocks/mrc_mechanism_component_holder';

// Types, constants, and functions related to projects, regardless of where the projects are stored.

export type GamepadConfig = {
  [gamepadIndex: number]: string; // name of gamepad type 
};

export type Project = {
  projectName: string, // For example, WackyWheelerRobot
  robot: storageModule.Robot,
  mechanisms: storageModule.Mechanism[],
  opModes: storageModule.OpMode[],
  projectInfo: ProjectInfo,
};

export type ProjectInfo = {
  version: string,
  gamepadConfig: GamepadConfig,
  projectId: string,
};

/**
 * Returns the list of project names.
 */
export async function listProjectNames(storage: commonStorage.Storage): Promise<string[]> {
  const projectDirectoryNames: string[] = await storage.list(storageNames.PROJECTS_DIRECTORY_PATH);

  const projectNames: string[] = [];
  for (const projectDirectoryName of projectDirectoryNames) {
    if (projectDirectoryName.endsWith('/')) {
      // TODO(lizlooney): Should we check that the Robot.robot.json and project.info.json files
      // exist in the directory?
      const projectName = projectDirectoryName.slice(0, projectDirectoryName.length - 1);
      projectNames.push(projectName);
    }
  }
  return projectNames;
}

/**
 * Fetches a project
 */
export async function fetchProject(
    storage: commonStorage.Storage, projectName: string): Promise<Project> {
  await upgradeProjectIfNecessary(storage, projectName);

  const projectFileNames: string[] = await storage.list(
      storageNames.makeProjectDirectoryPath(projectName));

  let project: Project | null = null;
  const mechanisms: storageModule.Mechanism[] = [];
  const opModes: storageModule.OpMode[] = [];

  for (const projectFileName of projectFileNames) {
    if (!storageNames.isValidModuleFileName(projectFileName)) {
      continue;
    }
    const modulePath = storageNames.makeFilePath(projectName, projectFileName);
    const moduleContentText = await storage.fetchFileContentText(modulePath);
    const moduleContent: storageModuleContent.ModuleContent =
        storageModuleContent.parseModuleContentText(moduleContentText);
    const moduleType = storageNames.getModuleType(modulePath);
    const module: storageModule.Module = {
      modulePath: modulePath,
      moduleType: moduleType,
      moduleId: moduleContent.getModuleId(),
      projectName: storageNames.getProjectName(modulePath),
      className: storageNames.getClassName(modulePath),
    };
    switch (moduleType) {
      case storageModule.ModuleType.ROBOT:
        const robot: storageModule.Robot = module as storageModule.Robot;
        project = {
          projectName: projectName,
          robot: robot,
          mechanisms: [],
          opModes: [],
          projectInfo: { version: '', gamepadConfig: {}, projectId: '' }, // Will be populated below
        };
        break;
      case storageModule.ModuleType.MECHANISM:
        const mechanism: storageModule.Mechanism = module as storageModule.Mechanism;
        mechanisms.push(mechanism);
        break;
      case storageModule.ModuleType.OPMODE:
        const opMode: storageModule.OpMode = module as storageModule.OpMode;
        opModes.push(opMode);
        break;
    }
  }
  if (!project) {
    throw new Error('Project did not contain a Robot.');
  }

  project.mechanisms.push(...mechanisms);
  project.opModes.push(...opModes);
  
  // Load project info
  project.projectInfo = await fetchProjectInfo(storage, projectName);
  if (!project.projectInfo.projectId) {
    // User settings are keyed by projectId, so make sure the project has one.
    await saveProjectInfo(storage, projectName, project.projectInfo);
  }

  await userSettings.removeStaleModuleSettings(
      storage, project.projectInfo.projectId, getAllModules(project).map(m => m.moduleId));

  return project;
}

/**
 * Creates a new project.
 * @param storage The storage interface to use for creating the project.
 * @param newProjectName The name for the new project. For example, WackyWheelerRobot
 * @returns A promise that resolves when the project has been created.
 */
export async function createProject(
    storage: commonStorage.Storage, newProjectName: string): Promise<void> {
  const modulePath = storageNames.makeRobotPath(newProjectName);
  const robotContent = storageModuleContent.newRobotContent(newProjectName);
  await storage.saveFile(modulePath, robotContent);

  const opmodePath = storageNames.makeModulePath(
      newProjectName, storageNames.CLASS_NAME_TELEOP, storageModule.ModuleType.OPMODE);
  const opmodeContent = storageModuleContent.newOpModeContent(
      newProjectName, storageNames.CLASS_NAME_TELEOP);
  await storage.saveFile(opmodePath, opmodeContent);
  await saveProjectInfo(storage, newProjectName, { version: CURRENT_VERSION, gamepadConfig: GamepadTypeUtils.getDefaultGamepadConfig(), projectId: Blockly.utils.idGenerator.genUid() });
  
}

/**
 * Renames a project.
 * @param storage The storage interface to use for renaming the project.
 * @param projectName The name of the project to rename.
 * @param newProjectName The new name for the project. For example, WackyWheelerRobot
 * @returns A promise that resolves when the project has been renamed.
 */
export async function renameProject(
    storage: commonStorage.Storage, projectName: string, newProjectName: string): Promise<void> {
  const oldPath = storageNames.makeProjectDirectoryPath(projectName);
  const newPath = storageNames.makeProjectDirectoryPath(newProjectName);
  await storage.rename(oldPath, newPath);
}

/**
 * Copies a project.
 * @param storage The storage interface to use for copying the project.
 * @param projectName The name of the project to copy.
 * @param newProjectName The name for the new project. For example, WackyWheelerRobot
 * @returns A promise that resolves when the project has been copied.
 */
export async function copyProject(
    storage: commonStorage.Storage, projectName: string, newProjectName: string): Promise<void> {
  const projectFileNames: string[] = await listProjectFileNames(storage, projectName);

  for (const projectFileName of projectFileNames) {
    const filePath = storageNames.makeFilePath(projectName, projectFileName);
    const newFilePath = storageNames.makeFilePath(newProjectName, projectFileName);
    const fileContentText = await storage.fetchFileContentText(filePath);
    await storage.saveFile(newFilePath, fileContentText);
  }

  // Give the copy a fresh projectId so it's distinct from the original.
  const copiedProjectInfo = await fetchProjectInfo(storage, newProjectName);
  copiedProjectInfo.projectId = Blockly.utils.idGenerator.genUid();
  await saveProjectInfo(storage, newProjectName, copiedProjectInfo);
}

/**
 * Creates a new project from a sample's files.
 * @param storage The storage interface to use for creating the project.
 * @param sampleFiles The sample's files, keyed by file name (e.g. 'Robot.robot.json'), in the
 *     same format used for project files.
 * @param newProjectName The name for the new project. For example, WackyWheelerRobot
 */
export async function createProjectFromSample(
    storage: commonStorage.Storage,
    sampleFiles: { [fileName: string]: string },
    newProjectName: string): Promise<void> {
  // Don't create a project from a sample saved by a newer version of Blocks.
  for (const fileName in sampleFiles) {
    if (storageNames.isValidProjectInfoFileName(fileName)) {
      checkProjectVersionIsNotTooNew(
          newProjectName, parseProjectInfoContentText(sampleFiles[fileName]).version);
    }
  }
  await uploadProjectFiles(storage, newProjectName, sampleFiles);

  // Give the new project its own projectId so it's distinct from the sample.
  const projectInfo = await fetchProjectInfo(storage, newProjectName);
  projectInfo.projectId = Blockly.utils.idGenerator.genUid();
  await saveProjectInfo(storage, newProjectName, projectInfo);
}

/**
 * Returns the projectId from an uploaded blob without saving anything.
 * Returns '' if not found or if the blob is invalid.
 */
export async function peekUploadedProjectId(blobUrl: string): Promise<string> {
  try {
    // The project name is only used in errors, which are ignored here.
    const files = await processUploadedBlob(blobUrl, '');
    for (const fileName in files) {
      if (storageNames.isValidProjectInfoFileName(fileName)) {
        const info = parseProjectInfoContentText(files[fileName]);
        return info.projectId || '';
      }
    }
  } catch {
    // ignore errors — caller handles the missing-ID case
  }
  return '';
}

/**
 * Returns the projectIds of the given projects, mapped to the project names. Projects that
 * don't have a projectId yet are left out.
 */
export async function fetchProjectIds(
    storage: commonStorage.Storage, projectNames: string[]): Promise<Map<string, string>> {
  const projectIdToName = new Map<string, string>();
  for (const name of projectNames) {
    const info = await fetchProjectInfo(storage, name);
    if (info.projectId) {
      projectIdToName.set(info.projectId, name);
    }
  }
  return projectIdToName;
}

/**
 * Returns the name of the project whose projectId matches the given id, or null.
 */
export async function findProjectNameByProjectId(
    storage: commonStorage.Storage, projectId: string): Promise<string | null> {
  if (!projectId) return null;
  const names = await listProjectNames(storage);
  for (const name of names) {
    const info = await fetchProjectInfo(storage, name);
    if (info.projectId === projectId) return name;
  }
  return null;
}

/**
 * Parses and validates an uploaded blob, returning a map of fileName → content.
 * Throws if the blob is invalid.
 */
export async function getUploadedFiles(
    blobUrl: string, projectName: string): Promise<{[fileName: string]: string}> {
  return processUploadedBlob(blobUrl, projectName);
}

/**
 * Returns the names of the project's own files (its modules and project info file). Other things
 * in the project directory, such as the versions directory, are left out.
 */
export async function listProjectFileNames(
    storage: commonStorage.Storage, projectName: string): Promise<string[]> {
  const fileNames = await storage.list(storageNames.makeProjectDirectoryPath(projectName));
  return fileNames.filter(fileName =>
      storageNames.isValidModuleFileName(fileName) ||
      storageNames.isValidProjectInfoFileName(fileName));
}

/**
 * Fetches all files in a project directory as a map of fileName → content.
 */
export async function fetchProjectFiles(
    storage: commonStorage.Storage, projectName: string): Promise<{[fileName: string]: string}> {
  const fileNames = await listProjectFileNames(storage, projectName);
  const files: {[fileName: string]: string} = {};
  for (const fileName of fileNames) {
    const filePath = storageNames.makeFilePath(projectName, fileName);
    files[fileName] = await storage.fetchFileContentText(filePath);
  }
  return files;
}

/**
 * Saves a map of fileName → content into a project directory.
 */
export async function uploadProjectFiles(
    storage: commonStorage.Storage, projectName: string,
    files: {[fileName: string]: string}): Promise<void> {
  for (const fileName in files) {
    const filePath = storageNames.makeFilePath(projectName, fileName);
    await storage.saveFile(filePath, files[fileName]);
  }
}

/**
 * Replaces a project's files with the given map of fileName → content. Modules that aren't in the
 * map are deleted; the project info file is only changed if it is in the map. Versions are kept.
 */
export async function replaceProjectFiles(
    storage: commonStorage.Storage, projectName: string,
    files: {[fileName: string]: string}): Promise<void> {
  for (const fileName of await listProjectFileNames(storage, projectName)) {
    if (storageNames.isValidModuleFileName(fileName) && !(fileName in files)) {
      await storage.delete(storageNames.makeFilePath(projectName, fileName));
    }
  }
  await uploadProjectFiles(storage, projectName, files);
}

/**
 * Deletes a project.
 * @param storage The storage interface to use for deleting the project.
 * @param projectName The name of the project to delete.
 * @returns A promise that resolves when the project has been deleted.
 */
export async function deleteProject(
    storage: commonStorage.Storage, projectName: string): Promise<void> {
  const projectPath = storageNames.makeProjectDirectoryPath(projectName);
  const projectInfo = await fetchProjectInfo(storage, projectName);
  await storage.delete(projectPath);
  if (projectInfo.projectId) {
    await userSettings.deleteProjectSettings(storage, projectInfo.projectId);
  }
}

/**
 * Adds a new module to the project.
 * @param storage The storage interface to use for creating the module.
 * @param project The project to add the module to.
 * @param moduleType The type of the module (e.g., 'mechanism', 'opmode').
 * @param newClassName The name of the class. For example, GamePieceShooter.
 */
export async function addModuleToProject(
    storage: commonStorage.Storage,
    project: Project,
    moduleType: storageModule.ModuleType,
    newClassName: string,
    onMechanismAdded?: (mechanism: storageModule.Mechanism) => void): Promise<void> {
  const newModulePath = storageNames.makeModulePath(project.projectName, newClassName, moduleType);

  switch (moduleType) {
    case storageModule.ModuleType.MECHANISM: {
      const mechanismContent = storageModuleContent.newMechanismContent(project.projectName, newClassName);
      await storage.saveFile(newModulePath, mechanismContent);
      const parsedMechanismContent = storageModuleContent.parseModuleContentText(mechanismContent);
      const newMechanism = await finishMechanismCopy(storage, project, newModulePath, parsedMechanismContent, newClassName);  
      // If the robot workspace is currently open, add the mechanism block to it as well so it appears immediately without needing to reopen the tab.
      onMechanismAdded?.(newMechanism);
      break;
    }
    case storageModule.ModuleType.OPMODE: {
      const opModeContent = storageModuleContent.newOpModeContent(project.projectName, newClassName);
      await storage.saveFile(newModulePath, opModeContent);
      const parsedOpModeContent = storageModuleContent.parseModuleContentText(opModeContent);
      project.opModes.push(makeOpModeRecord(
          newModulePath, parsedOpModeContent.getModuleId(), project.projectName, newClassName));
      break;
    }
  }
  await saveProjectInfo(storage, project.projectName, project.projectInfo);
}

/**
 * Removes a module from the project.
 * @param storage The storage interface to use for deleting the module.
 * @param project The project to remove the module from.
 * @param modulePath The path of the module to remove.
 */
export async function removeModuleFromProject(
  storage: commonStorage.Storage, project: Project, modulePath: string): Promise<void> {
  const module = findModuleByModulePath(project, modulePath);
  if (module) {
    switch (module.moduleType) {
      case storageModule.ModuleType.ROBOT:
        throw new Error('Removing the robot module from the project is not allowed.');
      case storageModule.ModuleType.MECHANISM:
        project.mechanisms = project.mechanisms.filter(m => m.modulePath !== modulePath);
        break;
      case storageModule.ModuleType.OPMODE:
        project.opModes = project.opModes.filter(o => o.modulePath !== modulePath);
        break;
    }
    await storage.delete(modulePath);
    await saveProjectInfo(storage, project.projectName, project.projectInfo);
    await userSettings.deleteModuleSettings(
        storage, project.projectInfo.projectId, module.moduleId);
  }
}

/**
 * Renames a module in the project.
 * @param storage The storage interface to use for renaming the module.
 * @param project The project containing the module to rename.
 * @param newClassName The new name for the module. For example, GamePieceShooter.
 * @param oldModulePath The current path of the module.
 * @returns The new path of the module, as a promise that resolves when the module has been copied.
 */
export async function renameModuleInProject(
    storage: commonStorage.Storage, project: Project, newClassName: string, oldModulePath: string): Promise<string> {
  const oldModule = findModuleByModulePath(project, oldModulePath);
  if (!oldModule) {
    throw new Error('Failed to find module with path ' + oldModulePath);
  }
  if (oldModule.moduleType == storageModule.ModuleType.ROBOT) {
    throw new Error('Renaming the robot module is not allowed.');
  }
  const newModulePath = storageNames.makeModulePath(project.projectName, newClassName, oldModule.moduleType);
  await storage.rename(oldModulePath, newModulePath);

  // Update the project's mechanisms or opModes.
  switch (oldModule.moduleType) {
    case storageModule.ModuleType.MECHANISM:
      const mechanism = project.mechanisms.find(m => m.modulePath === oldModule.modulePath);
      if (mechanism) {
        mechanism.modulePath = newModulePath;
        mechanism.className = newClassName;
      }
      break;
    case storageModule.ModuleType.OPMODE:
      const opMode = project.opModes.find(o => o.modulePath === oldModule.modulePath);
      if (opMode) {
        opMode.modulePath = newModulePath;
        opMode.className = newClassName;
      }
      break;
  }
  await saveProjectInfo(storage, project.projectName, project.projectInfo);

  return newModulePath;
}

/**
 * Fetches the module at oldModulePath, regenerates all of its internal ids (including its own
 * moduleId, so the copy is never aliased with the original), and saves the result to
 * newModulePath.
 */
async function copyModuleAndChangeIds(
    storage: commonStorage.Storage, oldModulePath: string,
    newModulePath: string): Promise<storageModuleContent.ModuleContent> {
  const moduleContentText = await storage.fetchFileContentText(oldModulePath);
  const moduleContent = storageModuleContent.parseModuleContentText(moduleContentText);
  moduleContent.changeIds();
  moduleContent.setModuleId(Blockly.utils.idGenerator.genUid());
  await storage.saveFile(newModulePath, moduleContent.getModuleContentText());
  return moduleContent;
}

function makeMechanismRecord(
    modulePath: string, moduleId: string, projectName: string,
    className: string): storageModule.Mechanism {
  return {
    modulePath: modulePath,
    moduleType: storageModule.ModuleType.MECHANISM,
    moduleId: moduleId,
    projectName: projectName,
    className: className,
  };
}

function makeOpModeRecord(
    modulePath: string, moduleId: string, projectName: string,
    className: string): storageModule.OpMode {
  return {
    modulePath: modulePath,
    moduleType: storageModule.ModuleType.OPMODE,
    moduleId: moduleId,
    projectName: projectName,
    className: className,
  };
}

/**
 * Adds an mrc_mechanism block for the given mechanism to project's Robot module and saves it,
 * so the mechanism appears when the robot tab is opened (or re-opened).
 */
async function addMechanismBlockToRobot(
    storage: commonStorage.Storage, project: Project,
    mechanism: storageModule.Mechanism): Promise<void> {
  const robotPath = project.robot.modulePath;
  const robotContentText = await storage.fetchFileContentText(robotPath);
  const robotContent = storageModuleContent.parseModuleContentText(robotContentText);
  mrcAddMechanismBlockToRobotContent(robotContent, mechanism);
  await storage.saveFile(robotPath, robotContent.getModuleContentText());
}

/**
 * Finishes registering a copied mechanism (whose content has already been saved to
 * newModulePath by copyModuleAndChangeIds): builds its Mechanism record, adds it to
 * destProject.mechanisms, and adds a mechanism block to destProject's Robot.
 */
async function finishMechanismCopy(
    storage: commonStorage.Storage, destProject: Project, newModulePath: string,
    moduleContent: storageModuleContent.ModuleContent,
    newClassName: string): Promise<storageModule.Mechanism> {
  const newMechanism = makeMechanismRecord(
      newModulePath, moduleContent.getModuleId(), destProject.projectName, newClassName);
  destProject.mechanisms.push(newMechanism);
  await addMechanismBlockToRobot(storage, destProject, newMechanism);
  return newMechanism;
}

/**
 * Copies a module in the project.
 * @param storage The storage interface to use for copying the module.
 * @param project The project containing the module to copy.
 * @param newClassName The new name for the module. For example, GamePieceShooter.
 * @param oldModulePath The current path of the module.
 * @returns The new path of the module, as a promise that resolves when the module has been copied.
 */
export async function copyModuleInProject(
    storage: commonStorage.Storage, project: Project, newClassName: string, oldModulePath: string,
    onMechanismAdded?: (mechanism: storageModule.Mechanism) => void): Promise<string> {
  const oldModule = findModuleByModulePath(project, oldModulePath);
  if (!oldModule) {
    throw new Error('Failed to find module with path ' + oldModulePath);
  }
  if (oldModule.moduleType == storageModule.ModuleType.ROBOT) {
    throw new Error('Copying the robot module is not allowed.');
  }
  const newModulePath = storageNames.makeModulePath(project.projectName, newClassName, oldModule.moduleType);

  const moduleContent = await copyModuleAndChangeIds(storage, oldModule.modulePath, newModulePath);

  switch (oldModule.moduleType) {
    case storageModule.ModuleType.MECHANISM: {
      const newMechanism = await finishMechanismCopy(storage, project, newModulePath, moduleContent, newClassName);

      // If the robot workspace is currently open, add the mechanism block to it as well so it
      // appears immediately without needing to reopen the tab.
      onMechanismAdded?.(newMechanism);
      break;
    }
    case storageModule.ModuleType.OPMODE:
      project.opModes.push(makeOpModeRecord(
          newModulePath, moduleContent.getModuleId(), project.projectName, newClassName));
      break;
  }

  await saveProjectInfo(storage, project.projectName, project.projectInfo);

  return newModulePath;
}

/**
 * Copies a mechanism from another project (or the same project) into destProject.
 * The copy gets a unique class name within destProject and fresh internal ids (including
 * its own moduleId), and a mechanism block is added to destProject's Robot.
 * @param storage The storage interface to use.
 * @param sourceModulePath The module path of the mechanism to copy.
 * @param destProject The project to copy the mechanism into.
 * @param onMechanismAdded Optional callback, invoked with the new mechanism. Only meaningful
 *     when destProject is the currently-open project, so its live Robot editor (if any) can be
 *     updated immediately.
 * @returns The newly created mechanism.
 */
export async function copyMechanismToProject(
    storage: commonStorage.Storage,
    sourceModulePath: string,
    destProject: Project,
    onMechanismAdded?: (mechanism: storageModule.Mechanism) => void): Promise<storageModule.Mechanism> {
  if (storageNames.getModuleType(sourceModulePath) !== storageModule.ModuleType.MECHANISM) {
    throw new Error('The module being copied is not a mechanism.');
  }

  const sourceClassName = storageNames.getClassName(sourceModulePath);
  const existingClassNames = [
    destProject.robot.className,
    ...destProject.mechanisms.map(m => m.className),
    ...destProject.opModes.map(o => o.className),
  ];
  const newClassName = storageNames.makeUniqueName(sourceClassName, existingClassNames);
  const newModulePath = storageNames.makeModulePath(
      destProject.projectName, newClassName, storageModule.ModuleType.MECHANISM);

  const moduleContent = await copyModuleAndChangeIds(storage, sourceModulePath, newModulePath);

  const newMechanism = await finishMechanismCopy(storage, destProject, newModulePath, moduleContent, newClassName);

  await saveProjectInfo(storage, destProject.projectName, destProject.projectInfo);

  onMechanismAdded?.(newMechanism);

  return newMechanism;
}

/**
 * Returns the module in the given project with the given class name.
 */
export function findModuleByClassName(project: Project, className: string): storageModule.Module | null {
  if (project.robot.className === className) {
    return project.robot;
  }
  for (const mechanism of project.mechanisms) {
    if (mechanism.className === className) {
      return mechanism;
    }
  }
  for (const opMode of project.opModes) {
    if (opMode.className === className) {
      return opMode;
    }
  }
  return null;
}

/**
 * Returns all the modules in the given project.
 */
export function getAllModules(project: Project): storageModule.Module[] {
  return [project.robot, ...project.mechanisms, ...project.opModes];
}

/**
 * Returns the module with the given moduleId inside the given project, or null if it is not found.
 */
export function findModuleByModuleId(project: Project, moduleId: string): storageModule.Module | null {
  return getAllModules(project).find(m => m.moduleId === moduleId) ?? null;
}

/**
 * Returns the module with the given module path inside the given project, or null if it is not found.
 */
export function findModuleByModulePath(project: Project, modulePath: string): storageModule.Module | null {
  if (project.robot.modulePath === modulePath) {
    return project.robot;
  }
  for (const mechanism of project.mechanisms) {
    if (mechanism.modulePath === modulePath) {
      return mechanism;
    }
  }
  for (const opMode of project.opModes) {
    if (opMode.modulePath === modulePath) {
      return opMode;
    }
  }
  return null;
}

/**
 * Produce the blob for downloading a project.
 */
export async function downloadProject(
    storage: commonStorage.Storage, projectName: string): Promise<string> {
  return makeProjectBlobUrl(await fetchProjectFiles(storage, projectName));
}

/**
 * Produce the blob for downloading a project with the given files (a map of fileName → content).
 */
export async function makeProjectBlobUrl(
    files: {[fileName: string]: string}): Promise<string> {
  const zip = new JSZip();
  for (const fileName in files) {
    zip.file(fileName, files[fileName]);
  }
  const content = await zip.generateAsync({ type: "blob" });
  return URL.createObjectURL(content);
}

export async function uploadProject(
    storage: commonStorage.Storage, projectName: string, blobUrl: string): Promise<void> {
  // Process the uploaded blob to get the file names and contents.
  const fileNameToFileContentText = await processUploadedBlob(blobUrl, projectName);

  // Save each file.
  for (const fileName in fileNameToFileContentText) {
    const fileContentText = fileNameToFileContentText[fileName];
    const filePath = storageNames.makeFilePath(projectName, fileName);
    await storage.saveFile(filePath, fileContentText);
  }
}

/**
 * Process the uploaded blob to get the file names and file contents.
 */
async function processUploadedBlob(
    blobUrl: string, projectName: string): Promise<{ [fileName: string]: string }> {

  const prefix = 'data:application/octet-stream;base64,';
  if (!blobUrl.startsWith(prefix)) {
    throw new Error('blobUrl does not have the expected prefix.');
  }
  const data = blobUrl.substring(prefix.length);

  const zip = await JSZip.loadAsync(data, { base64: true });
  const promises: { [key: string]: Promise<string> } = {};
  zip.forEach((fileName, zipEntry) => {
    promises[fileName] = zipEntry.async('text');
  });

  // Wait for all promises to resolve.
  const files: { [fileName: string]: string } = {}; // value is file content
  await Promise.all(
    Object.entries(promises).map(async ([fileName, promise]) => {
      files[fileName] = await promise;
    })
  );

  // Process each file's content.
  let foundRobot = false;
  const fileNameToFileContentText: { [fileName: string]: string } = {}; // value is file content text
  for (const fileName in files) {
    if (storageNames.isValidProjectInfoFileName(fileName)) {
      // Make sure we can parse the content, and that the project isn't from a newer version.
      const projectInfo = parseProjectInfoContentText(files[fileName]);
      checkProjectVersionIsNotTooNew(projectName, projectInfo.version);
    } else if (storageNames.isValidModuleFileName(fileName)) {
      const moduleType = storageNames.getModuleType(fileName);
      if (moduleType === storageModule.ModuleType.ROBOT) {
        foundRobot = true;
      }
      // Make sure we can parse the content.
      storageModuleContent.parseModuleContentText(files[fileName]);
    } else {
      throw new Error('Uploaded project file contains one or more unexpected files.');
    }
    fileNameToFileContentText[fileName] = files[fileName];
  }

  if (!foundRobot) {
    throw new Error('Uploaded project file did not contain a Robot.');
  }

  return fileNameToFileContentText;
}

export async function saveProjectInfo(
    storage: commonStorage.Storage, projectName: string, projectInfo: ProjectInfo): Promise<void> {
  const info: ProjectInfo = projectInfo;

  // Ensure version is set
  if (!info.version) {
    info.version = CURRENT_VERSION;
  }
  // Ensure gamepadConfig is set. (An empty config means that there are no controllers.)
  if (!info.gamepadConfig) {
    info.gamepadConfig = GamepadTypeUtils.getDefaultGamepadConfig();
  }
  info.gamepadConfig = GamepadTypeUtils.removeNoneEntries(info.gamepadConfig);
  // Ensure projectId is set
  if (!info.projectId) {
    info.projectId = Blockly.utils.idGenerator.genUid();
  }

  const projectInfoContentText = JSON.stringify(info, null, 2);
  const projectInfoPath = storageNames.makeProjectInfoPath(projectName);
  await storage.saveFile(projectInfoPath, projectInfoContentText);
}

function parseProjectInfoContentText(projectInfoContentText: string): ProjectInfo {
  const parsedContent = JSON.parse(projectInfoContentText);
  if (!('version' in parsedContent)) {
    throw new Error('Project info content text is not valid.');
  }
  const projectInfo: ProjectInfo = {
    version: parsedContent.version,
    gamepadConfig: parsedContent.gamepadConfig ?? GamepadTypeUtils.getDefaultGamepadConfig(),
    projectId: parsedContent.projectId || '',
  };
  return projectInfo;
}

export async function fetchProjectInfo(
    storage: commonStorage.Storage, projectName: string): Promise<ProjectInfo> {
  const projectInfoPath = storageNames.makeProjectInfoPath(projectName);
  let projectInfo: ProjectInfo;
  try {
    const projectInfoContentText = await storage.fetchFileContentText(projectInfoPath);
    projectInfo = parseProjectInfoContentText(projectInfoContentText);
  } catch (error) {
    // The file doesn't exist.
    projectInfo = {
      version: CURRENT_VERSION,
      gamepadConfig: GamepadTypeUtils.getDefaultGamepadConfig(),
      projectId: '',
    };
  }
  return projectInfo;
}

export async function updateProjectGamepadConfig(
    storage: commonStorage.Storage, project: Project, gamepadConfig: GamepadConfig): Promise<void> {
  project.projectInfo.gamepadConfig = gamepadConfig;
  await saveProjectInfo(storage, project.projectName, project.projectInfo);
}
