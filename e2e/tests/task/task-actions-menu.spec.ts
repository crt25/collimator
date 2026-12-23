import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { closeStudents } from "./solve-submit-helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import { sharedLesson } from "./task-detail-pages-helpers";
import {
  actAs,
  createStoredTask,
  deleteItem,
  exportItem,
  openMenu,
  openTaskPage,
  tabLink,
  taskPages,
  trigger,
  unique,
} from "./task-actions-helpers";

test.describe("the Actions menu in the heading of the task pages", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  for (const which of taskPages) {
    test(`opens with the export item on the ${which} page`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const taskId = await createStoredTask(request, apiURL, {
        title: unique("menu task"),
        description: "A stored description.",
      });
      await openTaskPage(page, baseURL!, taskId, which);

      await expect(trigger(page, taskId)).toHaveText("Actions");
      await expect(exportItem(page, taskId)).toHaveCount(0);
      await openMenu(page, taskId);

      await expect(exportItem(page, taskId)).toHaveText("Export Task");
    });
  }

  test("offers export and delete to the admin who created a task which is not in use", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await createStoredTask(request, apiURL, {
      title: unique("menu task"),
      description: "A stored description.",
    });
    await openTaskPage(page, baseURL!, taskId);

    await openMenu(page, taskId);

    await expect(exportItem(page, taskId)).toBeVisible();
    await expect(deleteItem(page, taskId)).toBeVisible();
    await expect(deleteItem(page, taskId)).toHaveText("Delete Task");
  });

  test("offers export but no delete for a task in use by a student", async ({
    browser,
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await sharedLesson(
      "used",
      browser,
      baseURL!,
      request,
      apiURL,
      testInfo,
    );
    await openTaskPage(page, baseURL!, lesson.taskId);

    await openMenu(page, lesson.taskId);

    await expect(exportItem(page, lesson.taskId)).toBeVisible();
    await expect(deleteItem(page, lesson.taskId)).toHaveCount(0);
  });

  test("offers delete to an admin for a task of another user", async ({
    context,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await createStoredTask(request, apiURL, {
      title: unique("menu task"),
      description: "A stored description.",
    });
    // the page believes it is an admin with another id than the creator
    await actAs(context, { idOffset: 1000 });
    await openTaskPage(page, baseURL!, taskId);

    await openMenu(page, taskId);

    await expect(deleteItem(page, taskId)).toBeVisible();
  });

  test("offers only export to a teacher who is not the creator", async ({
    context,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await createStoredTask(request, apiURL, {
      title: unique("menu task"),
      description: "A stored description.",
      isPublic: true,
    });
    // no real teacher login exists in the fast mode: the page is told that the
    // signed-in user is a teacher with another id
    await actAs(context, { role: "TEACHER", idOffset: 1000 });
    await openTaskPage(page, baseURL!, taskId);

    await openMenu(page, taskId);

    await expect(exportItem(page, taskId)).toBeVisible();
    await expect(deleteItem(page, taskId)).toHaveCount(0);
  });

  test("offers delete to a teacher who is the creator", async ({
    context,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await createStoredTask(request, apiURL, {
      title: unique("menu task"),
      description: "A stored description.",
    });
    // the page is told that the signed-in user is a teacher; the id stays the
    // one of the creator
    await actAs(context, { role: "TEACHER" });
    await openTaskPage(page, baseURL!, taskId);

    await openMenu(page, taskId);

    await expect(deleteItem(page, taskId)).toBeVisible();
  });
});

test.describe("the tab bar of the task pages", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  const tabNames = ["Task Details", "Reference Solutions", "View Task"];

  for (const [index, which] of taskPages.entries()) {
    test(`shows three tabs and marks the one of the ${which} page`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const taskId = await createStoredTask(request, apiURL, {
        title: unique("tabs task"),
        description: "A stored description.",
      });
      await openTaskPage(page, baseURL!, taskId, which);

      for (const [position, name] of tabNames.entries()) {
        await expect(tabLink(page, name)).toHaveAttribute(
          "aria-selected",
          position === index ? "true" : "false",
        );
      }
      await expect(page.getByRole("tab")).toHaveCount(3);
    });
  }

  test("leads to the same task through the links of the tabs", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await createStoredTask(request, apiURL, {
      title: unique("tabs task"),
      description: "A stored description.",
    });
    await openTaskPage(page, baseURL!, taskId);

    await expect(tabLink(page, "Task Details")).toHaveAttribute(
      "href",
      `/task/${taskId}/detail`,
    );
    await expect(tabLink(page, "Reference Solutions")).toHaveAttribute(
      "href",
      `/task/${taskId}/reference-solutions`,
    );
    await expect(tabLink(page, "View Task")).toHaveAttribute(
      "href",
      `/task/${taskId}/view`,
    );
    await expect(
      page.getByTestId("task-instance-reference-solutions-tab"),
    ).toHaveAttribute("href", `/task/${taskId}/reference-solutions`);
    await expect(
      page.getByTestId("task-instance-view-task-tab"),
    ).toHaveAttribute("href", `/task/${taskId}/view`);
  });

  test("opens the page of the tab which is clicked", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const title = unique("tabs task");
    const taskId = await createStoredTask(request, apiURL, {
      title,
      description: "A stored description.",
    });
    await openTaskPage(page, baseURL!, taskId);

    await tabLink(page, "Reference Solutions").click();
    await page.waitForURL(`${baseURL}/task/${taskId}/reference-solutions`);
    await expect(trigger(page, taskId)).toBeVisible();
    await expect(tabLink(page, "Reference Solutions")).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await tabLink(page, "View Task").click();
    await page.waitForURL(`${baseURL}/task/${taskId}/view`);
    await expect(tabLink(page, "View Task")).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await tabLink(page, "Task Details").click();
    await page.waitForURL(`${baseURL}/task/${taskId}/detail`);
    const form = await TaskFormFieldsPageModel.create(page);
    await expect(form.inputs.title).toHaveValue(title);
    await expect(tabLink(page, "Task Details")).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("shows the tabs next to the menu of a task in use", async ({
    browser,
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await sharedLesson(
      "used",
      browser,
      baseURL!,
      request,
      apiURL,
      testInfo,
    );
    await openTaskPage(page, baseURL!, lesson.taskId);

    await expect(trigger(page, lesson.taskId)).toBeVisible();
    await expect(page.getByRole("tab")).toHaveCount(3);
  });
});
