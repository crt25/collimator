import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { adminHeaders } from "../task/solve-submit-helpers";
import { ClassFormPageModel } from "./class-form-page-model";
import {
  adminId,
  chooseTeacher,
  classesPath,
  countRequests,
  errorTexts,
  nameRequired,
  nameTooLong,
  openCreateForm,
  readClasses,
  successText,
  teacherRequired,
  uniqueName,
  waitForCreate,
} from "./class-create-helpers";

/** A unique name of exactly the given length. */
const nameOfLength = (length: number): string =>
  uniqueName().padEnd(length, "x").slice(0, length);

test.describe("/class/create validation", () => {
  let form: ClassFormPageModel;
  let posts: { count: number };

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    posts = countRequests(page, "POST", classesPath);
    form = await openCreateForm(page, baseURL!);
  });

  test("asks for a name and sends nothing when the name is empty", async ({
    page,
    baseURL,
  }) => {
    await chooseTeacher(form, adminId);

    await form.submitButton.click();

    await expect(page.getByText(nameRequired)).toBeVisible();
    await expect(errorTexts(page)).toHaveCount(1);
    expect(posts.count).toBe(0);
    await expect(page).toHaveURL(`${baseURL}/class/create`);
  });

  test("asks for a teacher and sends nothing when none is chosen", async ({
    page,
    baseURL,
  }) => {
    await form.inputs.className.fill(uniqueName());

    await form.submitButton.click();

    await expect(page.getByText(teacherRequired)).toBeVisible();
    await expect(errorTexts(page)).toHaveCount(1);
    expect(posts.count).toBe(0);
    await expect(page).toHaveURL(`${baseURL}/class/create`);
  });

  test("asks for both when the form is empty", async ({ page }) => {
    await form.submitButton.click();

    await expect(errorTexts(page)).toHaveCount(2);
    await expect(page.getByText(nameRequired)).toBeVisible();
    await expect(page.getByText(teacherRequired)).toBeVisible();
    expect(posts.count).toBe(0);
  });

  test("shows each message under the field it belongs to", async ({ page }) => {
    await form.submitButton.click();

    await expect(errorTexts(page)).toHaveCount(2);
    await expect(
      form
        .getForm()
        .locator('[data-scope="field"][data-part="root"]')
        .filter({ has: page.locator('[data-testid="name"]') })
        .getByText(nameRequired),
    ).toBeVisible();
    await expect(
      form
        .getForm()
        .locator('[data-scope="select"][data-part="root"]')
        .getByText(teacherRequired),
    ).toBeVisible();
  });

  test("names the teacher field by its internal name (known quirk?)", async ({
    page,
  }) => {
    await form.submitButton.click();

    // the label of the field is "Teacher", the message says "teacherId"
    await expect(page.getByText(teacherRequired)).toBeVisible();
    await expect(page.getByText("Teacher is a required field")).toHaveCount(0);
  });

  test("accepts a name of 60 characters", async ({ page, request, apiURL }) => {
    const name = nameOfLength(60);
    await form.inputs.className.fill(name);
    await chooseTeacher(form, adminId);

    const created = waitForCreate(page);
    await form.submitButton.click();

    const response = await created;
    expect(response.request().postDataJSON().name).toHaveLength(60);
    expect(response.status()).toBe(201);
    await expect(page.getByText(successText)).toBeVisible();
    await expect(errorTexts(page)).toHaveCount(0);
    expect(await readClasses(request, apiURL, name)).toHaveLength(1);
  });

  test("rejects a name of 61 characters and sends nothing", async ({
    page,
  }) => {
    await form.inputs.className.fill(nameOfLength(61));
    await chooseTeacher(form, adminId);

    await form.submitButton.click();

    await expect(page.getByText(nameTooLong)).toBeVisible();
    await expect(errorTexts(page)).toHaveCount(1);
    expect(posts.count).toBe(0);
  });

  test("accepts a name of only spaces and stores it (known quirk?)", async ({
    page,
    request,
    apiURL,
  }) => {
    await form.inputs.className.fill("   ");
    await chooseTeacher(form, adminId);

    const created = waitForCreate(page);
    await form.submitButton.click();

    const response = await created;
    expect(response.request().postDataJSON().name).toBe("   ");
    expect(response.status()).toBe(201);
    await expect(errorTexts(page)).toHaveCount(0);
    await expect(page.getByText(successText)).toBeVisible();
    const id = (await response.json()).id;
    const stored = await request.get(`${apiURL}${classesPath}/${id}`, {
      headers: adminHeaders(),
    });
    expect((await stored.json()).name).toBe("   ");
  });

  test("sends the name as typed, spaces around it included", async ({
    page,
  }) => {
    const typed = `  ${uniqueName()}  `;
    await form.inputs.className.fill(typed);
    await chooseTeacher(form, adminId);

    const created = waitForCreate(page);
    await form.submitButton.click();

    const response = await created;
    expect(response.request().postDataJSON().name).toBe(typed);
    expect(response.status()).toBe(201);
    expect((await response.json()).name).toBe(typed);
  });

  test("removes the name message as soon as the name is typed", async ({
    page,
  }) => {
    await form.submitButton.click();
    await expect(page.getByText(nameRequired)).toBeVisible();

    await form.inputs.className.fill("a");

    await expect(page.getByText(nameRequired)).toHaveCount(0);
    await expect(page.getByText(teacherRequired)).toBeVisible();
    expect(posts.count).toBe(0);
  });

  test("removes the teacher message as soon as a teacher is chosen", async ({
    page,
  }) => {
    await form.submitButton.click();
    await expect(page.getByText(teacherRequired)).toBeVisible();

    await chooseTeacher(form, adminId);

    await expect(page.getByText(teacherRequired)).toHaveCount(0);
    await expect(page.getByText(nameRequired)).toBeVisible();
    expect(posts.count).toBe(0);
  });

  test("brings the name message back when the typing makes the name empty again", async ({
    page,
  }) => {
    await form.submitButton.click();
    await form.inputs.className.fill("a");
    await expect(page.getByText(nameRequired)).toHaveCount(0);

    await form.inputs.className.fill("");

    await expect(page.getByText(nameRequired)).toBeVisible();
  });

  test("shows no message before the first submit", async ({ page }) => {
    await form.inputs.className.fill("a");
    await form.inputs.className.fill("");
    await form.inputs.className.blur();

    await expect(errorTexts(page)).toHaveCount(0);
  });
});
