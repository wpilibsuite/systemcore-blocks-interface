// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author lizlooney@google.com (Liz Looney)
 */

import * as Blockly from 'blockly/core';

const CSS_CLASS_NAME = 'mrcNonEditableTextField';

// Blockly only adds the blocklyEditableField/blocklyNonEditableField classes (which the renderers
// use to style field rects) to fields that are EDITABLE, so this field's rect would otherwise get
// the SVG default black fill. Instead, make it look like a label (text on the block colour) with
// a thin outline.
Blockly.Css.register(`
  .${CSS_CLASS_NAME}>rect {
    fill: none;
    stroke-width: 1;
  }
`);

class FieldNonEditableText extends Blockly.FieldTextInput {
  constructor(value: string) {
    super(value);
    this.EDITABLE = false; // This field is not editable
  }

  protected override showEditor_() {
  }

  override initView(): void {
    super.initView();
    Blockly.utils.dom.addClass(this.fieldGroup_!, CSS_CLASS_NAME);
  }

  override applyColour(): void {
    // Called when the block is coloured, including when the theme changes.
    super.applyColour();
    this.matchBorderToText_();
  }

  protected override render_(): void {
    super.render_();
    this.matchBorderToText_();
  }

  private matchBorderToText_(): void {
    matchBorderToText(this.borderRect_, this.textElement_);
  }
}

/**
 * Sets the outline colour of a field's rect to the field's text colour, which comes from the
 * renderer and theme CSS. CSS can't refer to another element's colour, so this copies it.
 */
export function matchBorderToText(
    borderRect: SVGRectElement | null, textElement: SVGTextElement | null): void {
  if (!borderRect || !textElement) {
    return;
  }
  // The computed fill is empty if the field isn't in the document yet. It is set on a later call.
  const textColour = getComputedStyle(textElement).fill;
  if (textColour) {
    borderRect.setAttribute('stroke', textColour);
  }
}

export function createFieldNonEditableText(label: string): Blockly.Field {
  return new FieldNonEditableText(label);
}

/**
 * Replaces the given field of the given block with the field made by createField, if the field is
 * a non-editable text field (used in place of a drop-down when the drop-down's values aren't known
 * yet) and its value is one of the given values. The new field is given the old field's value.
 * This is used when a library that provides the values has been installed after the block was
 * loaded.
 */
export function replaceNonEditableTextField(
    block: Blockly.Block, fieldName: string, values: string[] | undefined,
    createField: () => Blockly.Field): void {
  const field = block.getField(fieldName);
  if (!(field instanceof FieldNonEditableText) || !values) {
    return;
  }
  const value = field.getValue();
  if (value === null || !values.includes(value)) {
    return;
  }
  const input = field.getParentInput();
  const index = input.fieldRow.indexOf(field);
  input.removeField(fieldName);
  const newField = createField();
  input.insertFieldAt(index, newField, fieldName);
  newField.setValue(value);
}