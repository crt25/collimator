import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  adminId,
  openDetail,
  readUser,
  saveUser,
  successText,
  toasts,
  uniqueName,
  userHeading,
} from "./user-update-helpers";

// The database is reset for each file, not for each test: the second test
// changes the role of the signed-in admin, so it has to stay the last one.
test.describe("/user/{id}/detail of the signed-in admin", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("saves his own name and keeps the name of the sign-in in the header", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const form = await openDetail(page, baseURL!, adminId);
    const renamed = uniqueName();
    await form.inputs.name.fill(renamed);

    const response = await saveUser(page, form, adminId);

    expect(response.status()).toBe(200);
    await expect(toasts(page, successText)).toBeVisible();
    expect((await readUser(request, apiURL, adminId)).name).toBe(renamed);
    await expect(userHeading(page, renamed)).toHaveCount(1);
    // the header shows the name of the sign-in, which this save does not change
    await page.getByTestId("user-menu").click();
    await expect(page.getByTestId("current-username")).toHaveText("Jane Doe");
  });

  test("lets the admin demote himself (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const form = await openDetail(page, baseURL!, adminId);
    await form.setUserType("TEACHER");
    await expect(form.inputs.type).toHaveValue("TEACHER");

    const response = await saveUser(page, form, adminId);

    // no written rule keeps the last admin from giving up his role, the page
    // does not warn him
    expect(response.status()).toBe(200);
    await expect(toasts(page, successText)).toBeVisible();
    expect((await readUser(request, apiURL, adminId)).type).toBe("TEACHER");

    await page.reload();
    await expect(form.typeTrigger).toHaveText("Teacher");
    await expect(form.inputs.type).toHaveValue("TEACHER");
  });
});
