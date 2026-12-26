/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { ClassFormPageModel } from "../classes/class-form-page-model";
import {
  addReferenceSolution,
  adminId,
  chooseFrench,
  chooseTeacher,
  classesPath,
  countRequests,
  createStoredClass,
  createStoredTask,
  holdRequests,
  openDetail,
  pristineHint,
  uniqueName,
  waitForCreate,
} from "./buttons-and-feedback-helpers";

test.describe("the submit button of a form", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  const openCreate = async (
    page: Parameters<typeof ClassFormPageModel.create>[0],
    baseURL: string,
  ) => {
    await page.goto(`${baseURL}/class/create`);

    return ClassFormPageModel.create(page);
  };

  test("is enabled and labelled for a form which is still untouched when it creates something", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreate(page, baseURL!);

    await expect(form.submitButton).toBeEnabled();
    await expect(form.submitButton).toHaveValue("Create Class");
    await expect(form.submitButton).toHaveAttribute("type", "submit");
  });

  test("carries the tooltip of a form without changes on an enabled button until something is typed (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreate(page, baseURL!);
    await expect(form.submitButton).toBeEnabled();
    await expect(form.submitButton).toHaveAttribute("title", pristineHint);

    await form.inputs.className.fill("a name");

    await expect(form.submitButton).not.toHaveAttribute("title", /.*/);
    await expect(form.submitButton).toBeEnabled();
  });

  test("is disabled with a tooltip while an edit form has no change, and follows the change and its undoing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    const classId = await createStoredClass(request, apiURL, name);
    const form = await openDetail(page, baseURL!, classId);
    await expect(form.inputs.className).toHaveValue(name);
    await expect(form.submitButton).toBeDisabled();
    await expect(form.submitButton).toHaveAttribute("title", pristineHint);

    await form.inputs.className.fill(`${name} changed`);

    await expect(form.submitButton).toBeEnabled();
    await expect(form.submitButton).not.toHaveAttribute("title", /.*/);

    await form.inputs.className.fill(name);

    await expect(form.submitButton).toBeDisabled();
    await expect(form.submitButton).toHaveAttribute("title", pristineHint);
  });

  test("submits the form with its values when it is clicked", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreate(page, baseURL!);
    const posts = countRequests(page, "POST", classesPath);
    const name = uniqueName();
    await form.inputs.className.fill(name);
    await chooseTeacher(form, adminId);

    const created = waitForCreate(page);
    await form.submitButton.click();

    const response = await created;
    expect(response.request().postDataJSON()).toEqual({
      name,
      teacherId: adminId,
    });
    expect(response.status()).toBe(201);
    expect(posts.count).toBe(1);
  });

  test("submits the form when Enter is pressed in a field", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreate(page, baseURL!);
    const posts = countRequests(page, "POST", classesPath);
    const name = uniqueName();
    await chooseTeacher(form, adminId);
    await form.inputs.className.fill(name);

    const created = waitForCreate(page);
    await form.inputs.className.press("Enter");

    const response = await created;
    expect(response.request().postDataJSON()).toEqual({
      name,
      teacherId: adminId,
    });
    expect(posts.count).toBe(1);
  });

  test("is disabled while the form is being submitted", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreate(page, baseURL!);
    const posts = countRequests(page, "POST", classesPath);
    await form.inputs.className.fill(uniqueName());
    await chooseTeacher(form, adminId);
    const held = await holdRequests(page, "POST", classesPath);

    await form.submitButton.click();

    await expect(form.submitButton).toBeDisabled();
    await expect.poll(() => posts.count).toBe(1);
    await form.inputs.className.press("Enter");
    expect(posts.count).toBe(1);

    const created = waitForCreate(page);
    held.release();

    expect((await created).status()).toBe(201);
    expect(posts.count).toBe(1);
  });

  test("follows the language of the page in its label", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreate(page, baseURL!);
    await expect(form.submitButton).toHaveValue("Create Class");

    await chooseFrench(page);

    await expect(form.submitButton).toHaveValue("Créer une classe");
  });

  test("takes the test id of its caller in place of its own", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await createStoredTask(request, apiURL, {
      title: `submit task ${uniqueName()}`,
      description: "A description.",
    });
    await addReferenceSolution(request, apiURL, taskId, "extra");

    await page.goto(`${baseURL}/task/${taskId}/reference-solutions`);

    const form = page.getByTestId("task-reference-solutions-form");
    await expect(form).toBeVisible();
    const button = form.getByTestId("task-reference-solutions-form-submit");
    await expect(button).toHaveCount(1);
    await expect(button).toHaveAttribute("type", "submit");
    await expect(button).toBeDisabled();
    await expect(form.getByTestId("submit")).toHaveCount(0);
  });
});
