import { Locator, Page } from "@playwright/test";

export {
  adminId,
  createUser,
  hideUserName,
  openCreateForm as openClassCreate,
  teacherText,
  teacherValue,
  uniqueName as uniqueClassName,
  readClass,
  nameRequired,
  teacherRequired,
  errorTexts as classErrorTexts,
} from "../classes/class-create-helpers";
export {
  adminName,
  createStoredClass,
  openDetail as openClassDetail,
  patchStoredClass,
  saveClass,
  nameBadge as classNameBadge,
  teacherBadge,
  chooseTeacher,
} from "../classes/class-update-helpers";
export {
  anyBadge as userAnyBadge,
  createStoredAccount,
  emailBadge,
  nameBadge as userNameBadge,
  openDetail as openUserDetail,
  roleBadge,
  uniqueEmail,
  chooseFrench,
} from "../users/user-update-helpers";
export { openCreateForm as openUserCreate } from "../users/user-create-helpers";
export {
  createStoredLesson,
  createStoredTasks,
  joinLessonAsStudent,
  openCreateForm as openLessonCreate,
  openDetailForm as openLessonDetail,
  unique,
  descriptionRequired,
} from "../sessions/session-form-fields-helpers";
export { createStoredClass as createLessonClass } from "../sessions/session-form-fields-helpers";
export { expectKnownDefect } from "../task/task-form-fields-helpers";
export { holdRequests, failRequests } from "../task/task-form-submit-helpers";

/** The list of a select which is open (the closed ones keep theirs hidden). */
export const openList = (page: Page): Locator =>
  page.locator('[data-scope="select"][data-part="content"][data-state="open"]');

/** The options of the select which is open. */
export const openOptions = (page: Page): Locator =>
  openList(page).locator('[data-testid^="select-option-"]');

/** The ids of the options of the select which is open, in order. */
export const openOptionIds = (page: Page): Promise<string[]> =>
  openOptions(page).evaluateAll((items) =>
    items.map((item) => (item as HTMLElement).dataset.value ?? ""),
  );

/** The text of the choice a select in the container shows. */
export const valueText = (container: Locator): Locator =>
  container.locator('[data-scope="select"][data-part="value-text"]');

/** The marks "Edited" in the label of the select(s) of the container. */
export const selectBadge = (container: Locator): Locator =>
  container
    .locator('[data-scope="select"][data-part="label"]')
    .getByText("Edited", { exact: true });

/** Every mark "Edited" of the container. */
export const allBadges = (container: Locator): Locator =>
  container.getByText("Edited", { exact: true });

/** The error text lines of the container. */
export const errorLines = (container: Locator): Locator =>
  container.locator('[data-part="error-text"]');

export { usersPath, classesPath } from "../classes/class-create-helpers";
export { adminHeaders } from "../task/solve-submit-helpers";
export { countRequests } from "../task/task-form-fields-helpers";

export const tasksPath = "/api/v0/tasks";

/** Lets the page see only these tasks in the library (the database keeps the tasks of other tests). */
export const showOnlyTasks = async (
  page: Page,
  ids: number[],
): Promise<void> => {
  await page.route(
    (url) => url.pathname === tasksPath,
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      const response = await route.fetch();
      const tasks: { id: number }[] = await response.json();

      return route.fulfill({
        response,
        json: tasks.filter((task) => ids.includes(task.id)),
      });
    },
  );
};

/** The field (label, control, error text) of the control with this test id. */
export const fieldOf = (container: Locator, testId: string): Locator =>
  container
    .locator('[data-scope="field"][data-part="root"]')
    .filter({ has: container.page().getByTestId(testId) });
