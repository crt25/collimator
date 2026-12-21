import { BlockInputType } from "../../block-input-type";
import { Block, NumPrimitive, VariablePrimitive } from "../../generated/sb3";
import { BlockReferenceInput } from "../block-reference-input";

const opcode = "pen_setPenSizeTo";

export interface SetPenSizeToBlock extends Block {
  opcode: typeof opcode;
  inputs: {
    SIZE: [
      BlockInputType,
      NumPrimitive | VariablePrimitive | BlockReferenceInput,
    ];
  };
}

export const isSetPenSizeToBlock = (block: Block): block is SetPenSizeToBlock =>
  block.opcode === opcode;
