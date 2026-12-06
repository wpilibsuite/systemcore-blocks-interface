// Copyright (c) FIRST and other WPILib contributors.

import type { TFunction } from 'i18next';

import { CURRENT_VERSION, ProjectTooNewError } from '../storage/upgrade_project';

/**
 * Returns the message to show for an error from loading a project. If the project is from a
 * newer version of Blocks, the message says so; otherwise it is the translation of fallbackKey.
 */
export function getProjectErrorMessage(t: TFunction, error: unknown, fallbackKey: string): string {
  if (error instanceof ProjectTooNewError) {
    return t('PROJECT_TOO_NEW', {
      projectName: error.projectName,
      projectVersion: error.projectVersion,
      appVersion: CURRENT_VERSION,
    });
  }
  return t(fallbackKey);
}
