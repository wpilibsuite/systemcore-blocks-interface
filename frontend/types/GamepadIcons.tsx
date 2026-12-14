// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Icons for the gamepad types: simple silhouettes of each controller, drawn for this
 * project. They are filled with the text color, so they follow the theme.
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as React from 'react';
import Icon from '@ant-design/icons';

/** The icons are drawn on a 64 x 64 grid. */
const VIEW_BOX = '0 0 64 64';

/**
 * A shape is drawn as one or more paths. Each path is filled with the even-odd rule, so a subpath
 * inside another one (a stick, a button) is cut out of it. Paths that overlap are joined.
 */
type Shape = string[];

function circle(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
}

function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}` +
      `a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}` +
      `v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
}

/** A plus-shaped d-pad centered on (cx, cy). */
function dpad(cx: number, cy: number): string {
  const arm = 5.5;
  const half = 2;
  return `M${cx - half} ${cy - arm}h${2 * half}v${arm - half}h${arm - half}v${2 * half}` +
      `h${-(arm - half)}v${arm - half}h${-2 * half}v${-(arm - half)}h${-(arm - half)}` +
      `v${-2 * half}h${arm - half}Z`;
}

/** Four face buttons in a diamond centered on (cx, cy). */
function faceButtons(cx: number, cy: number): string {
  const spacing = 4.4;
  const r = 2.1;
  return [
    circle(cx, cy - spacing, r),
    circle(cx + spacing, cy, r),
    circle(cx, cy + spacing, r),
    circle(cx - spacing, cy, r),
  ].join('');
}

const STICK_RADIUS = 4.6;

/** Generic gamepad: a rounded pad with a d-pad and face buttons, and no sticks. */
const GENERIC_GAMEPAD: Shape = [
  'M19 17H45A15 15 0 0 1 45 47H19A15 15 0 0 1 19 17Z' +
  dpad(19, 32) +
  faceButtons(45, 32) +
  roundRect(26, 36, 5, 2.4, 1.2) +
  roundRect(33, 36, 5, 2.4, 1.2),
];

/** Logitech F310: d-pad and buttons high, sticks low and close together, center button. */
const LOGITECH_F310: Shape = [
  'M10 18C18 14 26 17 32 17C38 17 46 14 54 18C60 21 62 34 62 44C62 53 57 56 53 53' +
  'C50 51 47 47 43 47H21C17 47 14 51 11 53C7 56 2 53 2 44C2 34 4 21 10 18Z' +
  dpad(15, 27) +
  faceButtons(49, 27) +
  circle(24, 38, STICK_RADIUS) +
  circle(40, 38, STICK_RADIUS) +
  circle(32, 27, 2.2),
];

/** Xbox: offset sticks (left stick high, right stick low) and a round guide button. */
const XBOX: Shape = [
  'M14 16C20 13 26 15 32 15C38 15 44 13 50 16C57 19 61 32 62 43C63 52 58 56 54 54' +
  'C50 52 47 46 43 45H21C17 46 14 52 10 54C6 56 1 52 2 43C3 32 7 19 14 16Z' +
  circle(15, 26, STICK_RADIUS) +
  dpad(24, 37) +
  faceButtons(48, 26) +
  circle(40, 37, STICK_RADIUS) +
  circle(32, 22, 2.6),
];

/** PlayStation 4: long grips, touchpad in the center, sticks low and side by side. */
const DUALSHOCK_4: Shape = [
  'M12 16H52C58 17 61 30 62 44C63 54 57 58 53 54C50 51 48 46 44 46H20' +
  'C16 46 14 51 11 54C7 58 1 54 2 44C3 30 6 18 12 17Z' +
  roundRect(23, 19, 18, 10, 1.5) +
  dpad(13, 27) +
  faceButtons(51, 27) +
  circle(25, 38, STICK_RADIUS) +
  circle(39, 38, STICK_RADIUS),
];

/** PlayStation 5: rounder body, a larger touchpad that is wider at the top. */
const DUALSENSE: Shape = [
  'M12 16C18 14 24 14 28 14H36C40 14 46 14 52 16C59 19 62 32 62 45C62 55 56 57 52 53' +
  'C49 50 47 47 42 47H22C17 47 15 50 12 53C8 57 2 55 2 45C2 32 5 19 12 16Z' +
  'M21 16H43L41 28C40.8 29.2 40 30 38.6 30H25.4C24 30 23.2 29.2 23 28Z' +
  dpad(12, 28) +
  faceButtons(52, 28) +
  circle(25, 39, STICK_RADIUS) +
  circle(39, 39, STICK_RADIUS),
];

/** Steam Controller: sticks high and inside the d-pad and buttons, square trackpads below. */
const STEAM: Shape = [
  'M8 15C16 13 48 13 56 15C61 17 63 30 63 42C63 53 59 57 55 55C52 53 51 49 47 48H17' +
  'C13 49 12 53 9 55C5 57 1 53 1 42C1 30 3 17 8 15Z' +
  dpad(11, 25) +
  circle(23, 24, 4) +
  faceButtons(53, 25) +
  circle(41, 24, 4) +
  roundRect(12, 32, 12, 12, 2.5) +
  roundRect(40, 32, 12, 12, 2.5),
];

/** The body and controls shared by the Switch Pro controllers: offset sticks like the Xbox. */
const SWITCH_PRO_BODY =
  'M15 15C22 13 42 13 49 15C57 17 61 30 62 42C63 53 58 57 53 54C49 51 47 47 42 47H22' +
  'C17 47 15 51 11 54C6 57 1 53 2 42C3 30 7 17 15 15Z' +
  circle(15, 25, STICK_RADIUS) +
  dpad(24, 37) +
  faceButtons(49, 25) +
  circle(40, 37, STICK_RADIUS) +
  roundRect(26, 21, 3.2, 3.2, 0.6) +
  circle(37, 22.6, 1.7);

/** Switch Pro: the capture (square) and home (round) buttons between the sticks. */
const SWITCH_PRO: Shape = [SWITCH_PRO_BODY];

/** Switch 2 Pro: the Switch Pro with the C button below the home and capture buttons. */
const SWITCH_2_PRO: Shape = [SWITCH_PRO_BODY + circle(32, 29, 2)];

/** Generic HID: a joystick. */
const GENERIC_HID: Shape = [
  roundRect(10, 46, 44, 12, 4) + circle(46, 52, 2.4),
  roundRect(29.5, 22, 5, 26, 2),
  circle(32, 16, 9) + circle(32, 13, 2.6),
];

/** No controller: a circle with a slash through it. */
const NONE: Shape = [
  circle(32, 32, 24) + circle(32, 32, 18.5),
  'M13 47L47 13L51 17L17 51Z',
];

/** The shapes, by name. Exported so that they can be previewed. */
export const GAMEPAD_ICON_SHAPES = {
  NONE,
  GENERIC_GAMEPAD,
  LOGITECH_F310,
  XBOX,
  DUALSHOCK_4,
  DUALSENSE,
  STEAM,
  SWITCH_PRO,
  SWITCH_2_PRO,
  GENERIC_HID,
};

/** An icon component; its size is the font size and its color is the text color. */
export type GamepadIcon = React.ComponentType<React.ComponentProps<typeof Icon>>;

function makeIcon(shape: Shape): GamepadIcon {
  const Svg = () => (
    <svg viewBox={VIEW_BOX} width="1em" height="1em" fill="currentColor" aria-hidden="true">
      {shape.map((d, i) => <path key={i} d={d} fillRule="evenodd" />)}
    </svg>
  );
  return (props) => <Icon component={Svg} {...props} />;
}

export const NoneIcon = makeIcon(NONE);
export const GenericGamepadIcon = makeIcon(GENERIC_GAMEPAD);
export const LogitechF310Icon = makeIcon(LOGITECH_F310);
export const XboxIcon = makeIcon(XBOX);
export const DualShock4Icon = makeIcon(DUALSHOCK_4);
export const DualSenseIcon = makeIcon(DUALSENSE);
export const SteamIcon = makeIcon(STEAM);
export const SwitchProIcon = makeIcon(SWITCH_PRO);
export const Switch2ProIcon = makeIcon(SWITCH_2_PRO);
export const GenericHidIcon = makeIcon(GENERIC_HID);
