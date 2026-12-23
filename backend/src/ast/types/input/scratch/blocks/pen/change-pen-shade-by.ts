import { BlockInputType } from "../../block-input-type";
import { Block, NumPrimitive, VariablePrimitive } from "../../generated/sb3";
import { BlockReferenceInput } from "../block-reference-input";

const opcode = "pen_changePenShadeBy";

export interface ChangePenShadeByBlock extends Block {
  opcode: typeof opcode;
  inputs: {
    SHADE: [
      BlockInputType,
      NumPrimitive | VariablePrimitive | BlockReferenceInput,
    ];
  };
}

export const isChangePenShadeByBlock = (
  block: Block,
): block is ChangePenShadeByBlock => block.opcode === opcode;
