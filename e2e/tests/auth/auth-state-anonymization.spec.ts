import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  anonymizationKey,
  anonymizationSwitch,
  makeClass,
  openPage,
  seedOnce,
  storedValue,
} from "./auth-state-helpers";

test.describe("the stored choice about names of students", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("is taken as it is when the stored value has the wrong shape: names are anonymized", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "odd names");
    await seedOnce(page, { [anonymizationKey]: "{}" });

    await openPage(page, baseURL!, `/class/${klass.id}/students`);

    await expect(anonymizationSwitch(page)).toBeChecked();
    expect(await storedValue(page, anonymizationKey)).toEqual({});
  });
});
