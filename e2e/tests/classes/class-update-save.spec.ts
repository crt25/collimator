import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { ClassFormPageModel } from "./class-form-page-model";
import { ClassListPageModel } from "./class-list-page-model";
import {
  adminId,
  adminName,
  breadcrumb,
  browserTitle,
  chooseTeacher,
  classHeading,
  classPath,
  countRequests,
  createStoredClass,
  createUser,
  errorTexts,
  expectNotShown,
  nameBadge,
  nameRequired,
  nameTooLong,
  openDetail,
  pristineHint,
  readClass,
  saveClass,
  successText,
  teacherBadge,
  teacherText,
  teacherValue,
  toasts,
  uniqueName,
} from "./class-update-helpers";
import type { StoredUser } from "./class-update-helpers";

test.describe("saving /class/{id}/detail", () => {
  let name: string;
  let classId: number;
  let form: ClassFormPageModel;
  let teacher: StoredUser;

  test.beforeEach(async ({ context, page, baseURL, request, apiURL }) => {
    await useAdminUser(context);
    name = uniqueName();
    classId = await createStoredClass(request, apiURL, name);
    // the users are read when the page opens: this one has to exist by then
    teacher = await createUser(request, apiURL, {
      name: `cc teacher ${uniqueName()}`,
    });
    form = await openDetail(page, baseURL!, classId);
  });

  test("sends the new name with the unchanged teacher, tells the user and stores the name", async ({
    page,
    request,
    apiURL,
  }) => {
    const other = await createStoredClass(request, apiURL, uniqueName());
    const renamed = `${name} renamed`;
    await form.inputs.className.fill(renamed);

    const response = await saveClass(page, form, classId);

    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).toEqual({
      name: renamed,
      teacherId: adminId,
    });
    await expect(toasts(page, successText)).toBeVisible();
    const stored = await readClass(request, apiURL, classId);
    expect(stored.name).toBe(renamed);
    expect(stored.teacher.id).toBe(adminId);
    // a second class is not touched by the save
    expect((await readClass(request, apiURL, other)).name).not.toBe(renamed);
  });

  test("stores a new teacher and shows it in the select", async ({
    page,
    request,
    apiURL,
  }) => {
    await chooseTeacher(form, teacher.id);

    const response = await saveClass(page, form, classId);

    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).toEqual({
      name,
      teacherId: teacher.id,
    });
    await expect(toasts(page, successText)).toBeVisible();
    const stored = await readClass(request, apiURL, classId);
    expect(stored.teacher).toMatchObject({
      id: teacher.id,
      name: teacher.name,
    });
    expect(stored.name).toBe(name);
    await expect(teacherText(form)).toHaveText(teacher.name!);
    await expect(teacherValue(form)).toHaveValue(String(teacher.id));
  });

  test("shows the new name in the heading, the breadcrumb and the browser title without a reload", async ({
    page,
  }) => {
    const renamed = `${name} renamed`;
    await form.inputs.className.fill(renamed);
    await page.evaluate(() => {
      (window as unknown as { keptDocument: boolean }).keptDocument = true;
    });

    await saveClass(page, form, classId);

    await expect(classHeading(page, renamed)).toHaveCount(1);
    await expect(
      breadcrumb(page).getByRole("link", { name: renamed }),
    ).toHaveCount(1);
    await expect(page).toHaveTitle(browserTitle(renamed));
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { keptDocument?: boolean }).keptDocument ===
          true,
      ),
    ).toBe(true);
  });

  test("shows a clean form after the save", async ({ page }) => {
    const renamed = `${name} renamed`;
    await form.inputs.className.fill(renamed);

    await saveClass(page, form, classId);

    await expect(toasts(page, successText)).toBeVisible();
    await expect(nameBadge(form)).toHaveCount(0);
    await expect(teacherBadge(form)).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();
    await expect(form.submitButton).toHaveAttribute("title", pristineHint);
    await expect(form.inputs.className).toHaveValue(renamed);
  });

  test("shows the new name and teacher in the class list", async ({
    page,
    baseURL,
  }) => {
    const renamed = `${name} renamed`;
    await form.inputs.className.fill(renamed);
    await chooseTeacher(form, teacher.id);
    await saveClass(page, form, classId);
    await expect(toasts(page, successText)).toBeVisible();

    await page.goto(`${baseURL}/class`);
    const list = await ClassListPageModel.create(page);

    await expect(list.getName(classId)).toHaveText(renamed);
    await expect(
      page.getByRole("row").filter({ has: list.getName(classId) }),
    ).toContainText(teacher.name!);
  });

  test("shows the stored name and teacher after a reload", async ({ page }) => {
    const renamed = `${name} renamed`;
    await form.inputs.className.fill(renamed);
    await chooseTeacher(form, teacher.id);
    await saveClass(page, form, classId);
    await expect(toasts(page, successText)).toBeVisible();

    await page.reload();
    form = await ClassFormPageModel.create(page);

    await expect(form.inputs.className).toHaveValue(renamed);
    await expect(teacherText(form)).toHaveText(teacher.name!);
    await expect(classHeading(page, renamed)).toHaveCount(1);
  });

  test("keeps the admin as teacher when only the name is changed", async ({
    page,
  }) => {
    await form.inputs.className.fill(`${name} renamed`);

    await saveClass(page, form, classId);

    await expect(teacherText(form)).toHaveText(adminName);
  });

  test("refuses an empty name without a request", async ({
    page,
    request,
    apiURL,
  }) => {
    const patches = countRequests(page, "PATCH", classPath(classId));
    await form.inputs.className.fill("");
    await expect(form.submitButton).toBeEnabled();

    await form.submitButton.click();

    await expect(errorTexts(page)).toHaveText([nameRequired]);
    await expectNotShown(toasts(page, successText));
    expect(patches.count).toBe(0);
    expect((await readClass(request, apiURL, classId)).name).toBe(name);
    await expect(classHeading(page, name)).toHaveCount(1);
  });

  test("refuses a name of 61 characters and accepts one of 60", async ({
    page,
    request,
    apiURL,
  }) => {
    const patches = countRequests(page, "PATCH", classPath(classId));
    await form.inputs.className.fill("a".repeat(61));

    await form.submitButton.click();

    await expect(errorTexts(page)).toHaveText([nameTooLong]);
    expect(patches.count).toBe(0);
    expect((await readClass(request, apiURL, classId)).name).toBe(name);

    const sixty = "b".repeat(60);
    await form.inputs.className.fill(sixty);
    const response = await saveClass(page, form, classId);

    expect(response.status()).toBe(200);
    await expect(toasts(page, successText)).toBeVisible();
    await expect(errorTexts(page)).toHaveCount(0);
    expect((await readClass(request, apiURL, classId)).name).toBe(sixty);
  });

  test("accepts a name of only spaces and stores it (known quirk?)", async ({
    page,
    request,
    apiURL,
  }) => {
    await form.inputs.className.fill("   ");

    const response = await saveClass(page, form, classId);

    // no written rule says that a blank name is wrong, the form lets it pass
    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).toEqual({
      name: "   ",
      teacherId: adminId,
    });
    await expect(toasts(page, successText)).toBeVisible();
    expect((await readClass(request, apiURL, classId)).name).toBe("   ");
  });

  test("refuses to save a class with a long stored name until the name is cut (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const long = `${uniqueName()} ${"x".repeat(60)}`;
    const longId = await createStoredClass(request, apiURL, long);
    const patches = countRequests(page, "PATCH", classPath(longId));
    form = await openDetail(page, baseURL!, longId);
    await expect(form.inputs.className).toHaveValue(long);
    await chooseTeacher(form, teacher.id);

    await form.submitButton.click();

    // the backend allows 100 characters, the form only 60: even a change of the
    // teacher alone cannot be saved
    await expect(errorTexts(page)).toHaveText([nameTooLong]);
    expect(patches.count).toBe(0);
    expect((await readClass(request, apiURL, longId)).teacher.id).toBe(adminId);
  });
});
