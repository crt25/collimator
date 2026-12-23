import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { downloadPath, taskPath } from "./task-form-submit-helpers";
import {
  breadcrumb,
  getTask,
  heading,
  navigateInApp,
  openWithStub,
  routeViewStub,
  rewriteTask,
  serveTaskFile,
  tab,
  tabTitle,
  taskLoads,
  viewPath,
  ViewTask,
} from "./task-view-helpers";

test.describe("/task/{id}/view page", () => {
  let task: ViewTask;

  test.beforeEach(async ({ context, request, apiURL }, testInfo) => {
    await useAdminUser(context);
    task = await getTask(request, apiURL, testInfo);
  });

  test("shows the title as heading and the description below it", async ({
    page,
    baseURL,
  }) => {
    await openWithStub(page, baseURL!, task.id);

    await expect(heading(page, task.title)).toHaveCount(1);
    await expect(heading(page, task.description)).toHaveCount(1);
    // title first, description second
    await expect(
      heading(page, task.title).locator("xpath=following::p[1]"),
    ).toHaveText(task.description);
  });

  test("shows only the title for a task without a description", async ({
    page,
    baseURL,
  }) => {
    await rewriteTask(page, task.id, (body) => {
      body.description = "";
    });
    await openWithStub(page, baseURL!, task.id);

    await expect(heading(page, task.title)).toHaveCount(1);
    await expect(page.getByText(task.description)).toHaveCount(0);
    // the title stands alone in its box: no second paragraph for a description
    await expect(
      heading(page, task.title).locator("xpath=..").getByRole("paragraph"),
    ).toHaveCount(1);
  });

  test("names the task in the title of the browser tab", async ({
    page,
    baseURL,
  }) => {
    await openWithStub(page, baseURL!, task.id);

    await expect(page).toHaveTitle(tabTitle(task.title));
  });

  test("leads from the task bank to the task in the breadcrumb", async ({
    page,
    baseURL,
  }) => {
    await openWithStub(page, baseURL!, task.id);

    const items = breadcrumb(page).getByRole("listitem");
    await expect(items).toHaveText(["Home", "Tasks", task.title]);
    await expect(
      breadcrumb(page).getByRole("link", { name: "Tasks" }),
    ).toHaveAttribute("href", "/task");
    await expect(
      breadcrumb(page).getByRole("link", { name: task.title }),
    ).toHaveAttribute("href", `/task/${task.id}/detail`);

    await breadcrumb(page).getByRole("link", { name: task.title }).click();

    await page.waitForURL((url) => url.pathname === `/task/${task.id}/detail`);
  });

  test("offers the three tabs of the task with View Task selected", async ({
    page,
    baseURL,
  }) => {
    await openWithStub(page, baseURL!, task.id);

    await expect(page.getByRole("tab")).toHaveText([
      "Task Details",
      "Reference Solutions",
      "View Task",
    ]);
    await expect(tab(page, "Task Details")).toHaveAttribute(
      "href",
      `/task/${task.id}/detail`,
    );
    await expect(tab(page, "Reference Solutions")).toHaveAttribute(
      "href",
      `/task/${task.id}/reference-solutions`,
    );
    await expect(tab(page, "View Task")).toHaveAttribute(
      "href",
      viewPath(task.id),
    );
    await expect(tab(page, "View Task")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(tab(page, "Task Details")).toHaveAttribute(
      "aria-selected",
      "false",
    );
    await expect(tab(page, "Reference Solutions")).toHaveAttribute(
      "aria-selected",
      "false",
    );
  });

  test("opens the detail page from the Task Details tab", async ({
    page,
    baseURL,
  }) => {
    await openWithStub(page, baseURL!, task.id);

    await tab(page, "Task Details").click();

    await page.waitForURL((url) => url.pathname === `/task/${task.id}/detail`);
  });

  test("opens the reference solutions from their tab", async ({
    page,
    baseURL,
  }) => {
    await openWithStub(page, baseURL!, task.id);

    await page.getByTestId("task-instance-reference-solutions-tab").click();

    await page.waitForURL(
      (url) => url.pathname === `/task/${task.id}/reference-solutions`,
    );
  });

  test("opens the task whose number stands in front of letters in the address (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const asked: string[] = [];
    page.on("request", (request) =>
      asked.push(new URL(request.url()).pathname),
    );

    await routeViewStub(page);
    await navigateInApp(page, baseURL!, `/task/${task.id}abc/view`);

    await expect(heading(page, task.title)).toHaveCount(1);
    expect(asked).toContain(taskPath(task.id));
    expect(asked).toContain(downloadPath(task.id));
    expect(asked.filter((path) => path.includes("abc"))).toEqual([]);
    await expect.poll(async () => (await taskLoads(page)).length).toBe(1);
  });

  test("exports the file the app was given", async ({ page, baseURL }) => {
    const served = `task file ${task.id}`;
    await serveTaskFile(page, task.id, () => served);
    await openWithStub(page, baseURL!, task.id);
    await expect
      .poll(async () => (await taskLoads(page)).map((entry) => entry.task))
      .toEqual([served]);
    await page.getByTestId(`task-${task.id}-actions-dropdown-button`).click();
    const download = page.waitForEvent("download");

    await page.getByTestId(`task-${task.id}-export-button`).click();

    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^\w+ExportedScratchTask\.sb3$/);
    const chunks: Buffer[] = [];
    for await (const chunk of await file.createReadStream()) {
      chunks.push(chunk as Buffer);
    }
    expect(Buffer.concat(chunks).toString("utf-8")).toBe(served);
  });
});
