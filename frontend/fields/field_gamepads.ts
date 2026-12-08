// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview This has the fields for selecting gamepad ports and buttons
 * @author alan@porpoiseful.com (Alan Smith)
 */

import * as Blockly from 'blockly/core';
import * as storageProject from '../storage/project';
import { GAMEPAD_TYPE_NONE, GamepadType, GamepadTypeUtils } from '../types/GamepadType';
import * as GenericGamepad from '../types/hid_devices/gamepad_generic';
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

/**
 * Returns the warning for the given gamepad block: the warning for its port (see getPortWarning),
 * or, if the port's controller doesn't have the button, axis, or rumble motor in the field with
 * the given name, a warning that says so. Returns null if there is nothing to warn about.
 */
export function getBlockWarning(
    block: Blockly.Block, output?: GamepadOutput, childFieldName?: string): string | null {
    const portValue = block.getFieldValue(PORT_FIELD_NAME) ?? '';
    const portWarning = getPortWarning(portValue, output);
    if (portWarning || !childFieldName) {
        return portWarning;
    }
    const childField = block.getField(childFieldName);
    const missingName = childField instanceof FieldGamepadChildDropdown
        ? childField.getMissingValueName() : null;
    return missingName === null ? null : Blockly.Msg['GAMEPAD_PORT_HAS_NO_INPUT']
        .replace('{{port}}', portValue)
        .replace('{{name}}', missingName);
}

export const PORT_FIELD_NAME = 'GAMEPAD_PORT';
export const BUTTON_FIELD_NAME = 'GAMEPAD_BUTTON';
export const ACTION_FIELD_NAME = 'GAMEPAD_ACTION';
export const AXIS_FIELD_NAME = 'GAMEPAD_AXIS';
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


/**
 * Returns the methods that a gamepad block needs to keep its warning (see getBlockWarning) and the
 * options of its fields up to date. output is the output that the block uses, if any, and
 * childFieldName is the name of its button, axis, or rumble field, if it has one.
 */
export function makeGamepadBlockMethods(output?: GamepadOutput, childFieldName?: string) {
    const updateWarning = function(this: Blockly.Block): void {
        this.setWarningText(getBlockWarning(this, output, childFieldName));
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

type ChildConfig = Map<string, { display: () => string }>;

/**
 * A dropdown field for the buttons, axes, or rumble motors of the controller on the port chosen
 * in the parent (port) field. When the port changes, the options change to those of the port's
 * controller.
 *
 * The field keeps its value even when the port's controller doesn't have it (or the port has no
 * controller), instead of silently changing to another button, axis, or rumble motor. The value
 * is then shown as an extra option, and the block shows a warning (see getBlockWarning).
 */
abstract class FieldGamepadChildDropdown extends FieldDropdownWithBorderRect {
  /**
   * Contains data used by this dropdown field's menu generator.
   * This is public so that the GamepadDropdownOptionsChange event can
   * update it while undoing/redoing.
   */
  dependencyData: DependencyData;

  /** The name of the field that determines this field's options. */
  private parentName: string;

  /**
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
    // Blockly calls the menu generator as a method of the field, which is this field.
    super(function(this: Blockly.FieldDropdown) {
      return (this as FieldGamepadChildDropdown).generateOptions();
    }, validator, config);
    this.parentName = parentName;
    this.dependencyData = {};
  }

  /** Returns the config of the given type, or null if it has none. */
  protected abstract getConfig(type: GamepadType): ChildConfig | null;

  /**
   * Returns the config of the generic gamepad, which names values that the port's controller
   * doesn't have. (The same value is the same physical button, axis, or rumble motor on every
   * controller.)
   */
  protected abstract getGenericConfig(): ChildConfig;

  /** Returns the config of the controller on the port in the parent field, or null. */
  private getPortConfig(portValue: string | null | undefined): ChildConfig | null {
    if (!portValue) {
      return null;
    }
    return this.getConfig(GamepadTypeUtils.getGamepad(Number(portValue), currentGamepadConfig));
  }

  /** Returns the options for the controller on the port in the parent field. */
  private getAvailableOptions(portValue: string | null | undefined): Blockly.MenuOption[] {
    return Array.from(this.getPortConfig(portValue)?.entries() ?? [])
        .map(([key, configItem]) => [configItem.display(), key]);
  }

  /** The menu generator: the available options, plus the value if it isn't one of them. */
  private generateOptions(): Blockly.MenuOption[] {
    // dependencyData is undefined while the superclass constructor sets the first value.
    const options = (this.dependencyData?.derivedOptions ??
        this.getAvailableOptions(this.dependencyData?.parentField?.getValue()))
        .filter((option) => option[1] !== NO_OPTIONS);
    const value = this.getValue();
    if (value && value !== NO_OPTIONS && !options.some((option) => option[1] === value)) {
      options.push([this.getGenericConfig().get(value)?.display() ?? value, value]);
    }
    return options.length > 0 ? options : [[NO_OPTIONS, NO_OPTIONS]];
  }

  /**
   * Returns the name of the value if the controller on the port doesn't have it, or null if it
   * does, if the port has no controller (getPortWarning covers that), or if there is no value.
   */
  getMissingValueName(): string | null {
    const value = this.getValue();
    const portConfig = this.getPortConfig(this.dependencyData.parentField?.getValue());
    if (!value || value === NO_OPTIONS || portConfig === null || portConfig.has(value)) {
      return null;
    }
    return this.getGenericConfig().get(value)?.display() ?? value;
  }

  /**
   * Accepts any value, so that a block keeps its saved value when the port's controller doesn't
   * have it. (The menu generator adds it to the options.)
   */
  protected override doClassValidation_(newValue?: string): string | null {
    return newValue ? newValue : super.doClassValidation_(newValue);
  }

  protected override doValueUpdate_(newValue: string): void {
    super.doValueUpdate_(newValue);
    // The cached options were generated for the old value, so they might not have an option for
    // the new value, which is needed to show it. Generate them again and update the shown option.
    this.getOptions(false);
    super.doValueUpdate_(newValue);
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
          ' for the gamepad dropdown.',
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

    const oldChildValue = this.getValue();
    const oldChildOptions = this.getOptions(false);
    const newChildOptions = this.getAvailableOptions(newValue);

    // Keep the child field's value, even if the new port's controller doesn't have it (the block
    // shows a warning instead). If there is no value yet, use the first option.
    const newChildValue = (oldChildValue && oldChildValue !== NO_OPTIONS)
      ? oldChildValue
      : (newChildOptions[0]?.[1] ?? NO_OPTIONS);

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

/** A dropdown field for the buttons of the controller on the selected port. */
export class FieldGamepadButtonDropdown extends FieldGamepadChildDropdown {
  static fromJson(options: any): FieldGamepadButtonDropdown {
    return new FieldGamepadButtonDropdown(options['parentName'], undefined, options);
  }

  protected getConfig(type: GamepadType): ChildConfig | null {
    return GamepadTypeUtils.getButtonConfig(type);
  }

  protected getGenericConfig(): ChildConfig {
    return GenericGamepad.getButtonConfig();
  }
}

/** A dropdown field for the axes of the controller on the selected port. */
export class FieldGamepadAxisDropdown extends FieldGamepadChildDropdown {
  static fromJson(options: any): FieldGamepadAxisDropdown {
    return new FieldGamepadAxisDropdown(options['parentName'], undefined, options);
  }

  protected getConfig(type: GamepadType): ChildConfig | null {
    return GamepadTypeUtils.getAxisConfig(type);
  }

  protected getGenericConfig(): ChildConfig {
    return GenericGamepad.getAxisConfig();
  }
}

/** A dropdown field for the rumble motors of the controller on the selected port. */
export class FieldGamepadRumbleDropdown extends FieldGamepadChildDropdown {
  static fromJson(options: any): FieldGamepadRumbleDropdown {
    return new FieldGamepadRumbleDropdown(options['parentName'], undefined, options);
  }

  protected getConfig(type: GamepadType): ChildConfig | null {
    return GamepadTypeUtils.getRumbleConfig(type);
  }

  protected getGenericConfig(): ChildConfig {
    return GenericGamepad.getRumbleConfig();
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
