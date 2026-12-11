// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Gives Blockly's controls_forEach block the style of the list blocks, since it is
 * in the Lists category.
 * @author alan@porpoiseful.com (Alan Smith)
 */

import * as Blockly from 'blockly';

const BLOCK_TYPE = 'controls_forEach';

export const setup = function() {
  const blockDef = Blockly.Blocks[BLOCK_TYPE];
  const originalInit = blockDef.init;
  blockDef.init = function(this: Blockly.Block) {
    originalInit.call(this);
    this.setStyle('list_blocks');
  };
};
