/**
 * What students may do with a variable or list that comes with a task.
 */
export enum VariableLockStates {
  /** hidden from students, who only see its value on the stage */
  hidden = "hidden",
  /** students can use it in their blocks and change its value, but not rename or delete it */
  shared = "shared",
  /** not restricted, as if the student had made it */
  free = "free",
}

/**
 * What a student may do with a variable or list of a task that the teacher did not mark.
 */
export const defaultVariableLockState = VariableLockStates.free;

export enum BlockFreezeStates {
  frozen = "frozen",
  appendable = "appendable",
  editable = "editable",
}

/**
 * The buttons we show on top of blocks. The value is both the CSS class and the test id.
 */
export enum BlockButtonKind {
  freeze = "stack-freeze-button",
  lock = "variable-lock-button",
  limit = "block-config-button",
}
