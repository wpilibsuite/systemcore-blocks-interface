// Copyright (c) FIRST and other WPILib contributors.

import { beforeAll, describe, expect, test } from 'vitest';
import * as Blockly from 'blockly';
import 'blockly/blocks';
import { pythonGenerator } from 'blockly/python';
import * as semver from 'semver';
import * as customBlocks from '../frontend/blocks/setup_custom_blocks';
import { customTokens } from '../frontend/blocks/tokens';
import { extendedPythonGenerator } from '../frontend/editor/extended_python_generator';
import { MemoryStorage } from '../frontend/storage/memory_storage';
import * as storageNames from '../frontend/storage/names';
import * as storageProject from '../frontend/storage/project';
import { CURRENT_VERSION, ProjectTooNewError } from '../frontend/storage/upgrade_project';

const PROJECT_NAME = 'MyRobot';

/**
 * Returns a version with a newer major, minor, or patch than CURRENT_VERSION. It increments the
 * release part, since semver.inc on a prerelease like 2027.1.0-beta.1 returns its release (2027.1.0)
 * for minor, which has the same major.minor.
 */
function newerVersion(release: semver.ReleaseType): string {
  const current = semver.parse(CURRENT_VERSION)!;
  return semver.inc(`${current.major}.${current.minor}.${current.patch}`, release)!;
}

/** Changes the version in the project's project info file, and returns the file's new content. */
async function setProjectVersion(storage: MemoryStorage, version: string): Promise<string> {
  const projectInfoPath = storageNames.makeProjectInfoPath(PROJECT_NAME);
  const projectInfo = JSON.parse(await storage.fetchFileContentText(projectInfoPath));
  projectInfo.version = version;
  const content = JSON.stringify(projectInfo, null, 2);
  await storage.saveFile(projectInfoPath, content);
  return content;
}

describe('A project from a newer version of Blocks', () => {
  beforeAll(() => {
    Object.assign(Blockly.Msg, customTokens((key: string) => key));
    const forBlock = Object.create(null);
    customBlocks.setup(forBlock);
    Object.assign(pythonGenerator.forBlock, forBlock);
    Object.assign(extendedPythonGenerator.forBlock, pythonGenerator.forBlock);
  });

  test('is not loaded or changed if its minor version is newer', async () => {
    const storage = new MemoryStorage();
    await storageProject.createProject(storage, PROJECT_NAME);
    const newerMinorVersion = newerVersion('minor');
    const projectInfoContent = await setProjectVersion(storage, newerMinorVersion);

    await expect(storageProject.fetchProject(storage, PROJECT_NAME))
        .rejects.toMatchObject({ projectName: PROJECT_NAME, projectVersion: newerMinorVersion });
    await expect(storageProject.fetchProject(storage, PROJECT_NAME))
        .rejects.toThrow(ProjectTooNewError);
    expect(await storage.fetchFileContentText(storageNames.makeProjectInfoPath(PROJECT_NAME)))
        .toBe(projectInfoContent);
  });

  test('is not loaded if its major version is newer', async () => {
    const storage = new MemoryStorage();
    await storageProject.createProject(storage, PROJECT_NAME);
    await setProjectVersion(storage, newerVersion('major'));

    await expect(storageProject.fetchProject(storage, PROJECT_NAME))
        .rejects.toThrow(ProjectTooNewError);
  });

  test('is loaded if only its patch version is newer', async () => {
    const storage = new MemoryStorage();
    await storageProject.createProject(storage, PROJECT_NAME);
    await setProjectVersion(storage, newerVersion('patch'));

    const project = await storageProject.fetchProject(storage, PROJECT_NAME);
    expect(project.projectName).toBe(PROJECT_NAME);
  });

  test('is not created from a sample', async () => {
    const storage = new MemoryStorage();
    await storageProject.createProject(storage, PROJECT_NAME);
    await setProjectVersion(storage, newerVersion('minor'));
    const sampleFiles = await storageProject.fetchProjectFiles(storage, PROJECT_NAME);

    await expect(storageProject.createProjectFromSample(storage, sampleFiles, 'FromSample'))
        .rejects.toThrow(ProjectTooNewError);
    expect(await storageProject.listProjectNames(storage)).toEqual([PROJECT_NAME]);
  });
});
