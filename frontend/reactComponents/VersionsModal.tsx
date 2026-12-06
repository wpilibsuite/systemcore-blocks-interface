// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as Antd from 'antd';
import {
  ArrowDownOutlined,
  ArrowLeftOutlined,
  ArrowUpOutlined,
  ClearOutlined,
  CopyOutlined,
  DeleteOutlined,
  DiffOutlined,
  DisconnectOutlined,
  DownloadOutlined,
  EditOutlined,
  EyeOutlined,
  LinkOutlined,
  PlusOutlined,
  RollbackOutlined,
  SwapOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import * as Blockly from 'blockly/core';
import * as I18Next from 'react-i18next';
import * as React from 'react';
import * as commonStorage from '../storage/common_storage';
import * as storageModule from '../storage/module';
import * as storageNames from '../storage/names';
import * as storageProject from '../storage/project';
import * as storageVersions from '../storage/versions';
import * as versionDiff from '../storage/version_diff';
import { TabType, TabTypeUtils } from '../types/TabType';
import { useAutosave } from './AutosaveManager';
import ProjectNameComponent from './ProjectNameComponent';
import ReadOnlyBlocklyPreview, { BlockHighlights } from './ReadOnlyBlocklyPreview';
import {
  collectTags,
  getStatusTagStyle,
  TagStatus,
  VersionTagList,
} from './VersionTags';
import {
  DescriptionRef, EMPTY_VERSION_FIELD_VALUES, VersionFieldValues, VersionFields,
} from './VersionFields';
import { useVersionFilters } from './VersionFilters';
import {
  CurrentVersionBar,
  useFormatVersionDate,
  useVersionColumns,
  VersionNotesIcon,
} from './VersionDescription';
import CleanUpVersionsModal from './CleanUpVersionsModal';
import VersionPickerModal, { VersionChoice } from './VersionPickerModal';
import { getProjectErrorMessage } from './project_error_message';

/** Props for the VersionsModal component. */
interface VersionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  storage: commonStorage.Storage | null;
  currentProject: storageProject.Project | null;
  setCurrentProject: (project: storageProject.Project | null) => void;
  setAlertErrorMessage: (message: string) => void;
  theme: string;
  renderer: string;
}

/** Modal width, as a percentage of the viewport width. */
const MODAL_WIDTH = '90vw';

/** Modal top offset, leaving equal space above and below for a modal that is 90% of the
 * viewport height. */
const MODAL_TOP = '5vh';

/** Height of the modal body, accounting for the title bar, footer, and padding. */
const MODAL_BODY_HEIGHT = 'calc(90vh - 165px)';

/** Width of the list of modules in the compare view. */
const MODULE_LIST_WIDTH = 240;

/** Space between the two block previews in the compare view. */
const PANE_GAP = 12;

/** The theme colors of the tag for each kind of module change. */
const CHANGE_TAG_STATUSES: {[change: string]: TagStatus | undefined} = {
  [versionDiff.ModuleChange.ADDED]: 'success',
  [versionDiff.ModuleChange.REMOVED]: 'error',
  [versionDiff.ModuleChange.CHANGED]: 'warning',
  [versionDiff.ModuleChange.UNCHANGED]: undefined,
};

/** The i18n key for each kind of module change. */
const CHANGE_LABEL_KEYS: {[change: string]: string} = {
  [versionDiff.ModuleChange.ADDED]: 'VERSIONS.MODULE_ADDED',
  [versionDiff.ModuleChange.REMOVED]: 'VERSIONS.MODULE_REMOVED',
  [versionDiff.ModuleChange.CHANGED]: 'VERSIONS.MODULE_CHANGED',
  [versionDiff.ModuleChange.UNCHANGED]: 'VERSIONS.MODULE_UNCHANGED',
};

/** The tab type of each module type, for showing the module's icon. */
const MODULE_TYPE_TO_TAB_TYPE: {[moduleType: string]: TabType} = {
  [storageModule.ModuleType.ROBOT]: TabType.ROBOT,
  [storageModule.ModuleType.MECHANISM]: TabType.MECHANISM,
  [storageModule.ModuleType.OPMODE]: TabType.OPMODE,
};

/**
 * How long after scrolling a workspace to match the other one its own scroll events are ignored,
 * so the two workspaces don't keep scrolling each other. Blockly fires the events asynchronously.
 */
const SCROLL_SYNC_IGNORE_MS = 100;

/** The CSS class (defined in index.css) for the change that was last scrolled to. */
const CURRENT_CHANGE_CLASS = 'mrcDiffCurrent';

/** The two block previews in the compare view. */
type Pane = 'left' | 'right';

/** A changed block, and the panes it is shown in. The first pane is used to order the changes. */
type BlockChange = {
  blockId: string,
  panes: Pane[],
};

function getOtherPane(pane: Pane): Pane {
  return pane === 'left' ? 'right' : 'left';
}

/** Scrolls and zooms one workspace to match another. */
function matchViewport(
    from: Blockly.WorkspaceSvg, to: Blockly.WorkspaceSvg, drivenAt: Map<string, number>): void {
  drivenAt.set(to.id, Date.now());
  if (to.scale !== from.scale) {
    to.setScale(from.scale);
  }
  to.scroll(from.scrollX, from.scrollY);
}

/**
 * A version (or the current project, if version is null) whose details are shown, with its
 * modules and whether it is different from the current project.
 */
type Details = {
  version: storageVersions.VersionInfo | null,
  moduleDiffs: versionDiff.ModuleDiff[], // the version compared with itself, to list its modules
  hasChanges: boolean,
};

/** What the description dialog is being used for. */
type DescriptionDialog =
  | { mode: 'create' }
  | { mode: 'edit', version: storageVersions.VersionInfo };

/** What is in one pane of the compare view: a version, or the current project. */
type ComparisonSide = {
  version: VersionChoice,
  /** Whether it is different from the current project, so restoring it would change something. */
  differsFromCurrent: boolean,
};

/** What is in each pane of the compare view, and the differences from the left to the right. */
type Comparison = Record<Pane, ComparisonSide> & {
  moduleDiffs: versionDiff.ModuleDiff[],
};

/** The version picker, while it is shown. */
type Picker = {
  title: string,
  selected?: VersionChoice,
  disabled?: VersionChoice,
  onChoose: (choice: VersionChoice) => void,
};

/** Returns whether a was created before b. The current project is newer than every version. */
function isOlder(a: VersionChoice, b: VersionChoice): boolean {
  return a !== null && (b === null || a.createdAt < b.createdAt);
}

/**
 * Modal component for creating versions of the current project, finding them by date and tags,
 * looking at a version's blocks, comparing them with the current blocks or another version's,
 * and going back to a version (in place, or as a new project).
 */
export default function VersionsModal(props: VersionsModalProps): React.JSX.Element {
  const {t} = I18Next.useTranslation();
  const { token } = Antd.theme.useToken();
  // The border around each block preview.
  const previewBorder = `1px solid ${token.colorBorder}`;
  // The colors that index.css outlines changed blocks in, which the legend uses too.
  const diffColors = {
    '--mrc-diff-added': token.colorSuccess,
    '--mrc-diff-removed': token.colorError,
    '--mrc-diff-changed': token.colorWarning,
    '--mrc-diff-moved': token.colorWarning,
  } as React.CSSProperties;
  const autosave = useAutosave();
  const [modal, contextHolder] = Antd.Modal.useModal();
  const [versions, setVersions] = React.useState<storageVersions.VersionInfo[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [descriptionDialog, setDescriptionDialog] = React.useState<DescriptionDialog | null>(null);
  const descriptionRef = React.useRef<DescriptionRef>(null);
  const [fields, setFields] = React.useState<VersionFieldValues>(EMPTY_VERSION_FIELD_VALUES);
  const [cleanUpOpen, setCleanUpOpen] = React.useState(false);
  const [details, setDetails] = React.useState<Details | null>(null);
  const [detailsModuleId, setDetailsModuleId] = React.useState('');
  const [comparison, setComparison] = React.useState<Comparison | null>(null);
  const [selectedModuleId, setSelectedModuleId] = React.useState('');
  const [picker, setPicker] = React.useState<Picker | null>(null);
  // What is being saved as a new project: a version, or the current project if version is null.
  const [saveAsSource, setSaveAsSource] =
      React.useState<{ version: storageVersions.VersionInfo | null } | null>(null);
  const [newProjectName, setNewProjectName] = React.useState('');
  const [allProjectNames, setAllProjectNames] = React.useState<string[]>([]);
  const [scrollTogether, setScrollTogether] = React.useState(true);
  const [changeIndex, setChangeIndex] = React.useState(-1);
  // The compare view's workspaces, and when each was last scrolled to match the other.
  const workspacesRef = React.useRef<Record<Pane, Blockly.WorkspaceSvg | null>>(
      { left: null, right: null });
  const drivenAtRef = React.useRef(new Map<string, number>());
  const scrollTogetherRef = React.useRef(scrollTogether);
  scrollTogetherRef.current = scrollTogether;
  const currentChangeBlocksRef = React.useRef<Blockly.BlockSvg[]>([]);

  const projectName = props.currentProject?.projectName ?? '';
  const allTags = collectTags(versions);

  const formatDate = useFormatVersionDate();
  // The filters and the page of the version list are kept here, so that they aren't lost while a
  // version's details or a comparison is shown.
  const filters = useVersionFilters(versions);

  /** Returns the text that identifies a version: its description, or else when it was created. */
  const getVersionLabel = (version: storageVersions.VersionInfo): string =>
      version.description || formatDate(version.createdAt);

  const loadVersions = async (): Promise<void> => {
    if (!props.storage || !projectName) {
      return;
    }
    setLoading(true);
    try {
      const list = await storageVersions.listVersions(props.storage, projectName);
      setVersions(list);
      // The version whose details are shown might have been changed.
      setDetails(d => {
        if (!d?.version) {
          return d;
        }
        const version = list.find(v => v.versionId === d.version!.versionId);
        return version ? { ...d, version } : null;
      });
    } catch (e) {
      console.error('Failed to load versions:', e);
      props.setAlertErrorMessage(t('VERSIONS.LOAD_FAILED'));
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    if (!props.isOpen) {
      setComparison(null);
      setSelectedModuleId('');
      setDetails(null);
      setDetailsModuleId('');
      setPicker(null);
      return;
    }
    filters.reset(false);
    setCleanUpOpen(false);
    loadVersions();
  }, [props.isOpen, props.storage, projectName]);

  const openCreateDialog = (): void => {
    setFields(EMPTY_VERSION_FIELD_VALUES);
    setDescriptionDialog({ mode: 'create' });
  };

  const openEditDialog = (version: storageVersions.VersionInfo): void => {
    setFields({ description: version.description, tags: version.tags, notes: version.notes });
    setDescriptionDialog({ mode: 'edit', version: version });
  };

  const handleDescriptionDialogOk = async (): Promise<void> => {
    if (!props.storage || !descriptionDialog) {
      return;
    }
    setBusy(true);
    try {
      if (descriptionDialog.mode === 'create') {
        // Save the current tab first, so that the version includes the latest changes.
        await autosave.triggerSave();
        await storageVersions.createVersion(
            props.storage, projectName, fields.description, fields.tags, fields.notes);
        // Versions are listed newest first, so the new version is on the first page next time.
        filters.setPage(1);
        setDescriptionDialog(null);
        // Once the version is created, the versions dialog is closed too.
        props.onClose();
        return;
      } else {
        await storageVersions.updateVersion(
            props.storage, projectName, descriptionDialog.version.versionId,
            fields.description, fields.tags, fields.notes);
      }
      setDescriptionDialog(null);
      await loadVersions();
    } catch (e) {
      console.error('Failed to save version:', e);
      props.setAlertErrorMessage(t(descriptionDialog.mode === 'create'
          ? 'VERSIONS.CREATE_FAILED' : 'VERSIONS.UPDATE_FAILED'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (version: storageVersions.VersionInfo): Promise<void> => {
    if (!props.storage) {
      return;
    }
    try {
      await storageVersions.deleteVersion(props.storage, projectName, version.versionId);
      if (details?.version?.versionId === version.versionId) {
        setDetails(null);
      }
      await loadVersions();
    } catch (e) {
      console.error('Failed to delete version:', e);
      props.setAlertErrorMessage(t('VERSIONS.DELETE_FAILED'));
    }
  };

  /**
   * Shows the details of a version (its description, tags, and blocks), or of the current project
   * if version is null.
   */
  const openDetails = async (version: storageVersions.VersionInfo | null): Promise<void> => {
    if (!props.storage) {
      return;
    }
    setBusy(true);
    try {
      await autosave.triggerSave();
      const currentFiles = await storageProject.fetchProjectFiles(props.storage, projectName);
      const versionFiles = version
          ? await storageVersions.fetchVersionFiles(props.storage, projectName, version.versionId)
          : currentFiles;
      const moduleDiffs = versionDiff.diffModules(versionFiles, versionFiles);
      const hasChanges = version !== null && await storageVersions.hasChangesBetween(
          projectName, versionFiles, currentFiles);
      setDetails({ version, moduleDiffs, hasChanges });
      setDetailsModuleId(moduleDiffs.length ? moduleDiffs[0].moduleId : '');
    } catch (e) {
      console.error('Failed to load version:', e);
      props.setAlertErrorMessage(getProjectErrorMessage(t, e, 'VERSIONS.LOAD_VERSION_FAILED'));
    } finally {
      setBusy(false);
    }
  };

  /**
   * Downloads a version (or the current project, if version is null), the same way the project
   * is downloaded.
   */
  const handleDownloadVersion = async (
      version: storageVersions.VersionInfo | null): Promise<void> => {
    if (!props.storage) {
      return;
    }
    try {
      const blobUrl = version
          ? await storageVersions.downloadVersion(props.storage, projectName, version.versionId)
          : await storageProject.downloadProject(props.storage, projectName);
      // The file name is used as the project name when the file is uploaded, so it has only
      // letters, digits, and underscores. The current project's file is named like it is when
      // the project is downloaded.
      const d = version ? new Date(version.createdAt) : new Date(NaN);
      const pad = (n: number): string => String(n).padStart(2, '0');
      const timestamp = isNaN(d.getTime()) ? '' :
          '_' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) +
          '_' + pad(d.getHours()) + pad(d.getMinutes());
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = projectName + timestamp + storageNames.UPLOAD_DOWNLOAD_FILE_EXTENSION;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    } catch (e) {
      console.error('Failed to download version:', e);
      props.setAlertErrorMessage(t('DOWNLOAD_FAILED'));
    }
  };

  /**
   * Shows the compare view, with the left and right choices (versions, or the current project) in
   * the left and right panes. The module that was shown is still shown, if both choices have it.
   */
  const compare = async (left: VersionChoice, right: VersionChoice): Promise<void> => {
    if (!props.storage) {
      return;
    }
    const storage = props.storage;
    setBusy(true);
    try {
      await autosave.triggerSave();
      const currentFiles = await storageProject.fetchProjectFiles(storage, projectName);
      const fetchFiles = (choice: VersionChoice): Promise<{[fileName: string]: string}> => choice
          ? storageVersions.fetchVersionFiles(storage, projectName, choice.versionId)
          : Promise.resolve(currentFiles);
      const leftFiles = await fetchFiles(left);
      const rightFiles = await fetchFiles(right);
      const makeSide = async (
          version: VersionChoice, files: {[fileName: string]: string}): Promise<ComparisonSide> => ({
        version,
        differsFromCurrent: version !== null &&
            await storageVersions.hasChangesBetween(projectName, files, currentFiles),
      });
      const moduleDiffs = versionDiff.diffModules(leftFiles, rightFiles);
      setComparison({
        left: await makeSide(left, leftFiles),
        right: await makeSide(right, rightFiles),
        moduleDiffs,
      });
      selectModule(moduleDiffs.some(diff => diff.moduleId === selectedModuleId)
          ? selectedModuleId
          : moduleDiffs.length ? moduleDiffs[0].moduleId : '');
    } catch (e) {
      console.error('Failed to compare with version:', e);
      props.setAlertErrorMessage(getProjectErrorMessage(t, e, 'VERSIONS.COMPARE_FAILED'));
    } finally {
      setBusy(false);
    }
  };

  /** Compares two choices, with the one that was created first in the left pane. */
  const compareInOrder = (a: VersionChoice, b: VersionChoice): Promise<void> =>
      isOlder(b, a) ? compare(b, a) : compare(a, b);

  /**
   * Shows the version picker, for choosing what to compare a version (or the current project)
   * with.
   */
  const openCompareWithPicker = (version: VersionChoice): void => {
    setPicker({
      title: t('VERSIONS.CHOOSE_VERSION_TITLE'),
      disabled: version,
      onChoose: (choice) => {
        setPicker(null);
        compareInOrder(version, choice);
      },
    });
  };

  /** Shows the version picker, for choosing what is in one pane of the compare view. */
  const openSidePicker = (c: Comparison, pane: Pane): void => {
    const otherPane = getOtherPane(pane);
    setPicker({
      title: t(pane === 'left' ? 'VERSIONS.CHOOSE_LEFT_TITLE' : 'VERSIONS.CHOOSE_RIGHT_TITLE'),
      selected: c[pane].version,
      disabled: c[otherPane].version,
      onChoose: (choice) => {
        setPicker(null);
        if (pane === 'left') {
          compare(choice, c.right.version);
        } else {
          compare(c.left.version, choice);
        }
      },
    });
  };

  const confirmRestoreHere = (version: storageVersions.VersionInfo): void => {
    modal.confirm({
      title: t('VERSIONS.RESTORE_HERE'),
      content: t('VERSIONS.RESTORE_HERE_CONFIRM'),
      okText: t('VERSIONS.RESTORE'),
      cancelText: t('CANCEL'),
      onOk: () => handleRestoreHere(version),
    });
  };

  const handleRestoreHere = async (version: storageVersions.VersionInfo): Promise<void> => {
    const storage = props.storage;
    if (!storage || !projectName) {
      return;
    }
    // Save the current tab, and then close the project so that its editors are gone before the
    // files change. Otherwise an editor could save its blocks over the restored ones.
    await autosave.triggerSave();
    props.setCurrentProject(null);
    await new Promise(resolve => setTimeout(resolve, 0));
    let restored = false;
    try {
      await storageVersions.restoreVersionInPlace(
          storage, projectName, version.versionId,
          t('VERSIONS.AUTO_BEFORE_RESTORE', { name: getVersionLabel(version) }));
      restored = true;
    } catch (e) {
      console.error('Failed to restore version:', e);
      props.setAlertErrorMessage(getProjectErrorMessage(t, e, 'VERSIONS.RESTORE_FAILED'));
    }
    try {
      props.setCurrentProject(await storageProject.fetchProject(storage, projectName));
    } catch (e) {
      console.error('Failed to reopen the project after restoring a version:', e);
      props.setAlertErrorMessage(getProjectErrorMessage(t, e, 'VERSIONS.RESTORE_FAILED'));
      return;
    }
    if (restored) {
      props.onClose();
    }
  };

  /** Asks for the name of a new project to save a version (or the current project) as. */
  const openRestoreAsNewDialog = async (
      version: storageVersions.VersionInfo | null): Promise<void> => {
    if (!props.storage) {
      return;
    }
    const projectNames = await storageProject.listProjectNames(props.storage);
    setAllProjectNames(projectNames);
    setNewProjectName(storageNames.makeUniqueName(projectName, projectNames));
    setSaveAsSource({ version });
  };

  const isNewProjectNameValid = storageNames.isValidClassName(newProjectName.trim()) &&
      !allProjectNames.includes(newProjectName.trim());

  const handleRestoreAsNew = async (): Promise<void> => {
    if (!props.storage || !saveAsSource || !isNewProjectNameValid) {
      return;
    }
    const name = newProjectName.trim();
    setBusy(true);
    try {
      await autosave.triggerSave();
      if (saveAsSource.version) {
        await storageVersions.restoreVersionAsNewProject(
            props.storage, projectName, saveAsSource.version.versionId, name);
      } else {
        // Like a version saved as a new project, the copy has a new projectId and no versions.
        await storageProject.copyProject(props.storage, projectName, name);
      }
      props.setCurrentProject(await storageProject.fetchProject(props.storage, name));
      setSaveAsSource(null);
      props.onClose();
    } catch (e) {
      console.error('Failed to restore version as a new project:', e);
      props.setAlertErrorMessage(getProjectErrorMessage(t, e, 'VERSIONS.RESTORE_FAILED'));
    } finally {
      setBusy(false);
    }
  };

  /**
   * Renders the Restore button, which restores the project to the version. It is disabled if the
   * version is the same as the current project.
   */
  const renderRestoreButton = (
      version: storageVersions.VersionInfo, hasChanges: boolean): React.JSX.Element => (
    <Antd.Tooltip title={hasChanges ? undefined : t('VERSIONS.SAME_AS_CURRENT')}>
      <Antd.Button
        size="small"
        icon={<RollbackOutlined />}
        disabled={!hasChanges}
        onClick={() => confirmRestoreHere(version)}
      >
        {t('VERSIONS.RESTORE')}
      </Antd.Button>
    </Antd.Tooltip>
  );

  /** Returns the title of the dialog for saving a version (or the current project) as a new one. */
  const getSaveAsTitle = (version: storageVersions.VersionInfo | null): string =>
      version ? t('VERSIONS.RESTORE_AS_NEW') : t('VERSIONS.SAVE_AS_NEW_PROJECT');

  /**
   * Renders the Save As button, which makes a new project from the version (or the current
   * project, if version is null).
   */
  const renderSaveAsButton = (version: storageVersions.VersionInfo | null): React.JSX.Element => (
    <Antd.Tooltip title={getSaveAsTitle(version)}>
      <Antd.Button
        size="small" icon={<CopyOutlined />} onClick={() => openRestoreAsNewDialog(version)}>
        {t('VERSIONS.SAVE_AS') + '...'}
      </Antd.Button>
    </Antd.Tooltip>
  );

  /**
   * Renders the buttons for comparing the version with the current project, and with another
   * version (or, for a version, the current project). For the current project (if version is
   * null), there is only the second one.
   */
  const renderCompareButtons = (version: storageVersions.VersionInfo | null): React.JSX.Element => (
    <>
      {version && (
        <Antd.Button size="small" icon={<DiffOutlined />} onClick={() => compare(version, null)}>
          {t('VERSIONS.COMPARE_WITH_CURRENT')}
        </Antd.Button>
      )}
      <Antd.Button
        size="small"
        icon={<DiffOutlined />}
        disabled={version === null && versions.length === 0}
        onClick={() => openCompareWithPicker(version)}
      >
        {t('VERSIONS.COMPARE_WITH_VERSION') + '...'}
      </Antd.Button>
    </>
  );

  const columns: Antd.TableProps<storageVersions.VersionInfo>['columns'] = [
    ...useVersionColumns(),
    {
      title: t('VERSIONS.ACTIONS'),
      key: 'actions',
      width: 120,
      render: (_: unknown, version) => (
        // Clicking a row shows its details, so clicks on these buttons (and their popups, whose
        // events bubble through React) shouldn't reach the row.
        <div onClick={(e) => e.stopPropagation()}>{renderVersionActions(version)}</div>
      ),
    },
  ];

  /**
   * Renders the current project, above the filters and the versions, since it isn't filtered or
   * paged like they are. Clicking it shows its details, like clicking a version does. The Create
   * Version button is to its left, outside the bar.
   */
  const renderCurrent = (): React.JSX.Element => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
      <Antd.Button
        type="primary"
        icon={<PlusOutlined />}
        onClick={openCreateDialog}
        disabled={!props.storage || !projectName}
      >
        {t('VERSIONS.CREATE')}
      </Antd.Button>
      <CurrentVersionBar
        onClick={() => openDetails(null)}
        extra={
          <Antd.Button size="small" icon={<EyeOutlined />} onClick={() => openDetails(null)}>
            {t('VERSIONS.VIEW')}
          </Antd.Button>
        }
      />
    </div>
  );

  /**
   * Renders the buttons for comparing a version with the current project, editing its details,
   * and deleting it.
   */
  const renderVersionActions = (version: storageVersions.VersionInfo): React.JSX.Element => (
    <Antd.Space size={4}>
      <Antd.Tooltip title={t('VERSIONS.COMPARE_WITH_CURRENT')}>
        <Antd.Button
          size="small"
          icon={<DiffOutlined />}
          aria-label={t('VERSIONS.COMPARE_WITH_CURRENT')}
          onClick={() => compare(version, null)}
        />
      </Antd.Tooltip>
      <Antd.Tooltip title={t('VERSIONS.EDIT_DESCRIPTION')}>
        <Antd.Button size="small" icon={<EditOutlined />} onClick={() => openEditDialog(version)} />
      </Antd.Tooltip>
      <Antd.Popconfirm
        title={t('VERSIONS.DELETE_CONFIRM')}
        okText={t('DELETE')}
        cancelText={t('CANCEL')}
        onConfirm={() => handleDelete(version)}
      >
        <Antd.Tooltip title={t('DELETE')}>
          <Antd.Button size="small" danger icon={<DeleteOutlined />} />
        </Antd.Tooltip>
      </Antd.Popconfirm>
    </Antd.Space>
  );

  const renderVersionList = (): React.JSX.Element => (
    <>
      {renderCurrent()}
      {versions.length > 0 && filters.renderFilters()}
      <Antd.Table<storageVersions.VersionInfo>
        rowKey="versionId"
        size="small"
        // The table's edge shadows (::before and ::after of .ant-table-container) stick out
        // 1px below it, which makes the dialog body scroll when the table is last in it.
        style={{ marginBottom: 1 }}
        loading={loading || busy}
        columns={columns}
        dataSource={filters.pageVersions}
        pagination={false}
        onRow={(version) => ({
          onClick: () => openDetails(version),
          style: { cursor: 'pointer' },
        })}
        locale={{
          emptyText: (
            <Antd.Empty
              image={Antd.Empty.PRESENTED_IMAGE_SIMPLE}
              description={versions.length === 0
                  ? t('VERSIONS.NO_VERSIONS') : t('VERSIONS.NO_MATCHING_VERSIONS')}
            >
              {versions.length > 0 && (
                <Antd.Button size="small" onClick={filters.clearFilters}>
                  {t('VERSIONS.FILTER_CLEAR')}
                </Antd.Button>
              )}
            </Antd.Empty>
          ),
        }}
      />
      {filters.renderPagination()}
    </>
  );

  /** Renders a list of modules, with the selected one highlighted. */
  const renderModuleList = (
      moduleDiffs: versionDiff.ModuleDiff[], selected: string, onSelect: (moduleId: string) => void,
      showChanges: boolean): React.JSX.Element => (
    <div style={{ width: MODULE_LIST_WIDTH, flex: '0 0 auto', overflow: 'auto' }}>
      {/* Listy only lays out the items, so each one is laid out here: the module's icon, its
          name (and what it was renamed from), and how it changed. It isn't virtual, since a
          project only has a few modules and the list scrolls with this div. Listy draws the
          line between items, but its padding is moved into each item so that the selected
          one's background fills the row. */}
      <Antd.Listy<versionDiff.ModuleDiff>
        items={moduleDiffs}
        rowKey="moduleId"
        virtual={false}
        styles={{ item: { padding: 0 } }}
        itemRender={(diff) => {
          const className = diff.rightClassName ?? diff.leftClassName!;
          const renamed = diff.leftClassName && diff.rightClassName &&
              diff.leftClassName !== diff.rightClassName;
          return (
            <div
              role="button"
              tabIndex={0}
              aria-pressed={diff.moduleId === selected}
              onClick={() => onSelect(diff.moduleId)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(diff.moduleId);
                }
              }}
              style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: '8px 8px', cursor: 'pointer',
                background: diff.moduleId === selected ? token.controlItemBgActive : undefined,
              }}
            >
              {TabTypeUtils.getIcon(MODULE_TYPE_TO_TAB_TYPE[diff.moduleType])}
              <div style={{ flex: '1 1 auto', minWidth: 0 }}>
                <Antd.Typography.Text strong ellipsis style={{ display: 'block' }}>
                  {className}
                </Antd.Typography.Text>
                {renamed && (
                  <Antd.Typography.Text type="secondary" ellipsis style={{ display: 'block' }}>
                    {t('VERSIONS.RENAMED_FROM', { name: diff.leftClassName })}
                  </Antd.Typography.Text>
                )}
              </div>
              {showChanges && (
                <Antd.Tag
                  style={{
                    ...getStatusTagStyle(token, CHANGE_TAG_STATUSES[diff.change]),
                    marginInlineEnd: 0,
                  }}
                >
                  {t(CHANGE_LABEL_KEYS[diff.change])}
                </Antd.Tag>
              )}
            </div>
          );
        }}
      />
    </div>
  );

  /**
   * Renders the details of a version: when it was created, its tags and description, what can be
   * done with it, and its blocks, which can be looked at but not changed. The current project's
   * details (if d.version is null) are the same, except for what doesn't apply to it: it has no
   * date, tags, or description, and can't be restored or compared with itself.
   */
  const renderDetails = (d: Details): React.JSX.Element => {
    const selected = d.moduleDiffs.find(diff => diff.moduleId === detailsModuleId) ?? null;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <div style={{ flex: '0 0 auto', marginBottom: 12 }}>
          {d.version ? (
            <>
              {/* The title is the version's description, or its date if it has no description
                  (see getVersionLabel), so whichever one is in the title isn't repeated here.
                  It is on its own line, above the buttons: Space is inline unless it is flex. */}
              <Antd.Space size={8} wrap style={{ display: 'flex', marginBottom: 8 }}>
                {d.version.description ? (
                  <Antd.Typography.Text strong>
                    {formatDate(d.version.createdAt)}
                  </Antd.Typography.Text>
                ) : (
                  <Antd.Typography.Text type="secondary">
                    {t('VERSIONS.NO_DESCRIPTION')}
                  </Antd.Typography.Text>
                )}
                <VersionTagList tags={d.version.tags} />
                <Antd.Tooltip title={t('VERSIONS.EDIT_DESCRIPTION')}>
                  <Antd.Button
                    size="small" type="text" icon={<EditOutlined />}
                    onClick={() => openEditDialog(d.version!)} />
                </Antd.Tooltip>
              </Antd.Space>
              {d.version.notes && (
                <Antd.Typography.Paragraph
                  style={{ whiteSpace: 'pre-wrap', marginBottom: 8, maxHeight: 120, overflowY: 'auto' }}
                >
                  {d.version.notes}
                </Antd.Typography.Paragraph>
              )}
            </>
          ) : (
            <Antd.Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
              {t('VERSIONS.CURRENT_DESCRIPTION')}
            </Antd.Typography.Paragraph>
          )}
          <Antd.Space size={8} wrap>
            {d.version ? renderRestoreButton(d.version, d.hasChanges) : (
              <Antd.Button
                size="small" type="primary" icon={<PlusOutlined />} onClick={openCreateDialog}>
                {t('VERSIONS.CREATE')}
              </Antd.Button>
            )}
            {renderSaveAsButton(d.version)}
            <Antd.Button
              size="small" icon={<DownloadOutlined />}
              onClick={() => handleDownloadVersion(d.version)}
            >
              {t('DOWNLOAD')}
            </Antd.Button>
            <Antd.Divider orientation="vertical" />
            {renderCompareButtons(d.version)}
          </Antd.Space>
        </div>
        <div style={{ display: 'flex', flex: '1 1 auto', minHeight: 0, gap: 12 }}>
          {renderModuleList(d.moduleDiffs, detailsModuleId, setDetailsModuleId, false)}
          <div style={{ flex: '1 1 auto', minWidth: 0, border: previewBorder }}>
            {selected?.rightContentText && (
              <ReadOnlyBlocklyPreview
                key={selected.moduleId}
                moduleContentText={selected.rightContentText}
                theme={props.theme}
                renderer={props.renderer}
              />
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderLegendItem = (
      color: string, label: string, borderStyle: string = 'solid'): React.JSX.Element => (
    <Antd.Space size={4}>
      <span style={{
        display: 'inline-block', width: 14, height: 14, border: `3px ${borderStyle} ${color}`,
        borderRadius: 3,
      }} />
      {label}
    </Antd.Space>
  );

  const renderPreviewPane = (
      pane: Pane, contentText: string | null, emptyText: string,
      highlights: BlockHighlights): React.JSX.Element => (
    <div style={{ flex: '1 1 0', minWidth: 0, border: previewBorder }}>
      {contentText ? (
        <ReadOnlyBlocklyPreview
          moduleContentText={contentText}
          theme={props.theme}
          renderer={props.renderer}
          selectable={false}
          highlights={highlights}
          onWorkspaceChanged={(workspace) => handleWorkspaceChanged(pane, workspace)}
        />
      ) : (
        <Antd.Empty
          image={Antd.Empty.PRESENTED_IMAGE_SIMPLE}
          description={emptyText}
          style={{ marginTop: 48 }}
        />
      )}
    </div>
  );

  /** Returns the text for a pane whose choice doesn't have the selected module. */
  const getNotInText = (side: ComparisonSide): string =>
      side.version ? t('VERSIONS.NOT_IN_VERSION') : t('VERSIONS.NOT_IN_CURRENT');

  const selectedDiff = comparison?.moduleDiffs.find(d => d.moduleId === selectedModuleId) ?? null;
  // An unchanged module is shown in one preview, since both would show the same blocks.
  const isUnchanged = selectedDiff?.change === versionDiff.ModuleChange.UNCHANGED;
  const changeCount = selectedDiff
      ? selectedDiff.blockDiff.addedGroups.size + selectedDiff.blockDiff.removedGroups.size +
          selectedDiff.blockDiff.changed.size
      : 0;

  const selectModule = (moduleId: string): void => {
    currentChangeBlocksRef.current = [];
    setChangeIndex(-1);
    setSelectedModuleId(moduleId);
  };

  /** Returns the changes in the selected module, in order from top to bottom. */
  const getChanges = (): BlockChange[] => {
    if (!selectedDiff) {
      return [];
    }
    const blockDiff = selectedDiff.blockDiff;
    const changes: BlockChange[] = [
      ...[...blockDiff.removedGroups].map(blockId => ({ blockId, panes: ['left'] as Pane[] })),
      ...[...blockDiff.changed].map(
          blockId => ({ blockId, panes: ['right', 'left'] as Pane[] })),
      ...[...blockDiff.addedGroups].map(blockId => ({ blockId, panes: ['right'] as Pane[] })),
    ];
    const getPosition = (change: BlockChange): Blockly.utils.Coordinate =>
        workspacesRef.current[change.panes[0]]?.getBlockById(change.blockId)
            ?.getRelativeToSurfaceXY() ?? new Blockly.utils.Coordinate(0, 0);
    const positions = new Map(changes.map(change => [change, getPosition(change)]));
    return changes.sort((a, b) =>
        (positions.get(a)!.y - positions.get(b)!.y) || (positions.get(a)!.x - positions.get(b)!.x));
  };

  /** Scrolls the panes to the change at the given index. */
  const goToChange = (index: number): void => {
    const changes = getChanges();
    if (!changes.length) {
      return;
    }
    const i = Math.min(Math.max(index, 0), changes.length - 1);
    const change = changes[i];
    currentChangeBlocksRef.current.forEach(block => block.removeClass(CURRENT_CHANGE_CLASS));
    currentChangeBlocksRef.current = [];
    // Center the block in each pane that shows it. Those panes don't scroll the other one, since
    // the block's position can be different in each.
    for (const pane of change.panes) {
      const workspace = workspacesRef.current[pane];
      const block = workspace?.getBlockById(change.blockId);
      if (workspace && block) {
        drivenAtRef.current.set(workspace.id, Date.now());
        workspace.centerOnBlock(change.blockId);
        block.addClass(CURRENT_CHANGE_CLASS);
        currentChangeBlocksRef.current.push(block);
      }
    }
    if (change.panes.length === 1 && scrollTogetherRef.current) {
      const from = workspacesRef.current[change.panes[0]];
      const to = workspacesRef.current[getOtherPane(change.panes[0])];
      if (from && to) {
        matchViewport(from, to, drivenAtRef.current);
      }
    }
    setChangeIndex(i);
  };

  const handleWorkspaceChanged = (pane: Pane, workspace: Blockly.WorkspaceSvg | null): void => {
    workspacesRef.current[pane] = workspace;
    if (!workspace) {
      return;
    }
    workspace.addChangeListener((event: Blockly.Events.Abstract) => {
      if (event.type !== Blockly.Events.VIEWPORT_CHANGE || !scrollTogetherRef.current) {
        return;
      }
      const drivenAt = drivenAtRef.current.get(workspace.id);
      if (drivenAt !== undefined && Date.now() - drivenAt < SCROLL_SYNC_IGNORE_MS) {
        return;
      }
      const other = workspacesRef.current[getOtherPane(pane)];
      if (other) {
        matchViewport(workspace, other, drivenAtRef.current);
      }
    });
    // Once every pane that has blocks is loaded, go to the first change.
    const loaded =
        (!selectedDiff?.leftContentText || workspacesRef.current.left) &&
        (!selectedDiff?.rightContentText || workspacesRef.current.right);
    if (loaded) {
      setTimeout(() => goToChange(0), 0);
    }
  };

  const handleScrollTogetherChange = (checked: boolean): void => {
    setScrollTogether(checked);
    const left = workspacesRef.current.left;
    const right = workspacesRef.current.right;
    if (checked && left && right) {
      matchViewport(right, left, drivenAtRef.current);
    }
  };

  // These are memoized so that the previews aren't recreated every time this renders.
  const leftHighlights = React.useMemo<BlockHighlights>(() => ({
    removed: selectedDiff?.blockDiff.removed,
    changed: selectedDiff?.blockDiff.changed,
    moved: selectedDiff?.blockDiff.moved,
  }), [selectedDiff]);
  const rightHighlights = React.useMemo<BlockHighlights>(() => ({
    added: selectedDiff?.blockDiff.added,
    changed: selectedDiff?.blockDiff.changed,
    moved: selectedDiff?.blockDiff.moved,
  }), [selectedDiff]);

  const renderChangeNavigation = (): React.JSX.Element => (
    <div style={{
      display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
      gap: 8, marginBottom: 8, flex: '0 0 auto',
    }}>
      <Antd.Space wrap>
        <Antd.Button
          size="small"
          icon={<ArrowUpOutlined />}
          disabled={changeCount === 0 || changeIndex <= 0}
          onClick={() => goToChange(changeIndex - 1)}
        >
          {t('VERSIONS.PREVIOUS_CHANGE')}
        </Antd.Button>
        <Antd.Button
          size="small"
          icon={<ArrowDownOutlined />}
          disabled={changeCount === 0 || changeIndex >= changeCount - 1}
          onClick={() => goToChange(changeIndex + 1)}
        >
          {t('VERSIONS.NEXT_CHANGE')}
        </Antd.Button>
        <Antd.Typography.Text type="secondary">
          {changeCount === 0
              ? t('VERSIONS.NO_CHANGES')
              : t('VERSIONS.CHANGE_POSITION',
                  { index: Math.max(changeIndex, 0) + 1, count: changeCount })}
        </Antd.Typography.Text>
        {selectedDiff && selectedDiff.blockDiff.moved.size > 0 && (
          <Antd.Typography.Text type="secondary" style={{ marginLeft: 16 }}>
            {t('VERSIONS.MOVED_COUNT', { count: selectedDiff.blockDiff.moved.size })}
          </Antd.Typography.Text>
        )}
        <Antd.Switch
          size="small"
          checked={scrollTogether}
          onChange={handleScrollTogetherChange}
          checkedChildren={<LinkOutlined />}
          unCheckedChildren={<DisconnectOutlined />}
          style={{ marginLeft: 16 }}
        />
        <Antd.Typography.Text>{t('VERSIONS.SCROLL_TOGETHER')}</Antd.Typography.Text>
      </Antd.Space>
      <Antd.Space size={16} wrap>
        {renderLegendItem('var(--mrc-diff-added)', t('VERSIONS.LEGEND_ADDED'))}
        {renderLegendItem('var(--mrc-diff-removed)', t('VERSIONS.LEGEND_REMOVED'))}
        {renderLegendItem('var(--mrc-diff-changed)', t('VERSIONS.LEGEND_CHANGED'))}
        {renderLegendItem('var(--mrc-diff-moved)', t('VERSIONS.LEGEND_MOVED'), 'dotted')}
      </Antd.Space>
    </div>
  );

  /**
   * Renders what is in one pane of the compare view (a version, or the current project), with a
   * button for choosing something else, and, for a version, the buttons for restoring it.
   */
  const renderComparisonSide = (c: Comparison, pane: Pane): React.JSX.Element => {
    const version = c[pane].version;
    return (
      <div style={{
        flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8,
        padding: '8px 12px', border: `1px solid ${token.colorBorderSecondary}`,
        borderRadius: token.borderRadiusLG, background: token.colorFillQuaternary,
      }}>
        <Antd.Space size={8} wrap>
          {version ? (
            <>
              <Antd.Typography.Text strong>{getVersionLabel(version)}</Antd.Typography.Text>
              <VersionNotesIcon version={version} />
              {/* The label is the description, or the date if there is no description. */}
              {version.description && (
                <Antd.Typography.Text type="secondary">
                  {formatDate(version.createdAt)}
                </Antd.Typography.Text>
              )}
              <VersionTagList tags={version.tags} />
            </>
          ) : (
            <>
              <Antd.Typography.Text strong>{t('VERSIONS.CURRENT')}</Antd.Typography.Text>
              <Antd.Typography.Text type="secondary">
                {t('VERSIONS.CURRENT_DESCRIPTION')}
              </Antd.Typography.Text>
            </>
          )}
        </Antd.Space>
        <Antd.Space size={8} wrap>
          <Antd.Button
            size="small" icon={<UnorderedListOutlined />} onClick={() => openSidePicker(c, pane)}>
            {t('VERSIONS.CHOOSE') + '...'}
          </Antd.Button>
          {version && renderRestoreButton(version, c[pane].differsFromCurrent)}
          {version && renderSaveAsButton(version)}
        </Antd.Space>
      </div>
    );
  };

  const renderComparison = (c: Comparison): React.JSX.Element => (
    <div style={{ display: 'flex', height: '100%', gap: 12 }}>
      {renderModuleList(c.moduleDiffs, selectedModuleId, selectModule, true)}
      <div style={{ display: 'flex', flexDirection: 'column', flex: '1 1 auto', minWidth: 0 }}>
        {/* The halves line up with the panes below them. The swap button is over the gap
            between them. */}
        <div style={{
          position: 'relative', display: 'flex', gap: PANE_GAP, marginBottom: 8, flex: '0 0 auto',
        }}>
          {renderComparisonSide(c, 'left')}
          {renderComparisonSide(c, 'right')}
          <Antd.Tooltip title={t('VERSIONS.SWAP_SIDES')}>
            <Antd.Button
              size="small"
              shape="circle"
              icon={<SwapOutlined />}
              aria-label={t('VERSIONS.SWAP_SIDES')}
              onClick={() => compare(c.right.version, c.left.version)}
              style={{
                position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)',
              }}
            />
          </Antd.Tooltip>
        </div>
        {selectedDiff && !isUnchanged && renderChangeNavigation()}
        {selectedDiff && (
          <div style={{ display: 'flex', flex: '1 1 auto', minHeight: 0, gap: PANE_GAP }}>
            {isUnchanged ? (
              // Both panes would show the same blocks, so one preview fills them both.
              renderPreviewPane(
                  'right', selectedDiff.rightContentText, getNotInText(c.right), rightHighlights)
            ) : (
              <>
                {renderPreviewPane(
                    'left', selectedDiff.leftContentText, getNotInText(c.left), leftHighlights)}
                {renderPreviewPane(
                    'right', selectedDiff.rightContentText, getNotInText(c.right),
                    rightHighlights)}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );

  /**
   * In the compare view, goes back to the version's details (or the list of versions). In the
   * details, goes back to the list of versions. Otherwise, closes the dialog.
   */
  const handleCloseOrBack = (): void => {
    if (comparison) {
      setComparison(null);
      setSelectedModuleId('');
    } else if (details) {
      setDetails(null);
      setDetailsModuleId('');
    } else {
      props.onClose();
    }
  };

  const getTitle = (): string => {
    if (comparison) {
      return t('VERSIONS.COMPARE_TITLE');
    }
    if (details) {
      return details.version
          ? t('VERSIONS.DETAILS_TITLE', { name: getVersionLabel(details.version) })
          : t('VERSIONS.CURRENT');
    }
    return t('VERSIONS.TITLE');
  };

  return (
    <>
      {contextHolder}
      <CleanUpVersionsModal
        isOpen={cleanUpOpen}
        onClose={() => setCleanUpOpen(false)}
        onDeleted={loadVersions}
        storage={props.storage}
        projectName={projectName}
        versions={versions}
        setAlertErrorMessage={props.setAlertErrorMessage}
      />
      <Antd.Modal
        title={getTitle()}
        open={props.isOpen}
        onCancel={handleCloseOrBack}
        footer={(comparison || details) ? (
          <Antd.Button icon={<ArrowLeftOutlined />} onClick={handleCloseOrBack}>
            {t('VERSIONS.BACK')}
          </Antd.Button>
        ) : (
          // Clean Up is on the left, away from OK, since it is for deleting versions.
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <div>
              {versions.length > 0 && (
                <Antd.Button icon={<ClearOutlined />} onClick={() => setCleanUpOpen(true)}>
                  {t('VERSIONS.CLEAN_UP')}
                </Antd.Button>
              )}
            </div>
            <Antd.Button type="primary" onClick={handleCloseOrBack}>
              {t('OK')}
            </Antd.Button>
          </div>
        )}
        width={MODAL_WIDTH}
        style={{ top: MODAL_TOP }}
        styles={{ body: {
          // The details and compare views fill the dialog, for their block previews. The list is
          // only as tall as it needs to be.
          ...((comparison || details)
              ? { height: MODAL_BODY_HEIGHT } : { maxHeight: MODAL_BODY_HEIGHT }),
          overflow: 'auto',
          ...diffColors,
        } }}
      >
        {comparison ? renderComparison(comparison)
            : details ? renderDetails(details)
            : renderVersionList()}
      </Antd.Modal>

      <VersionPickerModal
        isOpen={picker !== null}
        ownerOpen={props.isOpen}
        title={picker?.title ?? ''}
        versions={versions}
        selected={picker?.selected}
        disabled={picker?.disabled}
        onChoose={(choice) => picker?.onChoose(choice)}
        onClose={() => setPicker(null)}
      />

      <Antd.Modal
        title={descriptionDialog?.mode === 'edit'
            ? t('VERSIONS.EDIT_DESCRIPTION') : t('VERSIONS.CREATE_TITLE')}
        open={descriptionDialog !== null}
        onCancel={() => setDescriptionDialog(null)}
        onOk={handleDescriptionDialogOk}
        okText={descriptionDialog?.mode === 'edit' ? t('SAVE') : t('CREATE')}
        cancelText={t('CANCEL')}
        confirmLoading={busy}
        afterOpenChange={(open) => { if (open) descriptionRef.current?.focus(); }}
      >
        <VersionFields
          descriptionRef={descriptionRef}
          value={fields}
          onChange={setFields}
          knownTags={allTags}
          onDescriptionEnter={() => {
            if (!busy) {
              handleDescriptionDialogOk();
            }
          }}
        />
      </Antd.Modal>

      <Antd.Modal
        title={getSaveAsTitle(saveAsSource?.version ?? null)}
        open={saveAsSource !== null}
        onCancel={() => setSaveAsSource(null)}
        onOk={handleRestoreAsNew}
        okText={t('CREATE')}
        okButtonProps={{ disabled: !isNewProjectNameValid }}
        cancelText={t('CANCEL')}
        confirmLoading={busy}
      >
        <ProjectNameComponent
          newItemName={newProjectName}
          setNewItemName={setNewProjectName}
          onAddNewItem={handleRestoreAsNew}
          projectNames={allProjectNames}
        />
      </Antd.Modal>
    </>
  );
}
