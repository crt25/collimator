import { Locator, Page, Request } from "@playwright/test";
import { expect } from "../../helpers";
import { SessionFormFieldsPageModel } from "./session-form-fields-page-model";
import {
  createStoredClass,
  createStoredLesson,
  createStoredTasks,
  openDetailForm,
  StoredLesson,
  unique,
} from "./session-form-fields-helpers";

export {
  countRequests,
  createStoredClass,
  createStoredLesson,
  createStoredTasks,
  expectKnownDefect,
  joinLessonAsStudent,
  openCreateForm,
  openDetailForm,
  saveError,
  saveSuccess,
  createError,
  unique,
} from "./session-form-fields-helpers";
export type { StoredLesson } from "./session-form-fields-helpers";

export const placeholderText = "Select a task to add";
export const leaveQuestion = "Attention: you may lose your work!";
export const lessonCreated = "Lesson created successfully";

/** The trash icon of a task of the list. */
export const removeButton = (
  form: SessionFormFieldsPageModel,
  taskId: number,
): Locator => form.selectedItem(taskId).getByTestId("remove-task");

/**
 * Clicks the trash icon of a task with the mouse at its position. The row of a
 * list with one task is marked aria-disabled by the list, and Playwright treats
 * everything inside as not enabled, so the click is made as a user makes it.
 */
export const clickRemove = async (
  page: Page,
  form: SessionFormFieldsPageModel,
  taskId: number,
): Promise<void> => {
  const button = removeButton(form, taskId);
  await expect(button).toBeVisible();
  await button.scrollIntoViewIfNeeded();
  const box = await settled(button);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};

/** The drag handle icon of a task: the icon which is not the trash icon. */
export const dragHandle = (
  form: SessionFormFieldsPageModel,
  taskId: number,
): Locator => form.selectedItem(taskId).locator(":scope > div > div > svg");

/** The cursor the row of a task shows over its title. */
export const rowCursor = (
  form: SessionFormFieldsPageModel,
  taskId: number,
): Promise<string> =>
  form
    .selectedItem(taskId)
    .locator(":scope > div")
    .evaluate((el) => getComputedStyle(el).cursor);

/** The task ids the select offers (the closed select holds its options too). */
export const offeredTaskIds = (
  form: SessionFormFieldsPageModel,
): Promise<number[]> => form.getAvailableTaskIds();

/** Scrolls the list into the middle of the window: the mouse needs the rows in view. */
const showList = (form: SessionFormFieldsPageModel): Promise<void> =>
  form.inputs.selectedTasks.evaluate((el) =>
    el.scrollIntoView({ block: "center" }),
  );

type Box = { x: number; y: number; width: number; height: number };

/**
 * Waits like the actionability check of a click: the element stands still and
 * is the topmost element at its center (no select is closing over it).
 */
const settled = async (locator: Locator): Promise<Box> => {
  let last: Box | null = null;
  await expect
    .poll(async () => {
      const before = last;
      const after = await locator.boundingBox({ timeout: 2000 });
      last = after;
      if (!before || !after || before.x !== after.x || before.y !== after.y) {
        return false;
      }

      return locator.evaluate(
        (el, [x, y]) => {
          const top = document.elementFromPoint(x, y);

          return !!top && el.contains(top);
        },
        [after.x + after.width / 2, after.y + after.height / 2],
      );
    })
    .toBe(true);

  return last!;
};

const center = async (
  locator: Locator,
): Promise<{ x: number; y: number; height: number }> => {
  const box = await locator.boundingBox({ timeout: 5000 });
  if (!box) {
    throw new Error("The element has no box");
  }

  return {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
    height: box.height,
  };
};

/**
 * Drags a task with real pointer events (dragTo does not move the list) to
 * the row of another task. `offset` moves the drop point from the center of
 * the target row, in pixels; the list reorders when it is dropped over a row.
 */
export const dragTaskOver = async (
  page: Page,
  form: SessionFormFieldsPageModel,
  sourceId: number,
  targetId: number,
  offset = 0,
): Promise<void> => {
  await showList(form);
  await settled(form.selectedItem(sourceId));
  const source = await center(form.selectedItem(sourceId));
  const target = await center(form.selectedItem(targetId));

  await page.mouse.move(source.x, source.y);
  await page.mouse.down();
  // leave the 5 pixel dead zone first, then travel to the target
  await page.mouse.move(source.x, source.y + (target.y > source.y ? 8 : -8), {
    steps: 3,
  });
  await page.mouse.move(target.x, target.y + offset, { steps: 10 });
  await page.mouse.up();
};

/**
 * Chooses a task in the select right after a drag. The list swallows the click
 * that follows a drop, so the select may need a second click to open.
 */
export const addTaskAfterDrag = async (
  page: Page,
  form: SessionFormFieldsPageModel,
  taskId: number,
): Promise<void> => {
  const option = page.getByTestId(`select-option-${taskId}`);
  await expect(async () => {
    if (!(await option.isVisible())) {
      await form.inputs.addTaskSelect.click();
    }
    await expect(option).toBeVisible({ timeout: 1000 });
  }).toPass();
  await option.click();
};

/**
 * Chooses a task in the select and waits until it is listed and the select
 * has closed, so that the next choice does not meet the closing select.
 */
export const addTask = async (
  form: SessionFormFieldsPageModel,
  taskId: number,
): Promise<void> => {
  await form.setTask(taskId.toString());
  await expect(form.selectedItem(taskId)).toBeVisible();
  await expect(form.options).toHaveCount(0);
};

/** Presses on a task, moves by the given pixels, and releases. */
export const pressAndMove = async (
  page: Page,
  form: SessionFormFieldsPageModel,
  taskId: number,
  dx: number,
  dy: number,
): Promise<void> => {
  await showList(form);
  await settled(form.selectedItem(taskId));
  const source = await center(form.selectedItem(taskId));

  await page.mouse.move(source.x, source.y);
  await page.mouse.down();
  await page.mouse.move(source.x + dx, source.y + dy, { steps: 5 });
  await page.mouse.up();
};

export const isRequestOf =
  (method: string, path: string) =>
  (request: Request): boolean =>
    request.method() === method && new URL(request.url()).pathname === path;

/** The set of data every spec of the module starts from. */
export type Setup = {
  classId: number;
  taskIds: number[];
  taskTitles: string[];
};

export const setupClassAndTasks = async (
  request: Parameters<typeof createStoredClass>[0],
  apiURL: string,
  prefix: string,
  count: number,
): Promise<Setup> => {
  const classId = await createStoredClass(request, apiURL, unique(prefix));
  const taskTitles = Array.from({ length: count }, (_, index) =>
    unique(`${prefix} task ${String.fromCharCode(97 + index)}`),
  );
  const taskIds = await createStoredTasks(request, apiURL, taskTitles);

  return { classId, taskIds, taskTitles };
};

/** A stored lesson with the tasks in the given order, opened on its form. */
export const openLesson = async (
  page: Page,
  baseURL: string,
  request: Parameters<typeof createStoredClass>[0],
  apiURL: string,
  setup: Setup,
  options: {
    taskIds?: number[];
    isAnonymous?: boolean;
    shownCount?: number;
  } = {},
): Promise<{ form: SessionFormFieldsPageModel; lesson: StoredLesson }> => {
  const lesson = await createStoredLesson(request, apiURL, {
    classId: setup.classId,
    title: unique("selection lesson"),
    taskIds: options.taskIds ?? setup.taskIds,
    isAnonymous: options.isAnonymous ?? true,
  });
  const form = await openDetailForm(page, baseURL, lesson);
  await expect(form.selectedItems).toHaveCount(
    options.shownCount ?? (options.taskIds ?? setup.taskIds).length,
  );

  return { form, lesson };
};
