import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  adminHeaders,
  adminId,
  adminName,
  classErrorTexts,
  classNameBadge,
  countRequests,
  createStoredClass,
  createUser,
  openClassCreate,
  openClassDetail,
  openOptionIds,
  openOptions,
  saveClass,
  teacherBadge,
  teacherRequired,
  teacherText,
  teacherValue,
  uniqueClassName,
  usersPath,
  classesPath,
  readClass,
  allBadges,
  chooseTeacher,
} from "./form-selects-and-inputs-helpers";

type ListedUser = { id: number; name: string | null; email: string };

test.describe("select of the teacher of a class", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("starts empty on a new class and lists every user by name", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const other = await createUser(request, apiURL, {
      name: uniqueClassName(),
    });
    const response = await request.get(`${apiURL}${usersPath}`, {
      headers: adminHeaders(),
    });
    const users: ListedUser[] = await response.json();
    const form = await openClassCreate(page, baseURL!);

    await expect(teacherText(form)).toHaveText("");
    await expect(teacherValue(form)).toHaveValue("");

    await form.inputs.teacherId.click();

    await expect(openOptions(page)).toHaveCount(users.length);
    expect((await openOptionIds(page)).sort()).toEqual(
      users.map((user) => String(user.id)).sort(),
    );
    await expect(page.getByTestId(`select-option-${adminId}`)).toHaveText(
      adminName,
    );
    await expect(page.getByTestId(`select-option-${other.id}`)).toHaveText(
      other.name!,
    );
  });

  test("is shown although only one user is offered", async ({
    page,
    baseURL,
  }) => {
    await page.route(
      (url) => url.pathname === usersPath,
      async (route) => {
        if (route.request().method() !== "GET") {
          return route.fallback();
        }
        const response = await route.fetch();
        const users: ListedUser[] = await response.json();

        return route.fulfill({
          response,
          json: users.filter((user) => user.id === adminId),
        });
      },
    );
    const form = await openClassCreate(page, baseURL!);

    await expect(form.inputs.teacherId).toBeVisible();
    await form.inputs.teacherId.click();

    await expect(openOptions(page)).toHaveCount(1);
    await expect(openOptions(page)).toHaveText(adminName);
  });

  test("shows an error text under the select when a class is submitted without a teacher", async ({
    page,
    baseURL,
  }) => {
    const form = await openClassCreate(page, baseURL!);
    const posts = countRequests(page, "POST", classesPath);
    await form.inputs.className.fill(uniqueClassName());

    await form.submitButton.click();

    // the message names the field by its internal name (known quirk Q94)
    await expect(
      form.inputs.teacherId.locator('[data-part="error-text"]'),
    ).toHaveText(teacherRequired);
    await expect(classErrorTexts(page)).toHaveCount(1);
    expect(posts.count).toBe(0);
  });

  test("takes the error text away when a teacher is chosen", async ({
    page,
    baseURL,
  }) => {
    const form = await openClassCreate(page, baseURL!);
    await form.inputs.className.fill(uniqueClassName());
    await form.submitButton.click();
    await expect(classErrorTexts(page)).toHaveCount(1);

    await chooseTeacher(form, adminId);

    await expect(classErrorTexts(page)).toHaveCount(0);
  });

  test("shows the stored teacher of a class and marks the select when another is chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueClassName();
    const classId = await createStoredClass(request, apiURL, name);
    const second = await createUser(request, apiURL, {
      name: uniqueClassName(),
    });
    const form = await openClassDetail(page, baseURL!, classId);

    await expect(form.inputs.className).toHaveValue(name);
    await expect(teacherText(form)).toHaveText(adminName);
    await expect(teacherBadge(form)).toHaveCount(0);

    await chooseTeacher(form, second.id);

    await expect(teacherText(form)).toHaveText(second.name!);
    await expect(teacherBadge(form)).toHaveCount(1);
    await expect(classNameBadge(form)).toHaveCount(0);
    await expect(form.submitButton).toBeEnabled();
  });

  test("keeps the form clean when the stored teacher is chosen again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(request, apiURL, uniqueClassName());
    const form = await openClassDetail(page, baseURL!, classId);
    await expect(teacherText(form)).toHaveText(adminName);

    await form.setTeacher(String(adminId));
    await expect(teacherText(form)).toHaveText(adminName);

    await expect(allBadges(form.getForm())).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();
  });

  test("sends the teacher as a number when the class is saved", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(request, apiURL, uniqueClassName());
    const second = await createUser(request, apiURL, {
      name: uniqueClassName(),
    });
    const form = await openClassDetail(page, baseURL!, classId);
    await chooseTeacher(form, second.id);

    const response = await saveClass(page, form, classId);

    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON().teacherId).toBe(second.id);
    expect((await readClass(request, apiURL, classId)).teacher.id).toBe(
      second.id,
    );
  });
});
