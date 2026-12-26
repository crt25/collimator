import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import {
  bodyRows,
  closeStudents,
  emptyState,
  emptyStateText,
  emptyTaskTableText,
  expect,
  freshLesson,
  makeLesson,
  openList,
  openProgress,
  passing,
  submittedStudent,
  taskTableRows,
} from "./student-progress-data-helpers";

test.describe("/class/{id}/session/{id}/progress: who is a row", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows the empty state in both tables for a lesson which nobody joined", async ({
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });

    await openProgress(page, baseURL!, lesson);

    await expect(emptyState(page)).toHaveText(emptyStateText);
    await expect(bodyRows(page)).toHaveCount(0);
    await openList(page, baseURL!, lesson);
    await expect(page.getByText(emptyTaskTableText)).toBeVisible();
    await expect(taskTableRows(page)).toHaveCount(0);
  });

  test("shows no student of another lesson", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lessonA = await freshLesson(browser, baseURL!, request, apiURL);
    const lessonB = await freshLesson(browser, baseURL!, request, apiURL);
    await submittedStudent(browser, lessonB, { passed: [passing] });

    await openProgress(page, baseURL!, lessonA);

    await expect(emptyState(page)).toHaveText(emptyStateText);
    await expect(bodyRows(page)).toHaveCount(0);
    await openList(page, baseURL!, lessonA);
    await expect(page.getByText(emptyTaskTableText)).toBeVisible();
    await expect(taskTableRows(page)).toHaveCount(0);
  });
});
