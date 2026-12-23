import { Block } from "../../generated/sb3";

const opcode = "pen_penDown";

export interface PenDownBlock extends Block {
  opcode: typeof opcode;
  inputs: Record<string, never>;
}

export const isPenDownBlock = (block: Block): block is PenDownBlock =>
  block.opcode === opcode;
