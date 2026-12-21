// the toolbox xml of the pen blocks comes from the pen extension, only the opcodes are needed here
export enum PenOpCode {
  clear = "pen_clear",
  stamp = "pen_stamp",
  penDown = "pen_penDown",
  penUp = "pen_penUp",
  setPenColorToColor = "pen_setPenColorToColor",
  changePenColorParamBy = "pen_changePenColorParamBy",
  setPenColorParamTo = "pen_setPenColorParamTo",
  changePenSizeBy = "pen_changePenSizeBy",
  setPenSizeTo = "pen_setPenSizeTo",
}
