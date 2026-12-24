// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Finds blocks of a given type that are connected to a block
 * @author alan@porpoiseful.com (Alan Smith)
 */
import * as Blockly from 'blockly';

/**
 * Returns the blocks of the given type among the given block, the blocks after it, and the blocks
 * inside any of them.
 */
export function findConnectedBlocksOfType(block: Blockly.Block, targetType: string): Blockly.Block[] {
  // getDescendants includes the block itself and the blocks attached to its next connection.
  return block.getDescendants(/* ordered */ true)
      .filter(descendant => descendant.type === targetType);
}
