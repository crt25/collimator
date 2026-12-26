import { Locator, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { makeClass } from "../classes/class-actions-helpers";
import {
  boxOf,
  chooseFrench,
  footerLinks,
  footerRoot,
  pageTitle,
  styleOf,
} from "./page-layout-and-imprint-helpers";

const breadcrumb = (page: Page): Locator =>
  page.getByRole("navigation", { name: "breadcrumb" });

const pages = [
  { path: "/class", title: "Classes", heading: "Class Manager" },
  { path: "/task", title: "Tasks", heading: "Task Bank" },
  { path: "/user", title: "Users", heading: "User Manager" },
];

test.describe("the frame of a page", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("puts the header, the breadcrumbs, the heading, the content and the footer in this order", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await makeClass(request, apiURL, "frame class");
    await page.goto(`${baseURL}/class`);
    await expect(pageTitle(page, "Class Manager")).toBeVisible();
    await expect(page.getByTestId("class-list")).toBeVisible();

    const tops = [
      await boxOf(page.locator("header")),
      await boxOf(breadcrumb(page)),
      await boxOf(pageTitle(page, "Class Manager")),
      await boxOf(page.getByTestId("class-list")),
      await boxOf(footerRoot(page)),
    ].map((box) => box.y);

    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    expect(new Set(tops).size).toBe(tops.length);
  });

  for (const { path, title, heading } of pages) {
    test(`names the tab ${title} and the page ${heading} on ${path}`, async ({
      page,
      baseURL,
    }) => {
      await page.goto(`${baseURL}${path}`);

      await expect(pageTitle(page, heading)).toHaveCount(1);
      await expect(page).toHaveTitle(new RegExp(` - ${title}$`));
      await expect(pageTitle(page, title)).toHaveCount(0);
    });
  }

  for (const { path, name } of [
    { path: "/class/create", name: "Create Class" },
    { path: "/task/create", name: "Create Task" },
    { path: "/user/create", name: "Create User" },
  ]) {
    test(`names the tab and the page alike on ${path}`, async ({
      page,
      baseURL,
    }) => {
      await page.goto(`${baseURL}${path}`);

      await expect(pageTitle(page, name)).toHaveCount(1);
      await expect(page).toHaveTitle(new RegExp(` - ${name}$`));
    });
  }

  test("shows the admin dashboard on the home page, with no breadcrumbs", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/`);

    await expect(pageTitle(page, "Admin Dashboard")).toHaveCount(1);
    await expect(page).toHaveTitle(/ - Admin Dashboard$/);
    await expect(
      page.getByText(
        "Welcome to the Admin Dashboard of ClassMosaic. Edit classes, tasks, or manage user profiles.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(breadcrumb(page)).toHaveCount(0);
  });

  test("shows the description under the title, in a smaller size", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class`);
    const title = pageTitle(page, "Class Manager");
    const description = pageTitle(page, /^This page displays the classes/);
    await expect(description).toHaveCount(1);

    const titleStyle = await styleOf(title, ["font-size", "font-weight"]);
    const descriptionStyle = await styleOf(description, [
      "font-size",
      "font-weight",
    ]);
    const bodyStyle = await styleOf(page.locator("body"), ["font-size"]);

    expect(Number.parseFloat(titleStyle["font-size"])).toBe(24);
    expect(Number.parseFloat(descriptionStyle["font-size"])).toBe(18);
    expect(Number.parseFloat(bodyStyle["font-size"])).toBeLessThan(18);
    // both are of normal weight: only the size sets the description apart
    expect(descriptionStyle["font-weight"]).toBe("400");
    expect(titleStyle["font-weight"]).toBe("400");
    expect((await boxOf(description)).y).toBeGreaterThan(
      (await boxOf(title)).y + (await boxOf(title)).height,
    );
  });

  test("shows the title alone when the page has no description", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class/create`);
    const title = pageTitle(page, "Create Class");
    await expect(title).toHaveCount(1);

    await expect(title.locator("xpath=..").getByRole("paragraph")).toHaveCount(
      1,
    );
    await expect(title.locator("xpath=following-sibling::*")).toHaveCount(0);
  });

  test("leads from the home page through the tab to the class", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "crumb class");
    await page.goto(`${baseURL}/class`);

    await expect(breadcrumb(page).getByRole("listitem")).toHaveText([
      "Home",
      "Classes",
    ]);
    await expect(
      breadcrumb(page).getByRole("link", { name: "Home" }),
    ).toHaveAttribute("href", "/");
    await expect(
      breadcrumb(page).getByRole("link", { name: "Classes" }),
    ).toHaveAttribute("href", "/class");

    await page.goto(`${baseURL}/class/${klass.id}/session/create`);

    await expect(breadcrumb(page).getByRole("listitem")).toHaveText([
      "Home",
      "Classes",
      klass.name,
    ]);
    await expect(
      breadcrumb(page).getByRole("link", { name: klass.name }),
    ).toHaveAttribute("href", `/class/${klass.id}/detail`);
  });

  test("draws the title as a paragraph, not as a heading (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class`);
    const title = pageTitle(page, "Class Manager");
    await expect(title).toHaveCount(1);

    await expect(page.getByRole("heading")).toHaveCount(0);
    expect(await title.evaluate((element) => element.tagName)).toBe("P");
  });

  test("follows the language in the heading, the description and the footer", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class`);
    await expect(pageTitle(page, "Class Manager")).toHaveCount(1);

    await chooseFrench(page);

    await expect(pageTitle(page, "Gestion des classes")).toHaveCount(1);
    await expect(pageTitle(page, "Class Manager")).toHaveCount(0);
    await expect(
      pageTitle(page, /^Cette page affiche les classes/),
    ).toHaveCount(1);
    await expect(page).toHaveTitle(/ - Gestion des classes$/);
    await expect(footerLinks(page).nth(1)).toHaveText("Mentions légales");
  });
});
