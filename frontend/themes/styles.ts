// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Styles added for MRC
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as Blockly from 'blockly/core'

export const MRC_STYLE_FUNCTIONS = 'mrc_style_function';
export const MRC_STYLE_STEPS = 'mrc_style_steps';
export const MRC_STYLE_ENUM = 'mrc_style_enum';
export const MRC_STYLE_VARIABLES = 'mrc_style_variables';
export const MRC_STYLE_COMMENTS = 'mrc_style_comments';
export const MRC_STYLE_MISC = 'mrc_style_misc';
export const MRC_STYLE_NONE = 'mrc_style_none';
export const MRC_STYLE_CLASS_BLOCKS = 'mrc_style_class_blocks';
export const MRC_CATEGORY_STYLE_METHODS = 'mrc_category_style_methods';
export const MRC_STYLE_MECHANISMS = 'mrc_style_mechanisms';
export const MRC_STYLE_COMPONENTS = 'mrc_style_components';
export const MRC_STYLE_PORTS = 'mrc_style_ports';
export const MRC_STYLE_EVENT_HANDLER = 'mrc_style_event_handler';
export const MRC_STYLE_WHEN = 'mrc_style_when';
export const MRC_STYLE_DRIVER_STATION = 'mrc_style_driver_station';
export const MRC_CATEGORY_STYLE_COMPONENTS = 'mrc_category_style_components';

/**
 * Returns the given block colour, which may be a hue (as in the Classic theme), as a hex colour.
 */
const toHexColour = function (colour: string): string {
    const hue = Number(colour);
    if (colour.trim() !== '' && !isNaN(hue)) {
        return Blockly.utils.colour.hueToHex(hue);
    }
    return Blockly.utils.colour.parse(colour) ?? colour;
};

/**
 * Returns the relative luminance (0 for black, 1 for white) of the given hex colour.
 * See https://www.w3.org/TR/WCAG21/#dfn-relative-luminance
 */
const getLuminance = function (hexColour: string): number {
    const [r, g, b] = Blockly.utils.colour.hexToRgb(hexColour).map(value => {
        const c = value / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * Method colours with a luminance below this are too dark to darken further, so the class blocks
 * colour is made lighter than them instead.
 */
const DARK_METHOD_COLOUR_LUMINANCE = 0.05;

/**
 * Returns the colour (black or white) that is blended into the method colour to make the class
 * blocks colour.
 */
const getClassBlocksBlendColour = function (methodHexColour: string): string {
    return getLuminance(methodHexColour) < DARK_METHOD_COLOUR_LUMINANCE ? '#ffffff' : '#000000';
};

/**
 * Creates the style for class blocks, which have the same hue as the method blocks but a
 * different brightness, so that they can be told apart by those with colour blindness.
 */
const createClassBlocksStyle = function (methodColour: string): Blockly.Theme.BlockStyle {
    const methodHexColour = toHexColour(methodColour);
    const colourPrimary = Blockly.utils.colour.blend(
        methodHexColour, getClassBlocksBlendColour(methodHexColour), 0.6) ?? methodHexColour;
    // These are the colours the Geras and Thrasos renderers generate for a style without them.
    return {
        colourPrimary,
        colourSecondary: Blockly.utils.colour.blend('#ffffff', colourPrimary, 0.6) ?? colourPrimary,
        colourTertiary: Blockly.utils.colour.blend('#ffffff', colourPrimary, 0.3) ?? colourPrimary,
        hat: '',
    };
};

/**
 * Returns the colour for shadow blocks that have the method colour, such as the gamepad block in
 * the sample when block. It is lighter than the method colour if the class blocks are darker, and
 * darker if they are lighter, so that a shadow block plugged into a class block (like a when
 * block) can be told apart from it. The renderers generate a shadow colour that is a little
 * darker than the method colour, which is close to the class blocks colour.
 *
 * The theme's own shadow colour is kept if it is already on the right side of the method colour.
 */
const createMethodShadowColour = function (methodStyle: Blockly.Theme.BlockStyle): string {
    const methodHexColour = toHexColour(methodStyle.colourPrimary);
    const classBlocksAreDarker = getClassBlocksBlendColour(methodHexColour) === '#000000';
    if (methodStyle.colourSecondary) {
        const themeShadowColour = toHexColour(methodStyle.colourSecondary);
        const themeShadowIsLighter = getLuminance(themeShadowColour) > getLuminance(methodHexColour);
        if (themeShadowIsLighter === classBlocksAreDarker) {
            return themeShadowColour;
        }
    }
    return Blockly.utils.colour.blend(
        methodHexColour, classBlocksAreDarker ? '#ffffff' : '#000000', 0.6) ?? methodHexColour;
};

export const add_mrc_styles = function (theme: Blockly.Theme): Blockly.Theme {
    const procedureStyle = theme.blockStyles['procedure_blocks'];
    const variableStyle = theme.blockStyles['variable_blocks'];
    const logicStyle = theme.blockStyles['logic_blocks'];
    const classBlocksStyle = createClassBlocksStyle(procedureStyle.colourPrimary);
    const methodShadowColour = createMethodShadowColour(procedureStyle);

    theme.setBlockStyle(MRC_STYLE_FUNCTIONS, {
        ...procedureStyle,
        colourSecondary: methodShadowColour,
    });
    theme.setBlockStyle(MRC_STYLE_DRIVER_STATION, {
        ...procedureStyle,
        colourSecondary: methodShadowColour,
    });
    theme.setBlockStyle(MRC_STYLE_EVENT_HANDLER, {
        ...procedureStyle,
        hat: "cap"
    });
    theme.setBlockStyle(MRC_STYLE_STEPS, {
        ...classBlocksStyle,
    });
    theme.setBlockStyle(MRC_STYLE_WHEN, {
        ...classBlocksStyle,
        hat: "cap"
    });
    theme.setBlockStyle(MRC_STYLE_ENUM, {
        ...variableStyle
    });
    theme.setBlockStyle(MRC_STYLE_VARIABLES, {
        ...variableStyle
    });
    theme.setBlockStyle(MRC_STYLE_CLASS_BLOCKS, {
        ...classBlocksStyle,
    });

    theme.setBlockStyle(MRC_STYLE_COMMENTS, {
        colourPrimary: "#5b5ba5",
        colourSecondary: "#dedeed",
        colourTertiary: "#494984",
        hat: ""
    });
    theme.setBlockStyle(MRC_STYLE_MISC, {
        colourPrimary: "#5b5ba5",
        colourSecondary: "#dedeed",
        colourTertiary: "#494984",
        hat: ""
    });
    theme.setBlockStyle(MRC_STYLE_NONE, {
        ...logicStyle
    });
    theme.setBlockStyle(MRC_STYLE_MECHANISMS, {
        colourPrimary: "#5b61a5",
        colourSecondary: "#dedfed",
        colourTertiary: "#494e84",
        hat: ""
    });
    theme.setBlockStyle(MRC_STYLE_COMPONENTS, {
        colourPrimary: "#5b80a5",
        colourSecondary: "#dee6ed",
        colourTertiary: "#496684",
        hat: ""
    });
    theme.setBlockStyle(MRC_STYLE_PORTS, {
        colourPrimary: "#5ba55b",
        // Port blocks are shadow blocks, which are filled with colourSecondary.
        colourSecondary: "#85bd85",
        colourTertiary: "#498449",
        hat: ""
    });
    theme.setCategoryStyle(MRC_CATEGORY_STYLE_METHODS, {
        colour: classBlocksStyle.colourPrimary,
    });
    theme.setCategoryStyle(MRC_CATEGORY_STYLE_COMPONENTS, {
        colour: '#4A148C',
    });

    return theme;
}