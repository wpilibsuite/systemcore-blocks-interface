// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as Antd from 'antd';
import * as I18Next from 'react-i18next';
import * as React from 'react';
import * as storageProject from '../storage/project';
import { GamepadType, GamepadTypeUtils } from '../types/GamepadType';

/** Props for the ConfigGamepadsDialog component. */
interface ConfigGamepadsDialogProps {
  isOpen: boolean;
  onOk: (config: storageProject.GamepadConfig) => void;
  onCancel: () => void;
  currentConfig: storageProject.GamepadConfig;
}

/** Number of gamepads to configure (0-5). */
const GAMEPAD_COUNT = 6;

/** Size of the controller icons, in pixels; the details are lost at the usual 14px. */
const GAMEPAD_ICON_SIZE = 28;

/**
 * Dialog component for configuring gamepad controller types.
 * Allows users to select controller type for gamepads 0-5.
 */
export default function ConfigGamepadsDialog(props: ConfigGamepadsDialogProps) {
  const { t } = I18Next.useTranslation();
  const { token } = Antd.theme.useToken();
  
  // Local state for the configuration being edited
  const [localConfig, setLocalConfig] = React.useState<storageProject.GamepadConfig>(props.currentConfig);

  // Update local config when props change (dialog opens)
  React.useEffect(() => {
    setLocalConfig(props.currentConfig);
  }, [props.currentConfig, props.isOpen]);

  /** Handles gamepad type selection change. */
  const handleGamepadTypeChange = (gamepadIndex: number, type: GamepadType): void => {
    setLocalConfig(prev => ({
      ...prev,
      [gamepadIndex]: type,
    }));
  };

  /** Handles confirmation and saves the configuration. */
  const handleOk = (): void => {
    props.onOk(localConfig);
  };

  /** Handles cancellation without saving. */
  const handleCancel = (): void => {
    props.onCancel();
  };

  // Create table data source
  const tableData = Array.from({ length: GAMEPAD_COUNT }, (_, index) => ({
    key: index,
    gamepadId: index,
    controllerType: GamepadTypeUtils.getGamepad(index, localConfig),
  }));

  // Define table columns
  const columns = [
    {
      title: t('CONFIG_GAMEPADS_DIALOG.GAMEPAD_ID_COLUMN'),
      dataIndex: 'gamepadId',
      key: 'gamepadId',
      width: 120,
      render: (gamepadId: number) => (
        <span style={{ fontWeight: 500 }}>
          {t('CONFIG_GAMEPADS_DIALOG.GAMEPAD_LABEL', { id: gamepadId })}
        </span>
      ),
    },
    {
      title: t('CONFIG_GAMEPADS_DIALOG.CONTROLLER_TYPE_COLUMN'),
      dataIndex: 'controllerType',
      key: 'controllerType',
      render: (controllerType: GamepadType, record: any) => (
        <Antd.Select
          value={controllerType}
          onChange={(value) => handleGamepadTypeChange(record.gamepadId, value as GamepadType)}
          style={{ width: '100%' }}
          options={GamepadTypeUtils.getAllTypes().map(type => {
            const GamepadIcon = GamepadTypeUtils.getGamepadIcon(type);
            return {
              value: type,
              label: (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <GamepadIcon style={{ fontSize: GAMEPAD_ICON_SIZE }} />
                  {type}
                </span>
              ),
            };
          })}
        />
      ),
    },
  ];

  return (
    <Antd.Modal
      title={t('CONFIG_GAMEPADS_DIALOG.TITLE')}
      open={props.isOpen}
      onOk={handleOk}
      onCancel={handleCancel}
      width={600}
      okText={t('SAVE')}
      cancelText={t('CANCEL')}
    >
      <div style={{ marginTop: 16 }}>
        <p style={{ marginBottom: 16, color: token.colorTextSecondary }}>
          {t('CONFIG_GAMEPADS_DIALOG.DESCRIPTION', { lastPort: GAMEPAD_COUNT - 1 })}
        </p>
        
        <Antd.Table
          dataSource={tableData}
          columns={columns}
          pagination={false}
          size="middle"
          bordered
        />
      </div>
    </Antd.Modal>
  );
}
