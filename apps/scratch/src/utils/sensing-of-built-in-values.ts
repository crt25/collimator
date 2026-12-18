/**
 * The values of the options the "(property) of (sprite)" block offers besides variables.
 *
 * Scratch does not export them, so this list has to be kept aligned by hand with:
 * - the menu of the block: src/scratch-editor/packages/scratch-gui/src/lib/blocks.js
 *   (stageOptions and spriteOptions in ScratchBlocks.Blocks.sensing_of.init)
 * - the attributes the VM can read: node_modules/@scratch/scratch-vm/src/blocks/scratch3_sensing.js
 *   (the switch statements in getAttributeOf)
 *
 * SensingOfBuiltInValues.spec.tsx fails when they drift apart.
 */
export const builtInSensingOfValues: ReadonlySet<string> = new Set([
  "backdrop #",
  "backdrop name",
  "volume",
  "x position",
  "y position",
  "direction",
  "costume #",
  "costume name",
  "size",
]);
