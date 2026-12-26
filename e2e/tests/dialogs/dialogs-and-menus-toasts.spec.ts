import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  adminId,
  allToasts,
  askToDelete,
  chooseTeacher,
  classesPath,
  ClassFormPageModel,
  confirmButton,
  countRequests,
  deletedText,
  expectNotShown,
  failRequests,
  failureText,
  freezeClock,
  makeClass,
  openClassPage,
  openCreateFormFromList,
  passSeconds,
  returnText,
  successText,
  toasts,
  uniqueName,
  waitForCreate,
} from "./dialogs-and-menus-helpers";

/** Opens the form of a new class with a name and the admin as its teacher. */
const fillForm = async (
  page: Page,
  baseURL: string,
): Promise<ClassFormPageModel> => {
  const form = await openCreateFormFromList(page, baseURL);
  await form.inputs.className.fill(uniqueName());
  await chooseTeacher(form, adminId);

  return form;
};

test.describe("the toasts of the class form", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the toast at the top of the page with its text and its indicator", async ({
    page,
    baseURL,
  }) => {
    const form = await fillForm(page, baseURL!);

    await form.submitButton.click();

    const toast = toasts(page, successText);
    await expect(toast).toBeVisible();
    await expect(toast.locator("[data-part=title]")).toHaveText(successText);
    await expect(toast.locator("svg").first()).toBeVisible();
    await expect(toast).toHaveAttribute("data-type", "success");
    await expect(toast).toHaveAttribute("data-placement", /^top/);
    // the toast slides in from above the page: wait until it has arrived
    await expect
      .poll(async () => (await toast.boundingBox())?.y ?? -1000)
      .toBeGreaterThanOrEqual(0);
    expect((await toast.boundingBox())!.y).toBeLessThan(100);
  });

  test("goes away by itself after a few seconds", async ({ page, baseURL }) => {
    const form = await fillForm(page, baseURL!);

    await form.submitButton.click();

    await expect(toasts(page, successText)).toBeVisible();
    await expect(toasts(page, successText)).toHaveCount(0, { timeout: 10_000 });
    await expect(page).toHaveURL(/\/class\/\d+\/detail$/);
  });

  test("goes away with its close button before its time is up", async ({
    page,
    baseURL,
  }) => {
    const form = await fillForm(page, baseURL!);

    await form.submitButton.click();

    const toast = toasts(page, successText);
    await expect(toast).toBeVisible();
    await toast.locator("[data-part=close-trigger]").click();

    await expect(toast).toHaveCount(0);
  });

  test("runs the action of the toast and goes away with it", async ({
    page,
    baseURL,
  }) => {
    const form = await fillForm(page, baseURL!);
    await form.submitButton.click();
    const toast = toasts(page, successText);
    await expect(toast.getByText(returnText)).toBeVisible();

    await toast.getByTestId("go-back-to-class-list").click();

    await page.waitForURL(`${baseURL}/class`);
    await expect(toast).toHaveCount(0);
  });

  test("stays on the screen through the move to the next page", async ({
    page,
    baseURL,
  }) => {
    const form = await fillForm(page, baseURL!);
    await freezeClock(page);

    await form.submitButton.click();

    await page.waitForURL(/\/class\/\d+\/detail$/);
    await expect(toasts(page, successText)).toBeVisible();
    await passSeconds(page, 1);
    await expect(toasts(page, successText)).toBeVisible();
  });

  test("keeps the toast while the pointer is over it and lets it go afterwards", async ({
    page,
    baseURL,
  }) => {
    const form = await fillForm(page, baseURL!);
    await freezeClock(page);
    await form.submitButton.click();
    const toast = toasts(page, successText);
    await expect(toast).toBeVisible();

    await toast.hover();
    await passSeconds(page, 6);

    await expect(toast).toBeVisible();
    await expect(toast).toHaveAttribute("data-state", "open");

    await page.mouse.move(2, 400);
    await passSeconds(page, 1);

    await expect(toast).toHaveAttribute("data-state", "open");

    await passSeconds(page, 6);

    // the toast is closing: it is removed when its exit animation has ended
    await expect(toast).toHaveAttribute("data-state", "closed");
  });

  test("replaces a toast which has the same id: two failures leave one toast", async ({
    page,
    baseURL,
  }) => {
    const posts = countRequests(page, "POST", classesPath);
    const form = await fillForm(page, baseURL!);
    await failRequests(page, "POST", classesPath, { status: 500 });
    await freezeClock(page);

    await form.submitButton.click();
    await expect(toasts(page, failureText)).toHaveCount(1);
    await passSeconds(page, 1);
    await expect(form.submitButton).toBeEnabled();
    await form.submitButton.click();

    await expect.poll(() => posts.count()).toBe(2);
    await passSeconds(page, 0.1);
    await expect(toasts(page, failureText)).toHaveCount(1);
    await expect(allToasts(page)).toHaveCount(1);
  });

  test("shows toasts with different ids together: a success after a failure", async ({
    page,
    baseURL,
  }) => {
    const form = await fillForm(page, baseURL!);
    await failRequests(page, "POST", classesPath, { status: 500 }, 1);
    await freezeClock(page);

    await form.submitButton.click();
    await expect(toasts(page, failureText)).toHaveCount(1);
    await passSeconds(page, 1);
    await expect(form.submitButton).toBeEnabled();
    const created = waitForCreate(page);
    await form.submitButton.click();
    expect((await created).status()).toBe(201);

    await expect(toasts(page, successText)).toHaveCount(1);
    await expect(toasts(page, failureText)).toHaveCount(1);
    await expect(allToasts(page)).toHaveCount(2);
  });
});

test.describe("the toast of a delete", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("has no close button when it is not closable", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "toast plain");
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);
    await freezeClock(page);

    await confirmButton(page).click();

    const toast = toasts(page, deletedText);
    await expect(toast).toBeVisible();
    await expect(toast.locator("[data-part=title]")).toHaveText(deletedText);
    await expect(toast.getByRole("button")).toHaveCount(0);
    await expect(toast.locator("[data-part=close-trigger]")).toHaveCount(0);
    await expectNotShown(toasts(page, failureText));
  });
});
