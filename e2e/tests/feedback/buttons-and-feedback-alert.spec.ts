/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  actAsOtherTeacher,
  alerts,
  closeStudents,
  colorOf,
  createStoredClass,
  createStoredLesson,
  createStoredTask,
  joinAsStudent,
  makeLesson,
  uniqueName,
} from "./buttons-and-feedback-helpers";

const taskLocked = "Task is locked";
const taskLockedDescription =
  "This task is currently in active use by one or more classes and cannot be modified or deleted.";
const lessonLocked = "Lesson is locked";
const lessonLockedDescription =
  "This lesson has enrolled students. You cannot remove existing tasks or change the sharing type.";
const inUseNotice =
  "This task cannot be edited because it is already in use in a lesson with enrolled students.";
const taskBankNotice =
  "This task cannot be edited here. To edit, go to the task bank.";
const referenceNotice =
  "This reference solution cannot be edited here. To edit, go to the reference solutions detail.";
const referenceLocked = "Reference solution is locked";
const referenceLockedDescription =
  "This reference solution cannot be edited because it is already in use in a task used in a class with enrolled students.";

const viewOnly = "View only";
const lessonViewOnlyDescription =
  "You are viewing a lesson created by another user. Only the creator can edit this lesson.";
const taskViewOnlyDescription =
  "You are viewing a public task created by another user. Only the creator can edit this task.";
const referenceViewOnlyDescription =
  "You are viewing a public reference solution created by another user. Only the creator can edit this task.";

const taskPage = (taskId: number, tab: string) => `/task/${taskId}/${tab}`;
const lessonTaskPage = (
  lesson: { classId: number; sessionId: number },
  taskId: number,
  tab: string,
) =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}/${tab}`;

test.describe("the alerts of the detail pages", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  const enrolled = async (
    browser: Parameters<typeof makeLesson>[0],
    baseURL: string,
    request: Parameters<typeof makeLesson>[2],
    apiURL: string,
  ) => {
    const lesson = await makeLesson(browser, baseURL, request, apiURL);
    await joinAsStudent(browser, lesson, { waitForApp: false });

    return lesson;
  };

  test("tells that a task in use is locked, with an icon, a title and a description", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await enrolled(browser, baseURL!, request, apiURL);

    await page.goto(`${baseURL}${taskPage(lesson.taskIds[0], "detail")}`);

    const alert = alerts(page);
    await expect(alert).toHaveCount(1);
    await expect(alert.locator(".chakra-alert__title")).toHaveText(taskLocked);
    await expect(alert.locator(".chakra-alert__description")).toHaveText(
      taskLockedDescription,
    );
    await expect(alert.locator("svg")).toHaveCount(1);
  });

  test("shows no alert for a task which is not in use", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await createStoredTask(request, apiURL, {
      title: `alert task ${uniqueName()}`,
      description: "A description.",
    });

    await page.goto(`${baseURL}${taskPage(taskId, "detail")}`);

    await expect(page.getByTestId("task-form")).toBeVisible();
    await expect(page.getByTestId("title")).toHaveValue(/alert task/);
    await expect(alerts(page)).toHaveCount(0);
  });

  test("tells that a lesson with enrolled students is locked", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await enrolled(browser, baseURL!, request, apiURL);

    await page.goto(
      `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/detail`,
    );

    const alert = alerts(page);
    await expect(alert).toHaveCount(1);
    await expect(alert.locator(".chakra-alert__title")).toHaveText(
      lessonLocked,
    );
    await expect(alert.locator(".chakra-alert__description")).toHaveText(
      lessonLockedDescription,
    );
    await expect(alert.locator("svg")).toHaveCount(1);
  });

  test("shows no alert for a lesson without students", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(request, apiURL, uniqueName());
    const { sessionId } = await createStoredLesson(request, apiURL, {
      classId,
      title: `alert lesson ${uniqueName()}`,
    });

    await page.goto(`${baseURL}/class/${classId}/session/${sessionId}/detail`);

    await expect(page.getByTestId("session-form")).toBeVisible();
    await expect(page.getByTestId("title")).toHaveValue(/alert lesson/);
    await expect(alerts(page)).toHaveCount(0);
  });

  test("tells on the page of a task of a lesson that the task cannot be edited while students are enrolled", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await enrolled(browser, baseURL!, request, apiURL);

    await page.goto(
      `${baseURL}${lessonTaskPage(lesson, lesson.taskIds[0], "detail")}`,
    );

    const alert = alerts(page);
    await expect(alert).toHaveCount(1);
    await expect(alert).toHaveText(inUseNotice);
    await expect(alert.locator("svg")).toHaveCount(1);
  });

  test("points on the page of a task of a lesson to the task bank, and the link goes there", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(browser, baseURL!, request, apiURL);

    await page.goto(
      `${baseURL}${lessonTaskPage(lesson, lesson.taskIds[0], "detail")}`,
    );

    const alert = alerts(page);
    await expect(alert).toHaveCount(1);
    await expect(alert).toHaveText(taskBankNotice);
    await expect(alert.getByText("task bank", { exact: true })).toBeVisible();

    await alert.getByText("task bank", { exact: true }).click();

    await page.waitForURL(`**${taskPage(lesson.taskIds[0], "detail")}`);
  });

  test("points on the reference solutions page of a lesson to the reference solutions of the task, and the link goes there", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(browser, baseURL!, request, apiURL);

    await page.goto(
      `${baseURL}${lessonTaskPage(lesson, lesson.taskIds[0], "reference-solutions")}`,
    );

    const alert = alerts(page);
    await expect(alert).toHaveCount(1);
    await expect(alert).toHaveText(referenceNotice);

    await alert.locator("a").click();

    await page.waitForURL(
      `**${taskPage(lesson.taskIds[0], "reference-solutions")}`,
    );
  });

  test("tells that the reference solutions of a task in use are locked", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await enrolled(browser, baseURL!, request, apiURL);

    await page.goto(
      `${baseURL}${taskPage(lesson.taskIds[0], "reference-solutions")}`,
    );

    const alert = alerts(page);
    await expect(alert).toHaveCount(1);
    await expect(alert.locator(".chakra-alert__title")).toHaveText(
      referenceLocked,
    );
    await expect(alert.locator(".chakra-alert__description")).toHaveText(
      referenceLockedDescription,
    );
    await expect(alert.locator("svg")).toHaveCount(1);
  });

  test("tells a teacher who is not the creator that a lesson, a task and its reference solutions are view only", async ({
    context,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await createStoredTask(request, apiURL, {
      title: `alert task ${uniqueName()}`,
      description: "A description.",
      isPublic: true,
    });
    const classId = await createStoredClass(request, apiURL, uniqueName());
    const { sessionId } = await createStoredLesson(request, apiURL, {
      classId,
      title: `alert lesson ${uniqueName()}`,
    });
    await actAsOtherTeacher(context);

    const expectViewOnly = async (path: string, description: string) => {
      await page.goto(`${baseURL}${path}`);
      const alert = alerts(page);
      await expect(alert).toHaveCount(1);
      await expect(alert.locator(".chakra-alert__title")).toHaveText(viewOnly);
      await expect(alert.locator(".chakra-alert__description")).toHaveText(
        description,
      );
      await expect(alert.locator("svg")).toHaveCount(1);
    };

    await expectViewOnly(
      `/class/${classId}/session/${sessionId}/detail`,
      lessonViewOnlyDescription,
    );
    await expectViewOnly(taskPage(taskId, "detail"), taskViewOnlyDescription);
    await expectViewOnly(
      taskPage(taskId, "reference-solutions"),
      referenceViewOnlyDescription,
    );
  });

  test("gives its container no role, so that a screen reader does not announce it (known quirk?)", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await enrolled(browser, baseURL!, request, apiURL);

    await page.goto(`${baseURL}${taskPage(lesson.taskIds[0], "detail")}`);

    await expect(alerts(page)).toHaveCount(1);
    await expect(alerts(page)).not.toHaveAttribute("role", /.*/);
    // the only element with the role of an alert is the announcer of the router
    await expect(page.getByRole("alert")).toHaveCount(1);
    await expect(page.getByRole("alert")).toHaveAttribute(
      "id",
      "__next-route-announcer__",
    );
  });
});

test.describe("the text component", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("takes the color of its container, because the secondary token it names does not exist (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/`);
    const heading = page.getByText("Classes", { exact: true });
    const description = page.getByText("Manage your classes and students.");
    await expect(heading).toBeVisible();
    await expect(description).toBeVisible();

    // the theme has no such token: there is no variable for it, and neither
    // text is drawn in a color of its own
    const variable = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue(
        "--chakra-colors-fg-secondary",
      ),
    );
    expect(variable).toBe("");
    const container = heading.locator("xpath=..");
    expect(await colorOf(heading)).toBe(await colorOf(container));
    expect(await colorOf(description)).toBe(await colorOf(container));
    expect(await colorOf(heading)).toBe(await colorOf(description));
  });
});
