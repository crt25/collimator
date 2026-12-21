import { BlockInputType } from "../../block-input-type";
import { Block, ColorPrimitive } from "../../generated/sb3";
import { BlockReferenceInput } from "../block-reference-input";

const opcode = "pen_setPenColorToColor";

export interface SetPenColorToColorBlock extends Block {
  opcode: typeof opcode;
  inputs: {
    COLOR: [BlockInputType, ColorPrimitive | BlockReferenceInput];
  };
}

export const isSetPenColorToColorBlock = (
  block: Block,
): block is SetPenColorToColorBlock => block.opcode === opcode;
