import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  chooseFrench,
  imprintPath,
  languageTrigger,
  makeClass,
  openPage,
} from "./header-and-language-helpers";

test.describe("the head of the document", () => {
  test.describe("of a signed-in user", () => {
    test.beforeEach(async ({ context }) => {
      await useAdminUser(context);
    });

    test("is the application name, a dash and the title of the page", async ({
      page,
      baseURL,
    }) => {
      await openPage(page, baseURL!, "/class");
      await expect(page).toHaveTitle("ClassMosaic - Classes");

      await page.goto(`${baseURL}${imprintPath}`);
      await expect(languageTrigger(page, "English")).toBeVisible();

      await expect(page).toHaveTitle("ClassMosaic - Impressum");
    });

    test("puts the value of a title parameter in the title, in both languages", async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const klass = await makeClass(request, apiURL, "head");

      await openPage(page, baseURL!, `/class/${klass.id}/students`);

      await expect(page).toHaveTitle(`ClassMosaic - ${klass.name} - Students`);
      await chooseFrench(page);
      await expect(page).toHaveTitle(`ClassMosaic - ${klass.name} - Élèves`);
    });
  });

  test("carries the viewport, the character set and the icon", async ({
    page,
    baseURL,
  }) => {
    await openPage(page, baseURL!, imprintPath);

    await expect(page.locator("meta[name=viewport]")).toHaveAttribute(
      "content",
      "width=device-width, initial-scale=1.0",
    );
    await expect(page.locator("meta[charset]")).toHaveAttribute(
      "charset",
      "utf-8",
    );
    await expect(page.locator("link[rel=icon]")).toHaveAttribute(
      "href",
      "/favicon.ico",
    );
  });
});
