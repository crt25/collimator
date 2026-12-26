import { expect, test } from "../../helpers";
import {
  closeStudents,
  failRequests,
  getLesson,
  paths,
  submitButton,
} from "./solve-submit-helpers";
import {
  documentId,
  holdRequests,
  joinWithStub,
  loadSummary,
} from "./solve-load-helpers";
import {
  currentRowColour,
  menuDialog,
  openMenu,
  otherRowColour,
  readLesson,
  readTask,
  taskBreadcrumb,
  taskRow,
} from "./student-workspace-helpers";
import { getSessionsControllerGetSessionProgressV0Url } from "@/api/collimator/generated/endpoints/sessions/sessions";

test.describe("session menu of the solve page", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("opens from the lesson name and shows the lesson with its tasks", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const texts = await readLesson(request, apiURL!, lesson);
    const page = await joinWithStub(browser, lesson);

    await expect(page.getByTestId("session-name")).toBeHidden();
    await page.getByTestId("toggle-session-menu-button").click();

    await expect(page.getByTestId("session-name")).toHaveText(
      `${texts.title} - Tasks`,
    );
    await expect(menuDialog(page).getByText(texts.description)).toBeVisible();

    for (const taskId of lesson.taskIds) {
      const task = await readTask(request, apiURL!, taskId);
      await expect(page.getByTestId(`task-${taskId}-title`)).toHaveText(
        task.title,
      );
    }
  });

  test("opens from the task name as well", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const texts = await readLesson(request, apiURL!, lesson);
    const task = await readTask(request, apiURL!, lesson.taskIds[0]);
    const page = await joinWithStub(browser, lesson);

    await taskBreadcrumb(page, task.title).click();

    await expect(page.getByTestId("session-name")).toHaveText(
      `${texts.title} - Tasks`,
    );
    for (const taskId of lesson.taskIds) {
      await expect(page.getByTestId(`task-${taskId}-title`)).toBeVisible();
    }
  });

  test("closes with the close button and gives the page back", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await openMenu(page);

    await page.getByTestId("close-session-menu-button").click();

    await expect(page.getByTestId("session-name")).toBeHidden();
    for (const taskId of lesson.taskIds) {
      await expect(page.getByTestId(`task-${taskId}-title`)).toBeHidden();
    }
    await expect(
      page.getByRole("button", { name: "Submit Solution" }),
    ).toBeVisible();
    await expect(page.getByTestId("toggle-session-menu-button")).toBeVisible();
  });

  test("offers a close button without an accessible name (known quirk)", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await openMenu(page);

    const close = page.getByTestId("close-session-menu-button");

    // an icon alone: no text, no label
    await expect(close).toBeVisible();
    await expect(close).toHaveAccessibleName("");
    await expect(
      menuDialog(page).getByRole("button", { name: /close/i }),
    ).toHaveCount(0);
  });

  test("closes with the escape key", async ({ browser, baseURL }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await openMenu(page);

    await page.keyboard.press("Escape");

    await expect(page.getByTestId("session-name")).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Submit Solution" }),
    ).toBeVisible();
  });

  test("closes with a click on the backdrop", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await openMenu(page);
    const size = page.viewportSize()!;
    const box = (await menuDialog(page).boundingBox())!;

    // a top corner on the side with more room: on a small window the dialog
    // reaches the bottom right corner, so that corner is not backdrop
    const left = box.x > size.width - (box.x + box.width);
    const x = left ? 5 : size.width - 5;
    expect(x < box.x || x > box.x + box.width).toBe(true);
    await page.mouse.click(x, 5);

    await expect(page.getByTestId("session-name")).toBeHidden();
  });

  test("stays open on a click inside the dialog", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await openMenu(page);

    await page.getByTestId("session-name").click();

    await expect(page.getByTestId("session-name")).toBeVisible();
    await expect(page.getByTestId("close-session-menu-button")).toBeVisible();
  });

  test("opens again after it was closed and shows the lesson again", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const texts = await readLesson(request, apiURL!, lesson);
    const page = await joinWithStub(browser, lesson);

    for (const closeBy of ["button", "escape"]) {
      await openMenu(page);
      await expect(page.getByTestId("session-name")).toHaveText(
        `${texts.title} - Tasks`,
      );

      if (closeBy === "button") {
        await page.getByTestId("close-session-menu-button").click();
      } else {
        await page.keyboard.press("Escape");
      }
      await expect(page.getByTestId("session-name")).toBeHidden();
    }

    await openMenu(page);
    await expect(page.getByTestId("session-name")).toHaveText(
      `${texts.title} - Tasks`,
    );
  });

  test("puts the page behind the open menu out of reach", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await expect(
      page.getByRole("button", { name: "Submit Solution" }),
    ).toBeVisible();

    await openMenu(page);

    // hidden from the accessibility tree
    await expect(
      page.getByRole("button", { name: "Submit Solution" }),
    ).toHaveCount(0);

    // and covered for the pointer: whatever lies on the button is not the button
    const covered = await submitButton(page).evaluate((button) => {
      const box = button.getBoundingClientRect();
      const top = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );

      return top !== null && !button.contains(top);
    });
    expect(covered).toBe(true);
  });

  test("marks the task the student is on in the task list", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    const [current, other] = lesson.taskIds;

    await openMenu(page);

    await expect(taskRow(page, current)).toHaveCSS(
      "background-color",
      currentRowColour,
    );
    await expect(taskRow(page, other)).toHaveCSS(
      "background-color",
      otherRowColour,
    );
  });

  test("goes to the chosen task and keeps the menu open over it (known quirk)", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const [first, second] = lesson.taskIds;
    const secondTask = await readTask(request, apiURL!, second);
    const page = await joinWithStub(browser, lesson);
    await openMenu(page);

    await page.getByTestId(`task-${second}-title`).click();

    await page.waitForURL(
      (url) => url.pathname === paths(lesson, second).solve,
    );
    await expect(page).toHaveTitle(new RegExp(`Solve - ${secondTask.title}`));
    await expect(taskBreadcrumb(page, secondTask.title)).toBeVisible();
    // the menu is state of the page, which survives the change of task
    await expect(page.getByTestId("session-name")).toBeVisible();
    await expect(taskRow(page, second)).toHaveCSS(
      "background-color",
      currentRowColour,
    );
    await expect(taskRow(page, first)).toHaveCSS(
      "background-color",
      otherRowColour,
    );
  });

  test("does not reload the app when the menu opens and closes", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    const before = await documentId(page);
    const loads = await loadSummary(page);
    expect(loads).toEqual(["loadTask"]);

    await openMenu(page);
    await page.getByTestId("close-session-menu-button").click();
    await expect(page.getByTestId("session-name")).toBeHidden();
    await openMenu(page);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("session-name")).toBeHidden();

    await expect(page.locator("iframe")).toHaveCount(1);
    expect(await documentId(page)).toBe(before);
    expect(await loadSummary(page)).toEqual(loads);
  });

  test("shows the heading without the tasks while the progress is loading", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const progress = getSessionsControllerGetSessionProgressV0Url(
      lesson.classId,
      lesson.sessionId,
    );
    let hold: Awaited<ReturnType<typeof holdRequests>> | undefined;
    const page = await joinWithStub(browser, lesson, {
      prepare: async (prepared) => {
        hold = await holdRequests(prepared, progress);
      },
    });

    await page.getByTestId("toggle-session-menu-button").click();

    await expect(page.getByTestId("session-name")).toBeVisible();
    await expect(
      page.getByTestId(`task-${lesson.taskIds[0]}-title`),
    ).toHaveCount(0);

    hold!.release();
    await expect(
      page.getByTestId(`task-${lesson.taskIds[0]}-title`),
    ).toBeVisible();
  });

  test("shows an error instead of the tasks when the progress cannot be loaded", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const progress = getSessionsControllerGetSessionProgressV0Url(
      lesson.classId,
      lesson.sessionId,
    );
    const page = await joinWithStub(browser, lesson, {
      prepare: async (prepared) => {
        await failRequests(prepared, progress, 500);
      },
    });

    await openMenu(page);

    await expect(
      menuDialog(page).getByText(
        "An error occurred while loading this content. Please try again later.",
      ),
    ).toBeVisible();
    await expect(page.getByTestId("session-name")).toBeVisible();
    for (const taskId of lesson.taskIds) {
      await expect(page.getByTestId(`task-${taskId}-title`)).toHaveCount(0);
    }
  });
});
