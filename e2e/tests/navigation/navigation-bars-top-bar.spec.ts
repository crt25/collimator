import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  closeStudents,
  getLesson,
  joinAsStudent,
} from "../task/solve-submit-helpers";
import { readTabs, tabLines, tabList, trail } from "./navigation-bars-helpers";

const imprint = "/impressum";
const all = [
  "Home -> /",
  "Users -> /user",
  "Classes -> /class",
  "Tasks -> /task",
];

test.describe("the top bar of the imprint, for an admin", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows Home, Users, Classes and Tasks in this order, each leading to its page", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${imprint}`);

    await expect(tabList(page)).toHaveCount(4);
    expect(await tabLines(page)).toEqual(all);
    for (const tab of ["Home", "Users", "Classes", "Tasks"]) {
      await expect(
        page.getByRole("tab", { name: tab, exact: true }).locator("svg"),
      ).toHaveCount(1);
    }
  });

  test("marks no tab as selected, as the imprint is none of the four pages", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${imprint}`);
    await expect(tabList(page)).toHaveCount(4);

    for (const tab of await readTabs(page)) {
      expect(tab.selected, tab.name).toBe("false");
    }
    await expect(page.getByRole("tab", { selected: true })).toHaveCount(0);
  });

  test("marks no tab as selected for a query on the imprint either, and still draws four tabs", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${imprint}?x=1`);

    await expect(tabList(page)).toHaveCount(4);
    await expect(page.getByRole("tab", { selected: true })).toHaveCount(0);
  });

  for (const [tab, path, crumb] of [
    ["Classes", "/class", "Classes"],
    ["Tasks", "/task", "Tasks"],
    ["Users", "/user", "Users"],
  ]) {
    test(`leads to ${path} when the ${tab} tab is clicked`, async ({
      page,
      baseURL,
    }) => {
      await page.goto(`${baseURL}${imprint}`);
      await expect(tabList(page)).toHaveCount(4);

      await page.getByRole("tab", { name: tab, exact: true }).click();

      await page.waitForURL(`${baseURL}${path}`);
      await expect(
        trail(page).getByRole("link", { name: crumb, exact: true }),
      ).toBeVisible();
      await expect(tabList(page)).toHaveCount(0);
    });
  }

  test("leads to the dashboard when the Home tab is clicked", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${imprint}`);
    await expect(tabList(page)).toHaveCount(4);

    await page.getByRole("tab", { name: "Home", exact: true }).click();

    await page.waitForURL(`${baseURL}/`);
    await expect(page).toHaveTitle("ClassMosaic - Admin Dashboard");
  });

  test("adds one history entry for one click, so that one step back returns to the imprint", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${imprint}`);
    await expect(tabList(page)).toHaveCount(4);
    await page.getByRole("tab", { name: "Classes", exact: true }).click();
    await page.waitForURL(`${baseURL}/class`);

    await page.goBack();

    await page.waitForURL(`${baseURL}${imprint}`);
    await expect(tabList(page)).toHaveCount(4);
  });
});

test.describe("the top bar of the imprint, for people who are not admins", () => {
  test("leaves out the Users tab for a visitor who is not signed in", async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();

      await page.goto(`${baseURL}${imprint}`);

      await expect(tabList(page)).toHaveCount(3);
      expect(await tabLines(page)).toEqual([
        "Home -> /",
        "Classes -> /class",
        "Tasks -> /task",
      ]);
      await expect(page.getByRole("tab", { name: "Users" })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("leaves out the Users tab for an anonymous student", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    try {
      await page.goto(`${baseURL}${imprint}`);

      await expect(tabList(page)).toHaveCount(3);
      expect(await tabLines(page)).toEqual([
        "Home -> /",
        "Classes -> /class",
        "Tasks -> /task",
      ]);
    } finally {
      await closeStudents();
    }
  });
});
