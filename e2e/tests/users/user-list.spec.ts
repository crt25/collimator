import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { adminUser } from "../../setup/seeding/user";
import { UserListPageModel } from "./user-list-page-model";

test.describe("/user", () => {
  test.beforeEach(async ({ page, baseURL, context }) => {
    await useAdminUser(context);

    await page.goto(`${baseURL}/user`);
  });

  test("shows the signed-in admin in the user list", async ({ page }) => {
    const list = await UserListPageModel.create(page);

    await expect(list.getName(adminUser.id)).toHaveText(adminUser.name);
  });
});
