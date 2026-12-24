// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as Antd from 'antd';
import { UploadOutlined, DownloadOutlined } from '@ant-design/icons';
import * as I18Next from 'react-i18next';
import * as React from 'react';
import * as commonStorage from '../storage/common_storage';
import * as storageNames from '../storage/names';
import * as storageProject from '../storage/project';
import ProjectNameComponent from './ProjectNameComponent';
import { getProjectErrorMessage } from './project_error_message';
import ManageTable from './ManageTable';
import UploadConflictDialog, { useCreateUploadedVersion } from './UploadConflictDialog';
import { useCreateVersionPrompt } from './CreateVersionPrompt';

/** Props for the ProjectManageModal component. */
interface ProjectManageModalProps {
  isOpen: boolean;
  noProjects: boolean;
  onCancel: () => void;
  currentProject: storageProject.Project | null;
  setCurrentProject: (project: storageProject.Project | null) => void;
  setAlertErrorMessage: (message: string) => void;
  storage: commonStorage.Storage | null;
}

type ProjectRecord = {
  name: string,
};

/** An uploaded project that can't be saved with the name of its file. */
interface UploadToName {
  /** The name of the file, without the extension. */
  preferredName: string;
  files: {[fileName: string]: string};
}

/** Modal width in pixels. */
const MODAL_WIDTH = 800;

/** Default copy suffix for project names. */
const COPY_SUFFIX = 'Copy';

/** Alert margin bottom in pixels. */
const ALERT_MARGIN_BOTTOM = 16;

/** Border radius for styled containers. */
const CONTAINER_BORDER_RADIUS = '6px';

/** Container padding in pixels. */
const CONTAINER_PADDING = '12px';

/**
 * Modal component for managing projects.
 * Provides functionality to create, rename, copy, delete, and select projects.
 */
export default function ProjectManageModal(props: ProjectManageModalProps): React.JSX.Element {
  const {t} = I18Next.useTranslation();
  // useCreateUploadedVersion returns a function that creates a version for an uploaded project, 
  // which is used after uploading a project to ensure versioning is handled correctly.
  const createUploadedVersion = useCreateUploadedVersion();
  const { askToCreateVersion, createVersionPrompt } =
      useCreateVersionPrompt(props.setAlertErrorMessage);
  const { token } = Antd.theme.useToken();
  const [messageApi, messageContextHolder] = Antd.message.useMessage();
  const [allProjectNames, setAllProjectNames] = React.useState<string[]>([]);
  const [allProjectRecords, setAllProjectRecords] = React.useState<ProjectRecord[]>([]);
  const [newItemName, setNewItemName] = React.useState('');
  const [currentRecord, setCurrentRecord] = React.useState<ProjectRecord | null>(null);
  const [renameModalOpen, setRenameModalOpen] = React.useState(false);
  const [name, setName] = React.useState('');
  const [copyModalOpen, setCopyModalOpen] = React.useState(false);
  const [conflictOpen, setConflictOpen] = React.useState(false);
  const [conflictExistingName, setConflictExistingName] = React.useState('');
  const [conflictUploadedFiles, setConflictUploadedFiles] = React.useState<{[fileName: string]: string}>({});
  const [conflictPreferredName, setConflictPreferredName] = React.useState('');
  // The upload that is waiting for the user to enter a name for the project, or null.
  const [uploadToName, setUploadToName] = React.useState<UploadToName | null>(null);
  const [uploadName, setUploadName] = React.useState('');
  const [uploading, setUploading] = React.useState(false);

  /**
   * Makes the project the current project, and dismisses the error alert, which could be about a
   * project that couldn't be opened.
   */
  const openProject = (project: storageProject.Project): void => {
    props.setAlertErrorMessage('');
    props.setCurrentProject(project);
  };

  /**
   * Closes the modal without opening a project, and dismisses the error alert, which could be
   * about a project that couldn't be opened.
   */
  const handleCancel = (): void => {
    props.setAlertErrorMessage('');
    props.onCancel();
  };

  /** Loads project names from storage and sorts them alphabetically. */
  const loadProjectNames = async (storage: commonStorage.Storage): Promise<void> => {
    const projectNames = await storageProject.listProjectNames(storage);
    projectNames.sort();
    setAllProjectNames(projectNames);

    const projectRecords: ProjectRecord[] = [];
    projectNames.forEach(projectName => {
      projectRecords.push({
        name: projectName,
      });
    });
    setAllProjectRecords(projectRecords);

    if (projectNames.length > 0 && props.noProjects) {
      // Set the first project as the current project
      try {
        const project = await storageProject.fetchProject(storage, projectNames[0]);
        openProject(project);
        props.onCancel(); // Close the modal after selecting
      } catch (e) {
        console.error('Failed to open project:', e);
        props.setAlertErrorMessage(getProjectErrorMessage(t, e, 'FAILED_TO_OPEN_PROJECT'));
      }
    }
  };

  /** Returns true if the name is a valid project name that isn't already used. */
  const isAvailableProjectName = (projectName: string): boolean => {
    return storageNames.isValidClassName(projectName.trim()) &&
        !allProjectNames.includes(projectName.trim());
  };

  /** Handles renaming a project. */
  const handleRename = async (origProjectName: string, newProjectName: string): Promise<void> => {
    if (!props.storage) {
      return;
    }

    try {
      await storageProject.renameProject(
          props.storage,
          origProjectName,
          newProjectName
      );
      await loadProjectNames(props.storage);
    } catch (error) {
      console.error('Error renaming project:', error);
      props.setAlertErrorMessage(t('FAILED_TO_RENAME_PROJECT'));
    }

    setRenameModalOpen(false);
  };

  /** Handles copying a project. */
  const handleCopy = async (origProjectName: string, newProjectName: string): Promise<void> => {
    if (!props.storage) {
      return;
    }

    try {
      await storageProject.copyProject(
          props.storage,
          origProjectName,
          newProjectName
      );
      await loadProjectNames(props.storage);
    } catch (error) {
      console.error('Error copying project:', error);
      props.setAlertErrorMessage(t('FAILED_TO_COPY_PROJECT'));
    }

    setCopyModalOpen(false);
  };

  /** Handles adding a new project. */
  const handleAddNewItem = async (): Promise<void> => {
    const newProjectName = newItemName.trim();
    if (!newProjectName || !props.storage) {
      return;
    }

    try {
      await storageProject.createProject(
          props.storage,
          newProjectName
      );
    } catch (e) {
      console.error('Failed to create a new project:', e);
      props.setAlertErrorMessage(t('FAILED_TO_CREATE_PROJECT'));
    }

    setNewItemName('');
    await loadProjectNames(props.storage);
    handleSelectProject({ name: newProjectName });
  };

  /** Handles project deletion with proper cleanup. */
  const handleDeleteProject = async (projectToDelete: ProjectRecord): Promise<void> => {
    if (!props.storage) {
      return;
    }

    const updatedProjectNames = allProjectNames.filter(projectName => projectName !== projectToDelete.name);
    setAllProjectNames(updatedProjectNames);
    const updatedProjectRecords = allProjectRecords.filter((r) => r.name !== projectToDelete.name);
    setAllProjectRecords(updatedProjectRecords);

    let projectToSelect: storageProject.Project | null = null;
    if (props.currentProject && props.currentProject.projectName === projectToDelete.name) {
      // Find another project to set as current, skipping any that can't be opened (for example,
      // because they are from a newer version of Blocks).
      for (const projectName of allProjectNames) {
        if (projectName !== projectToDelete.name) {
          try {
            projectToSelect = await storageProject.fetchProject(props.storage, projectName);
            break;
          } catch (e) {
            console.error(`Failed to open project ${projectName}:`, e);
          }
        }
      }
    }

    try {
      await storageProject.deleteProject(props.storage, projectToDelete.name);
    } catch (e) {
      console.error('Failed to delete the project:', e);
      props.setAlertErrorMessage(t('FAILED_TO_DELETE_PROJECT'));
    }

    if (projectToSelect) {
      props.setCurrentProject(projectToSelect);
    }
  };

  /** Handles project selection. */
  const handleSelectProject = async (projectRecord: ProjectRecord): Promise<void> => {
    if (!props.storage) {
      return;
    }

    let project: storageProject.Project;
    try {
      project = await storageProject.fetchProject(props.storage, projectRecord.name);
    } catch (e) {
      console.error('Failed to open project:', e);
      props.setAlertErrorMessage(getProjectErrorMessage(t, e, 'FAILED_TO_OPEN_PROJECT'));
      return;
    }
    openProject(project);
    props.onCancel();
  };

  /** Opens the rename modal for a specific project. */
  const openRenameModal = (record: ProjectRecord): void => {
    setCurrentRecord(record);
    setName(record.name);
    setRenameModalOpen(true);
  };

  /** Opens the copy modal for a specific project. */
  const openCopyModal = (record: ProjectRecord): void => {
    setCurrentRecord(record);
    setName(record.name + COPY_SUFFIX);
    setCopyModalOpen(true);
  };

  /** Gets the rename modal title. */
  const getRenameModalTitle = (): string => {
    return `${t('RENAME_PROJECT')}: ${currentRecord ? currentRecord.name : ''}`;
  };

  /** Gets the copy modal title. */
  const getCopyModalTitle = (): string => {
    return `${t('COPY_PROJECT')}: ${currentRecord ? currentRecord.name : ''}`;
  };

  /** Creates the container style object. */
  const getContainerStyle = (): React.CSSProperties => ({
    marginBottom: ALERT_MARGIN_BOTTOM,
    border: `1px solid ${token.colorBorder}`,
    borderRadius: CONTAINER_BORDER_RADIUS,
    padding: CONTAINER_PADDING,
  });

  /** Creates the alert style object. */
  const getAlertStyle = (): React.CSSProperties => ({
    marginBottom: ALERT_MARGIN_BOTTOM,
  });

  /** Handles downloading the current project as a json file. */
  const handleDownload = async (): Promise<void> => {
    if (!props.currentProject || !props.storage) {
      return;
    }
    if (!await askToCreateVersion(props.storage, props.currentProject.projectName, 'download')) {
      return;
    }
    try {
      const blobUrl = await storageProject.downloadProject(props.storage, props.currentProject.projectName);
      const filename = props.currentProject.projectName + storageNames.UPLOAD_DOWNLOAD_FILE_EXTENSION;
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    } catch (error) {
      console.error('Failed to download project:', error);
      props.setAlertErrorMessage(t('DOWNLOAD_FAILED'));
    }
  };

  /** Returns an unused, valid project name that is similar to the name of an uploaded file. */
  const suggestUploadName = (preferredName: string): string => {
    const validName = storageNames.makeValidProjectName(preferredName);
    const match = validName.match(/^(.+?)(\d+)$/);
    if (match && allProjectNames.includes(validName)) {
      // The name already ends with a number, so increment it instead of adding another one.
      const baseName = match[1];
      let num = parseInt(match[2], 10) + 1;
      while (allProjectNames.includes(baseName + num)) num++;
      return baseName + num;
    }
    return storageNames.makeUniqueName(validName, allProjectNames);
  };

  /** Asks the user for the name to save an uploaded project with. */
  const openUploadNameModal = (
      preferredName: string, files: {[fileName: string]: string}): void => {
    setUploadName(suggestUploadName(preferredName));
    setUploadToName({ preferredName, files });
  };

  /** Saves the uploaded files as a new project, and opens it. */
  const uploadAsProject = async (
      projectName: string, files: {[fileName: string]: string}): Promise<void> => {
    if (!props.storage) return;
    try {
      await storageProject.uploadProjectFiles(props.storage, projectName, files);
      await createUploadedVersion(props.storage, projectName);
      await loadProjectNames(props.storage);
      const project = await storageProject.fetchProject(props.storage, projectName);
      openProject(project);
      messageApi.success(t('UPLOAD_SUCCESS', { projectName }));
      props.onCancel();
    } catch (error) {
      console.error('Error uploading file:', error);
      props.setAlertErrorMessage(t('UPLOAD_FAILED'));
    }
  };

  /** Handles uploading a project with the name that the user entered. */
  const handleUploadWithName = async (): Promise<void> => {
    if (!uploadToName || !isAvailableProjectName(uploadName) || uploading) {
      return;
    }
    setUploading(true);
    await uploadAsProject(uploadName.trim(), uploadToName.files);
    setUploading(false);
    setUploadToName(null);
  };

  /** Returns the message that says why the uploaded project needs a different name. */
  const getUploadNameMessage = (preferredName: string): string => {
    return storageNames.isValidClassName(preferredName) ?
      t('PROJECT_NAME_EXISTS', { projectName: preferredName }) :
      t('INVALID_CLASS_NAME', { name: preferredName });
  };

  /** Handles uploading a previously downloaded project file. */
  const handleUpload = (): void => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = storageNames.UPLOAD_DOWNLOAD_FILE_EXTENSION;

    input.onchange = async (e: Event) => {
      const target = e.target as HTMLInputElement;
      const file = target.files?.[0];
      if (!file) return;

      if (!file.name.endsWith(storageNames.UPLOAD_DOWNLOAD_FILE_EXTENSION)) {
        props.setAlertErrorMessage(t('UPLOAD_FILE_NOT_BLOCKS', { filename: file.name }));
        return;
      }

      try {
        const reader = new FileReader();
        reader.onload = async (event) => {
          if (!event.target || !props.storage) return;

          const dataUrl = event.target.result as string;
          const preferredName = file.name.substring(
            0, file.name.length - storageNames.UPLOAD_DOWNLOAD_FILE_EXTENSION.length);

          // Parse and validate the uploaded files upfront.
          let uploadedFiles: {[fileName: string]: string};
          try {
            uploadedFiles = await storageProject.getUploadedFiles(dataUrl, preferredName);
          } catch (error) {
            console.error('Error parsing uploaded file:', error);
            props.setAlertErrorMessage(getProjectErrorMessage(t, error, 'UPLOAD_FAILED'));
            return;
          }

          // Check if the uploaded project's ID already exists locally.
          const uploadedProjectId = await storageProject.peekUploadedProjectId(dataUrl);
          if (uploadedProjectId) {
            const matchingName = await storageProject.findProjectNameByProjectId(
                props.storage, uploadedProjectId);
            if (matchingName) {
              setConflictUploadedFiles(uploadedFiles);
              setConflictExistingName(matchingName);
              setConflictPreferredName(preferredName);
              setConflictOpen(true);
              return;
            }
          }

          // No projectId conflict. Ask for a name if the file name isn't a valid name (for example,
          // because the browser added ' (1)' to it) or is the name of an existing project.
          if (!storageNames.isValidClassName(preferredName) ||
              allProjectNames.includes(preferredName)) {
            openUploadNameModal(preferredName, uploadedFiles);
          } else {
            await uploadAsProject(preferredName, uploadedFiles);
          }
        };
        reader.onerror = () => {
          props.setAlertErrorMessage(t('UPLOAD_FAILED'));
        };
        reader.readAsDataURL(file);
      } catch (error) {
        console.error('Error handling upload:', error);
        props.setAlertErrorMessage(t('UPLOAD_FAILED'));
      }
    };

    input.click();
  };

  /** Handles completion of the upload conflict dialog. */
  const handleConflictComplete = async (projectName: string): Promise<void> => {
    if (!props.storage) return;
    setConflictOpen(false);
    await loadProjectNames(props.storage);
    const project = await storageProject.fetchProject(props.storage, projectName);
    openProject(project);
    messageApi.success(t('UPLOAD_SUCCESS', { projectName }));
    props.onCancel();
  };

  // Load project names when storage becomes available or modal opens
  React.useEffect(() => {
    if (props.storage && props.isOpen) {
      loadProjectNames(props.storage);
    }
  }, [props.storage, props.isOpen]);

  return (
    <>
      {messageContextHolder}
      {createVersionPrompt}
      {conflictOpen && props.storage && (
        <UploadConflictDialog
          isOpen={conflictOpen}
          existingProjectName={conflictExistingName}
          uploadedFiles={conflictUploadedFiles}
          preferredName={conflictPreferredName}
          allProjectNames={allProjectNames}
          storage={props.storage}
          setAlertErrorMessage={props.setAlertErrorMessage}
          onComplete={handleConflictComplete}
          onNewProjectNameNeeded={(files) => {
            setConflictOpen(false);
            openUploadNameModal(conflictPreferredName, files);
          }}
          onCancel={() => setConflictOpen(false)}
        />
      )}
      <Antd.Modal
        title={uploadToName && storageNames.isValidClassName(uploadToName.preferredName) ?
          t('PROJECT_NAME_CONFLICT') : t('UPLOAD_PROJECT')}
        open={uploadToName !== null}
        onCancel={() => setUploadToName(null)}
        onOk={handleUploadWithName}
        okText={t('UPLOAD')}
        okButtonProps={{ disabled: !isAvailableProjectName(uploadName) }}
        cancelText={t('CANCEL')}
        confirmLoading={uploading}
      >
        {uploadToName && (
          <>
            <Antd.Alert
              title={getUploadNameMessage(uploadToName.preferredName)}
              type="warning"
              showIcon
              style={getAlertStyle()}
            />
            <ProjectNameComponent
              newItemName={uploadName}
              setNewItemName={setUploadName}
              onAddNewItem={handleUploadWithName}
              projectNames={allProjectNames}
            />
          </>
        )}
      </Antd.Modal>

      <Antd.Modal
        title={getRenameModalTitle()}
        open={renameModalOpen}
        onCancel={() => setRenameModalOpen(false)}
        onOk={() => {
          if (currentRecord) {
            handleRename(currentRecord.name, name.trim());
          }
        }}
        okText={t('RENAME')}
        okButtonProps={{ disabled: !isAvailableProjectName(name) }}
        cancelText={t('CANCEL')}
      >
        {currentRecord && (
          <ProjectNameComponent
            newItemName={name}
            setNewItemName={setName}
            onAddNewItem={() => {
              if (currentRecord) {
                handleRename(currentRecord.name, name.trim());
              }
            }}
            projectNames={allProjectNames}
          />
        )}
      </Antd.Modal>

      <Antd.Modal
        title={getCopyModalTitle()}
        open={copyModalOpen}
        onCancel={() => setCopyModalOpen(false)}
        onOk={() => {
          if (currentRecord) {
            handleCopy(currentRecord.name, name.trim());
          }
        }}
        okText={t('COPY')}
        okButtonProps={{ disabled: !isAvailableProjectName(name) }}
        cancelText={t('CANCEL')}
      >
        {currentRecord && (
          <ProjectNameComponent
            newItemName={name}
            setNewItemName={setName}
            onAddNewItem={() => {
              if (currentRecord) {
                handleCopy(currentRecord.name, name.trim());
              }
            }}
            projectNames={allProjectNames}
          />
        )}
      </Antd.Modal>

      <Antd.Modal
        title={t('PROJECT_MANAGEMENT')}
        open={props.isOpen}
        onCancel={handleCancel}
        footer={null}
        width={MODAL_WIDTH}
      >
        {props.noProjects && (
          <Antd.Alert
            title={t('NO_PROJECTS_FOUND')}
            description={t('CREATE_PROJECT_TO_START')}
            type="info"
            showIcon
            style={getAlertStyle()}
          />
        )}
        {props.noProjects && (
          <div style={{ textAlign: 'center', marginBottom: '16px' }}>
            <Antd.Button
              type="primary"
              icon={<UploadOutlined />}
              onClick={handleUpload}
            >
              {t('UPLOAD_PROJECT')}
            </Antd.Button>
          </div>
        )}
        {props.noProjects && (
          <Antd.Divider>{t('OR')}</Antd.Divider>
        )}
        {!props.noProjects && (
          <ManageTable
            textOnEmpty={t('NO_PROJECTS_FOUND')}
            records={allProjectRecords}
            showDelete={allProjectRecords.length > 1}
            deleteDialogTitle="DELETE_PROJECT_CONFIRM"
            onSelect={(record) => handleSelectProject(record)}
            onRename={(record) => openRenameModal(record)}
            onCopy={(record) => openCopyModal(record)}
            onDelete={(record) => handleDeleteProject(record)}
          />
        )}
        {!props.noProjects && <br />}
        {!props.noProjects && (
          <div style={{ marginBottom: '8px', display: 'flex', gap: '8px' }}>
            <Antd.Button
              icon={<UploadOutlined />}
              onClick={handleUpload}
            >
              {t('UPLOAD_PROJECT')}
            </Antd.Button>
            <Antd.Button
              icon={<DownloadOutlined />}
              onClick={handleDownload}
              disabled={!props.currentProject}
            >
              {t('DOWNLOAD_CURRENT_PROJECT')}
            </Antd.Button>
          </div>
        )}
        <h4 style={{margin: '0 0 8px 0'}}>
          {t('CREATE_NEW', { type: t('PROJECT') })}
        </h4>
        <div style={getContainerStyle()}>
          <ProjectNameComponent
            newItemName={newItemName}
            setNewItemName={setNewItemName}
            onAddNewItem={handleAddNewItem}
            projectNames={allProjectNames}
            showCreateButton={true}
          />
        </div>
      </Antd.Modal>
    </>
  );
}
