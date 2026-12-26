/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page } from "@playwright/test";
import {
  filterLabels,
  item as filterItem,
  openMenu as openFilterMenu,
  trigger as filterTrigger,
} from "../task/task-visibility-helpers";

export {
  askToDelete,
  cancelButton,
  classPath,
  classStatus,
  closeIcon,
  confirmButton,
  countDeletes,
  deleteFailedText,
  deleteItem,
  deleteQuestion,
  deletedText,
  makeClass,
  menuItems,
  modal,
  openClassPage,
  openMenu,
  toast,
  trigger,
  waitForDelete,
} from "../classes/class-actions-helpers";
export {
  chooseFrench,
  expectNotShown,
  failRequests,
  holdRequests,
} from "../classes/class-actions-helpers";
export {
  afterNextFrames,
  mixedTasks,
  openTaskBank,
  routeTaskList,
  titles,
} from "../task/task-visibility-helpers";
export {
  askToDeleteFromList,
  countDeletes as countTaskDeletes,
  waitForDelete as waitForTaskDelete,
  createButton,
  createStoredTask,
  deleteButton,
  deletedText as taskDeletedText,
  deleteFailedText as taskDeleteFailedText,
  otherUsersLessonText,
  routeRealTasks,
  rows,
  taskPath,
  taskStatus,
  unique,
} from "../task/task-list-helpers";
export {
  adminId,
  chooseTeacher,
  classesPath,
  failureText,
  openCreateFormFromList,
  returnText,
  successText,
  toasts,
  uniqueName,
  waitForCreate,
} from "../classes/class-create-helpers";
export { filterLabels, filterItem, filterTrigger, openFilterMenu };

/** The open list of choices of any menu. */
export const openMenuContent = (page: Page): Locator =>
  page.locator("[data-scope=menu][data-part=content][data-state=open]");

/** The toasts on the screen, whatever they say. */
export const allToasts = (page: Page): Locator =>
  page.locator("[data-scope=toast][data-part=root]");

/** Lets two frames be painted: the menu and the dialog listen for outside clicks a moment after they open. */
export const settle = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );

/** Moves the pointer to a place of the page which holds no element of the menu or dialog. */
export const emptyCorner = async (page: Page) => {
  await page.mouse.click(2, 2);
};
export { freezeClock, passSeconds } from "../robustness/data-loading-helpers";
export {
  closeStudents,
  getLesson,
  joinAsStudent,
} from "../task/solve-submit-helpers";
export { push, routeBridgeApp } from "../task/embedded-app-bridge-helpers";
export { countRequests } from "../classes/class-actions-helpers";
export { ClassFormPageModel } from "../classes/class-form-page-model";
