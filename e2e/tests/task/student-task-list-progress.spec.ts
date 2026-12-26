import { Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import {
  closeStudents,
  dismissConfirmation,
  getLesson,
  joinAsStudent,
  Lesson,
  paths,
  pushFromApp,
  setStub,
  StubTest,
  submitAndWait,
  waitForAppReady,
  waitForButtonReset,
} from "./solve-submit-helpers";
import {
  closeVisitors,
  expectStatus,
  openJoinPage,
} from "./student-task-list-helpers";
import { openMenu } from "./student-workspace-helpers";

const passing: StubTest = {
  identifier: "id-pass",
  name: "passes",
  contextName: "one",
};
const failing: StubTest = {
  identifier: "id-fail",
  name: "fails",
  contextName: "two",
};

/** Submits what the stub app is told to report and checks that it was stored. */
const submit = async (
  page: Page,
  lesson: Lesson,
  settings: { passedTests?: StubTest[]; failedTests?: StubTest[] },
  content: string,
): Promise<void> => {
  await setStub(page, {
    content,
    passedTests: [],
    failedTests: [],
    ...settings,
  });
  const response = await submitAndWait(page, lesson);
  expect(response.status()).toBe(201);
};

/** Between two submits: the button ignores clicks while it shows its result. */
const readyForNextSubmit = async (page: Page): Promise<void> => {
  await waitForButtonReset(page);
  await dismissConfirmation(page);
};

/**
 * Loads the page again, so that the list does not show the copy of the progress
 * the page already holds, and opens the list.
 */
const openListAfterReload = async (page: Page): Promise<void> => {
  await page.reload();
  await waitForAppReady(page);
  await openMenu(page);
};

test.describe("task list: progress of the student", () => {
  test.afterEach(async () => {
    await closeStudents();
    await closeVisitors();
  });

  test("reads Complete for a solution whose tests all pass, for that task only", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const [first, second] = lesson.taskIds;
    const page = await joinAsStudent(browser, lesson, { stub: true });
    await submit(page, lesson, { passedTests: [passing] }, "all pass");

    await openListAfterReload(page);

    await expectStatus(page, first, "Complete");
    await expectStatus(page, second, "Not Started");
  });

  test("reads Incomplete for a solution with passing and failing tests", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const [first, second] = lesson.taskIds;
    const page = await joinAsStudent(browser, lesson, { stub: true });
    await submit(
      page,
      lesson,
      { passedTests: [passing], failedTests: [failing] },
      "some pass",
    );

    await openListAfterReload(page);

    await expectStatus(page, first, "Incomplete");
    await expectStatus(page, second, "Not Started");
  });

  test("reads Opened for a solution whose tests all fail", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const [first, second] = lesson.taskIds;
    const page = await joinAsStudent(browser, lesson, { stub: true });
    await submit(page, lesson, { failedTests: [failing] }, "none pass");

    await openListAfterReload(page);

    await expectStatus(page, first, "Opened");
    await expectStatus(page, second, "Not Started");
  });

  test("reads Not Started for a task the student has opened but not submitted (known quirk)", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    // the student is on the first task now

    await openListAfterReload(page);

    await expectStatus(page, lesson.taskIds[0], "Not Started");
    await expectStatus(page, lesson.taskIds[1], "Not Started");
  });

  test("reads Complete for a solution without tests (known quirk)", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    await submit(page, lesson, {}, "no tests");

    await openListAfterReload(page);

    await expectStatus(page, lesson.taskIds[0], "Complete");
    await expectStatus(page, lesson.taskIds[1], "Not Started");
  });

  test("reads Complete for a work in progress saved by the app (known quirk)", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === paths(lesson).submit,
    );
    await pushFromApp(page, {
      method: "postTaskSolution",
      content: `work in progress ${Date.now()}`,
    });
    expect((await saved).status()).toBe(201);

    await openListAfterReload(page);

    await expectStatus(page, lesson.taskIds[0], "Complete");
  });

  test("goes by the latest solution, not the best one", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    await submit(page, lesson, { passedTests: [passing] }, "first, all pass");
    await readyForNextSubmit(page);
    await submit(page, lesson, { failedTests: [failing] }, "second, none pass");

    await openListAfterReload(page);

    await expectStatus(page, lesson.taskIds[0], "Opened");
  });

  test("shows each student their own progress", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const [first, second] = lesson.taskIds;
    const worker = await joinAsStudent(browser, lesson, { stub: true });
    await submit(worker, lesson, { passedTests: [passing] }, "other student");

    const other = await openJoinPage(browser, lesson);

    await expectStatus(other, first, "Not Started");
    await expectStatus(other, second, "Not Started");
    await openListAfterReload(worker);
    await expectStatus(worker, first, "Complete");
  });

  test("shows the progress of a submit made after the page loaded, once the list is opened again", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const first = lesson.taskIds[0];
    const page = await joinAsStudent(browser, lesson, { stub: true });
    await submit(page, lesson, { passedTests: [passing] }, "all pass");

    // a list opened within moments of the last request shows the copy it
    // holds (known quirk of the submit), so open it again until it is current
    await expect(async () => {
      await openMenu(page);
      try {
        await expect(
          page.getByTestId(`task-${first}-title`).locator("xpath=ancestor::tr"),
        ).toContainText("Complete", { timeout: 2000 });
      } catch (error) {
        await page.getByTestId("close-session-menu-button").click();
        await expect(page.getByTestId("session-name")).toBeHidden();
        throw error;
      }
    }).toPass({ timeout: 30000 });

    await expectStatus(page, first, "Complete");
  });
});
