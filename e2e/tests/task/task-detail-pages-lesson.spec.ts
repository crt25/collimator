/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { closeStudents } from "./solve-submit-helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import {
  breadcrumb,
  createFreeLesson,
  createUsedLesson,
  DetailLesson,
  inUseNotice,
  lessonRoute,
  loadFailedText,
  paragraph,
  sharedLesson,
  spinner,
  storedTask,
  tab,
  taskBankNotice,
  taskForm,
} from "./task-detail-pages-helpers";
import { failRequests, solutionsPath } from "./task-form-submit-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/detail page", () => {
  let free: DetailLesson;
  let used: DetailLesson;

  test.beforeEach(
    async ({ context, browser, baseURL, request, apiURL }, testInfo) => {
      await useAdminUser(context);
      free = await sharedLesson(
        "free",
        browser,
        baseURL!,
        request,
        apiURL,
        testInfo,
      );
    },
  );

  test.afterEach(async () => {
    await closeStudents();
  });

  const openFree = async (
    page: Parameters<typeof paragraph>[0],
    baseURL: string,
  ) => {
    await page.goto(`${baseURL}${lessonRoute(free)}`);

    return TaskFormFieldsPageModel.create(page);
  };

  test("names the task in the title of the browser tab", async ({
    page,
    baseURL,
  }) => {
    await openFree(page, baseURL!);

    await expect(page).toHaveTitle(`ClassMosaic - Task - ${free.title}`);
  });

  test("shows only the title as the heading, not the description", async ({
    page,
    baseURL,
  }) => {
    const form = await openFree(page, baseURL!);

    await expect(paragraph(page, free.title)).toHaveCount(1);
    await expect(paragraph(page, free.description)).toHaveCount(0);
    await expect(form.inputs.description).toHaveValue(free.description);
  });

  test("leads from the class over its lessons and the lesson to its tasks in the breadcrumb", async ({
    page,
    baseURL,
  }) => {
    await openFree(page, baseURL!);
    const base = `/class/${free.classId}`;

    await expect(breadcrumb(page).getByRole("listitem")).toHaveText([
      "Home",
      "Classes",
      /^submit class \d+$/,
      "Lessons",
      /^submit session \d+$/,
      "Tasks",
    ]);
    const links = breadcrumb(page).getByRole("link");
    await expect(links).toHaveCount(6);
    await expect(links.nth(1)).toHaveAttribute("href", "/class");
    await expect(links.nth(2)).toHaveAttribute("href", `${base}/detail`);
    await expect(links.nth(3)).toHaveAttribute("href", `${base}/session`);
    await expect(links.nth(4)).toHaveAttribute(
      "href",
      `${base}/session/${free.sessionId}/progress`,
    );
    await expect(links.nth(5)).toHaveAttribute(
      "href",
      `${base}/session/${free.sessionId}/task`,
    );
  });

  test("offers seven tabs with Task Details selected", async ({
    page,
    baseURL,
  }) => {
    await openFree(page, baseURL!);
    const prefix = `/class/${free.classId}/session/${free.sessionId}/task/${free.taskId}`;

    await expect(page.getByRole("tab")).toHaveText([
      "Task Details",
      "Reference Solutions",
      "Students' Results",
      "Analysis",
      "Dissimilar Solutions",
      "Dissimilar Pairs",
      "Showcase",
    ]);
    const hrefs = [
      "detail",
      "reference-solutions",
      "student",
      "analysis",
      "dissimilar-solutions",
      "dissimilar-pairs",
      "showcase",
    ];
    await expect(page.getByRole("tab")).toHaveCount(hrefs.length);
    for (const [index, href] of hrefs.entries()) {
      await expect(page.getByRole("tab").nth(index)).toHaveAttribute(
        "href",
        `${prefix}/${href}`,
      );
    }
    await expect(tab(page, "Task Details")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(tab(page, "Showcase")).toHaveAttribute(
      "aria-selected",
      "false",
    );

    await tab(page, "Reference Solutions").click();

    await page.waitForURL(`${baseURL}${prefix}/reference-solutions`);
  });

  test("points to the task bank for a task that is not in use and opens the editable page from the link", async ({
    page,
    baseURL,
  }) => {
    await openFree(page, baseURL!);
    await expect(page.getByText(taskBankNotice)).toBeVisible();
    await expect(page.getByText(inUseNotice)).toHaveCount(0);

    await page.getByText("task bank", { exact: true }).click();

    await page.waitForURL(`${baseURL}/task/${free.taskId}/detail`);
    const form = await TaskFormFieldsPageModel.create(page);
    await expect(form.inputs.title).toHaveValue(free.title);
    await expect(form.inputs.title).toBeEnabled();
    await expect(page.getByText("Edit Task").first()).toBeAttached();
  });

  test("shows the stored values in a form that is read-only and has no submit", async ({
    page,
    baseURL,
  }) => {
    const form = await openFree(page, baseURL!);

    await expect(form.inputs.title).toHaveValue(free.title);
    await expect(form.inputs.description).toHaveValue(free.description);
    await expect(form.inputs.type).toHaveText("Scratch");
    await expect(form.inputs.title).toBeDisabled();
    await expect(form.inputs.description).toBeDisabled();
    await expect(form.inputs.type).toBeDisabled();
    await expect(form.isPublicCheckbox).toBeDisabled();
    await expect(form.submitButton).toHaveCount(0);
    await expect(form.editButton).toHaveCount(0);
  });

  test("opens the view page of the task from the View Task button", async ({
    page,
    baseURL,
  }) => {
    await openFree(page, baseURL!);

    await page.getByRole("button", { name: "View Task" }).click();

    await page.waitForURL(`${baseURL}/task/${free.taskId}/view`);
  });

  test("shows the lesson route of a task which is not part of the lesson (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const other = await storedTask(request, apiURL);

    await page.goto(`${baseURL}${lessonRoute(free, other.id)}`);

    const form = await TaskFormFieldsPageModel.create(page);
    await expect(form.inputs.title).toHaveValue(other.title);
    await expect(paragraph(page, other.title)).toHaveCount(1);
    await expect(page.getByText(taskBankNotice)).toBeVisible();
    await expect(page.getByText(loadFailedText)).toHaveCount(0);
  });

  test("shows the message and no form for a class that does not exist", async ({
    page,
    baseURL,
  }) => {
    await page.goto(
      `${baseURL}/class/99999999/session/${free.sessionId}/task/${free.taskId}/detail`,
    );

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(taskForm(page)).toHaveCount(0);
    await expect(paragraph(page, free.title)).toHaveCount(0);
  });

  test("shows the message and no form for a lesson that does not exist", async ({
    page,
    baseURL,
  }) => {
    await page.goto(
      `${baseURL}/class/${free.classId}/session/99999999/task/${free.taskId}/detail`,
    );

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(taskForm(page)).toHaveCount(0);
    await expect(paragraph(page, free.title)).toHaveCount(0);
  });

  test("shows the message and no form when the task cannot be loaded", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "GET", solutionsPath(free.taskId), {
      status: 500,
    });

    await page.goto(`${baseURL}${lessonRoute(free)}`);

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(taskForm(page)).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
    await expect(paragraph(page, free.title)).toHaveCount(0);
  });

  test("says that the task is in use and offers no link to the task bank when a student joined", async ({
    page,
    baseURL,
    browser,
    request,
    apiURL,
  }, testInfo) => {
    used = await sharedLesson(
      "used",
      browser,
      baseURL!,
      request,
      apiURL,
      testInfo,
    );

    await page.goto(`${baseURL}${lessonRoute(used)}`);
    const form = await TaskFormFieldsPageModel.create(page);

    await expect(page.getByText(inUseNotice)).toBeVisible();
    await expect(page.getByText(taskBankNotice)).toHaveCount(0);
    await expect(page.getByText("task bank", { exact: true })).toHaveCount(0);
    await expect(form.inputs.title).toBeDisabled();
  });

  test("says that the task is in use in a lesson without students when the task is in use elsewhere (known quirk?)", async ({
    page,
    baseURL,
    browser,
    request,
    apiURL,
  }) => {
    const task = await storedTask(request, apiURL);
    const empty = await createFreeLesson(
      browser,
      baseURL!,
      request,
      apiURL,
      task.id,
    );
    await createUsedLesson(browser, baseURL!, request, apiURL, task.id);

    await page.goto(`${baseURL}${lessonRoute(empty)}`);
    await TaskFormFieldsPageModel.create(page);

    // nobody joined this lesson, a student joined the other one
    await expect(page.getByText(inUseNotice)).toBeVisible();
    await expect(page.getByText(taskBankNotice)).toHaveCount(0);
  });
});
