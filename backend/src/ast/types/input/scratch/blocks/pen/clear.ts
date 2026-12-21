import { Block } from "../../generated/sb3";

const opcode = "pen_clear";

export interface ClearBlock extends Block {
  opcode: typeof opcode;
  inputs: Record<string, never>;
}

export const isClearBlock = (block: Block): block is ClearBlock =>
  block.opcode === opcode;
