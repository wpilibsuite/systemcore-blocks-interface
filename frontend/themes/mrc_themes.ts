// Copyright (c) FIRST and other WPILib contributors.

import * as Blockly from 'blockly/core';

import DarkTheme from '@blockly/theme-dark';
import DeuteranopiaTheme from '@blockly/theme-deuteranopia';
import TritanopiaTheme from '@blockly/theme-tritanopia';
import HighContrastTheme from '@blockly/theme-highcontrast';

import { add_mrc_styles, MRC_STYLE_EVENT_HANDLER } from './styles';

export const DARK_THEME_NAME = 'mrc_theme_dark';
export const LIGHT_THEME_NAME = 'mrc_theme_light';
export const DEUTERANOPIA_THEME_NAME = 'mrc_theme_deuteranopia';
export const TRITANOPIA_THEME_NAME = 'mrc_theme_tritanopia';
export const HIGHCONTRAST_THEME_NAME = 'mrc_theme_highcontrast';
export const DEUTERANOPIA_DARK_THEME_NAME = 'mrc_theme_deuteranopia_dark';
export const TRITANOPIA_DARK_THEME_NAME = 'mrc_theme_tritanopia_dark';
export const HIGHCONTRAST_DARK_THEME_NAME = 'mrc_theme_highcontrast_dark';

/** Grid colour used by themes with a light workspace background. */
const LIGHT_GRID_COLOUR = '#ccc';

/** Grid colour used by themes with a dark workspace background. */
const DARK_GRID_COLOUR = '#5c5c5c';

const create_theme = function (name: string, base: Blockly.Theme, dark: boolean = false): Blockly.Theme {
    let newTheme = Blockly.Theme.defineTheme(name, {
        name: name,
        base: base,
    });
    if (dark) {
        // Use the component styles (background, toolbox, flyout, scrollbar, etc.) of the
        // Blockly Dark theme plugin, keeping the block styles of the base theme.
        for (const [componentName, styleValue] of Object.entries(DarkTheme.componentStyles)) {
            newTheme.setComponentStyle(componentName, styleValue);
        }
        newTheme.setComponentStyle('gridColour', DARK_GRID_COLOUR);
    } else {
        newTheme.setComponentStyle('gridColour', LIGHT_GRID_COLOUR);
    }
    return add_mrc_styles(newTheme);
};

const create_themes = function (): Blockly.Theme[] {
    const themes: Blockly.Theme[] = [
        create_theme(DARK_THEME_NAME, DarkTheme, true),
        create_theme(LIGHT_THEME_NAME, Blockly.Themes.Classic),
        create_theme(DEUTERANOPIA_THEME_NAME, DeuteranopiaTheme),
        create_theme(TRITANOPIA_THEME_NAME, TritanopiaTheme),
        create_theme(HIGHCONTRAST_THEME_NAME, HighContrastTheme),
        create_theme(DEUTERANOPIA_DARK_THEME_NAME, DeuteranopiaTheme, true),
        create_theme(TRITANOPIA_DARK_THEME_NAME, TritanopiaTheme, true),
        create_theme(HIGHCONTRAST_DARK_THEME_NAME, HighContrastTheme, true),
    ];

    // Create CSS classes for method definition buttons, which are placed in the toolbox when a
    // method definition already exists on the workspace.
    let cssClasses = '';
    themes.forEach(theme => {
        let fill = theme.blockStyles[MRC_STYLE_EVENT_HANDLER].colourPrimary;
        if (!fill.startsWith('#')) {
            try {
                fill = Blockly.utils.colour.hueToHex(Number(fill));
            } catch (e) {
                console.error(
                    'Unable to determine method definition button color for theme ' + theme.name);
            }
        }
        cssClasses +=
            '.classMethodDefButtonStyle_' + theme.name + ' {\n' +
            '    fill: ' + fill + ';\n' +
            '}\n';
    });
    const styleElement = document.createElement('style');
    styleElement.innerHTML = cssClasses;
    document.head.appendChild(styleElement);

    return themes;
};

export const themes = create_themes();
