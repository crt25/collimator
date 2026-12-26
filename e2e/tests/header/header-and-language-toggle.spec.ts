import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  anonymizationKey,
  anonymizationLabel,
  anonymizationSwitch,
  chooseFrench,
  makeClass,
  openPage,
  storedValue,
} from "./header-and-language-helpers";

test.describe("the anonymization switch in the header", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("is drawn on the pages which ask for it and not on the others", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "toggle");

    await openPage(page, baseURL!, `/class/${klass.id}/students`);
    await expect(anonymizationSwitch(page)).toBeAttached();
    await expect(anonymizationLabel(page, "Anonymize Names")).toBeVisible();

    await openPage(page, baseURL!, "/class");
    await expect(anonymizationLabel(page, "Anonymize Names")).toHaveCount(0);
    await expect(anonymizationSwitch(page)).toHaveCount(0);
  });

  test("is on at first; turning it off is stored and kept after a reload, turning it on stores false", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "toggle");
    await openPage(page, baseURL!, `/class/${klass.id}/students`);
    await expect(anonymizationSwitch(page)).toBeChecked();
    expect(await storedValue(page, anonymizationKey)).toBeUndefined();

    await anonymizationLabel(page, "Anonymize Names").click();

    await expect(anonymizationSwitch(page)).not.toBeChecked();
    expect(await storedValue(page, anonymizationKey)).toEqual({
      showActualName: true,
    });
    await page.reload();
    await expect(anonymizationSwitch(page)).not.toBeChecked();

    await anonymizationLabel(page, "Anonymize Names").click();

    await expect(anonymizationSwitch(page)).toBeChecked();
    expect(await storedValue(page, anonymizationKey)).toEqual({
      showActualName: false,
    });
  });

  test("is labelled in French after French is chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "toggle");
    await openPage(page, baseURL!, `/class/${klass.id}/students`);

    await chooseFrench(page);

    await expect(anonymizationLabel(page, "Anonymiser les noms")).toBeVisible();
    await expect(anonymizationLabel(page, "Anonymize Names")).toHaveCount(0);
  });
});
