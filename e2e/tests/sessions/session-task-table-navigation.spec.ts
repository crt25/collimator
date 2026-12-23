/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  createTableSetup,
  detailsButton,
  openTasks,
  rowOf,
  rows,
  taskPagePath,
  taskTabIds,
  taskTabs,
  tasksPagePath,
  unique,
} from "./session-task-table-helpers";

const tabNames = [
  "Task Details",
  "Reference Solutions",
  "Students' Results",
  "Analysis",
  "Dissimilar Solutions",
  "Dissimilar Pairs",
  "Showcase",
];
const tabPages = [
  "detail",
  "reference-solutions",
  "student",
  "analysis",
  "dissimilar-solutions",
  "dissimilar-pairs",
  "showcase",
];

const openOneTask = async (
  page: import("@playwright/test").Page,
  baseURL: string,
  request: import("@playwright/test").APIRequestContext,
  apiURL: string,
  count = 1,
) => {
  const setup = await createTableSetup(
    request,
    apiURL,
    Array.from({ length: count }, (_, index) =>
      unique(`navigation task ${index + 1}`),
    ),
  );
  await openTasks(page, baseURL, setup.classId, setup.sessionId);

  return setup;
};

test.describe("/class/{id}/session/{id}/task navigation", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("opens the detail page of a task with a click on its name", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await openOneTask(page, baseURL!, request, apiURL);
    const taskId = setup.taskIds[0];

    await page.getByTestId(`task-${taskId}-title`).click();

    await page.waitForURL(
      `${baseURL}${taskPagePath(setup.classId, setup.sessionId, taskId)}`,
    );
    await expect(
      page.getByRole("paragraph").filter({ hasText: setup.taskTitles[0] }),
    ).toBeVisible();
  });

  test("opens the detail page of a task with a click on its id or its task type", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await openOneTask(page, baseURL!, request, apiURL);
    const taskId = setup.taskIds[0];
    const target = `${baseURL}${taskPagePath(setup.classId, setup.sessionId, taskId)}`;

    for (const cell of ["id", "taskType"]) {
      await openTasks(page, baseURL!, setup.classId, setup.sessionId);

      await page.getByTestId(`task-${taskId}-${cell}`).click();

      await page.waitForURL(target);
      await expect(
        page.getByRole("paragraph").filter({ hasText: setup.taskTitles[0] }),
      ).toBeVisible();
    }
  });

  test("opens the detail page of the task of the row that is clicked", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await openOneTask(page, baseURL!, request, apiURL, 2);

    await page.getByTestId(`task-${setup.taskIds[1]}-title`).click();

    await page.waitForURL(
      `${baseURL}${taskPagePath(setup.classId, setup.sessionId, setup.taskIds[1])}`,
    );
  });

  test("opens the detail page with the details button, once", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await openOneTask(page, baseURL!, request, apiURL);
    const taskId = setup.taskIds[0];

    await detailsButton(page, taskId).click();

    await page.waitForURL(
      `${baseURL}${taskPagePath(setup.classId, setup.sessionId, taskId)}`,
    );
    await page.goBack();
    await page.waitForURL(
      `${baseURL}${tasksPagePath(setup.classId, setup.sessionId)}`,
    );
    await expect(rows(page)).toHaveCount(1);
  });

  test("opens the detail page with a click on the empty space of a row", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await openOneTask(page, baseURL!, request, apiURL);
    const taskId = setup.taskIds[0];
    const target = `${baseURL}${taskPagePath(setup.classId, setup.sessionId, taskId)}`;
    const row = rowOf(page, taskId);

    // the corner of the cell next to the button, outside the button
    await row
      .locator("td")
      .last()
      .click({ position: { x: 2, y: 2 } });

    await page.waitForURL(target);
  });

  test("gives the details button the name View Task Details, one for each row", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openOneTask(page, baseURL!, request, apiURL, 2);

    await expect(
      page.getByRole("button", { name: "View Task Details", exact: true }),
    ).toHaveCount(2);
    await expect(rows(page)).toHaveCount(2);
  });

  test("shows seven tabs in a fixed order with their names on the page of a task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await openOneTask(page, baseURL!, request, apiURL);

    await page.goto(
      `${baseURL}${taskPagePath(setup.classId, setup.sessionId, setup.taskIds[0])}`,
    );

    await expect(taskTabs(page)).toHaveCount(7);
    await expect(taskTabs(page)).toHaveText(tabNames);
    for (const id of taskTabIds) {
      await expect(page.getByTestId(id)).toHaveCount(1);
    }
  });

  test("opens each tab under the address of its page, with the lesson and the task that is open", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await openOneTask(page, baseURL!, request, apiURL);
    const taskId = setup.taskIds[0];

    for (const [index, id] of taskTabIds.entries()) {
      await page.goto(
        `${baseURL}${taskPagePath(setup.classId, setup.sessionId, taskId)}`,
      );
      await expect(taskTabs(page)).toHaveCount(7);

      await page.getByTestId(id).click();

      await page.waitForURL(
        `${baseURL}${taskPagePath(setup.classId, setup.sessionId, taskId, tabPages[index])}`,
      );
    }
  });

  test("marks the tab of the open page as the only active tab on each page, also on a deeper address", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await openOneTask(page, baseURL!, request, apiURL);
    const taskId = setup.taskIds[0];
    const addresses = [
      ...tabPages.map((name) => ({
        path: taskPagePath(setup.classId, setup.sessionId, taskId, name),
        active: name,
      })),
      {
        path: taskPagePath(setup.classId, setup.sessionId, taskId, "student/1"),
        active: "student",
      },
    ];

    for (const { path, active } of addresses) {
      await page.goto(`${baseURL}${path}`);
      await expect(taskTabs(page)).toHaveCount(7);

      for (const [index, id] of taskTabIds.entries()) {
        await expect(page.getByTestId(id)).toHaveAttribute(
          "aria-selected",
          tabPages[index] === active ? "true" : "false",
        );
      }
    }
  });

  test("gives the tabs of the second task the addresses of the second task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await openOneTask(page, baseURL!, request, apiURL, 2);
    await page.getByTestId(`task-${setup.taskIds[1]}-title`).click();
    await page.waitForURL(
      `${baseURL}${taskPagePath(setup.classId, setup.sessionId, setup.taskIds[1])}`,
    );
    await expect(taskTabs(page)).toHaveCount(7);

    for (const [index, id] of taskTabIds.entries()) {
      await expect(page.getByTestId(id)).toHaveAttribute(
        "href",
        taskPagePath(
          setup.classId,
          setup.sessionId,
          setup.taskIds[1],
          tabPages[index],
        ),
      );
    }
  });
});
