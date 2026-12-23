import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { ClassFormPageModel } from "./class-form-page-model";
import {
  adminId,
  answerWith,
  breadcrumb,
  classHeading,
  classPath,
  connectivityText,
  countRequests,
  createStoredClass,
  expectKnownDefect,
  expectNotShown,
  failRequests,
  failureText,
  focusUntil,
  genericLoadText,
  heading,
  holdRequests,
  jsonAnswer,
  leaveModal,
  nameBadge,
  openDetail,
  patchStoredClass,
  pristineHint,
  pushRoute,
  readClass,
  saveClass,
  spinner,
  successText,
  toasts,
  uniqueName,
} from "./class-update-helpers";

test.describe("saving /class/{id}/detail when the save fails", () => {
  let name: string;
  let classId: number;
  let form: ClassFormPageModel;
  let patches: { count: number };

  test.beforeEach(async ({ context, page, baseURL, request, apiURL }) => {
    await useAdminUser(context);
    name = uniqueName();
    classId = await createStoredClass(request, apiURL, name);
    form = await openDetail(page, baseURL!, classId);
    patches = countRequests(page, "PATCH", classPath(classId));
  });

  test("shows the failure toast and stores nothing after a server error", async ({
    page,
    request,
    apiURL,
  }) => {
    await failRequests(page, "PATCH", classPath(classId), { status: 500 });
    await form.inputs.className.fill(`${name} renamed`);

    await form.submitButton.click();

    await expect(toasts(page, failureText)).toBeVisible();
    await expectNotShown(toasts(page, successText));
    expect(patches.count).toBe(1);
    expect((await readClass(request, apiURL, classId)).name).toBe(name);
    await expect(classHeading(page, name)).toHaveCount(1);
  });

  test("shows the same failure toast when the network drops", async ({
    page,
    request,
    apiURL,
  }) => {
    await failRequests(page, "PATCH", classPath(classId), "abort");
    await form.inputs.className.fill(`${name} renamed`);

    await form.submitButton.click();

    await expect(toasts(page, failureText)).toBeVisible();
    await expectNotShown(toasts(page, successText));
    expect((await readClass(request, apiURL, classId)).name).toBe(name);
  });

  test("keeps the typed name in the form after a failed save", async ({
    page,
  }) => {
    const renamed = `${name} renamed`;
    await failRequests(page, "PATCH", classPath(classId), { status: 500 });
    await form.inputs.className.fill(renamed);

    await form.submitButton.click();

    await expect(toasts(page, failureText)).toBeVisible();
    await expect(form.inputs.className).toHaveValue(renamed);
    await expect(classHeading(page, name)).toHaveCount(1);
  });

  test("keeps the edit marked and Save enabled after a failed save, as the toast asks to try again (B)", async ({
    page,
  }) => {
    await failRequests(page, "PATCH", classPath(classId), { status: 500 });
    await form.inputs.className.fill(`${name} renamed`);
    await form.submitButton.click();
    await expect(toasts(page, failureText)).toBeVisible();

    // known defect: the failed save resets the form, so it reads as clean and
    // Save is disabled with the hint that there is nothing to save
    await expectKnownDefect(
      expect(form.submitButton).toBeEnabled({ timeout: 1000 }),
    );
    await expectKnownDefect(
      expect(nameBadge(form)).toHaveCount(1, { timeout: 1000 }),
    );
  });

  test("asks before leaving after a failed save, as the typed work was not saved (B)", async ({
    page,
  }) => {
    await failRequests(page, "PATCH", classPath(classId), { status: 500 });
    await form.inputs.className.fill(`${name} renamed`);
    await form.submitButton.click();
    await expect(toasts(page, failureText)).toBeVisible();
    await expect(form.inputs.className).toHaveValue(`${name} renamed`);

    await breadcrumb(page).getByRole("link", { name: "Classes" }).click();

    // known defect: the form reads as clean, so the page is left without the question
    await expectKnownDefect(
      expect(leaveModal(page)).toBeVisible({ timeout: 1000 }),
    );
  });

  test("saves with a further edit after a failed save", async ({
    page,
    request,
    apiURL,
  }) => {
    await failRequests(page, "PATCH", classPath(classId), { status: 500 }, 1);
    await form.inputs.className.fill(`${name} first`);
    await form.submitButton.click();
    await expect(toasts(page, failureText)).toBeVisible();
    const second = `${name} second`;

    await form.inputs.className.fill(second);
    const response = await saveClass(page, form, classId);

    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).toEqual({
      name: second,
      teacherId: adminId,
    });
    await expect(toasts(page, successText)).toBeVisible();
    expect(patches.count).toBe(2);
    expect((await readClass(request, apiURL, classId)).name).toBe(second);
    await expect(classHeading(page, second)).toHaveCount(1);
  });

  test("disables Save while the request runs and sends it once", async ({
    page,
    request,
    apiURL,
  }) => {
    const held = await holdRequests(page, "PATCH", classPath(classId));
    const renamed = `${name} renamed`;
    await form.inputs.className.fill(renamed);

    await form.submitButton.click();

    await expect(form.submitButton).toBeDisabled();
    await form.inputs.className.press("Enter");
    await expect.poll(() => patches.count).toBe(1);
    expect((await readClass(request, apiURL, classId)).name).toBe(name);

    held.release();

    await expect(toasts(page, successText)).toBeVisible();
    await expect(form.submitButton).toBeDisabled();
    await expect(form.submitButton).toHaveAttribute("title", pristineHint);
    expect(patches.count).toBe(1);
    expect((await readClass(request, apiURL, classId)).name).toBe(renamed);
  });
});

test.describe("loading /class/{id}/detail", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the generic error and no form for a class that does not exist", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class/99999999/detail`);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expectNotShown(page.getByTestId("class-form"));
  });

  test("shows the network error and no form when the server cannot be reached", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const id = await createStoredClass(request, apiURL, uniqueName());
    await answerWith(page, "GET", classPath(id), "abort");

    await page.goto(`${baseURL}/class/${id}/detail`);

    await expect(page.getByText(connectivityText)).toBeVisible();
    await expectNotShown(page.getByText(genericLoadText));
    await expectNotShown(page.getByTestId("class-form"));
  });

  test("shows the generic error and no form when the server answers with an error", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const id = await createStoredClass(request, apiURL, uniqueName());
    await answerWith(page, "GET", classPath(id), jsonAnswer(500));

    await page.goto(`${baseURL}/class/${id}/detail`);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expectNotShown(page.getByText(connectivityText));
    await expectNotShown(page.getByTestId("class-form"));
  });

  test("keeps the spinner for a class id that is not a number, with no error and no form (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class`);
    await expect(page.getByTestId("class-list")).toBeVisible();

    await pushRoute(page, "/class/abc/detail");

    await expect(page).toHaveURL(`${baseURL}/class/abc/detail`);
    await expect(spinner(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(spinner(page)).toBeVisible();
    await expectNotShown(page.getByText(genericLoadText));
    await expectNotShown(page.getByText(connectivityText));
    await expectNotShown(page.getByTestId("class-form"));
  });

  test("keeps the form as it was when the class is changed elsewhere (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    const id = await createStoredClass(request, apiURL, name);
    const form = await openDetail(page, baseURL!, id);
    const reads = countRequests(page, "GET", classPath(id));
    const changed = `${name} elsewhere`;
    await patchStoredClass(request, apiURL, id, {
      name: changed,
      teacherId: adminId,
    });

    await focusUntil(page, () => reads.count >= 1);

    // the heading follows the stored class, the form keeps the values it was given
    await expect(heading(page, changed)).toHaveCount(1);
    await expect(form.inputs.className).toHaveValue(name);
    await expect(form.submitButton).toBeDisabled();
  });
});
