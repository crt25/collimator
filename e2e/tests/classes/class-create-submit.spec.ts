import { Locator, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { ClassDetailPageModel } from "./class-detail-page-model";
import { ClassFormPageModel } from "./class-form-page-model";
import { ClassListPageModel } from "./class-list-page-model";
import {
  adminId,
  chooseTeacher,
  classesPath,
  countRequests,
  createUser,
  expectNotShown,
  holdRequests,
  leaveModal,
  openCreateFormFromList,
  readClass,
  readClasses,
  returnText,
  successText,
  teacherValue,
  toasts,
  uniqueName,
  waitForCreate,
} from "./class-create-helpers";

test.describe("/class/create submit", () => {
  let form: ClassFormPageModel;
  let posts: { count: number };

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    posts = countRequests(page, "POST", classesPath);
    form = await openCreateFormFromList(page, baseURL!);
  });

  const rowOf = (page: Page, id: number): Locator =>
    page.getByRole("row").filter({ has: page.getByTestId(`class-${id}-name`) });

  test("creates the class with the typed name and the chosen teacher", async ({
    page,
    request,
    apiURL,
  }) => {
    const teacher = await createUser(request, apiURL, { name: uniqueName() });
    await page.reload();
    form = await ClassFormPageModel.create(page);
    const name = uniqueName();
    await form.inputs.className.fill(name);
    await chooseTeacher(form, teacher.id);

    const created = waitForCreate(page);
    await form.submitButton.click();

    const response = await created;
    // the teacher goes as a number
    expect(response.request().postDataJSON()).toEqual({
      name,
      teacherId: teacher.id,
    });
    expect(response.status()).toBe(201);
    const body = await response.json();
    expect(body).toMatchObject({ name, teacherId: teacher.id });
    const stored = await readClass(request, apiURL, body.id);
    expect(stored.name).toBe(name);
    expect(stored.teacher.id).toBe(teacher.id);
    expect(await readClasses(request, apiURL, name)).toHaveLength(1);
    expect(posts.count).toBe(1);
  });

  test("shows the success toast and lands on the detail page of the new class", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const teacher = await createUser(request, apiURL, { name: uniqueName() });
    await page.reload();
    form = await ClassFormPageModel.create(page);
    const name = uniqueName();
    await form.inputs.className.fill(name);
    await chooseTeacher(form, teacher.id);

    const created = waitForCreate(page);
    await form.submitButton.click();

    const id = (await (await created).json()).id;
    await expect(toasts(page, successText)).toBeVisible();
    await expect(toasts(page, successText).getByText(returnText)).toBeVisible();
    await page.waitForURL(`${baseURL}/class/${id}/detail`);
    const detail = await ClassFormPageModel.create(page);
    await expect(detail.inputs.className).toHaveValue(name);
    await expect(teacherValue(detail)).toHaveValue(String(teacher.id));
    await ClassDetailPageModel.create(page, id);
  });

  test("leads to the class list from the action of the toast", async ({
    page,
    baseURL,
  }) => {
    const name = uniqueName();
    await form.inputs.className.fill(name);
    await chooseTeacher(form, adminId);

    const created = waitForCreate(page);
    await form.submitButton.click();
    const id = (await (await created).json()).id;
    await page.waitForURL(`${baseURL}/class/${id}/detail`);

    await page.getByTestId("go-back-to-class-list").click();

    await page.waitForURL(`${baseURL}/class`);
    const list = await ClassListPageModel.create(page);
    await expect(list.getName(id)).toHaveText(name);
  });

  test("lists the new class with its teacher", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const teacher = await createUser(request, apiURL, { name: uniqueName() });
    await page.reload();
    form = await ClassFormPageModel.create(page);
    const name = uniqueName();
    await form.inputs.className.fill(name);
    await chooseTeacher(form, teacher.id);
    const created = waitForCreate(page);
    await form.submitButton.click();
    const id = (await (await created).json()).id;
    await page.waitForURL(`${baseURL}/class/${id}/detail`);

    await page.goto(`${baseURL}/class`);
    await ClassListPageModel.create(page);

    await expect(page.getByTestId(`class-${id}-name`)).toHaveText(name);
    await expect(rowOf(page, id)).toContainText(teacher.name!);
  });

  test("asks nothing on the way to the detail page after the create", async ({
    page,
    baseURL,
  }) => {
    await form.inputs.className.fill(uniqueName());
    await chooseTeacher(form, adminId);

    const created = waitForCreate(page);
    await form.submitButton.click();

    const id = (await (await created).json()).id;
    await page.waitForURL(`${baseURL}/class/${id}/detail`);
    await ClassFormPageModel.create(page);
    await expectNotShown(leaveModal(page));
    await expect(leaveModal(page)).toHaveCount(0);
  });

  test("locks Submit while the create is in flight and sends it once", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    await form.inputs.className.fill(name);
    await chooseTeacher(form, adminId);
    const hold = await holdRequests(page, "POST", classesPath);

    await form.submitButton.click();

    await expect(form.submitButton).toBeDisabled();
    expect(posts.count).toBe(1);
    // Enter in a field is a second way to submit
    await form.inputs.className.press("Enter");
    await expect(form.submitButton).toBeDisabled();
    expect(posts.count).toBe(1);

    hold.release();

    await expect(toasts(page, successText)).toBeVisible();
    await page.waitForURL(/\/class\/\d+\/detail$/);
    expect(posts.count).toBe(1);
    expect(await readClasses(request, apiURL, name)).toHaveLength(1);
    expect(page.url().startsWith(`${baseURL}/class/`)).toBe(true);
  });

  test("creates one class for a double click", async ({
    page,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    await form.inputs.className.fill(name);
    await chooseTeacher(form, adminId);

    await form.submitButton.dblclick();

    await expect(toasts(page, successText)).toBeVisible();
    await page.waitForURL(/\/class\/\d+\/detail$/);
    expect(posts.count).toBe(1);
    expect(await readClasses(request, apiURL, name)).toHaveLength(1);
  });
});
