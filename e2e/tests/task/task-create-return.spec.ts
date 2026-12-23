import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { TaskListPageModel } from "./task-list-page-model";
import { countRequests } from "./task-form-fields-helpers";
import { openCreateWithQuery, submitAndGetId } from "./task-create-helpers";
import {
  findTasks,
  saveErrorText,
  saveSuccess,
  tasksPath,
} from "./task-form-submit-helpers";

test.describe("/task/create with a return address", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("goes to a valid return address after the create", async ({
    page,
    baseURL,
  }) => {
    const { form, title } = await openCreateWithQuery(
      page,
      baseURL!,
      `?returnUrl=${encodeURIComponent("/task")}`,
    );

    await submitAndGetId(page, form);

    await expect(page).toHaveURL(`${baseURL}/task`);
    const list = await TaskListPageModel.create(page);
    await expect(list.getTitleElementByTitle(title)).toHaveCount(1);
    await expect(form.confirmationModal).toHaveCount(0);
  });

  test("ignores a return address which begins with two slashes", async ({
    page,
    baseURL,
  }) => {
    const { form } = await openCreateWithQuery(
      page,
      baseURL!,
      `?returnUrl=${encodeURIComponent("//example.com/x")}`,
    );

    const id = await submitAndGetId(page, form);

    await expect(page).toHaveURL(`${baseURL}/task/${id}/detail`);
  });

  for (const address of [
    "https://example.com/x",
    "task/list",
    "javascript:void(0)",
  ]) {
    test(`ignores the return address ${address} which is not a path`, async ({
      page,
      baseURL,
    }) => {
      const { form } = await openCreateWithQuery(
        page,
        baseURL!,
        `?returnUrl=${encodeURIComponent(address)}`,
      );

      const id = await submitAndGetId(page, form);

      await expect(page).toHaveURL(`${baseURL}/task/${id}/detail`);
    });
  }

  test("ignores an empty return address", async ({ page, baseURL }) => {
    const { form } = await openCreateWithQuery(page, baseURL!, "?returnUrl=");

    const id = await submitAndGetId(page, form);

    await expect(page).toHaveURL(`${baseURL}/task/${id}/detail`);
  });

  test("uses the first return address when the parameter is given twice", async ({
    page,
    baseURL,
  }) => {
    const { form } = await openCreateWithQuery(
      page,
      baseURL!,
      `?returnUrl=${encodeURIComponent("/task")}&returnUrl=${encodeURIComponent("/")}`,
    );

    await submitAndGetId(page, form);

    await expect(page).toHaveURL(`${baseURL}/task`);
  });

  // The address is decoded by the router and once more by the page, so an
  // encoded percent sign in it reaches the destination as the character it
  // stands for. Undecided: nothing says whether the address is meant to be
  // decoded once or twice.
  test("decodes the return address a second time (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const { form } = await openCreateWithQuery(
      page,
      baseURL!,
      `?returnUrl=${encodeURIComponent("/task?q=a%2520b")}`,
    );
    await expect(page).toHaveURL(
      `${baseURL}/task/create?returnUrl=${encodeURIComponent("/task?q=a%2520b")}`,
    );

    await submitAndGetId(page, form);

    await expect(page).toHaveURL(`${baseURL}/task?q=a%20b`);
  });

  // The task is saved before the address is decoded; the failure is reported
  // by the form as a failed save. Undecided: the report is wrong for a task
  // which exists, but no document says what the page should do.
  test("creates the task and shows the error toast when the return address cannot be decoded (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, title } = await openCreateWithQuery(
      page,
      baseURL!,
      `?returnUrl=${encodeURIComponent("/task?q=%")}`,
    );
    const address = page.url();
    const posts = countRequests(page, "POST", tasksPath);

    const id = await submitAndGetId(page, form);

    await expect(page.getByText(saveErrorText)).toBeVisible();
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
    expect(page.url()).toBe(address);
    expect((await findTasks(request, apiURL, title)).map((t) => t.id)).toEqual([
      id,
    ]);

    await expect(form.submitButton).toBeEnabled();
    await submitAndGetId(page, form);

    expect(posts.count).toBe(2);
    expect(await findTasks(request, apiURL, title)).toHaveLength(2);
  });
});
