// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as Antd from 'antd';
import {
  ArrowLeftOutlined,
  BookOutlined,
  FolderAddOutlined,
  CloseCircleOutlined,
} from '@ant-design/icons';
import * as I18Next from 'react-i18next';
import * as React from 'react';
import * as blocksLib from '../libraries/blocks_lib';
import { getLocalizedDisplayName, localizeLibraryText } from '../libraries/library_i18n';
import * as commonStorage from '../storage/common_storage';
import * as storageModule from '../storage/module';
import * as storageProject from '../storage/project';
import * as samplesRegistry from '../samples/samples_registry';
import ProjectNameComponent from './ProjectNameComponent';
import { TabType, TabTypeUtils } from '../types/TabType';
import ReadOnlyBlocklyPreview from './ReadOnlyBlocklyPreview';
import { getProjectErrorMessage } from './project_error_message';

/** Props for the SamplesModal component. */
interface SamplesModalProps {
  isOpen: boolean;
  onClose: () => void;
  storage: commonStorage.Storage | null;
  setCurrentProject: (project: storageProject.Project | null) => void;
  setAlertErrorMessage: (message: string) => void;
  theme: string;
  renderer: string;
  /** The installed libraries. Their samples are listed after the built-in samples. */
  libraries: blocksLib.Library[];
}

/** Modal width, as a percentage of the viewport width. */
const MODAL_WIDTH = '90vw';

/** Modal top offset, leaving equal space above and below for a modal that is 90% of the
 * viewport height. */
const MODAL_TOP = '5vh';

/** Height of the modal body, accounting for the title bar, footer, and padding. */
const MODAL_BODY_HEIGHT = 'calc(90vh - 165px)';

/** The tab type of each module type, for showing the module's icon like the main workspace. */
const MODULE_TYPE_TO_TAB_TYPE: {[moduleType: string]: TabType} = {
  [storageModule.ModuleType.ROBOT]: TabType.ROBOT,
  [storageModule.ModuleType.MECHANISM]: TabType.MECHANISM,
  [storageModule.ModuleType.OPMODE]: TabType.OPMODE,
};

/** Whether a sample must have all selected tags (AND) or any of them (OR) to match. */
type TagFilterMode = 'AND' | 'OR';

/**
 * Modal component for browsing samples, previewing their modules read-only, and creating a new
 * project from a sample.
 */
export default function SamplesModal(props: SamplesModalProps): React.JSX.Element {
  const {t, i18n} = I18Next.useTranslation();
  const { token } = Antd.theme.useToken();
  // The descriptions and tags of library samples are translated here, so that searching and
  // filtering use the text that is shown.
  const samples = React.useMemo<samplesRegistry.Sample[]>(
      () => samplesRegistry.listSamples(props.libraries).map((sample) => {
        const library = sample.library;
        if (!library) {
          return sample;
        }
        return {
          ...sample,
          description: localizeLibraryText(library, sample.description, i18n.language),
          tags: sample.tags.map((tag) => localizeLibraryText(library, tag, i18n.language)),
        };
      }),
      [props.libraries, i18n.language]);
  const [selectedSample, setSelectedSample] = React.useState<samplesRegistry.Sample | null>(null);
  const [selectedFileName, setSelectedFileName] = React.useState<string>('');
  const [allProjectNames, setAllProjectNames] = React.useState<string[]>([]);
  const [createModalOpen, setCreateModalOpen] = React.useState(false);
  const [newProjectName, setNewProjectName] = React.useState('');
  const [creating, setCreating] = React.useState(false);
  const [searchText, setSearchText] = React.useState('');
  const [selectedTags, setSelectedTags] = React.useState<string[]>([]);
  const [tagFilterMode, setTagFilterMode] = React.useState<TagFilterMode>('OR');

  React.useEffect(() => {
    if (!props.isOpen) {
      setSelectedSample(null);
      setSelectedFileName('');
      setSearchText('');
      setSelectedTags([]);
      setTagFilterMode('OR');
      return;
    }
    if (props.storage) {
      storageProject.listProjectNames(props.storage).then(setAllProjectNames);
    }
  }, [props.isOpen, props.storage]);

  const allTags = React.useMemo<string[]>(() => {
    const tagSet = new Set<string>();
    samples.forEach((sample) => sample.tags.forEach((tag) => tagSet.add(tag)));
    return Array.from(tagSet).sort();
  }, [samples]);

  const filteredSamples = React.useMemo<samplesRegistry.Sample[]>(() => {
    const normalizedSearchText = searchText.trim().toLowerCase();
    return samples.filter((sample) => {
      if (selectedTags.length > 0) {
        const matchesTags = tagFilterMode === 'AND' ?
            selectedTags.every((tag) => sample.tags.includes(tag)) :
            selectedTags.some((tag) => sample.tags.includes(tag));
        if (!matchesTags) {
          return false;
        }
      }
      const libraryName = sample.library ? getLocalizedDisplayName(sample.library, i18n.language) : '';
      if (normalizedSearchText &&
          !sample.sampleName.toLowerCase().includes(normalizedSearchText) &&
          !sample.description.toLowerCase().includes(normalizedSearchText) &&
          !libraryName.toLowerCase().includes(normalizedSearchText)) {
        return false;
      }
      return true;
    });
  }, [samples, searchText, selectedTags, tagFilterMode, i18n.language]);

  const hasActiveFilters = searchText.length > 0 || selectedTags.length > 0;

  const toggleTag = (tag: string): void => {
    setSelectedTags((current) =>
      current.includes(tag) ? current.filter((t) => t !== tag) : [...current, tag]);
  };

  const clearFilters = (): void => {
    setSearchText('');
    setSelectedTags([]);
    setTagFilterMode('OR');
  };

  const handleSelectSample = (sample: samplesRegistry.Sample): void => {
    setSelectedSample(sample);
    const initialModule =
        sample.moduleFiles.find((m) => m.className === sample.initialTab) ||
        sample.moduleFiles.find((m) => m.moduleType === storageModule.ModuleType.ROBOT) ||
        sample.moduleFiles[0];
    setSelectedFileName(initialModule ? initialModule.fileName : '');
  };

  const handleBack = (): void => {
    setSelectedSample(null);
    setSelectedFileName('');
  };

  const openCreateModal = (): void => {
    if (!selectedSample) {
      return;
    }
    setNewProjectName(selectedSample.sampleName);
    setCreateModalOpen(true);
  };

  const handleCreateProject = async (): Promise<void> => {
    if (!selectedSample || !props.storage) {
      return;
    }
    setCreating(true);
    try {
      await storageProject.createProjectFromSample(
          props.storage, selectedSample.files, newProjectName);
      const project = await storageProject.fetchProject(props.storage, newProjectName);
      props.setCurrentProject(project);
      setCreateModalOpen(false);
      props.onClose();
    } catch (e) {
      console.error('Failed to create project from sample:', e);
      props.setAlertErrorMessage(getProjectErrorMessage(t, e, 'SAMPLES.FAILED_TO_CREATE_FROM_SAMPLE'));
    } finally {
      setCreating(false);
    }
  };

  const renderFilters = (): React.JSX.Element => (
    <div style={{ marginBottom: 12 }}>
      <Antd.Space.Compact style={{ width: '100%', marginBottom: 8 }}>
        <Antd.Input
          allowClear
          placeholder={t('SAMPLES.SEARCH_PLACEHOLDER')}
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
        />
        {hasActiveFilters && (
          <Antd.Button icon={<CloseCircleOutlined />} onClick={clearFilters}>
            {t('SAMPLES.CLEAR_FILTERS')}
          </Antd.Button>
        )}
      </Antd.Space.Compact>
      {allTags.length > 0 && (
        <Antd.Space size={[4, 4]} wrap align="center">
          <Antd.Tooltip title={t('SAMPLES.TAG_FILTER_MODE_TOOLTIP')}>
            <Antd.Switch
              size="small"
              checked={tagFilterMode === 'AND'}
              onChange={(checked) => setTagFilterMode(checked ? 'AND' : 'OR')}
              checkedChildren={t('SAMPLES.TAG_FILTER_MODE_AND')}
              unCheckedChildren={t('SAMPLES.TAG_FILTER_MODE_OR')}
              style={{ marginRight: 8 }}
            />
          </Antd.Tooltip>
          {allTags.map((tag) => (
            <Antd.Tag.CheckableTag
              key={tag}
              checked={selectedTags.includes(tag)}
              onChange={() => toggleTag(tag)}
            >
              {tag}
            </Antd.Tag.CheckableTag>
          ))}
        </Antd.Space>
      )}
    </div>
  );

  /** Returns a tag showing the library that the sample came from, if it came from a library. */
  const renderLibraryTag = (sample: samplesRegistry.Sample): React.JSX.Element | null => {
    if (!sample.library) {
      return null;
    }
    return (
      <Antd.Tag icon={<BookOutlined />} color={sample.library.metadata.color}>
        {getLocalizedDisplayName(sample.library, i18n.language)}
      </Antd.Tag>
    );
  };

  const renderSampleList = (): React.JSX.Element => (
    <>
      {renderFilters()}
      {filteredSamples.length === 0 ? (
        <Antd.Empty
          image={Antd.Empty.PRESENTED_IMAGE_SIMPLE}
          description={t('SAMPLES.NO_SAMPLES_FOUND')}
        />
      ) : (
        // Listy only lays out the items, so each one is laid out here. It isn't virtual, since
        // there are only a few samples and the list scrolls with the dialog's body. Its padding
        // is moved into each item so that the whole row can be clicked.
        <Antd.Listy<samplesRegistry.Sample>
          items={filteredSamples}
          // Samples from different libraries can have the same name.
          rowKey={(sample) => `${sample.library?.metadata.name ?? ''}/${sample.sampleName}`}
          virtual={false}
          styles={{ item: { padding: 0 } }}
          itemRender={(sample) => (
            <div
              role="button"
              tabIndex={0}
              onClick={() => handleSelectSample(sample)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleSelectSample(sample);
                }
              }}
              style={{ padding: '12px 0', cursor: 'pointer' }}
            >
              <Antd.Space size={8} style={{ marginBottom: 4 }}>
                {sample.sampleName}
                {renderLibraryTag(sample)}
              </Antd.Space>
              <div style={{ color: token.colorTextDescription }}>
                <div>{sample.description}</div>
                {sample.tags.length > 0 && (
                  <Antd.Space size={[0, 4]} wrap style={{ marginTop: 4 }}>
                    {sample.tags.map((tag) => (
                      <Antd.Tag key={tag}>{tag}</Antd.Tag>
                    ))}
                  </Antd.Space>
                )}
              </div>
            </div>
          )}
        />
      )}
    </>
  );

  const renderSampleDetail = (sample: samplesRegistry.Sample): React.JSX.Element => {
    const selectedFile = sample.moduleFiles.find((m) => m.fileName === selectedFileName);
    const selectedContentText = selectedFile ? sample.files[selectedFile.fileName] : '';

    // Same order as the main workspace's tabs: the robot, then mechanisms, then opmodes.
    const tabFiles = [
      storageModule.ModuleType.ROBOT,
      storageModule.ModuleType.MECHANISM,
      storageModule.ModuleType.OPMODE,
    ].flatMap((moduleType) => sample.moduleFiles.filter((m) => m.moduleType === moduleType));
    const tabItems: Antd.TabsProps['items'] = tabFiles.map((moduleFile) => ({
      key: moduleFile.fileName,
      label: moduleFile.className,
      icon: TabTypeUtils.getIcon(MODULE_TYPE_TO_TAB_TYPE[moduleFile.moduleType]),
    }));

    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <Antd.Space style={{ marginBottom: 12, flex: '0 0 auto' }}>
          <Antd.Button icon={<ArrowLeftOutlined />} onClick={handleBack}>
            {t('SAMPLES.BACK_TO_SAMPLES')}
          </Antd.Button>
          <Antd.Button
            type="primary"
            icon={<FolderAddOutlined />}
            onClick={openCreateModal}
            disabled={!props.storage}
          >
            {t('SAMPLES.CREATE_PROJECT_FROM_SAMPLE')}
          </Antd.Button>
        </Antd.Space>
        <Antd.Typography.Title level={5} style={{ marginTop: 0, flex: '0 0 auto' }}>
          <Antd.Space size={8}>
            {sample.sampleName}
            {renderLibraryTag(sample)}
          </Antd.Space>
        </Antd.Typography.Title>
        <Antd.Typography.Paragraph type="secondary" style={{ flex: '0 0 auto' }}>
          {sample.description}
        </Antd.Typography.Paragraph>
        <div style={{ display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0 }}>
          <Antd.Tabs
            type="card"
            size="small"
            tabBarStyle={{ padding: 0, margin: 0 }}
            activeKey={selectedFileName}
            onChange={setSelectedFileName}
            items={tabItems}
          />
          <div style={{ flex: '1 1 auto', minHeight: 0, border: '1px solid rgba(128,128,128,0.3)' }}>
            {selectedContentText && (
              <ReadOnlyBlocklyPreview
                moduleContentText={selectedContentText}
                theme={props.theme}
                renderer={props.renderer}
              />
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      <Antd.Modal
        title={t('SAMPLES.MENU_ITEM')}
        open={props.isOpen}
        onCancel={props.onClose}
        footer={[
          <Antd.Button key="close" onClick={props.onClose}>
            {t('CANCEL')}
          </Antd.Button>,
        ]}
        width={MODAL_WIDTH}
        style={{ top: MODAL_TOP }}
        styles={{ body: { height: MODAL_BODY_HEIGHT, overflow: 'auto' } }}
      >
        {selectedSample ? renderSampleDetail(selectedSample) : renderSampleList()}
      </Antd.Modal>

      <Antd.Modal
        title={t('SAMPLES.CREATE_PROJECT_FROM_SAMPLE')}
        open={createModalOpen}
        onCancel={() => setCreateModalOpen(false)}
        onOk={handleCreateProject}
        okText={t('CREATE')}
        cancelText={t('CANCEL')}
        confirmLoading={creating}
      >
        <ProjectNameComponent
          newItemName={newProjectName}
          setNewItemName={setNewProjectName}
          onAddNewItem={handleCreateProject}
          projectNames={allProjectNames}
        />
      </Antd.Modal>
    </>
  );
}
