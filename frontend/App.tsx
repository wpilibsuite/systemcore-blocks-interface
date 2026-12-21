// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as React from 'react';
import * as Antd from 'antd';

import { pythonGenerator } from 'blockly/python';

import Header from './reactComponents/Header';
import * as Menu from './reactComponents/Menu';
import SiderCollapseTrigger from './reactComponents/SiderCollapseTrigger';
import SettingsModal from './reactComponents/SettingsModal';
import LibrariesModal from './reactComponents/LibrariesModal';
import ConfigGamepadsDialog from './reactComponents/ConfigGamepadsDialog';
import { GamepadTypeUtils } from './types/GamepadType';
import * as fieldGamepads from './fields/field_gamepads';
import * as Tabs from './reactComponents/Tabs';
import { TabType } from './types/TabType';
import { AutosaveProvider } from './reactComponents/AutosaveManager';

import { extendedPythonGenerator } from './editor/extended_python_generator';

import * as commonStorage from './storage/common_storage';
import * as storageModule from './storage/module';
import * as storageProject from './storage/project';
import * as clientSideStorage from './storage/client_side_storage';
import * as serverSideStorage from './storage/server_side_storage';
import * as userSettings from './storage/user_settings';

import * as CustomBlocks from './blocks/setup_custom_blocks';

import * as blocksLib from './libraries/blocks_lib';
import * as libraryRegistry from './libraries/library_registry';
import * as libraryStorage from './libraries/library_storage';
import { addPythonDataToolboxes } from './libraries/python_data_toolboxes';
import { LibraryInfo } from './blocks/utils/python_json_types';
import { getLibraryToolbox } from './toolbox/library_toolbox';

import { initialize as initializePythonBlocks } from './blocks/utils/python';
import { antdThemeFromString } from './reactComponents/ThemeSettings';
import { getAntdLocale, setDayjsLocale } from './i18n/languages';
import { useTranslation } from 'react-i18next';
import {
  UserSettingsProvider,
  DEFAULT_THEME,
  DEFAULT_SHOW_SIMPLE_CLASS_NAMES,
  DEFAULT_RENDERER,
} from './reactComponents/UserSettingsProvider';
import { useUserSettings } from './reactComponents/useUserSettings';
import AppTour from './reactComponents/AppTour';
import ConnectionLostModal from './reactComponents/ConnectionLostModal';
import BlocklyDialogs from './reactComponents/BlocklyDialogs';

/** Error message for storage opening failures. */
const STORAGE_ERROR_MESSAGE = 'Failed to open client side storage. Caught the following error...';

/** Error message for toolbox categories fetch failures. */
const TOOLBOX_FETCH_ERROR_MESSAGE = 'Failed to fetch shownPythonToolboxCategories. Caught the following error...';

/** Layout height for full viewport. */
const FULL_VIEWPORT_HEIGHT = '100vh';

/** Layout height for remaining space. */
const FULL_HEIGHT = '100%';

/** Background color for testing layout. */
const LAYOUT_BACKGROUND_COLOR = '#0F0';

/** Returns the moduleIds of the modules shown in the given tabs, whose keys are module paths. */
function getTabModuleIds(project: storageProject.Project, tabs: Tabs.TabItem[]): string[] {
  return tabs
      .map(tab => storageProject.findModuleByModulePath(project, tab.key)?.moduleId)
      .filter((moduleId): moduleId is string => !!moduleId);
}

/**
 * Main application component that manages the Blockly interface, code generation,
 * project management, and user interface layout.
 */
const App: React.FC = (): React.JSX.Element => {
  const [storage, setStorage] = React.useState<commonStorage.Storage | null>(null);

  /** Opens storage asynchronously, preferring the backend when available. */
  const openStorage = async (): Promise<void> => {
    try {
      // User settings are always kept in the browser, even when projects are kept on the backend.
      const clientStorage = await clientSideStorage.openClientSideStorage();
      const newStorage = (await serverSideStorage.isServerAvailable()) ?
          new serverSideStorage.ServerSideStorage(clientStorage) : clientStorage;
      await libraryStorage.upgradeLegacyEntry(clientStorage);
      await userSettings.upgradeLegacyEntries(newStorage);
      setStorage(newStorage);
    } catch (e) {
      console.error(STORAGE_ERROR_MESSAGE);
      console.error(e);
    }
  };

  // Initialize storage when app loads
  React.useEffect(() => {
    openStorage();
  }, []);

  if (!storage) {
    return (
      <Antd.ConfigProvider>
        <div style={{ 
          display: 'flex', 
          justifyContent: 'center', 
          alignItems: 'center', 
          height: '100vh' 
        }}>
          <Antd.Spin size="large" />
        </div>
      </Antd.ConfigProvider>
    );
  }

  return <AppWithUserSettings storage={storage} />;
};

/**
 * App wrapper that manages project state and provides it to UserSettingsProvider.
 */
const AppWithUserSettings: React.FC<{ storage: commonStorage.Storage }> = ({ storage }) => {
  const [project, setProject] = React.useState<storageProject.Project | null>(null);

  return (
    <UserSettingsProvider
      storage={storage}
      currentProjectName={project?.projectName}
    >
      <AppContent project={project} setProject={setProject} />
    </UserSettingsProvider>
  );
};

/**
 * Inner application content component that has access to UserSettings context.
 */
interface AppContentProps {
  project: storageProject.Project | null;
  setProject: React.Dispatch<React.SetStateAction<storageProject.Project | null>>;
}

const AppContent: React.FC<AppContentProps> = ({ project, setProject }): React.JSX.Element => {
  const { t, i18n } = useTranslation();
  const { settings, updateLanguage, updateTheme, updateShowSimpleClassNames, updateShowLoopBlocks, updateRenderer, updateOpenTabs, getOpenTabs, storage, isLoading } = useUserSettings();

  const [alertErrorMessage, setAlertErrorMessage] = React.useState('');
  const [messageApi, contextHolder] = Antd.message.useMessage();
  const [modal, modalContextHolder] = Antd.Modal.useModal();
  // The names of the missing libraries that the user has already been asked to add in the current
  // project, so they aren't asked again each time they switch tabs.
  const askedMissingLibraryNames = React.useRef<Set<string>>(new Set());
  const [settingsModalIsOpen, setSettingsModalIsOpen] = React.useState(false);
  const [librariesModalIsOpen, setLibrariesModalIsOpen] = React.useState(false);
  const [libraries, setLibraries] = React.useState<blocksLib.Library[]>([]);
  const [librariesLoaded, setLibrariesLoaded] = React.useState(false);
  const [hiddenLibraryToolboxKeys, setHiddenLibraryToolboxKeys] = React.useState<Set<string>>(new Set());
  const [configGamepadsDialogIsOpen, setConfigGamepadsDialogIsOpen] = React.useState(false);
  const [gamepadConfig, setGamepadConfig] = React.useState<storageProject.GamepadConfig>(GamepadTypeUtils.getDefaultGamepadConfig());
  const [tabItems, setTabItems] = React.useState<Tabs.TabItem[]>([]);
  const [isLoadingTabs, setIsLoadingTabs] = React.useState(false);
  // The key of a tab that should be added (if necessary) and selected once the project it
  // belongs to becomes the active project. Used when a mechanism is copied into another project,
  // so that project becomes active with the copied mechanism's tab visible and selected.
  const [pendingTabKey, setPendingTabKey] = React.useState<string | null>(null);
  const [shownPythonToolboxCategories, setShownPythonToolboxCategories] = React.useState<Set<string>>(new Set());
  const [leftCollapsed, setLeftCollapsed] = React.useState(false);
  const [theme, setTheme] = React.useState(DEFAULT_THEME);
  const [languageInitialized, setLanguageInitialized] = React.useState(false);
  const [themeInitialized, setThemeInitialized] = React.useState(false);
  const [showSimpleClassNames, setShowSimpleClassNames] = React.useState(DEFAULT_SHOW_SIMPLE_CLASS_NAMES);
  const [showSimpleClassNamesInitialized, setShowSimpleClassNamesInitialized] = React.useState(false);
  const [renderer, setRenderer] = React.useState(DEFAULT_RENDERER);
  const [rendererInitialized, setRendererInitialized] = React.useState(false);
  const [tourOpen, setTourOpen] = React.useState(false);

  const hasCheckedTour = React.useRef(false);
  const tabsRef = React.useRef<Tabs.TabsRef>(null);

  /** Initialize language from UserSettings when app first starts. */
  React.useEffect(() => {
    // Only proceed if settings are loaded
    if (!isLoading) {
      if (!languageInitialized && settings.language && i18n.language !== settings.language) {
        i18n.changeLanguage(settings.language);
        setLanguageInitialized(true);
      } else if (!languageInitialized) {
        setLanguageInitialized(true);
      }
    }
  }, [settings.language, i18n, languageInitialized, isLoading]);

  /** Initialize theme from UserSettings when app first starts. */
  React.useEffect(() => {
    // Only proceed if settings are loaded
    if (!isLoading) {
      if (!themeInitialized && settings.theme && settings.theme !== theme) {
        setTheme(settings.theme);
        setThemeInitialized(true);
      } else if (!themeInitialized) {
        setThemeInitialized(true);
      }
    }
  }, [settings.theme, theme, themeInitialized, isLoading]);

  /** Initialize renderer from UserSettings when app first starts. */
  React.useEffect(() => {
    // Only proceed if settings are loaded
    if (!isLoading) {
      if (!rendererInitialized && settings.renderer && settings.renderer !== renderer) {
        setRenderer(settings.renderer);
        setRendererInitialized(true);
      } else if (!rendererInitialized) {
        setRendererInitialized(true);
      }
    }
  }, [settings.renderer, renderer, rendererInitialized, isLoading]);

  /** Initialize showSimpleClassNames from UserSettings when app first starts. */
  React.useEffect(() => {
    // Only proceed if settings are loaded
    if (!isLoading) {
      if (!showSimpleClassNamesInitialized && settings.showSimpleClassNames && settings.showSimpleClassNames !== showSimpleClassNames) {
        setShowSimpleClassNames(settings.showSimpleClassNames);
        setShowSimpleClassNamesInitialized(true);
      } else if (!showSimpleClassNamesInitialized) {
        setShowSimpleClassNamesInitialized(true);
      }
    }
  }, [settings.showSimpleClassNames, showSimpleClassNames, showSimpleClassNamesInitialized, isLoading]);

  /** Keep the page title in the current language, and show when there is no backend. */
  React.useEffect(() => {
    document.title = (storage instanceof serverSideStorage.ServerSideStorage) ?
        t('APP_TITLE') : t('APP_TITLE_OFFLINE');
  }, [t, i18n.language, storage]);

  /** Keep the dates that the date picker formats in the current language. */
  React.useEffect(() => {
    setDayjsLocale(i18n.language);
  }, [i18n.language]);

  /** Save language changes to UserSettings when i18n language changes. */
  React.useEffect(() => {
    const handleLanguageChange = async (newLanguage: string) => {
      // Only save if this is not the initial load and the language is different
      if (languageInitialized && newLanguage !== settings.language) {
        try {
          await updateLanguage(newLanguage);
        } catch (error) {
          console.error('Failed to save language setting:', error);
        }
      }
    };

    i18n.on('languageChanged', handleLanguageChange);

    return () => {
      i18n.off('languageChanged', handleLanguageChange);
    };
  }, [languageInitialized, settings.language, updateLanguage, i18n]);

  /** Save theme changes to UserSettings when theme changes. */
  React.useEffect(() => {
    const saveThemeChange = async () => {
      // Only save if this is not the initial load and theme is different from settings
      if (themeInitialized && theme !== settings.theme && !isLoading) {
        try {
          await updateTheme(theme);
        } catch (error) {
          console.error('Failed to save theme setting:', error);
        }
      }
    };

    saveThemeChange();
  }, [theme, settings.theme, updateTheme, themeInitialized, isLoading]);

  /** Save renderer changes to UserSettings when renderer changes. */
  React.useEffect(() => {
    const saveRendererChange = async () => {
      // Only save if this is not the initial load and renderer is different from settings
      if (rendererInitialized && renderer !== settings.renderer && !isLoading) {
        try {
          await updateRenderer(renderer);
        } catch (error) {
          console.error('Failed to save renderer setting:', error);
        }
      }
    };

    saveRendererChange();
  }, [renderer, settings.renderer, updateRenderer, rendererInitialized, isLoading]);

  /** Save showSimpleClassNames changes to UserSettings when showSimpleClassNames changes. */
  React.useEffect(() => {
    const saveShowSimpleClassNamesChange = async () => {
      // Only save if this is not the initial load and showSimpleClassNames is different from settings
      if (showSimpleClassNamesInitialized && showSimpleClassNames !== settings.showSimpleClassNames && !isLoading) {
        try {
          await updateShowSimpleClassNames(showSimpleClassNames);
        } catch (error) {
          console.error('Failed to save showSimpleClassNames setting:', error);
        }
      }
    };

    saveShowSimpleClassNamesChange();
  }, [showSimpleClassNames, settings.showSimpleClassNames, updateShowSimpleClassNames, showSimpleClassNamesInitialized, isLoading]);

  /** Initializes custom blocks and Python generator. */
  const initializeBlocks = (): void => {
    const forBlock = Object.create(null);
    CustomBlocks.setup(forBlock);
    Object.assign(pythonGenerator.forBlock, forBlock);
    Object.assign(extendedPythonGenerator.forBlock, pythonGenerator.forBlock);
    initializePythonBlocks();
  };

  /** Initializes shown Python toolbox categories from storage. */
  const initializeShownPythonToolboxCategories = async (): Promise<void> => {
    if (!storage) {
      return;
    }

    try {
      const { shownPythonToolboxCategories } = await userSettings.fetchUserSettings(storage);
      setShownPythonToolboxCategories(new Set(shownPythonToolboxCategories ?? []));
    } catch (e) {
      console.error(TOOLBOX_FETCH_ERROR_MESSAGE);
      console.error(e);
    }
  };

  /** Updates and saves the shown Python toolbox categories. */
  const handleShownPythonToolboxCategoriesChange = async (updatedShownCategories: Set<string>): Promise<void> => {
    if (!storage) {
      return;
    }

    setShownPythonToolboxCategories(updatedShownCategories);
    const array = Array.from(updatedShownCategories);
    array.sort();
    await userSettings.updateUserSettings(storage, settings => {
      settings.shownPythonToolboxCategories = array;
    });
  };

  const librariesStorage = React.useMemo(
      () => storage ? libraryStorage.createLibraryStorage(storage) : null, [storage]);

  // Rebuilt when the language changes, since the library category names are translated.
  const libraryToolbox = React.useMemo(
      () => getLibraryToolbox(libraries, hiddenLibraryToolboxKeys, i18n.language),
      [libraries, hiddenLibraryToolboxKeys, i18n.language]);

  /** Updates the installed libraries. */
  const applyLibraries = (newLibraries: blocksLib.Library[]): void => {
    // Update the registry before the editors are updated, so blocks see the new libraries.
    libraryRegistry.setInstalledLibraries(newLibraries);
    setLibraries(newLibraries.map(addPythonDataToolboxes));
  };

  /** Loads the installed libraries and which of their toolbox categories are hidden. */
  const initializeLibraries = async (): Promise<void> => {
    if (!storage || !librariesStorage) {
      return;
    }
    try {
      const [installed, { hiddenLibraryToolboxKeys }] = await Promise.all([
        librariesStorage.list(),
        userSettings.fetchUserSettings(storage),
      ]);
      setHiddenLibraryToolboxKeys(new Set(hiddenLibraryToolboxKeys ?? []));
      applyLibraries(installed);
    } catch (e) {
      console.error('Failed to load libraries:', e);
      setAlertErrorMessage(t('LIBRARIES.LOAD_FAILED'));
    } finally {
      setLibrariesLoaded(true);
    }
  };

  const saveHiddenLibraryToolboxKeys = async (hiddenKeys: Set<string>): Promise<void> => {
    if (!storage) {
      return;
    }
    setHiddenLibraryToolboxKeys(hiddenKeys);
    const array = Array.from(hiddenKeys);
    array.sort();
    await userSettings.updateUserSettings(storage, settings => {
      settings.hiddenLibraryToolboxKeys = array;
    });
  };

  const handleInstallLibrary = async (filename: string, data: ArrayBuffer): Promise<void> => {
    if (!librariesStorage) {
      return;
    }
    await librariesStorage.install(filename, data);
    applyLibraries(await librariesStorage.list());
  };

  const handleRemoveLibrary = async (libraryName: string): Promise<void> => {
    if (!librariesStorage) {
      return;
    }
    await librariesStorage.remove(libraryName);
    // The user chose to remove the library, so don't ask them to add it back.
    askedMissingLibraryNames.current.add(libraryName);
    applyLibraries(await librariesStorage.list());
    // Forget which of the removed library's categories were hidden.
    const hiddenKeys = new Set(
        [...hiddenLibraryToolboxKeys].filter(key => JSON.parse(key)[0] !== libraryName));
    if (hiddenKeys.size !== hiddenLibraryToolboxKeys.size) {
      await saveHiddenLibraryToolboxKeys(hiddenKeys);
    }
  };

  /**
   * Asks the user whether to add the libraries that the current module needs but that aren't
   * available, unless they have already been asked about all of them in this project.
   */
  const handleMissingLibraries = React.useCallback((missingLibraries: LibraryInfo[]): void => {
    if (missingLibraries.every(library => askedMissingLibraryNames.current.has(library.name))) {
      return;
    }
    missingLibraries.forEach(library => askedMissingLibraryNames.current.add(library.name));
    modal.confirm({
      title: t('MISSING_LIBRARIES_TITLE'),
      content: (
        <div>
          <div>{t('MISSING_LIBRARIES_MESSAGE')}</div>
          <ul>
            {missingLibraries.map((library) => (
              <li key={library.name + '@' + library.version}>
                {t('MISSING_LIBRARY', {
                  libraryName: library.name,
                  libraryVersion: library.version,
                })}
              </li>
            ))}
          </ul>
        </div>
      ),
      okText: missingLibraries.length === 1 ? t('ADD_LIBRARY') : t('ADD_LIBRARIES'),
      cancelText: t('CANCEL'),
      onOk: () => setLibrariesModalIsOpen(true),
    });
  }, [modal, t]);

  // Ask about missing libraries again when a different project is opened.
  React.useEffect(() => {
    askedMissingLibraryNames.current = new Set();
  }, [project?.projectInfo.projectId]);

  /** Initializes gamepad configuration from current project. */
  const initializeGamepadConfig = (): void => {
    if (!project) {
      const defaultConfig = GamepadTypeUtils.getDefaultGamepadConfig();
      setGamepadConfig(defaultConfig);
      fieldGamepads.updateGamepadConfig(defaultConfig);
      return;
    }

    // An empty config means that there are no controllers. (Projects without a saved config get
    // the default config when their project info is read.)
    const config = project.projectInfo.gamepadConfig;
    setGamepadConfig(config);
    fieldGamepads.updateGamepadConfig(config);
  };

  /** Handles gamepad configuration dialog confirmation. */
  const handleGamepadConfigOk = async (updatedConfig: storageProject.GamepadConfig): Promise<void> => {
    if (!storage || !project) {
      return;
    }

    setGamepadConfig(updatedConfig);
    fieldGamepads.updateGamepadConfig(updatedConfig);
    await storageProject.updateProjectGamepadConfig(storage, project, updatedConfig);
    setConfigGamepadsDialogIsOpen(false);
  };

  /** Handles gamepad configuration dialog close. */
  const handleGamepadConfigCancel = (): void => {
    setConfigGamepadsDialogIsOpen(false);
  };

  /** Opens the gamepad configuration dialog. */
  const openGamepadConfigDialog = (): void => {
    setConfigGamepadsDialogIsOpen(true);
  };

  // Initialize blocks when app loads
  React.useEffect(() => {
    initializeBlocks();
  }, []);

  React.useEffect(() => {
    initializeShownPythonToolboxCategories();
    initializeLibraries();
  }, [storage]);

  // Initialize gamepad config when project changes
  React.useEffect(() => {
    initializeGamepadConfig();
  }, [project]);

  // Load saved tabs when project changes
  React.useEffect(() => {
    const loadSavedTabs = async () => {
      if (project && !isLoading) {
        setIsLoadingTabs(true);

        // Add a small delay to ensure UserSettingsProvider context is updated
        await new Promise(resolve => setTimeout(resolve, 0));
        
        let tabsToSet: Tabs.TabItem[] = [];
        let usedSavedTabs = false;
        
        // Try to load saved tabs first
        try {
          const savedTabModuleIds = await getOpenTabs(project.projectInfo.projectId);
          
          if (savedTabModuleIds.length > 0) {
            // Filter saved tabs to only include those that still exist in the project
            const validSavedModules = savedTabModuleIds
                .map((moduleId: string) => storageProject.findModuleByModuleId(project!, moduleId))
                .filter((module): module is storageModule.Module => module !== null);
            
            if (validSavedModules.length > 0) {
              usedSavedTabs = true;
              // Convert modules to TabItem objects
              tabsToSet = validSavedModules.map((module: storageModule.Module) => {
                
                let type: TabType;
                let title: string;
                
                switch (module.moduleType) {
                  case storageModule.ModuleType.ROBOT:
                    type = TabType.ROBOT;
                    title = t('ROBOT');
                    break;
                  case storageModule.ModuleType.MECHANISM:
                    type = TabType.MECHANISM;
                    title = module.className;
                    break;
                  case storageModule.ModuleType.OPMODE:
                    type = TabType.OPMODE;
                    title = module.className;
                    break;
                  default:
                    return null;
                }
                
                return {
                  key: module.modulePath,
                  title,
                  type,
                };
              }).filter((item): item is Tabs.TabItem => item !== null);
            }
          }
        } catch (error) {
          console.error('Failed to load saved tabs:', error);
        }
        
        // If no saved tabs or loading failed, create default tabs (all project files)
        if (tabsToSet.length === 0) {
          tabsToSet = [
            {
              key: project.robot.modulePath,
              title: t('ROBOT'),
              type: TabType.ROBOT,
            }
          ];

          // Add all mechanisms
          project.mechanisms.forEach((mechanism) => {
            tabsToSet.push({
              key: mechanism.modulePath,
              title: mechanism.className,
              type: TabType.MECHANISM,
            });
          });

          // Add all opmodes
          project.opModes.forEach((opmode) => {
            tabsToSet.push({
              key: opmode.modulePath,
              title: opmode.className,
              type: TabType.OPMODE,
            });
          });
        }
        
        // If there's a pending tab to show (e.g. from a mechanism that was just copied into this
        // project from another project) and it isn't already in the tab list, add it so it's
        // visible once this project becomes active.
        if (pendingTabKey && !tabsToSet.some(tab => tab.key === pendingTabKey)) {
          const pendingModule = storageProject.findModuleByModulePath(project, pendingTabKey);
          if (pendingModule && pendingModule.moduleType === storageModule.ModuleType.MECHANISM) {
            tabsToSet.push({
              key: pendingTabKey,
              title: pendingModule.className,
              type: TabType.MECHANISM,
            });
          }
        }

        // Set the tabs
        setTabItems(tabsToSet);
        
        // Only auto-save if we didn't use saved tabs (i.e., this is a new project or the first time)
        if (!usedSavedTabs) {
          try {
            await updateOpenTabs(
                project.projectInfo.projectId, getTabModuleIds(project, tabsToSet));
          } catch (error) {
            console.error('Failed to auto-save default tabs:', error);
          }
        }
        
        setIsLoadingTabs(false);
      }
    };
    
    loadSavedTabs();
  }, [project?.projectName, isLoading, getOpenTabs]);

  // Once a pending tab (see pendingTabKey above) shows up in tabItems, select it and clear the
  // pending state. This runs after loadSavedTabs (above) has had a chance to add the tab.
  React.useEffect(() => {
    if (pendingTabKey && tabItems.some(tab => tab.key === pendingTabKey)) {
      tabsRef.current?.gotoTab(pendingTabKey);
      setPendingTabKey(null);
    }
  }, [tabItems, pendingTabKey]);

  // Update tab items when modules in project change (for title updates, etc)
  React.useEffect(() => {
    if (project && tabItems.length > 0) {
      // Update existing tab titles in case they changed
      const updatedTabs = tabItems.map(tab => {
        const module = storageProject.findModuleByModulePath(project, tab.key);
        if (module && module.moduleType !== storageModule.ModuleType.ROBOT) {
          return { ...tab, title: module.className };
        }
        return tab;
      });

      // Only update if something actually changed
      const titlesChanged = updatedTabs.some((tab, index) => tab.title !== tabItems[index]?.title);
      if (titlesChanged) {
        setTabItems(updatedTabs);
      }
    }
  }, [project, tabItems]);

  // Save tabs when tab list changes (but not during initial loading)
  React.useEffect(() => {
    const saveTabs = async () => {
      // Don't save tabs while we're in the process of loading them
      if (project?.projectName && tabItems.length > 0 && !isLoadingTabs) {
        try {
          await updateOpenTabs(
              project.projectInfo.projectId, getTabModuleIds(project, tabItems));
        } catch (error) {
          console.error('Failed to save open tabs:', error);
          // Don't show alert for save failures as they're not critical to user workflow
        }
      }
    };
    
    // Use a small delay to debounce rapid tab changes
    const timeoutId = setTimeout(saveTabs, 100);
    return () => clearTimeout(timeoutId);
  }, [tabItems, project?.projectName, isLoadingTabs]);

  const onProjectChanged = async (): Promise<void> => {
    // No need to fetch modules anymore - each editor fetches what it needs
  };

  /** Closes the tour and persists completion to storage. */
  const handleTourClose = async (): Promise<void> => {
    setTourOpen(false);
    if (storage) {
      await userSettings.updateUserSettings(storage, settings => {
        settings.tourCompleted = true;
      });
    }
  };

  // Show tour automatically on first use
  React.useEffect(() => {
    if (!storage || isLoading || !project || hasCheckedTour.current) {
      return;
    }
    hasCheckedTour.current = true;
    userSettings.fetchUserSettings(storage).then(({ tourCompleted }) => {
      if (!tourCompleted) {
        setTourOpen(true);
      }
    });
  }, [storage, isLoading, project]);

  const gotoTab = (tabKey: string): void => {
    tabsRef.current?.gotoTab(tabKey);
  };

  /**
   * Makes newProject the active project and, once it has loaded, adds (if necessary) and selects
   * the tab for tabKey. Used when a mechanism is copied into another project.
   */
  const switchToProjectAndSelectTab = (newProject: storageProject.Project, tabKey: string): void => {
    setPendingTabKey(tabKey);
    setProject(newProject);
  };

  const closeTab = (tabKey: string): void => {
    tabsRef.current?.closeTab(tabKey);
  };

  /** Saves the currently active tab. */
  const saveCurrentTab = async (): Promise<void> => {
    if (tabsRef.current) {
      await tabsRef.current.saveCurrentTab();
    }
  };

  /** Gets the active tab key for autosave tracking. */
  const getActiveTabKey = (): string => {
    return tabsRef.current?.getActiveTabKey() || '';
  };

  const { Sider } = Antd.Layout;

  return (
    <Antd.ConfigProvider
      theme={antdThemeFromString(theme)}
      locale={getAntdLocale(i18n.language)}
    >
      {contextHolder}
      {modalContextHolder}
      <BlocklyDialogs />
      <AutosaveProvider
        saveCurrentTab={saveCurrentTab}
        activeTabKey={getActiveTabKey()}
      >
        <Antd.Layout style={{ height: FULL_VIEWPORT_HEIGHT }}>
            <Header
              alertErrorMessage={alertErrorMessage}
              setAlertErrorMessage={setAlertErrorMessage}
              project={project}
              storage={storage}
              setProject={setProject}
              saveCurrentTab={saveCurrentTab}
            />
          <Antd.Layout
            style={{
              background: LAYOUT_BACKGROUND_COLOR,
              height: FULL_HEIGHT,
            }}
          >
            <Sider
              collapsible
              collapsed={leftCollapsed}
              onCollapse={(collapsed: boolean) => setLeftCollapsed(collapsed)}
              trigger={null}
              style={{ position: 'relative' }}
              data-tour="menu"
            >
              <Menu.Component 
                storage={storage}
                setAlertErrorMessage={setAlertErrorMessage}
                gotoTab={gotoTab}
                closeTab={closeTab}
                currentProject={project}
                setCurrentProject={setProject}
                switchToProjectAndSelectTab={switchToProjectAndSelectTab}
                onProjectChanged={onProjectChanged}
                openSettings={() => setSettingsModalIsOpen(true)}
                openLibraries={() => setLibrariesModalIsOpen(true)}
                libraries={libraries}
                librariesLoaded={librariesLoaded}
                theme={theme}
                renderer={renderer}
                saveCurrentTab={saveCurrentTab}
                startTour={() => setTourOpen(true)}
              />
              <div data-tour="sider-collapse">
                <SiderCollapseTrigger
                  collapsed={leftCollapsed}
                  onToggle={() => setLeftCollapsed(!leftCollapsed)}
                />
              </div>
            </Sider>
            <Antd.Layout>
              {/* Wait for the libraries so that blocks using them don't show warnings while loading. */}
              {librariesLoaded && <Tabs.Component
                ref={tabsRef}
                tabList={tabItems}
                setTabList={setTabItems}
                setAlertErrorMessage={setAlertErrorMessage}
                project={project}
                onProjectChanged={onProjectChanged}
                storage={storage}
                theme={theme}
                renderer={renderer}
                showSimpleClassNames={showSimpleClassNames}
                showLoopBlocks={settings.showLoopBlocks}
                shownPythonToolboxCategories={shownPythonToolboxCategories}
                libraries={libraries}
                libraryToolbox={libraryToolbox}
                messageApi={messageApi}
                openGamepadConfigDialog={openGamepadConfigDialog}
                switchToProjectAndSelectTab={switchToProjectAndSelectTab}
                onMissingLibraries={handleMissingLibraries}
              />}
            </Antd.Layout>
          </Antd.Layout>
        </Antd.Layout>

        <SettingsModal
          isOpen={settingsModalIsOpen}
          onClose={() => setSettingsModalIsOpen(false)}
          theme={theme}
          onThemeChange={setTheme}
          renderer={renderer}
          onRendererChange={setRenderer}
          showSimpleClassNames={showSimpleClassNames}
          onShowSimpleClassNamesChange={setShowSimpleClassNames}
          showLoopBlocks={settings.showLoopBlocks}
          onShowLoopBlocksChange={(show) => {
            updateShowLoopBlocks(show).catch((error) => {
              console.error('Failed to save showLoopBlocks setting:', error);
            });
          }}
          shownPythonToolboxCategories={shownPythonToolboxCategories}
          onShownPythonToolboxCategoriesChange={handleShownPythonToolboxCategoriesChange}
        />

        <LibrariesModal
          isOpen={librariesModalIsOpen}
          onClose={() => setLibrariesModalIsOpen(false)}
          libraries={libraries}
          hiddenKeys={hiddenLibraryToolboxKeys}
          onInstall={handleInstallLibrary}
          onRemove={handleRemoveLibrary}
          onHiddenKeysChange={saveHiddenLibraryToolboxKeys}
        />

        <ConfigGamepadsDialog
          isOpen={configGamepadsDialogIsOpen}
          currentConfig={gamepadConfig}
          onOk={handleGamepadConfigOk}
          onCancel={handleGamepadConfigCancel}
        />

        <AppTour
          isOpen={tourOpen}
          onClose={handleTourClose}
        />

        {storage instanceof serverSideStorage.ServerSideStorage && <ConnectionLostModal />}
      </AutosaveProvider>
    </Antd.ConfigProvider>
  );
};

export default App;
