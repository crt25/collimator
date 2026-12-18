import { BlockInputType } from "../../block-input-type";
import { Block, NumPrimitive, VariablePrimitive } from "../../generated/sb3";
import { BlockReferenceInput } from "../block-reference-input";

const opcode = "pen_changePenColorParamBy";

export interface ChangePenColorParamByBlock extends Block {
  opcode: typeof opcode;
  inputs: {
    COLOR_PARAM: [BlockInputType, BlockReferenceInput];
    VALUE: [
      BlockInputType,
      NumPrimitive | VariablePrimitive | BlockReferenceInput,
    ];
  };
}

export const isChangePenColorParamByBlock = (
  block: Block,
): block is ChangePenColorParamByBlock => block.opcode === opcode;
