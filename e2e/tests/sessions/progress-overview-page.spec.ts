import { Page } from "@playwright/test";
import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import {
  answerWith,
  anonymizeSwitch,
  bodyRows,
  classPath,
  connectivityText,
  emptyState,
  expect,
  genericLoadText,
  holdAnswer,
  inviteButton,
  jsonAnswer,
  makeLesson,
  openProgress,
  progressList,
  progressPath,
  sessionPath,
  spinner,
} from "./progress-overview-helpers";

test.describe("/class/{id}/session/{id}/progress: the page", () => {
  test("shows the title of the lesson as heading and in the title of the browser tab, with the list and the invite button", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });

    await openProgress(page, baseURL!, lesson);

    await expect(
      page.locator("p").filter({ hasText: lesson.title }),
    ).toHaveText(lesson.title);
    await expect(page).toHaveTitle(`ClassMosaic - Progress - ${lesson.title}`);
    await expect(progressList(page)).toBeVisible();
    await expect(inviteButton(page)).toBeVisible();
    await expect(inviteButton(page)).toBeEnabled();
  });

  test("shows a spinner, no list and no invite button while the lesson loads, then the whole page", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });
    const held = await holdAnswer(
      page,
      "GET",
      sessionPath(lesson.classId, lesson.sessionId),
    );

    await openProgress(page, baseURL!, lesson);

    await expect(spinner(page)).toBeVisible();
    await expect(progressList(page)).toHaveCount(0);
    await expect(inviteButton(page)).toHaveCount(0);

    held.release();

    await expect(progressList(page)).toBeVisible();
    await expect(inviteButton(page)).toBeVisible();
    await expect(spinner(page)).toHaveCount(0);
  });

  test("shows the generic error and neither list nor invite button when the lesson request fails", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });
    await answerWith(
      page,
      "GET",
      sessionPath(lesson.classId, lesson.sessionId),
      jsonAnswer(500),
    );

    await openProgress(page, baseURL!, lesson);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(progressList(page)).toHaveCount(0);
    await expect(inviteButton(page)).toHaveCount(0);
  });

  test("shows the connectivity message when the lesson request is dropped", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });
    await answerWith(
      page,
      "GET",
      sessionPath(lesson.classId, lesson.sessionId),
      "abort",
    );

    await openProgress(page, baseURL!, lesson);

    await expect(page.getByText(connectivityText)).toBeVisible();
    await expect(progressList(page)).toHaveCount(0);
    await expect(page.getByText(genericLoadText)).toHaveCount(0);
  });

  test("shows the generic error and no list when the class request fails", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });
    await answerWith(page, "GET", classPath(lesson.classId), jsonAnswer(500));

    await openProgress(page, baseURL!, lesson);

    await expect(page.getByText(genericLoadText).first()).toBeVisible();
    await expect(progressList(page)).toHaveCount(0);
    await expect(inviteButton(page)).toHaveCount(0);
  });

  test("shows the generic error and no list for a lesson which does not exist", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });
    await useUnknownLesson(page, baseURL!, lesson.classId);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(progressList(page)).toHaveCount(0);
    await expect(inviteButton(page)).toHaveCount(0);
  });

  test("offers the anonymization switch in a lesson which is not anonymous", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });

    await openProgress(page, baseURL!, lesson);

    await expect(progressList(page)).toBeVisible();
    await expect(anonymizeSwitch(page)).toBeAttached();
    await expect(anonymizeSwitch(page)).toBeChecked();
  });

  test("offers no anonymization switch in an anonymous lesson", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });

    await openProgress(page, baseURL!, lesson);

    await expect(progressList(page)).toBeVisible();
    await expect(anonymizeSwitch(page)).toHaveCount(0);
  });

  test("shows the empty state and no table for an anonymous lesson nobody has joined, although the lesson has tasks", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });

    await openProgress(page, baseURL!, lesson);

    await expect(emptyState(page)).toHaveText(
      "There is no progress data available.",
    );
    await expect(progressList(page).getByRole("table")).toHaveCount(0);
    await expect(bodyRows(page)).toHaveCount(0);
    for (const taskId of lesson.taskIds) {
      await expect(page.getByTestId(`task-${taskId}`)).toHaveCount(0);
    }
  });

  test("shows the empty state and no table for a lesson which is not anonymous in a class without students", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });

    await openProgress(page, baseURL!, lesson);

    await expect(emptyState(page)).toHaveText(
      "There is no progress data available.",
    );
    await expect(progressList(page).getByRole("table")).toHaveCount(0);
  });
});

const useUnknownLesson = async (
  page: Page,
  baseURL: string,
  classId: number,
): Promise<void> => {
  await useAdminUser(page.context());
  await page.goto(
    `${baseURL}${progressPath({ classId, sessionId: 999999, taskIds: [], link: "" })}`,
  );
};
