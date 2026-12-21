import { BlockInputType } from "../../block-input-type";
import { Block, NumPrimitive, VariablePrimitive } from "../../generated/sb3";
import { BlockReferenceInput } from "../block-reference-input";

const opcode = "pen_setPenHueToNumber";

export interface SetPenHueToNumberBlock extends Block {
  opcode: typeof opcode;
  inputs: {
    HUE: [
      BlockInputType,
      NumPrimitive | VariablePrimitive | BlockReferenceInput,
    ];
  };
}

export const isSetPenHueToNumberBlock = (
  block: Block,
): block is SetPenHueToNumberBlock => block.opcode === opcode;
