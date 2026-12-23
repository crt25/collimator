import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { createClass } from "../classes/class-management";
import { adminUser } from "../../setup/seeding/user";
import { SessionFormFieldsPageModel } from "../sessions/session-form-fields-page-model";
import { TaskListPageModel } from "./task-list-page-model";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import {
  holdMatching,
  loadFailedText,
  makeLesson,
} from "./task-create-helpers";
import {
  expectNotShown,
  failRequests,
  findTasks,
  isResponse,
  routeEditor,
  saveErrorText,
  saveFromEditor,
  saveSuccess,
  tasksPath,
  unique,
} from "./task-form-submit-helpers";

const navigateInsideApp = (page: Page, path: string): Promise<void> =>
  page.evaluate(
    (target) =>
      (
        window as unknown as {
          next: { router: { push: (url: string) => void } };
        }
      ).next.router.push(target),
    path,
  );

const fillText = async (
  form: TaskFormFieldsPageModel,
  title: string,
): Promise<void> => {
  await form.inputs.title.fill(title);
  await form.inputs.description.fill(`${title} description`);
};

test.describe("/class/{id}/session/{id}/task/create page", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the heading, the names of the class and the lesson and an empty task form", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(page, baseURL!, request, apiURL);

    await page.goto(`${baseURL}${lesson.path}`);

    const form = await TaskFormFieldsPageModel.create(page);
    await expect(page).toHaveTitle(/ - Create Task$/);
    await expect(
      page.getByRole("paragraph").filter({ hasText: /^Create Task$/ }),
    ).toHaveCount(1);
    await expect(
      page
        .getByRole("navigation", { name: "breadcrumb" })
        .getByRole("listitem"),
    ).toHaveText([
      "Home",
      "Classes",
      /^submit class \d+$/,
      "Lessons",
      /^submit session \d+$/,
    ]);
    await expect(form.inputs.title).toHaveValue("");
    await expect(form.inputs.description).toHaveValue("");
  });

  test("shows a spinner and no form while the class is loading, then the form", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(page, baseURL!, request, apiURL);
    const held = await holdMatching(
      page,
      new RegExp(`^/api/v0/classes/${lesson.classId}$`),
    );

    await page.goto(`${baseURL}${lesson.path}`);

    await expect(page.getByRole("progressbar")).toBeVisible();
    await expect(page.getByTestId("task-form")).toHaveCount(0);
    held.release();

    await expect(page.getByTestId("task-form")).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveCount(0);
  });

  test("shows the load error and no form for a class which does not exist", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(page, baseURL!, request, apiURL);

    await page.goto(
      `${baseURL}/class/${lesson.classId + 100000}/session/${lesson.sessionId}/task/create`,
    );

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(page.getByTestId("task-form")).toHaveCount(0);
  });

  test("shows the load error and no form for a lesson which does not exist", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(page, baseURL!, request, apiURL);

    await page.goto(
      `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId + 100000}/task/create`,
    );

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(page.getByTestId("task-form")).toHaveCount(0);
  });

  test("shows the load error and no form for a lesson which belongs to another class", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(page, baseURL!, request, apiURL);
    const other = await createClass(baseURL!, page, {
      name: unique("other class"),
      teacherId: adminUser.id,
    });

    await page.goto(
      `${baseURL}/class/${other.id}/session/${lesson.sessionId}/task/create`,
    );

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(page.getByTestId("task-form")).toHaveCount(0);
  });

  test("ignores a return address and stays on the page after the create", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(page, baseURL!, request, apiURL);
    await routeEditor(page);
    const address = `${baseURL}${lesson.path}?returnUrl=${encodeURIComponent("/task")}`;
    await page.goto(address);
    const form = await TaskFormFieldsPageModel.create(page);
    await fillText(form, unique("ignoring task"));
    await saveFromEditor(form);
    const created = page.waitForResponse(isResponse("POST", tasksPath));

    await form.submitButton.click();

    expect((await created).status()).toBe(201);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(page).toHaveURL(address);
  });

  test("shows the error toast, keeps the work and stores nothing when the create fails", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(page, baseURL!, request, apiURL);
    await routeEditor(page);
    await failRequests(page, "POST", tasksPath, { status: 500 });
    await page.goto(`${baseURL}${lesson.path}`);
    const form = await TaskFormFieldsPageModel.create(page);
    const title = unique("failing lesson task");
    await fillText(form, title);
    await saveFromEditor(form);

    await form.submitButton.click();

    await expect(page.getByText(saveErrorText)).toBeVisible();
    await expectNotShown(page.getByText(saveSuccess));
    await expect(page).toHaveURL(`${baseURL}${lesson.path}`);
    await expect(form.inputs.title).toHaveValue(title);
    await expect(form.submitButton).toBeEnabled();
    expect(await findTasks(request, apiURL, title)).toHaveLength(0);
  });

  test("offers the created task in the library and in the lesson form after navigation inside the app", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(page, baseURL!, request, apiURL);
    await routeEditor(page);
    await page.goto(`${baseURL}${lesson.path}`);
    const form = await TaskFormFieldsPageModel.create(page);
    const title = unique("offered lesson task");
    await fillText(form, title);
    await saveFromEditor(form);
    const created = page.waitForResponse(isResponse("POST", tasksPath));
    await form.submitButton.click();
    const id = (await (await created).json()).id;
    await expect(page.getByText(saveSuccess)).toBeVisible();

    await navigateInsideApp(page, "/task");
    const list = await TaskListPageModel.create(page);

    await expect(list.getTitleElementByTitle(title)).toHaveCount(1);

    await navigateInsideApp(
      page,
      `/class/${lesson.classId}/session/${lesson.sessionId}/detail`,
    );
    const lessonForm = await SessionFormFieldsPageModel.create(page);
    await lessonForm.inputs.addTaskSelect.click();

    await expect(page.getByTestId(`select-option-${id}`)).toHaveCount(1);
    await expect(lessonForm.selectedItems).toHaveCount(1);
  });
});
