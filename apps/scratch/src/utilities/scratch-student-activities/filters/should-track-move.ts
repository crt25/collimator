import { StudentActionType } from "../../../types/scratch-student-activities";
import { WorkspaceChangeEvent } from "../../../types/scratch-workspace";
import {
  isBlockPartOfLargeStack,
  isOfDragEndedOutside,
  wasPartOfLargeStack,
  wasPutUnderParent,
} from "../scratch-block";
import { isTrackableStudentAction } from "./helpers";
import type { Block } from "scratch-blocks";

export const shouldTrackMoveBlock = (
  block: Block,
  event: WorkspaceChangeEvent,
  canEditTask: boolean | undefined,
): boolean => {
  if (!isTrackableStudentAction(StudentActionType.Move, event, canEditTask)) {
    return false;
  }

  // Move/Remove only tracks blocks in large stacks and blocks put into another
  return (
    isBlockPartOfLargeStack(block) ||
    wasPartOfLargeStack(event) ||
    // The editor takes back a drop outside of the workspace
    (wasPutUnderParent(block, event) && !isOfDragEndedOutside(event))
  );
};
