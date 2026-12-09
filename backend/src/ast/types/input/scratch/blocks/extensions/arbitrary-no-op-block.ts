import { Block } from "../../generated/sb3";

/**
 * Built-in Scratch extensions whose blocks have no meaning for the code analysis
 * (e.g. pen only draws on the stage). All their blocks are treated as no-ops.
 */
export const ignoredExtensions: readonly string[] = ["pen"];

export interface ArbitraryNoOpBlock extends Block {
  opcode: string;
  inputs: Block["inputs"];
}

export const isArbitraryNoOpBlock = (
  block: Block,
): block is ArbitraryNoOpBlock => {
  // extension block opcodes are of the form `extensionName_blockType_<opcode>`
  const parts = block.opcode.split("_");

  return (
    (parts.length === 3 && parts[1] === "noop") ||
    ignoredExtensions.includes(parts[0])
  );
};
