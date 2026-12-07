// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview This has the fields for selecting gamepad ports and buttons
 * @author alan@porpoiseful.com (Alan Smith)
 */

import * as Blockly from 'blockly/core';
import * as storageProject from '../storage/project';
import { GAMEPAD_TYPE_NONE, GamepadType, GamepadTypeUtils } from '../types/GamepadType';
import { FieldDropdownWithBorderRect } from './FieldDropdown';
import { GamepadDropdownOptionsChange } from './gamepad_dropdown_options_change';

const MIN_GAMEPAD_PORT = 0;
const MAX_GAMEPAD_PORT = 5;

// Module-level variable to store the current gamepad configuration
let currentGamepadConfig: storageProject.GamepadConfig = GamepadTypeUtils.getDefaultGamepadConfig();

/**
 * Updates the current gamepad configuration used for dynamic dropdown generation.
 * This should be called when the project is loaded or when the gamepad config changes.
 */
export function updateGamepadConfig(config: storageProject.GamepadConfig): void {
    currentGamepadConfig = config;

    // Let the gamepad blocks in every workspace update their warnings.
    for (const workspace of Blockly.common.getAllWorkspaces()) {
        for (const block of workspace.getAllBlocks(false)) {
            if (MRC_ON_GAMEPAD_CONFIG_CHANGE in block &&
                typeof block[MRC_ON_GAMEPAD_CONFIG_CHANGE] === 'function') {
                block[MRC_ON_GAMEPAD_CONFIG_CHANGE]();
            }
        }
    }
}

/** The method that gamepad blocks have to update themselves when the gamepad config changes. */
const MRC_ON_GAMEPAD_CONFIG_CHANGE = 'mrcOnGamepadConfigChange';

/** Returns whether the given value of a port field is a gamepad port. */
function isGamepadPort(value: string): boolean {
    const port = Number(value);
    return value !== '' && Number.isInteger(port) &&
        port >= MIN_GAMEPAD_PORT && port <= MAX_GAMEPAD_PORT;
}

/**
 * Returns the warning for a gamepad block whose port field has the given value, or null if the
 * port has a controller that has the given output (if one is given). The robot only creates the
 * controllers in the gamepad config, so a block on any other port does nothing.
 */
export function getPortWarning(portValue: string, output?: GamepadOutput): string | null {
    if (!isGamepadPort(portValue)) {
        return null; // The port field shows '---' because there are no ports to choose.
    }
    const gamepadType = GamepadTypeUtils.getGamepad(Number(portValue), currentGamepadConfig);
    let messageName: string | null = null;
    if (gamepadType === GAMEPAD_TYPE_NONE) {
        messageName = 'GAMEPAD_PORT_HAS_NO_CONTROLLER';
    } else if (output !== undefined && !supportsOutput(gamepadType, output)) {
        messageName = output === GamepadOutput.RUMBLE
            ? 'GAMEPAD_PORT_HAS_NO_RUMBLE' : 'GAMEPAD_PORT_HAS_NO_LEDS';
    }
    return messageName ? Blockly.Msg[messageName].replace('{{port}}', portValue) : null;
}

export const PORT_FIELD_NAME = 'GAMEPAD_PORT';
export const BUTTON_FIELD_NAME = 'GAMEPAD_BUTTON';
export const ACTION_FIELD_NAME = 'GAMEPAD_ACTION';
export const AXIS_FIELD_NAME = 'GAMEPAD_AXIS';
export const EVENT_FIELD_NAME = 'GAMEPAD_EVENT';
export const RUMBLE_FIELD_NAME = 'GAMEPAD_RUMBLE';

/** The values of the action field. These are saved in the blocks, so they must not change. */
export enum GamepadAction {
    IS_DOWN = 'IS_DOWN',
    WAS_PRESSED = 'WAS_PRESSED',
    WAS_RELEASED = 'WAS_RELEASED',
}

const ACTION_CONFIG = new Map([
    [GamepadAction.IS_DOWN, { display: () => Blockly.Msg['GAMEPAD_IS_DOWN'] }],
    [GamepadAction.WAS_PRESSED, { display: () => Blockly.Msg['GAMEPAD_PRESSED'] }],
    [GamepadAction.WAS_RELEASED, { display: () => Blockly.Msg['GAMEPAD_RELEASED'] }]
]);

const EVENT_CONFIG = new Map([
    ['GAMEPAD_EVENT_PRESSED', { display: () => Blockly.Msg['GAMEPAD_EVENT_PRESSED'] }],
    ['GAMEPAD_EVENT_RELEASED', { display: () => Blockly.Msg['GAMEPAD_EVENT_RELEASED'] }],
    ['GAMEPAD_EVENT_CHANGED', { display: () => Blockly.Msg['GAMEPAD_EVENT_CHANGED'] }]
]);


/**
 * Returns the methods that a gamepad block needs to keep its warning (see getPortWarning) and the
 * options of its fields up to date. output is the output that the block uses, if any.
 */
export function makeGamepadBlockMethods(output?: GamepadOutput) {
    const updateWarning = function(this: Blockly.Block): void {
        this.setWarningText(getPortWarning(this.getFieldValue(PORT_FIELD_NAME) ?? '', output));
    };
    return {
        mrcOnLoad: updateWarning,
        mrcOnCreate: updateWarning,
        mrcOnChange: updateWarning,
        [MRC_ON_GAMEPAD_CONFIG_CHANGE]: function(this: Blockly.Block): void {
            // Setting the port to itself updates the options of the button, axis, or rumble field
            // for the new config.
            const portField = this.getField(PORT_FIELD_NAME);
            portField?.setValue(portField.getValue());
            updateWarning.call(this);
        },
    };
}

export function createTitleField(): Blockly.Field {
    return new Blockly.FieldLabel(Blockly.Msg['GAMEPAD']);   
}

/** An output that only some gamepad types support. */
export enum GamepadOutput {
    RUMBLE,
    LEDS,
}

function supportsOutput(gamepadType: GamepadType, output: GamepadOutput): boolean {
    switch (output) {
        case GamepadOutput.RUMBLE:
            return GamepadTypeUtils.getRumbleConfig(gamepadType) !== null;
        case GamepadOutput.LEDS:
            return GamepadTypeUtils.getLEDConfig(gamepadType) !== null;
    }
}

/**
 * A dropdown of gamepad ports that keeps a port that isn't one of its options (because it has no
 * controller, or its controller doesn't have the block's output), so that a block whose port's
 * controller was removed keeps its port and shows a warning (see getPortWarning), instead of
 * silently switching to another port when it is loaded.
 */
class FieldGamepadPortDropdown extends FieldDropdownWithBorderRect {
    protected override doClassValidation_(newValue?: string): string | null {
        return newValue !== undefined && isGamepadPort(newValue)
            ? newValue : super.doClassValidation_(newValue);
    }
}

/**
 * Creates a dropdown of the ports that have gamepads configured. If output is given, only the
 * ports whose gamepad type supports that output are shown. The port of the block is also shown if
 * it isn't one of those.
 */
export function createPortField(output?: GamepadOutput): Blockly.FieldDropdown {
    return new FieldGamepadPortDropdown(function(
        this: Blockly.FieldDropdown): Blockly.MenuOption[] {
        const options: Blockly.MenuOption[] = [];

        // Only show ports that have gamepads configured (not NONE)
        for (let port = MIN_GAMEPAD_PORT; port <= MAX_GAMEPAD_PORT; port++) {
            const gamepadType = GamepadTypeUtils.getGamepad(port, currentGamepadConfig);
            if (gamepadType !== GAMEPAD_TYPE_NONE) {
                if (output !== undefined && !supportsOutput(gamepadType, output)) {
                    continue;
                }
                const portStr = port.toString();
                options.push([portStr, portStr]);
            }
        }

        // Keep the block's port, so that it is shown, even if it isn't configured.
        const currentValue = this.getValue();
        if (currentValue && isGamepadPort(currentValue) &&
            !options.some((option) => option[1] === currentValue)) {
            options.push([currentValue, currentValue]);
            options.sort((a, b) => Number(a[1]) - Number(b[1]));
        }

        // If no ports have gamepads, show disabled placeholder
        if (options.length === 0) {
            options.push(['---', '---']);
            this.setEnabled(false);
        } else {
            this.setEnabled(true);
        }

        return options;
    });
}

/**
 * A structure for managing data needed by the menu generator of a gamepad dropdown.
 */
interface DependencyData {
  /**
   * A reference to the parent field (port field) of an associated gamepad dropdown.
   * This field's value determines the available options of the child field.
   */
  parentField?: Blockly.Field<string>;

  /**
   * The child field's currently available menu options based on the current
   * value of the parent field.
   */
  derivedOptions?: Blockly.MenuOption[];
}

/** The value and text of the only option of a dropdown that has nothing to choose. */
const NO_OPTIONS = '---';

/**
 * Returns whether the child field has only the NO_OPTIONS placeholder. (dependencyData is
 * undefined while the field's superclass constructor sets its first value.)
 */
function hasNoOptions(dependencyData: DependencyData | undefined): boolean {
  const options = dependencyData?.derivedOptions;
  return options !== undefined && options.length === 1 && options[0][1] === NO_OPTIONS;
}

/**
 * A dropdown field for gamepad buttons that automatically updates its options
 * based on the selected gamepad port. When the port changes, the button options
 * update to match the capabilities of the newly selected gamepad type.
 */
export class FieldGamepadButtonDropdown extends FieldDropdownWithBorderRect {
  /**
   * Contains data used by this dropdown field's menu generator.
   * This is public so that the GamepadDropdownOptionsChange event can
   * update it while undoing/redoing.
   */
  dependencyData: DependencyData;

  /** The name of the field that determines this field's options. */
  private parentName: string;

  /**
   * Constructs a new FieldGamepadButtonDropdown.
   *
   * @param parentName The name of the parent field whose value determines this
   *    field's available options. Defaults to PORT_FIELD_NAME.
   * @param validator An optional function that is called to validate changes to
   *    this field's value.
   * @param config An optional map of general options used to configure the
   *    field, such as a tooltip.
   */
  constructor(
    parentName: string = PORT_FIELD_NAME,
    validator?: Blockly.FieldValidator,
    config?: Blockly.FieldConfig,
  ) {
    const dependencyData: DependencyData = {};

    // A menu option generator function for this child field that reads the
    // derived options in the dependency data if available.
    const menuGenerator: Blockly.MenuGeneratorFunction = () => {
      // If derivedOptions has been initialized, use that.
      if (dependencyData.derivedOptions) {
        return dependencyData.derivedOptions;
      }

      // Fall back on the options corresponding to the parent field's current value.
      if (dependencyData.parentField) {
        const portValue = dependencyData.parentField.getValue();
        if (portValue) {
          const port = Number(portValue);
          const gamepadType = GamepadTypeUtils.getGamepad(port, currentGamepadConfig);
          const buttonConfig = GamepadTypeUtils.getButtonConfig(gamepadType);
          if (buttonConfig) {
            const options: Blockly.MenuOption[] = [];
            for (const [key, configItem] of buttonConfig.entries()) {
              options.push([configItem.display(), key]);
            }
            if (options.length > 0) {
              return options;
            }
          }
        }
      }

      // Fall back on basic default options.
      return [['---', '---']];
    };

    super(menuGenerator, validator, config);
    this.parentName = parentName;
    this.dependencyData = dependencyData;
  }

  /**
   * Constructs a FieldGamepadButtonDropdown from a JSON arg object.
   *
   * @param options A JSON object with optional "parentName" property.
   * @returns The new field instance.
   */
  static fromJson(options: any): FieldGamepadButtonDropdown {
    return new FieldGamepadButtonDropdown(
      options['parentName'],
      undefined,
      options,
    );
  }

  /**
   * Accepts any value while the port has no options (see updateOptionsBasedOnNewValue), so that
   * the saved value of a block whose port has no controller is kept.
   */
  protected override doClassValidation_(newValue?: string): string | null {
    return newValue !== undefined && hasNoOptions(this.dependencyData)
        ? newValue : super.doClassValidation_(newValue);
  }

  /**
   * Attach this field to a block.
   *
   * @param block The block containing this field.
   */
  setSourceBlock(block: Blockly.Block) {
    super.setSourceBlock(block);

    const parentField: Blockly.Field<string> | null = block.getField(
      this.parentName,
    );

    if (!parentField) {
      throw new Error(
        'Could not find a parent field with the name ' +
          this.parentName +
          ' for the gamepad button dropdown.',
      );
    }

    this.dependencyData.parentField = parentField;

    const oldValidator = parentField.getValidator();

    // A validator function for the parent field that has the side effect of
    // updating the options of this child dropdown field based on the new value
    // of the parent field whenever it changes.
    parentField.setValidator((newValue) => {
      if (oldValidator) {
        const validatedValue = oldValidator(newValue);
        // If a validator returns null, that means the new value is invalid and
        // the change should be canceled.
        if (validatedValue === null) {
          return null;
        }
        // If a validator returns undefined, that means no change. Otherwise,
        // use the returned value as the new value.
        if (validatedValue !== undefined) {
          newValue = validatedValue;
        }
      }
      this.updateOptionsBasedOnNewValue(newValue);
      return newValue;
    });
    this.updateOptionsBasedOnNewValue(parentField.getValue() ?? undefined);
  }

  /**
   * Updates the options of this child dropdown field based on the new value of
   * the parent field.
   *
   * @param newValue The newly assigned port value.
   */
  private updateOptionsBasedOnNewValue(newValue: string | undefined): void {
    if (newValue == undefined) {
      return;
    }

    const block = this.getSourceBlock();
    if (!block) {
      throw new Error(
        'Could not validate a field that is not attached to a block: ' +
          this.name,
      );
    }

    const port = Number(newValue);
    const gamepadType = GamepadTypeUtils.getGamepad(port, currentGamepadConfig);
    const buttonConfig = GamepadTypeUtils.getButtonConfig(gamepadType);

    const oldChildValue = this.getValue();
    const oldChildOptions = this.getOptions(false);
    let newChildOptions: Blockly.MenuOption[] = [];

    if (buttonConfig) {
      for (const [key, configItem] of buttonConfig.entries()) {
        newChildOptions.push([configItem.display(), key]);
      }
    }

    // If no options are available (because the port has no controller), use a placeholder, and
    // keep the child field's value so that it is still there when a controller is configured.
    const hasNoOptions = newChildOptions.length === 0;
    if (hasNoOptions) {
      newChildOptions = [[NO_OPTIONS, NO_OPTIONS]];
    }

    // If the child field's value is still available in the new options, keep
    // it, otherwise change the field's value to the first available option.
    const newOptionsIncludeOldValue =
      newChildOptions.find((option) => option[1] == oldChildValue) != undefined;
    const newChildValue = (newOptionsIncludeOldValue || (hasNoOptions && oldChildValue))
      ? oldChildValue
      : newChildOptions[0][1];

    // Record the options so that the option generator can access them.
    this.dependencyData.derivedOptions = newChildOptions;

    // Re-run the option generator to update the options on the dropdown.
    this.getOptions(false);

    // Update this child field's value without broadcasting the normal change
    // event. The normal value change event can't be properly undone, because
    // the old value may not be one of the currently valid options, so a custom
    // change event will be broadcast instead that handles swapping the options
    // and the value at the same time.
    Blockly.Events.disable();
    this.setValue(newChildValue);
    Blockly.Events.enable();

    if (Blockly.Events.getRecordUndo()) {
      if (!Blockly.Events.getGroup()) {
        // Start a change group before the change event. The change event for
        // the parent field value will be created after this function returns
        // and will be part of the same group.
        Blockly.Events.setGroup(true);
        // Clear the change group later, after all related events have been
        // broadcast, but before the user performs any more actions.
        setTimeout(() => Blockly.Events.setGroup(false));
      }

      // Record that the child field's options and value have changed.
      Blockly.Events.fire(
        new GamepadDropdownOptionsChange(
          block,
          this.name,
          oldChildValue ?? undefined,
          newChildValue ?? undefined,
          oldChildOptions,
          newChildOptions,
        ),
      );
    }
  }
}

/**
 * A dropdown field for gamepad axes that automatically updates its options
 * based on the selected gamepad port. When the port changes, the axis options
 * update to match the capabilities of the newly selected gamepad type.
 */
export class FieldGamepadAxisDropdown extends FieldDropdownWithBorderRect {
  /**
   * Contains data used by this dropdown field's menu generator.
   * This is public so that the GamepadDropdownOptionsChange event can
   * update it while undoing/redoing.
   */
  dependencyData: DependencyData;

  /** The name of the field that determines this field's options. */
  private parentName: string;

  /**
   * Constructs a new FieldGamepadAxisDropdown.
   *
   * @param parentName The name of the parent field whose value determines this
   *    field's available options. Defaults to PORT_FIELD_NAME.
   * @param validator An optional function that is called to validate changes to
   *    this field's value.
   * @param config An optional map of general options used to configure the
   *    field, such as a tooltip.
   */
  constructor(
    parentName: string = PORT_FIELD_NAME,
    validator?: Blockly.FieldValidator,
    config?: Blockly.FieldConfig,
  ) {
    const dependencyData: DependencyData = {};

    // A menu option generator function for this child field that reads the
    // derived options in the dependency data if available.
    const menuGenerator: Blockly.MenuGeneratorFunction = () => {
      // If derivedOptions has been initialized, use that.
      if (dependencyData.derivedOptions) {
        return dependencyData.derivedOptions;
      }

      // Fall back on the options corresponding to the parent field's current value.
      if (dependencyData.parentField) {
        const portValue = dependencyData.parentField.getValue();
        if (portValue) {
          const port = Number(portValue);
          const gamepadType = GamepadTypeUtils.getGamepad(port, currentGamepadConfig);
          const axisConfig = GamepadTypeUtils.getAxisConfig(gamepadType);
          if (axisConfig) {
            const options: Blockly.MenuOption[] = [];
            for (const [key, configItem] of axisConfig.entries()) {
              options.push([configItem.display(), key]);
            }
            if (options.length > 0) {
              return options;
            }
          }
        }
      }

      // Fall back on basic default options.
      return [['---', '---']];
    };

    super(menuGenerator, validator, config);
    this.parentName = parentName;
    this.dependencyData = dependencyData;
  }

  /**
   * Constructs a FieldGamepadAxisDropdown from a JSON arg object.
   *
   * @param options A JSON object with optional "parentName" property.
   * @returns The new field instance.
   */
  static fromJson(options: any): FieldGamepadAxisDropdown {
    return new FieldGamepadAxisDropdown(
      options['parentName'],
      undefined,
      options,
    );
  }

  /**
   * Accepts any value while the port has no options (see updateOptionsBasedOnNewValue), so that
   * the saved value of a block whose port has no controller is kept.
   */
  protected override doClassValidation_(newValue?: string): string | null {
    return newValue !== undefined && hasNoOptions(this.dependencyData)
        ? newValue : super.doClassValidation_(newValue);
  }

  /**
   * Attach this field to a block.
   *
   * @param block The block containing this field.
   */
  setSourceBlock(block: Blockly.Block) {
    super.setSourceBlock(block);

    const parentField: Blockly.Field<string> | null = block.getField(
      this.parentName,
    );

    if (!parentField) {
      throw new Error(
        'Could not find a parent field with the name ' +
          this.parentName +
          ' for the gamepad axis dropdown.',
      );
    }

    this.dependencyData.parentField = parentField;

    const oldValidator = parentField.getValidator();

    // A validator function for the parent field that has the side effect of
    // updating the options of this child dropdown field based on the new value
    // of the parent field whenever it changes.
    parentField.setValidator((newValue) => {
      if (oldValidator) {
        const validatedValue = oldValidator(newValue);
        // If a validator returns null, that means the new value is invalid and
        // the change should be canceled.
        if (validatedValue === null) {
          return null;
        }
        // If a validator returns undefined, that means no change. Otherwise,
        // use the returned value as the new value.
        if (validatedValue !== undefined) {
          newValue = validatedValue;
        }
      }
      this.updateOptionsBasedOnNewValue(newValue);
      return newValue;
    });
    this.updateOptionsBasedOnNewValue(parentField.getValue() ?? undefined);
  }

  /**
   * Updates the options of this child dropdown field based on the new value of
   * the parent field.
   *
   * @param newValue The newly assigned port value.
   */
  private updateOptionsBasedOnNewValue(newValue: string | undefined): void {
    if (newValue == undefined) {
      return;
    }

    const block = this.getSourceBlock();
    if (!block) {
      throw new Error(
        'Could not validate a field that is not attached to a block: ' +
          this.name,
      );
    }

    const port = Number(newValue);
    const gamepadType = GamepadTypeUtils.getGamepad(port, currentGamepadConfig);
    const axisConfig = GamepadTypeUtils.getAxisConfig(gamepadType);

    const oldChildValue = this.getValue();
    const oldChildOptions = this.getOptions(false);
    let newChildOptions: Blockly.MenuOption[] = [];

    if (axisConfig) {
      for (const [key, configItem] of axisConfig.entries()) {
        newChildOptions.push([configItem.display(), key]);
      }
    }

    // If no options are available (because the port has no controller), use a placeholder, and
    // keep the child field's value so that it is still there when a controller is configured.
    const hasNoOptions = newChildOptions.length === 0;
    if (hasNoOptions) {
      newChildOptions = [[NO_OPTIONS, NO_OPTIONS]];
    }

    // If the child field's value is still available in the new options, keep
    // it, otherwise change the field's value to the first available option.
    const newOptionsIncludeOldValue =
      newChildOptions.find((option) => option[1] == oldChildValue) != undefined;
    const newChildValue = (newOptionsIncludeOldValue || (hasNoOptions && oldChildValue))
      ? oldChildValue
      : newChildOptions[0][1];

    // Record the options so that the option generator can access them.
    this.dependencyData.derivedOptions = newChildOptions;

    // Re-run the option generator to update the options on the dropdown.
    this.getOptions(false);

    // Update this child field's value without broadcasting the normal change
    // event. The normal value change event can't be properly undone, because
    // the old value may not be one of the currently valid options, so a custom
    // change event will be broadcast instead that handles swapping the options
    // and the value at the same time.
    Blockly.Events.disable();
    this.setValue(newChildValue);
    Blockly.Events.enable();

    if (Blockly.Events.getRecordUndo()) {
      if (!Blockly.Events.getGroup()) {
        // Start a change group before the change event. The change event for
        // the parent field value will be created after this function returns
        // and will be part of the same group.
        Blockly.Events.setGroup(true);
        // Clear the change group later, after all related events have been
        // broadcast, but before the user performs any more actions.
        setTimeout(() => Blockly.Events.setGroup(false));
      }

      // Record that the child field's options and value have changed.
      Blockly.Events.fire(
        new GamepadDropdownOptionsChange(
          block,
          this.name,
          oldChildValue ?? undefined,
          newChildValue ?? undefined,
          oldChildOptions,
          newChildOptions,
        ),
      );
    }
  }
}

/**
 * A dropdown field for gamepad rumble motors that automatically updates its options
 * based on the selected gamepad port. When the port changes, the rumble options
 * update to match the capabilities of the newly selected gamepad type.
 */
export class FieldGamepadRumbleDropdown extends FieldDropdownWithBorderRect {
  /**
   * Contains data used by this dropdown field's menu generator.
   * This is public so that the GamepadDropdownOptionsChange event can
   * update it while undoing/redoing.
   */
  dependencyData: DependencyData;

  /** The name of the field that determines this field's options. */
  private parentName: string;

  /**
   * Constructs a new FieldGamepadRumbleDropdown.
   *
   * @param parentName The name of the parent field whose value determines this
   *    field's available options. Defaults to PORT_FIELD_NAME.
   * @param validator An optional function that is called to validate changes to
   *    this field's value.
   * @param config An optional map of general options used to configure the
   *    field, such as a tooltip.
   */
  constructor(
    parentName: string = PORT_FIELD_NAME,
    validator?: Blockly.FieldValidator,
    config?: Blockly.FieldConfig,
  ) {
    const dependencyData: DependencyData = {};

    // A menu option generator function for this child field that reads the
    // derived options in the dependency data if available.
    const menuGenerator: Blockly.MenuGeneratorFunction = () => {
      // If derivedOptions has been initialized, use that.
      if (dependencyData.derivedOptions) {
        return dependencyData.derivedOptions;
      }

      // Fall back on the options corresponding to the parent field's current value.
      if (dependencyData.parentField) {
        const portValue = dependencyData.parentField.getValue();
        if (portValue) {
          const port = Number(portValue);
          const gamepadType = GamepadTypeUtils.getGamepad(port, currentGamepadConfig);
          const rumbleConfig = GamepadTypeUtils.getRumbleConfig(gamepadType);
          if (rumbleConfig) {
            const options: Blockly.MenuOption[] = [];
            for (const [key, configItem] of rumbleConfig.entries()) {
              options.push([configItem.display(), key]);
            }
            if (options.length > 0) {
              return options;
            }
          }
        }
      }

      // Fall back on basic default options.
      return [['---', '---']];
    };

    super(menuGenerator, validator, config);
    this.parentName = parentName;
    this.dependencyData = dependencyData;
  }

  /**
   * Constructs a FieldGamepadRumbleDropdown from a JSON arg object.
   *
   * @param options A JSON object with optional "parentName" property.
   * @returns The new field instance.
   */
  static fromJson(options: any): FieldGamepadRumbleDropdown {
    return new FieldGamepadRumbleDropdown(
      options['parentName'],
      undefined,
      options,
    );
  }

  /**
   * Accepts any value while the port has no options (see updateOptionsBasedOnNewValue), so that
   * the saved value of a block whose port has no controller is kept.
   */
  protected override doClassValidation_(newValue?: string): string | null {
    return newValue !== undefined && hasNoOptions(this.dependencyData)
        ? newValue : super.doClassValidation_(newValue);
  }

  /**
   * Attach this field to a block.
   *
   * @param block The block containing this field.
   */
  setSourceBlock(block: Blockly.Block) {
    super.setSourceBlock(block);

    const parentField: Blockly.Field<string> | null = block.getField(
      this.parentName,
    );

    if (!parentField) {
      throw new Error(
        'Could not find a parent field with the name ' +
          this.parentName +
          ' for the gamepad rumble dropdown.',
      );
    }

    this.dependencyData.parentField = parentField;

    const oldValidator = parentField.getValidator();

    // A validator function for the parent field that has the side effect of
    // updating the options of this child dropdown field based on the new value
    // of the parent field whenever it changes.
    parentField.setValidator((newValue) => {
      if (oldValidator) {
        const validatedValue = oldValidator(newValue);
        // If a validator returns null, that means the new value is invalid and
        // the change should be canceled.
        if (validatedValue === null) {
          return null;
        }
        // If a validator returns undefined, that means no change. Otherwise,
        // use the returned value as the new value.
        if (validatedValue !== undefined) {
          newValue = validatedValue;
        }
      }
      this.updateOptionsBasedOnNewValue(newValue);
      return newValue;
    });
    this.updateOptionsBasedOnNewValue(parentField.getValue() ?? undefined);
  }

  /**
   * Updates the options of this child dropdown field based on the new value of
   * the parent field.
   *
   * @param newValue The newly assigned port value.
   */
  private updateOptionsBasedOnNewValue(newValue: string | undefined): void {
    if (newValue == undefined) {
      return;
    }

    const block = this.getSourceBlock();
    if (!block) {
      throw new Error(
        'Could not validate a field that is not attached to a block: ' +
          this.name,
      );
    }

    const port = Number(newValue);
    const gamepadType = GamepadTypeUtils.getGamepad(port, currentGamepadConfig);
    const rumbleConfig = GamepadTypeUtils.getRumbleConfig(gamepadType);

    const oldChildValue = this.getValue();
    const oldChildOptions = this.getOptions(false);
    let newChildOptions: Blockly.MenuOption[] = [];

    if (rumbleConfig) {
      for (const [key, configItem] of rumbleConfig.entries()) {
        newChildOptions.push([configItem.display(), key]);
      }
    }

    // If no options are available (because the port has no controller), use a placeholder, and
    // keep the child field's value so that it is still there when a controller is configured.
    const hasNoOptions = newChildOptions.length === 0;
    if (hasNoOptions) {
      newChildOptions = [[NO_OPTIONS, NO_OPTIONS]];
    }

    // If the child field's value is still available in the new options, keep
    // it, otherwise change the field's value to the first available option.
    const newOptionsIncludeOldValue =
      newChildOptions.find((option) => option[1] == oldChildValue) != undefined;
    const newChildValue = (newOptionsIncludeOldValue || (hasNoOptions && oldChildValue))
      ? oldChildValue
      : newChildOptions[0][1];

    // Record the options so that the option generator can access them.
    this.dependencyData.derivedOptions = newChildOptions;

    // Re-run the option generator to update the options on the dropdown.
    this.getOptions(false);

    // Update this child field's value without broadcasting the normal change
    // event. The normal value change event can't be properly undone, because
    // the old value may not be one of the currently valid options, so a custom
    // change event will be broadcast instead that handles swapping the options
    // and the value at the same time.
    Blockly.Events.disable();
    this.setValue(newChildValue);
    Blockly.Events.enable();

    if (Blockly.Events.getRecordUndo()) {
      if (!Blockly.Events.getGroup()) {
        // Start a change group before the change event. The change event for
        // the parent field value will be created after this function returns
        // and will be part of the same group.
        Blockly.Events.setGroup(true);
        // Clear the change group later, after all related events have been
        // broadcast, but before the user performs any more actions.
        setTimeout(() => Blockly.Events.setGroup(false));
      }

      // Record that the child field's options and value have changed.
      Blockly.Events.fire(
        new GamepadDropdownOptionsChange(
          block,
          this.name,
          oldChildValue ?? undefined,
          newChildValue ?? undefined,
          oldChildOptions,
          newChildOptions,
        ),
      );
    }
  }
}

export function createButtonField(): Blockly.Field {
    return new FieldGamepadButtonDropdown();
}

export function createAnalogAxisField(): Blockly.Field {
    return new FieldGamepadAxisDropdown();
}

export function createRumbleField(): Blockly.Field {
    return new FieldGamepadRumbleDropdown();
}

export function createActionField(): Blockly.Field {
    return new FieldDropdownWithBorderRect(
        Array.from(ACTION_CONFIG.entries()).map(([key, config]) => [config.display(), key])
    )
}

export function createEventField(): Blockly.Field {
    return new FieldDropdownWithBorderRect(
        Array.from(EVENT_CONFIG.entries()).map(([key, config]) => [config.display(), key])
    )
}

/** Returns the name of the robot attribute that holds the controller on the given port. */
export function getGamepadAttributeName(gamepad: number): string {
    return 'gamepad_' + gamepad;
}

/** Returns the python code for the gamepad on the given port. */
export function getPythonForGamepad(gamepad: number): string {
    return 'self.robot.' + getGamepadAttributeName(gamepad);
}

// Register field types with Blockly
Blockly.fieldRegistry.register(
  'field_gamepad_button_dropdown',
  FieldGamepadButtonDropdown,
);

Blockly.fieldRegistry.register(
  'field_gamepad_axis_dropdown',
  FieldGamepadAxisDropdown,
);

Blockly.fieldRegistry.register(
  'field_gamepad_rumble_dropdown',
  FieldGamepadRumbleDropdown,
);