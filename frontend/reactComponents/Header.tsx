// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as Antd from 'antd';
import * as commonStorage from '../storage/common_storage';
import * as storageNames from '../storage/names';
import * as storageProject from '../storage/project';
import * as createPythonFiles from '../storage/create_python_files';
import * as missingComponentClasses from '../blocks/utils/missing_component_classes';
import * as missingLibraries from '../blocks/utils/missing_libraries';
import * as portConflicts from '../blocks/utils/port_conflicts';
import * as stepsNeverStarted from '../blocks/utils/steps_never_started';
import * as serverSideStorage from '../storage/server_side_storage';
import { isDebugMode } from '../debug';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useAutosave } from './AutosaveManager';
import lightFIRSTLogo from '../assets/FIRST_HorzRGB.png';
import darkFIRSTLogo from '../assets/FIRST_HorzRGB_reverse.png';
import ProjectNameComponent from './ProjectNameComponent';
import { useCreateVersionPrompt } from './CreateVersionPrompt';
import { DownloadOutlined, PlaySquareOutlined } from '@ant-design/icons';

/** Function type for setting string values. */
type StringFunction = (input: string) => void;

/** Props for the Header component. */
interface HeaderProps {
  alertErrorMessage: string;
  setAlertErrorMessage: StringFunction;
  project: storageProject.Project | null;
  storage: commonStorage.Storage | null;
  setProject: (project: storageProject.Project | null) => void;
  saveCurrentTab: () => Promise<void>;
}

/** Height of the logo image in pixels. */
const LOGO_HEIGHT = '30px';

/** Font weight for the main title. */
const TITLE_FONT_WEIGHT = 1000;

/** Font size for text elements. */
const TEXT_FONT_SIZE = '20px';

/** Left padding for text elements. */
const TEXT_PADDING_LEFT = 20;

/**
 * Header component that displays the application logo, title, current project,
 * and any error messages.
 */
export default function Header(props: HeaderProps): React.JSX.Element {
  const { token } = Antd.theme.useToken();
  const { t } = useTranslation();
  const autosave = useAutosave();

  const isDarkTheme = token.colorBgLayout === '#000000';

  const [renameModalOpen, setRenameModalOpen] = React.useState(false);
  const [newName, setNewName] = React.useState('');
  const [allProjectNames, setAllProjectNames] = React.useState<string[]>([]);
  const [deployModalOpen, setDeployModalOpen] = React.useState<boolean>(false);
  const [deployElapsed, setDeployElapsed] = React.useState<number>(0);
  const [deployStatus, setDeployStatus] = React.useState<'deploying' | 'success' | 'error'>('deploying');
  const [deployError, setDeployError] = React.useState<string>('');
  const deployIntervalRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const [modal, modalContextHolder] = Antd.Modal.useModal();
  const { askToCreateVersion, createVersionPrompt } =
      useCreateVersionPrompt(props.setAlertErrorMessage);

  // Server side storage is only used when the backend is available, and deploying requires it.
  const backendAvailable = props.storage instanceof serverSideStorage.ServerSideStorage;
  // In debug mode, a download button lets the zip of Python files be downloaded.
  const debugMode = React.useMemo(() => isDebugMode(), []);

  /** Opens the rename modal and loads existing project names. */
  const openRenameModal = async (): Promise<void> => {
    if (!props.project || !props.storage) {
      return;
    }
    const names = await storageProject.listProjectNames(props.storage);
    names.sort();
    setAllProjectNames(names);
    setNewName(props.project.projectName);
    setRenameModalOpen(true);
  };

  /**
   * Returns true if the project can be renamed to the name that was entered. The project's current
   * name is allowed, since it just closes the modal.
   */
  const isNewNameValid = (): boolean => {
    const trimmed = newName.trim();
    return trimmed === props.project?.projectName ||
        (storageNames.isValidClassName(trimmed) && !allProjectNames.includes(trimmed));
  };

  /** Handles confirming the rename. */
  const handleRename = async (): Promise<void> => {
    if (!props.project || !props.storage) {
      return;
    }
    const trimmed = newName.trim();
    if (!trimmed || trimmed === props.project.projectName) {
      setRenameModalOpen(false);
      return;
    }
    try {
      await storageProject.renameProject(props.storage, props.project.projectName, trimmed);
      const updated = await storageProject.fetchProject(props.storage, trimmed);
      props.setProject(updated);
    } catch (error) {
      console.error('Error renaming project:', error);
      props.setAlertErrorMessage(t('FAILED_TO_RENAME_PROJECT'));
    }
    setRenameModalOpen(false);
  };

  /**
   * Asks the user whether to deploy (or download) anyway when more than one component or
   * mechanism is using the same hardware port. Returns true if the deploy should continue.
   */
  const confirmPortConflicts = (
      conflicts: portConflicts.PortConflict[], forDownload: boolean): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      modal.confirm({
        title: t('PORT_CONFLICT_TITLE'),
        content: (
          <div>
            <div>{t('PORT_CONFLICT_MESSAGE')}</div>
            <ul>
              {conflicts.map((conflict) => (
                <li key={conflict.portLabel}>
                  <b>{conflict.portLabel}</b>: {conflict.owners.join(', ')}
                </li>
              ))}
            </ul>
          </div>
        ),
        okText: forDownload ? t('DOWNLOAD') : t('DEPLOY_ANYWAY'),
        cancelText: t('CANCEL'),
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });
  };

  /**
   * Asks the user whether to deploy (or download) anyway when there are steps that can never
   * start, because no start steps block refers to them. Returns true if the deploy should continue.
   */
  const confirmStepsNeverStarted = (
      neverStarted: stepsNeverStarted.StepsNeverStarted[], forDownload: boolean): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      modal.confirm({
        title: t('STEPS_NEVER_STARTED_TITLE'),
        content: (
          <div>
            <div>{t('STEPS_NEVER_STARTED_MESSAGE')}</div>
            <ul>
              {neverStarted.map((module) => (
                <li key={module.moduleName}>
                  <b>{module.moduleName}</b>: {module.stepsNames.join(', ')}
                </li>
              ))}
            </ul>
          </div>
        ),
        okText: forDownload ? t('DOWNLOAD') : t('DEPLOY_ANYWAY'),
        cancelText: t('CANCEL'),
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });
  };

  /**
   * Tells the user that the project can't be deployed because it uses component classes that
   * don't exist, for example because the library they come from isn't installed.
   */
  const showMissingComponentClasses = (
      missing: missingComponentClasses.MissingComponentClass[]): void => {
    modal.error({
      title: t('MISSING_COMPONENT_CLASSES_TITLE'),
      content: (
        <div>
          <div>{t('MISSING_COMPONENT_CLASSES_MESSAGE')}</div>
          <ul>
            {missing.map((missingClass) => (
              <li key={missingClass.className}>
                <b>{missingClass.className}</b>
                {missingClass.library && (
                  <> {t('MISSING_COMPONENT_CLASS_LIBRARY', {
                    libraryName: missingClass.library.name,
                    libraryVersion: missingClass.library.version,
                  })}</>
                )}
                : {missingClass.moduleNames.join(', ')}
              </li>
            ))}
          </ul>
        </div>
      ),
      okText: t('OK'),
    });
  };

  /**
   * Tells the user that the project can't be deployed because it has blocks from libraries that
   * aren't installed.
   */
  const showMissingLibraries = (missing: missingLibraries.MissingLibrary[]): void => {
    modal.error({
      title: t('MISSING_LIBRARIES_TITLE'),
      content: (
        <div>
          <div>{t('MISSING_LIBRARIES_DEPLOY_MESSAGE')}</div>
          <ul>
            {missing.map((missingLibrary) => (
              <li key={missingLibrary.library.name + '@' + missingLibrary.library.version}>
                <b>{t('MISSING_LIBRARY', {
                  libraryName: missingLibrary.library.name,
                  libraryVersion: missingLibrary.library.version,
                })}</b>: {missingLibrary.moduleClassNames.join(', ')}
              </li>
            ))}
          </ul>
        </div>
      ),
      okText: t('OK'),
    });
  };

  /** Downloads the generated Python files as a zip. */
  const downloadZip = async (
      project: storageProject.Project, storage: commonStorage.Storage): Promise<void> => {
    const blobUrl = await createPythonFiles.producePythonProjectBlob(project, storage);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = `${project.projectName}.zip`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(blobUrl);
  };

  /**
   * Saves the current tab and checks that the project can be deployed (or downloaded).
   * Returns true if it should continue.
   */
  const checkBeforeDeploy = async (
      project: storageProject.Project,
      storage: commonStorage.Storage,
      forDownload: boolean): Promise<boolean> => {
    const failedMessage = forDownload ? t('DOWNLOAD_ZIP_FAILED') : t('DEPLOY_FAILED');

    try {
      await props.saveCurrentTab();
    } catch (error) {
      console.error('Failed to save before deploy:', error);
      props.setAlertErrorMessage(failedMessage);
      return false;
    }

    // The generated code can't run if it uses libraries that aren't installed.
    try {
      const missing = await missingLibraries.findProjectMissingLibraries(project, storage);
      if (missing.length > 0) {
        showMissingLibraries(missing);
        return false;
      }
    } catch (error) {
      console.error('Failed to check for missing libraries:', error);
      props.setAlertErrorMessage(failedMessage);
      return false;
    }

    // The generated code can't run if it uses component classes that don't exist, including ones
    // in blocks that were saved without the library they come from.
    try {
      const missing = await missingComponentClasses.findProjectMissingComponentClasses(
          project, storage);
      if (missing.length > 0) {
        showMissingComponentClasses(missing);
        return false;
      }
    } catch (error) {
      console.error('Failed to check for missing component classes:', error);
      props.setAlertErrorMessage(failedMessage);
      return false;
    }

    try {
      const conflicts = await portConflicts.findRobotPortConflicts(project, storage);
      if (conflicts.length > 0 && !await confirmPortConflicts(conflicts, forDownload)) {
        return false;
      }
    } catch (error) {
      // Not being able to check the ports shouldn't stop the user from deploying.
      console.error('Failed to check for duplicate ports:', error);
    }

    try {
      const neverStarted = await stepsNeverStarted.findProjectStepsNeverStarted(project, storage);
      if (neverStarted.length > 0 && !await confirmStepsNeverStarted(neverStarted, forDownload)) {
        return false;
      }
    } catch (error) {
      // Not being able to check the steps shouldn't stop the user from deploying.
      console.error('Failed to check for steps that can never start:', error);
    }
    return true;
  };

  /** Debug only: handles the download action to download the generated Python files as a zip. */
  const handleDownload = async (): Promise<void> => {
    if (!props.project) {
      props.setAlertErrorMessage(t('NO_PROJECT_SELECTED'));
      return;
    }
    if (!props.storage) {
      return;
    }
    if (!await checkBeforeDeploy(props.project, props.storage, true)) {
      return;
    }
    try {
      await downloadZip(props.project, props.storage);
    } catch (error) {
      console.error('Failed to download project zip:', error);
      props.setAlertErrorMessage(t('DOWNLOAD_ZIP_FAILED'));
    }
  };

  /** Handles the deploy action to generate and send Python files to the robot. */
  const handleDeploy = async (): Promise<void> => {
    if (!props.project) {
      props.setAlertErrorMessage(t('NO_PROJECT_SELECTED'));
      return;
    }
    if (!props.storage || !backendAvailable) {
      return;
    }

    // Save and check the project before showing the deploy progress modal, so that the user
    // can cancel the deploy without ever seeing it.
    if (!await checkBeforeDeploy(props.project, props.storage, false)) {
      return;
    }
    if (!await askToCreateVersion(props.storage, props.project.projectName, 'deploy')) {
      return;
    }

    setDeployElapsed(0);
    setDeployStatus('deploying');
    setDeployError('');
    setDeployModalOpen(true);

    deployIntervalRef.current = setInterval(() => {
      setDeployElapsed((prev) => prev + 1);
    }, 1000);

    const stopTimer = () => {
      if (deployIntervalRef.current !== null) {
        clearInterval(deployIntervalRef.current);
        deployIntervalRef.current = null;
      }
    };

    try {
      const blobUrl = await createPythonFiles.producePythonProjectBlob(props.project, props.storage);

      const response = await fetch(blobUrl);
      const blob = await response.blob();

      const formData = new FormData();
      formData.append('file', blob, `${props.project.projectName}.zip`);

      const deployResponse = await fetch('/deploy', {
        method: 'POST',
        body: formData,
      });

      if (!deployResponse.ok) {
        throw new Error('Deploy to server failed');
      }

      await deployResponse.json();
      URL.revokeObjectURL(blobUrl);

      stopTimer();
      setDeployStatus('success');
      setTimeout(() => setDeployModalOpen(false), 2000);
    } catch (error) {
      console.error('Failed to deploy project:', error);
      stopTimer();
      setDeployStatus('error');
      setDeployError(t('DEPLOY_FAILED'));
    }
  };

  /** Handles clearing the error message. */
  const handleClearError = (): void => {
    props.setAlertErrorMessage('');
  };

  /** Renders the error alert if there is an error message. */
  const renderErrorAlert = (): React.JSX.Element | null => {
    if (props.alertErrorMessage === '') {
      return null;
    }

    return (
      <Antd.Alert
        type="error"
        title={props.alertErrorMessage}
        closable={{ closeIcon: true, onClose: handleClearError }}
        style={{ whiteSpace: 'pre-line' }}
      />
    );
  };

  /** Gets the project name or fallback text. */
  const getProjectName = (): string => {
    return props.project?.projectName || t('NO_PROJECT_SELECTED');
  };

  const getFIRSTLogo = () => {
    return <img height={LOGO_HEIGHT} style={{objectFit: 'contain'}} 
        src={isDarkTheme ? darkFIRSTLogo : lightFIRSTLogo} alt="FIRST Logo" />;
  }

  /** Renders the unsaved changes indicator. */
  const renderUnsavedIndicator = (): React.JSX.Element | null => {
    if (!autosave.hasUnsavedChanges) {
      return null;
    }

    return (
      <Antd.Typography.Text
        style={{
          marginLeft: 8,
          fontSize: TEXT_FONT_SIZE,
          color: token.colorWarning,
          fontStyle: 'italic',
        }}
      >
        *
      </Antd.Typography.Text>
    );
  };

  return (
    <Antd.Flex vertical>
      <Antd.Modal
        title={`${t('RENAME_PROJECT')}: ${props.project?.projectName ?? ''}`}
        open={renameModalOpen}
        onCancel={() => setRenameModalOpen(false)}
        onOk={handleRename}
        okButtonProps={{ disabled: !isNewNameValid() }}
        okText={t('RENAME')}
        cancelText={t('CANCEL')}
      >
        <ProjectNameComponent
          newItemName={newName}
          setNewItemName={setNewName}
          onAddNewItem={handleRename}
          projectNames={allProjectNames.filter(n => n !== props.project?.projectName)}
        />
      </Antd.Modal>
      <Antd.Flex style={{alignItems: 'center'}}>
        {getFIRSTLogo()}
        <Antd.Typography
          style={{
            paddingLeft: TEXT_PADDING_LEFT,
            fontSize: TEXT_FONT_SIZE,
            fontWeight: TITLE_FONT_WEIGHT,
          }}
        >
          {t("BLOCKS")}
        </Antd.Typography>
        <Antd.Typography
          data-tour="project-name"
          style={{
            paddingLeft: TEXT_PADDING_LEFT,
            fontSize: TEXT_FONT_SIZE,
            fontWeight: 'normal',
          }}
        >
          {t("PROJECT")}:{' '}
          <span
            onClick={props.project ? openRenameModal : undefined}
            style={{ cursor: props.project ? 'pointer' : 'default' }}
          >
            {getProjectName()}
          </span>
          {renderUnsavedIndicator()}
        </Antd.Typography>
        {renderErrorAlert()}
        <Antd.Flex gap="small" style={{ marginLeft: 'auto' }}>
          {debugMode && (
            <Antd.Tooltip title={t('DOWNLOAD_ZIP')}>
              <Antd.Button
                size="large"
                icon={<DownloadOutlined />}
                onClick={handleDownload}
              >
                {t('DOWNLOAD')}
              </Antd.Button>
            </Antd.Tooltip>
          )}
          <Antd.Tooltip title={backendAvailable ? t('DEPLOY_ON_ROBOT') : t('DEPLOY_REQUIRES_BACKEND')}>
            <Antd.Button
              data-tour="deploy-button"
              type="primary"
              size="large"
              icon={<PlaySquareOutlined />}
              onClick={handleDeploy}
              disabled={!backendAvailable}
            >
              {t('DEPLOY')}
            </Antd.Button>
          </Antd.Tooltip>
        </Antd.Flex>
      </Antd.Flex>
      <Antd.Modal
        open={deployModalOpen}
        closable={deployStatus === 'error'}
        onCancel={() => setDeployModalOpen(false)}
        footer={deployStatus === 'error' ? (
          <Antd.Button onClick={() => setDeployModalOpen(false)}>
            {t('OK')}
          </Antd.Button>
        ) : null}
        title={t('DEPLOY')}
        mask={{ closable: false }}
      >
        <div style={{textAlign: 'center', padding: '16px 0'}}>
          {deployStatus === 'deploying' && (
            <>
              <Antd.Spin size="large" />
              <div style={{marginTop: 16, fontSize: 16}}>
                {t('DEPLOY_IN_PROGRESS')}
              </div>
              <div style={{marginTop: 8, color: '#888'}}>
                {t('DEPLOY_ELAPSED', {seconds: deployElapsed})}
              </div>
            </>
          )}
          {deployStatus === 'success' && (
            <div style={{fontSize: 16, color: '#52c41a'}}>
              {t('DEPLOY_SUCCESS')}
            </div>
          )}
          {deployStatus === 'error' && (
            <div style={{fontSize: 16, color: '#ff4d4f'}}>
              {deployError}
            </div>
          )}
        </div>
      </Antd.Modal>
      {modalContextHolder}
      {createVersionPrompt}
    </Antd.Flex>
  );
}