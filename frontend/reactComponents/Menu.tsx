// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as Antd from 'antd';
import * as React from 'react';
import * as blocksLib from '../libraries/blocks_lib';
import * as commonStorage from '../storage/common_storage';
import * as storageProject from '../storage/project';
import * as userSettings from '../storage/user_settings';
import * as I18Next from 'react-i18next';
import {TabType, TabTypeUtils } from '../types/TabType';

import {
  SettingOutlined,
  FolderOutlined,
  QuestionCircleOutlined,
  InfoCircleOutlined,
  AppstoreOutlined,
  BookOutlined,
  HistoryOutlined
} from '@ant-design/icons';
import FileManageModal from './FileManageModal';
import ProjectManageModal from './ProjectManageModal';
import { getProjectErrorMessage } from './project_error_message';
import AboutDialog from './AboutModal';
import SamplesModal from './SamplesModal';
import VersionsModal from './VersionsModal';

/** Type definition for menu items. */
type MenuItem = Required<Antd.MenuProps>['items'][number];

/** Props for the Menu component. */
export interface MenuProps {
  storage: commonStorage.Storage | null;
  setAlertErrorMessage: (message: string) => void;
  gotoTab: (tabKey: string) => void;
  closeTab: (tabKey: string) => void;
  currentProject: storageProject.Project | null;
  setCurrentProject: (project: storageProject.Project | null) => void;
  switchToProjectAndSelectTab: (project: storageProject.Project, tabKey: string) => void;
  onProjectChanged: () => Promise<void>;
  openSettings: () => void;
  openLibraries: () => void;
  libraries: blocksLib.Library[];
  /**
   * Whether the installed libraries have been loaded. Projects are upgraded when they are fetched,
   * and some upgrades use the libraries, so the most recent project isn't fetched before then.
   */
  librariesLoaded: boolean;
  theme: string;
  renderer: string;
  saveCurrentTab: () => Promise<void>;
  startTour?: () => void;
}

/** Default selected menu keys. */
const DEFAULT_SELECTED_KEYS = ['1'];


/**
 * Creates a menu item with the specified properties.
 */
function getItem(
    label: React.ReactNode,
    key: React.Key,
    icon?: React.ReactNode,
    children?: MenuItem[],
    disabled?: boolean
): MenuItem {
  return {
    key,
    icon,
    children,
    label,
    disabled
  } as MenuItem;
}


/**
 * Generates menu items for a given project.
 */
function getMenuItems(t: (key: string) => string): MenuItem[] {
  return [
    getItem(t('PROJECTS') + '...', 'manageProjects', <FolderOutlined />),
    getItem(t('VERSIONS.MENU_ITEM') + '...', 'manageVersions', <HistoryOutlined />),
    getItem(t('MECHANISMS') + '...', 'manageMechanisms', TabTypeUtils.getIcon(TabType.MECHANISM)),
    getItem(t('OPMODES') + '...', 'manageOpmodes', TabTypeUtils.getIcon(TabType.OPMODE)),
    getItem(t('LIBRARIES.MENU_ITEM') + '...', 'manageLibraries', <BookOutlined />),
    {type: 'divider'},
    getItem(t('SETTINGS') + '...', 'settings', <SettingOutlined />),
    getItem(t('SAMPLES.MENU_ITEM') + '...', 'samples', <AppstoreOutlined />),
    getItem(t('HELP'), 'help', <QuestionCircleOutlined />, [
      getItem(t('TOUR.MENU_ITEM') + '...', 'tour', <QuestionCircleOutlined />),
      getItem(t('ABOUT.TITLE') + '...', 'about', <InfoCircleOutlined />),
    ]),
  ];
}

/**
 * Menu component that displays the project structure and navigation options.
 * Provides access to mechanisms, opmodes, and project management functionality.
 */
export function Component(props: MenuProps): React.JSX.Element {
  const {t, i18n} = I18Next.useTranslation();
  const [, contextHolder] = Antd.Modal.useModal();

  const [projectNames, setProjectNames] = React.useState<string[]>([]);
  const [menuItems, setMenuItems] = React.useState<MenuItem[]>([]);
  const [fileModalOpen, setFileModalOpen] = React.useState<boolean>(false);
  const [projectModalOpen, setProjectModalOpen] = React.useState<boolean>(false);
  const [tabType, setTabType] = React.useState<TabType>(TabType.MECHANISM);
  const [noProjects, setNoProjects] = React.useState<boolean>(false);
  const [aboutDialogVisible, setAboutDialogVisible] = React.useState<boolean>(false);
  const [samplesModalOpen, setSamplesModalOpen] = React.useState<boolean>(false);
  const [versionsModalOpen, setVersionsModalOpen] = React.useState<boolean>(false);

  /** Fetches the list of project names from storage. */
  const fetchListOfProjectNames = async (): Promise<string[]> => {
    return new Promise(async (resolve, reject) => {
      if (!props.storage) {
        reject(new Error('Storage not available'));
        return;
      }
      try {
        const array = await storageProject.listProjectNames(props.storage);
        setProjectNames(array);
        resolve(array);
      } catch (e) {
        console.error('Failed to load the list of project names:', e);
        props.setAlertErrorMessage(t('fail_list_projects'));
        reject(new Error(t('fail_list_projects')));
      }
    });
  };

  /** Initializes the project names and handles no projects state. */
  const initializeProjectNames = async (): Promise<void> => {
    const array = await fetchListOfProjectNames();
    if (array.length === 0) {
      if (!props.storage) {
        return;
      }
      const defaultProjectName = 'MyRobot';
      await storageProject.createProject(props.storage, defaultProjectName);
      const updatedArray = await fetchListOfProjectNames();
      if (updatedArray.length === 0) {
        setNoProjects(true);
        setProjectModalOpen(true);
      }
    }
  };

  /**
   * Fetches and sets the most recent project, after removing the user settings for projects that
   * no longer exist (for example, because they were deleted in another browser).
   */
  const fetchMostRecentProject = async (): Promise<void> => {
    // Wait until the project names have been loaded. Before then, every project would look like
    // it no longer exists, and its settings and the most recent projectId would be removed. If
    // there are no projects, initializeProjectNames creates one, so the names won't stay empty.
    if (props.storage && projectNames.length && props.librariesLoaded) {
      const projectIdToName = await storageProject.fetchProjectIds(props.storage, projectNames);
      await userSettings.removeStaleProjectSettings(props.storage, [...projectIdToName.keys()]);
      const mostRecentProjectId = await userSettings.fetchMostRecentProjectId(props.storage);
      const mostRecentProjectName = projectIdToName.get(mostRecentProjectId);
      let projectNameToFetch: string = '';
      if (mostRecentProjectName) {
        projectNameToFetch = mostRecentProjectName;
      } else if (projectNames.length) {
        projectNameToFetch = projectNames[0];
      }
      if (projectNameToFetch) {
        try {
          const project = await storageProject.fetchProject(props.storage, projectNameToFetch);
          props.setCurrentProject(project);
        } catch (e) {
          // For example, the project is from a newer version of Blocks. Let the user pick another.
          console.error('Failed to open the most recent project:', e);
          props.setAlertErrorMessage(getProjectErrorMessage(t, e, 'FAILED_TO_OPEN_PROJECT'));
          setProjectModalOpen(true);
        }
      }
    }
  };

  /** Saves the projectId of the most recent project to storage. */
  const setMostRecentProject = async (): Promise<void> => {
    if (props.storage) {
      await userSettings.saveMostRecentProjectId(
          props.storage, props.currentProject?.projectInfo.projectId || '');
    }
  };

  /** Handles menu item clicks. */
  const handleClick: Antd.MenuProps['onClick'] = ({key}): void => {
    const newModule = props.currentProject ?
      storageProject.findModuleByModulePath(props.currentProject, key) :
      null;

    if (newModule) {
      props.gotoTab(newModule.modulePath);
      return;
    }

    // Handle management actions
    if (key === 'manageMechanisms') {
      setFileModalOpen(false);
      setTabType(TabType.MECHANISM);
      setTimeout(() => {
        setFileModalOpen(true);
      }, 0);
    } else if (key === 'manageOpmodes') {
      setFileModalOpen(false);
      setTabType(TabType.OPMODE);
      setTimeout(() => {
        setFileModalOpen(true);
      }, 0);
    } else if (key === 'manageProjects') {
      props.saveCurrentTab();
      setProjectModalOpen(true);
    } else if (key === 'manageVersions') {
      props.saveCurrentTab();
      setVersionsModalOpen(true);
    } else if (key === 'about') {
      setAboutDialogVisible(true);
    } else if (key === 'samples') {
      setSamplesModalOpen(true);
    } else if (key === 'tour') {
      props.startTour?.();
    } else if (key === 'manageLibraries') {
      props.openLibraries();
    } else if (key === 'settings') {
      props.openSettings();
    } else {
      // TODO: Handle other menu actions

      console.log(`Selected key that wasn't module: ${key}`);
    }
  };

  /** Handles closing the file management modal. */
  const handleFileModalClose = (): void => {
    setFileModalOpen(false);
  };

  /** Handles closing the project management modal. */
  const handleProjectModalClose = (): void => {
    setProjectModalOpen(false);
  };

  // Initialize project names when storage is available
  React.useEffect(() => {
    if (!props.storage) {
      return;
    }
    initializeProjectNames();
  }, [props.storage]);

  // Fetch most recent project when projectNames change, or once the libraries have been loaded.
  React.useEffect(() => {
    fetchMostRecentProject();
  }, [projectNames, props.librariesLoaded]);

  // Update menu items and save project when project or language changes
  React.useEffect(() => {
    if (props.currentProject) {
      setMostRecentProject();
      setMenuItems(getMenuItems(t));
      setNoProjects(false);
    }
  }, [props.currentProject, i18n.language]);

  return (
    <>
      {contextHolder}
      <FileManageModal
        isOpen={fileModalOpen}
        onClose={handleFileModalClose}
        project={props.currentProject}
        storage={props.storage}
        tabType={tabType}
        onProjectChanged={props.onProjectChanged}
        setAlertErrorMessage={props.setAlertErrorMessage}
        gotoTab={props.gotoTab}
        closeTab={props.closeTab}
        switchToProjectAndSelectTab={props.switchToProjectAndSelectTab}
      />
      <ProjectManageModal
        noProjects={noProjects}
        isOpen={projectModalOpen}
        onCancel={handleProjectModalClose}
        storage={props.storage}
        currentProject={props.currentProject}
        setCurrentProject={props.setCurrentProject}
        setAlertErrorMessage={props.setAlertErrorMessage}
      />
      <Antd.Menu
        theme="dark"
        defaultSelectedKeys={DEFAULT_SELECTED_KEYS}
        mode="inline"
        items={menuItems}
        onClick={handleClick}
      />
      <AboutDialog
        open={aboutDialogVisible}
        onClose={() => setAboutDialogVisible(false)}
      />
      <SamplesModal
        isOpen={samplesModalOpen}
        onClose={() => setSamplesModalOpen(false)}
        storage={props.storage}
        setCurrentProject={props.setCurrentProject}
        setAlertErrorMessage={props.setAlertErrorMessage}
        theme={props.theme}
        renderer={props.renderer}
        libraries={props.libraries}
      />
      <VersionsModal
        isOpen={versionsModalOpen}
        onClose={() => setVersionsModalOpen(false)}
        storage={props.storage}
        currentProject={props.currentProject}
        setCurrentProject={props.setCurrentProject}
        setAlertErrorMessage={props.setAlertErrorMessage}
        theme={props.theme}
        renderer={props.renderer}
      />
    </>
  );
}
