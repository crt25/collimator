import { BlockInputType } from "../../block-input-type";
import { Block, NumPrimitive, VariablePrimitive } from "../../generated/sb3";
import { BlockReferenceInput } from "../block-reference-input";

const opcode = "pen_changePenHueBy";

export interface ChangePenHueByBlock extends Block {
  opcode: typeof opcode;
  inputs: {
    HUE: [
      BlockInputType,
      NumPrimitive | VariablePrimitive | BlockReferenceInput,
    ];
  };
}

export const isChangePenHueByBlock = (
  block: Block,
): block is ChangePenHueByBlock => block.opcode === opcode;
