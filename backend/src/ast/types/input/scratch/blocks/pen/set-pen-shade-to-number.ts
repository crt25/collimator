import { BlockInputType } from "../../block-input-type";
import { Block, NumPrimitive, VariablePrimitive } from "../../generated/sb3";
import { BlockReferenceInput } from "../block-reference-input";

const opcode = "pen_setPenShadeToNumber";

export interface SetPenShadeToNumberBlock extends Block {
  opcode: typeof opcode;
  inputs: {
    SHADE: [
      BlockInputType,
      NumPrimitive | VariablePrimitive | BlockReferenceInput,
    ];
  };
}

export const isSetPenShadeToNumberBlock = (
  block: Block,
): block is SetPenShadeToNumberBlock => block.opcode === opcode;
