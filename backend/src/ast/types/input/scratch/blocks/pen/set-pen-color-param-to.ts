import { BlockInputType } from "../../block-input-type";
import { Block, NumPrimitive, VariablePrimitive } from "../../generated/sb3";
import { BlockReferenceInput } from "../block-reference-input";

const opcode = "pen_setPenColorParamTo";

export interface SetPenColorParamToBlock extends Block {
  opcode: typeof opcode;
  inputs: {
    COLOR_PARAM: [BlockInputType, BlockReferenceInput];
    VALUE: [
      BlockInputType,
      NumPrimitive | VariablePrimitive | BlockReferenceInput,
    ];
  };
}

export const isSetPenColorParamToBlock = (
  block: Block,
): block is SetPenColorParamToBlock => block.opcode === opcode;
