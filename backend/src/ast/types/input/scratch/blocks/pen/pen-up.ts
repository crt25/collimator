import { Block } from "../../generated/sb3";

const opcode = "pen_penUp";

export interface PenUpBlock extends Block {
  opcode: typeof opcode;
  inputs: Record<string, never>;
}

export const isPenUpBlock = (block: Block): block is PenUpBlock =>
  block.opcode === opcode;
