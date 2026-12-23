import { Block } from "../../generated/sb3";

const opcode = "pen_stamp";

export interface StampBlock extends Block {
  opcode: typeof opcode;
  inputs: Record<string, never>;
}

export const isStampBlock = (block: Block): block is StampBlock =>
  block.opcode === opcode;
