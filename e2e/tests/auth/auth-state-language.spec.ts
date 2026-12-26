import { expect, test } from "../../helpers";
import {
  chooseFrench,
  languageTrigger,
  localizationKey,
  openPage,
  storedValue,
  watchStorageEvents,
} from "./auth-state-helpers";

test.describe("the stored language", () => {
  test("is English with nothing stored, and nothing is written until it is changed", async ({
    page,
    baseURL,
  }) => {
    await openPage(page, baseURL!, "/impressum");

    expect(await storedValue(page, localizationKey)).toBeUndefined();

    await chooseFrench(page);

    expect(await storedValue(page, localizationKey)).toEqual({ locale: "fr" });
  });

  test("is kept by a tab when another tab removes the stored value, until that tab loads again (known quirk?)", async ({
    page,
    context,
    baseURL,
  }) => {
    await openPage(page, baseURL!, "/impressum");
    const other = await context.newPage();
    await openPage(other, baseURL!, "/impressum");
    await chooseFrench(other);
    await expect(languageTrigger(page, "Français")).toBeVisible();
    const events = await watchStorageEvents(page);

    await other.evaluate(
      (key) => window.localStorage.removeItem(key),
      localizationKey,
    );

    await expect.poll(events).toEqual([localizationKey]);
    await expect(languageTrigger(page, "Français")).toBeVisible();

    await page.reload();

    await expect(languageTrigger(page, "English")).toBeVisible();
  });
});
