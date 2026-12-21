import { Block } from "../../generated/sb3";

const opcode = "pen_menu_colorParam";

export interface ColorParamMenuBlock extends Block {
  opcode: typeof opcode;
  fields: {
    colorParam: [string | null];
  };
}

export const isColorParamMenuBlock = (
  block: Block,
): block is ColorParamMenuBlock => block.opcode === opcode;
