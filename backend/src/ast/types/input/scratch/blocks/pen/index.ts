import { ChangePenColorParamByBlock } from "./change-pen-color-param-by";
import { ChangePenHueByBlock } from "./change-pen-hue-by";
import { ChangePenShadeByBlock } from "./change-pen-shade-by";
import { ChangePenSizeByBlock } from "./change-pen-size-by";
import { ClearBlock } from "./clear";
import { ColorParamMenuBlock } from "./color-param-menu";
import { PenDownBlock } from "./pen-down";
import { PenUpBlock } from "./pen-up";
import { SetPenColorParamToBlock } from "./set-pen-color-param-to";
import { SetPenColorToColorBlock } from "./set-pen-color-to-color";
import { SetPenHueToNumberBlock } from "./set-pen-hue-to-number";
import { SetPenShadeToNumberBlock } from "./set-pen-shade-to-number";
import { SetPenSizeToBlock } from "./set-pen-size-to";
import { StampBlock } from "./stamp";

export * from "./change-pen-color-param-by";
export * from "./change-pen-hue-by";
export * from "./change-pen-shade-by";
export * from "./change-pen-size-by";
export * from "./clear";
export * from "./color-param-menu";
export * from "./pen-down";
export * from "./pen-up";
export * from "./set-pen-color-param-to";
export * from "./set-pen-color-to-color";
export * from "./set-pen-hue-to-number";
export * from "./set-pen-shade-to-number";
export * from "./set-pen-size-to";
export * from "./stamp";

export type PenHatBlock = never;

// the shade and hue blocks are legacy blocks, still present in projects converted from Scratch 2
export type PenStatementBlock =
  | ChangePenColorParamByBlock
  | ChangePenHueByBlock
  | ChangePenShadeByBlock
  | ChangePenSizeByBlock
  | ClearBlock
  | PenDownBlock
  | PenUpBlock
  | SetPenColorParamToBlock
  | SetPenColorToColorBlock
  | SetPenHueToNumberBlock
  | SetPenShadeToNumberBlock
  | SetPenSizeToBlock
  | StampBlock;

export type PenExpressionBlock = ColorParamMenuBlock;
