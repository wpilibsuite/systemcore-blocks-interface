// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview A small rectangle filled with a library's color, shown at the start of blocks
 * that come from the library. The rectangle is only outlined when the color isn't known.
 * @author alan@porpoiseful.com (Alan Smith)
 */

import * as Blockly from 'blockly/core';
import { matchBorderToText } from './FieldNonEditableText';

class FieldSpotColor extends Blockly.Field<string> {
  private static WIDTH = 8;
  private static HEIGHT = 16;
  private static RADIUS = 2;
  private static STROKE_WIDTH = 1;

  override SERIALIZABLE = false;
  override EDITABLE = false;

  private spotRect: SVGRectElement | null = null;

  /**
   * @param color The color of the spot, as #RRGGBB, or '' to draw only the outline.
   */
  constructor(color: string) {
    super(color);
  }

  protected override doClassValidation_(newValue?: unknown): string | null {
    return typeof newValue === 'string' ? newValue : null;
  }

  override initView(): void {
    const halfStroke = FieldSpotColor.STROKE_WIDTH / 2;
    this.spotRect = Blockly.utils.dom.createSvgElement(
        Blockly.utils.Svg.RECT,
        {
          'x': halfStroke,
          'y': halfStroke,
          'width': FieldSpotColor.WIDTH,
          'height': FieldSpotColor.HEIGHT,
          'rx': FieldSpotColor.RADIUS,
          'ry': FieldSpotColor.RADIUS,
          'stroke-width': FieldSpotColor.STROKE_WIDTH,
          // Without this, an outlined spot (fill none) only gets mouse events on its border, so
          // the tooltip wouldn't show when the pointer is inside it.
          'pointer-events': 'all',
        },
        this.fieldGroup_);
    // The text element is empty. It is only used to find the text colour for the outline.
    this.createTextElement_();
  }

  override applyColour(): void {
    // Called when the block is coloured, including when the theme changes.
    this.updateSpot_();
  }

  protected override render_(): void {
    this.size_ = new Blockly.utils.Size(
        FieldSpotColor.WIDTH + FieldSpotColor.STROKE_WIDTH,
        FieldSpotColor.HEIGHT + FieldSpotColor.STROKE_WIDTH);
    this.updateSpot_();
  }

  private updateSpot_(): void {
    if (!this.spotRect) {
      return;
    }
    this.spotRect.setAttribute('fill', this.getValue() || 'none');
    matchBorderToText(this.spotRect, this.textElement_);
  }
}

/** Returns a spot of the given color (#RRGGBB), or an outlined spot if the color is ''. */
export function createFieldSpotColor(color: string): Blockly.Field {
  return new FieldSpotColor(color);
}
