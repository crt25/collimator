import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { ClassFormPageModel } from "./class-form-page-model";
import {
  cancelLeaving,
  confirmLeaving,
  leaveModal,
  openFromList,
  uniqueName,
} from "./unsaved-changes-guard-helpers";

test.describe("the guard and the history of the browser", () => {
  let form: ClassFormPageModel;
  let name: string;

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    form = await openFromList(page, baseURL!);
    name = uniqueName();
  });

  test("goes to the class list when the question after Back is confirmed", async ({
    page,
    baseURL,
  }) => {
    await form.inputs.className.fill(name);
    await page.goBack();
    await expect(leaveModal(page)).toBeVisible();

    await confirmLeaving(page);

    await expect(page).toHaveURL(`${baseURL}/class`);
    await expect(page.getByTestId("class-create-button")).toBeVisible();
    await expect(leaveModal(page)).toHaveCount(0);
  });

  test("keeps Forward working after Back was stopped and cancelled", async ({
    page,
    baseURL,
  }) => {
    await form.inputs.className.fill(name);
    const entries = await page.evaluate(() => history.length);
    await page.goBack();
    await expect(leaveModal(page)).toBeVisible();
    await cancelLeaving(page);

    await page.goForward();

    await expect(page).toHaveURL(`${baseURL}/class/create`);
    await expect(form.inputs.className).toHaveValue(name);
    await expect(leaveModal(page)).toHaveCount(0);
    expect(await page.evaluate(() => history.length)).toBe(entries);
  });

  test("shows the address of the form when Back is stopped a second time (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await form.inputs.className.fill(name);
    await page.goBack();
    await expect(leaveModal(page)).toBeVisible();
    await cancelLeaving(page);
    await page.goForward();
    await expect(page).toHaveURL(`${baseURL}/class/create`);

    await page.goBack();

    // the flag of the popstate event is still set from the first Back, so the
    // address is put back this time
    await expect(leaveModal(page)).toBeVisible();
    await cancelLeaving(page);
    await expect(page).toHaveURL(`${baseURL}/class/create`);
    await expect(form.inputs.className).toHaveValue(name);
  });

  test("leaves a form nobody typed in by Back without a question", async ({
    page,
    baseURL,
  }) => {
    await page.goBack();

    await expect(page).toHaveURL(`${baseURL}/class`);
    await expect(page.getByTestId("class-create-button")).toBeVisible();
    await expect(leaveModal(page)).toHaveCount(0);
  });
});
