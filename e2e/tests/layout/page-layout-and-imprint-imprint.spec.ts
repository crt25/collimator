import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  chooseFrench,
  footerHrefs,
  imprintPath,
  openImprint,
  pageTitle,
  sectionBlock,
  sectionNames,
  sections,
  signInButton,
  tabs,
  userMenu,
} from "./page-layout-and-imprint-helpers";

test.describe("/impressum", () => {
  test.describe("for a visitor who is not signed in", () => {
    test.beforeEach(async ({ page, baseURL }) => {
      await openImprint(page, baseURL!);
    });

    test("is public: stays on its address and shows its title", async ({
      page,
      baseURL,
    }) => {
      expect(page.url()).toBe(`${baseURL}${imprintPath}`);
      await expect(page).toHaveTitle(/ - Impressum$/);
      await expect(pageTitle(page, "Impressum")).toHaveCount(1);
      await expect(page.getByTestId("signin-button")).toHaveCount(0);
    });

    test("has four sections in a fixed order", async ({ page }) => {
      await expect(sections(page)).toHaveText(sectionNames.en);
    });

    test("lists the address and the contact links of the school", async ({
      page,
    }) => {
      const block = sectionBlock(page, 0);

      await expect(block).toContainText("Avenue de Cour 33");
      await expect(block).toContainText("1014 Lausanne");
      await expect(block).toContainText("Switzerland");
      await expect(block.getByRole("link")).toHaveCount(3);
      await expect(block.locator("a[href^='mailto:']")).toHaveAttribute(
        "href",
        "mailto:info@hepl.ch",
      );
      await expect(block.locator("a[href^='mailto:']")).toHaveText(
        "info(at)hepl.ch",
      );
      await expect(block.locator("a[href^='tel:']")).toHaveAttribute(
        "href",
        "tel:+41213169270",
      );
      await expect(block.locator("a[href^='tel:']")).toHaveText(
        "+41 21 316 92 70",
      );
      await expect(block.locator("a[href^='https:']")).toHaveAttribute(
        "href",
        footerHrefs.school,
      );
    });

    test("names the project sponsor with a link to the profile", async ({
      page,
    }) => {
      const block = sectionBlock(page, 1);

      await expect(block).toContainText("Prof. Engin Bumbacher");
      await expect(block.getByRole("link")).toHaveCount(1);
      await expect(block.getByRole("link")).toHaveAttribute(
        "href",
        `${footerHrefs.school}/annuaire/engin.bumbacher`,
      );
    });

    test("names the hosting provider and its region", async ({ page }) => {
      await expect(sectionBlock(page, 2)).toHaveText(
        "Amazon Web Services, Inc. - Zurich Region",
      );
      await expect(sectionBlock(page, 2).getByRole("link")).toHaveCount(0);
    });

    test("names the software company with its address and its site", async ({
      page,
    }) => {
      const block = sectionBlock(page, 3);

      await expect(block).toContainText("Anansi Solutions SA");
      await expect(block).toContainText("Av. Reller 32");
      await expect(block).toContainText("1804 Corsier-sur-Vevey");
      await expect(block).toContainText("Switzerland");
      await expect(block.getByRole("link")).toHaveCount(1);
      await expect(block.getByRole("link")).toHaveAttribute(
        "href",
        "https://anansi-solutions.net/",
      );
      await expect(block.getByRole("link")).toHaveText("anansi-solutions.net");
    });

    test("shows no contact details of the software company", async ({
      page,
    }) => {
      await expect(page.locator("a[href^='mailto:']")).toHaveCount(1);
      await expect(page.locator("a[href^='tel:']")).toHaveCount(1);
      await expect(page.locator("main, body")).not.toContainText(
        "contact@excellent.engineering",
      );
    });

    test("has the header with the logo and the language button", async ({
      page,
    }) => {
      await expect(
        page.getByText("ClassMosaic", { exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "English" })).toBeVisible();
      await expect(signInButton(page)).toBeVisible();
      await expect(userMenu(page)).toHaveCount(0);
    });

    test("draws the page title as a paragraph, not as a heading (known quirk?)", async ({
      page,
    }) => {
      const title = pageTitle(page, "Impressum");

      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(0);
      await expect(page.getByRole("heading")).toHaveCount(4);
      expect(await title.evaluate((element) => element.tagName)).toBe("P");
    });

    test("shows the tab bar of the application with no tab selected (known quirk?)", async ({
      page,
    }) => {
      await expect(tabs(page)).toHaveText(["Home", "Classes", "Tasks"]);
      await expect(tabs(page).nth(0)).toHaveAttribute("href", "/");
      await expect(tabs(page).nth(1)).toHaveAttribute("href", "/class");
      await expect(tabs(page).nth(2)).toHaveAttribute("href", "/task");
      await expect(page.locator("[role=tab][aria-selected=true]")).toHaveCount(
        0,
      );
      await expect(page.getByRole("tab", { name: "Users" })).toHaveCount(0);
    });
  });

  test("gives an admin the Users tab and the user menu", async ({
    page,
    context,
    baseURL,
  }) => {
    await useAdminUser(context);
    await openImprint(page, baseURL!);

    await expect(tabs(page)).toHaveText(["Home", "Users", "Classes", "Tasks"]);
    await expect(page.getByRole("tab", { name: "Users" })).toHaveAttribute(
      "href",
      "/user",
    );
    await expect(userMenu(page)).toBeVisible();
    await expect(signInButton(page)).toHaveCount(0);
    await expect(page.locator("[role=tab][aria-selected=true]")).toHaveCount(0);
  });

  test.describe("in French", () => {
    test("follows the language in the section titles and the translated texts", async ({
      page,
      baseURL,
    }) => {
      await openImprint(page, baseURL!);
      await chooseFrench(page);

      await expect(sections(page)).toHaveText(sectionNames.fr);
      await expect(sectionBlock(page, 1)).toContainText("Pr. Engin Bumbacher");
      await expect(sectionBlock(page, 1).getByRole("link")).toHaveText(
        /^Profil/,
      );
      await expect(sectionBlock(page, 2)).toHaveText(
        "Amazon Web Services, Inc. - Région Zurich",
      );
      await expect(pageTitle(page, "Impressum")).toHaveCount(1);
      await expect(page).toHaveTitle(/ - Impressum$/);
    });

    test("translates the country in both blocks which share its message", async ({
      page,
      baseURL,
    }) => {
      await openImprint(page, baseURL!);
      await expect(page.getByText("Switzerland")).toHaveCount(2);

      await chooseFrench(page);

      await expect(page.getByText("Suisse")).toHaveCount(2);
      await expect(page.getByText("Switzerland")).toHaveCount(0);
    });

    test("keeps the names and addresses which are written into the page", async ({
      page,
      baseURL,
    }) => {
      await openImprint(page, baseURL!);
      await chooseFrench(page);

      await expect(sectionBlock(page, 0)).toContainText("Avenue de Cour 33");
      await expect(sectionBlock(page, 3)).toContainText("Anansi Solutions SA");
      await expect(sectionBlock(page, 3)).toContainText("Av. Reller 32");
    });
  });
});
