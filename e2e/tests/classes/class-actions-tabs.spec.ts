import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  allTabs,
  chooseFrench,
  classPages,
  classPath,
  expectActiveTab,
  expectContentOf,
  holdAnswer,
  makeClass,
  openClassPage,
  pageOf,
  tabNames,
  tabTrigger,
  trigger,
} from "./class-actions-helpers";

test.describe("the tabs of a class", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows Class Details, Lessons and Students in this order", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);

    await openClassPage(page, baseURL!, klass.id, "detail");

    await expect(allTabs(page)).toHaveCount(3);
    await expect(allTabs(page)).toHaveText([
      "Class Details",
      "Lessons",
      "Students",
    ]);
    await expect(page.getByRole("tab")).toHaveCount(3);
  });

  test("points each tab at its own page of the class", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    const other = await makeClass(request, apiURL);

    await openClassPage(page, baseURL!, klass.id, "detail");

    for (const which of classPages) {
      await expect(tabTrigger(page, which)).toHaveAttribute(
        "href",
        pageOf(klass.id, which),
      );
    }
    await expect(page.locator(`a[href*='/class/${other.id}/']`)).toHaveCount(0);
  });

  for (const which of classPages) {
    test(`selects the ${tabNames[which]} tab only on the ${which} page`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const klass = await makeClass(request, apiURL);

      await openClassPage(page, baseURL!, klass.id, which);

      await expectActiveTab(page, which);
      await expect(tabTrigger(page, which)).toHaveText(tabNames[which]);
      await expect(tabTrigger(page, which)).toHaveAttribute(
        "data-selected",
        "",
      );
    });
  }

  for (const [from, to] of [
    ["detail", "session"],
    ["session", "students"],
    ["students", "detail"],
  ] as const) {
    test(`opens the ${to} page and moves the selection when the tab is clicked on the ${from} page`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const klass = await makeClass(request, apiURL);
      await openClassPage(page, baseURL!, klass.id, from);
      await expectContentOf(page, from);

      await tabTrigger(page, to).click();

      await page.waitForURL(`${baseURL}${pageOf(klass.id, to)}`);
      await expectActiveTab(page, to);
      await expectContentOf(page, to);
      await expect(trigger(page, klass.id)).toBeVisible();
    });
  }

  test("keeps the page when the tab of the page is clicked", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    await openClassPage(page, baseURL!, klass.id, "detail");
    await expectContentOf(page, "detail");
    await page.getByTestId("class-form").waitFor();

    await tabTrigger(page, "detail").click();

    await expect(page).toHaveURL(`${baseURL}${pageOf(klass.id, "detail")}`);
    await expectActiveTab(page, "detail");
    await expectContentOf(page, "detail");
  });

  test("adds one entry to the history for a click, so that Back returns to the page before", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    await openClassPage(page, baseURL!, klass.id, "detail");
    await tabTrigger(page, "students").click();
    await page.waitForURL(`${baseURL}${pageOf(klass.id, "students")}`);
    await expectContentOf(page, "students");

    await page.goBack();

    await page.waitForURL(`${baseURL}${pageOf(klass.id, "detail")}`);
    await expectActiveTab(page, "detail");
    await expectContentOf(page, "detail");
  });

  test("keeps the Lessons tab selected on the page which creates a lesson", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);

    await page.goto(`${baseURL}${pageOf(klass.id, "session/create")}`);
    await expect(tabTrigger(page, "session")).toBeVisible({ timeout: 20_000 });

    await expectActiveTab(page, "session");
  });

  test("leaves the page which creates a lesson through a tab", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    await page.goto(`${baseURL}${pageOf(klass.id, "session/create")}`);
    // the links are right only when the class has arrived
    await expect(tabTrigger(page, "students")).toHaveAttribute(
      "href",
      pageOf(klass.id, "students"),
      { timeout: 20_000 },
    );

    await tabTrigger(page, "students").click();

    await page.waitForURL(`${baseURL}${pageOf(klass.id, "students")}`);
    await expectActiveTab(page, "students");
    await expectContentOf(page, "students");
  });

  test("selects the tab of the page although the address has a query", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);

    await page.goto(`${baseURL}${pageOf(klass.id, "students")}?x=1`);
    await expect(trigger(page, klass.id)).toBeVisible({ timeout: 20_000 });

    await expectActiveTab(page, "students");
  });

  test("shows the names of the tabs in French", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    await openClassPage(page, baseURL!, klass.id, "detail");

    await chooseFrench(page);

    await expect(allTabs(page)).toHaveText([
      "Détails de la classe",
      "Leçons",
      "Élèves",
    ]);
  });

  test("draws the tab links with an undefined class while the class is loading on the page which creates a lesson (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    const held = await holdAnswer(page, "GET", classPath(klass.id));

    await page.goto(`${baseURL}${pageOf(klass.id, "session/create")}`);
    await expect.poll(() => held.seen()).toBeGreaterThan(0);

    // the tabs are drawn before the class has arrived, from an id which is not known yet
    for (const which of classPages) {
      await expect(tabTrigger(page, which)).toHaveAttribute(
        "href",
        `/class/undefined/${which}`,
      );
    }

    held.release();

    for (const which of classPages) {
      await expect(tabTrigger(page, which)).toHaveAttribute(
        "href",
        pageOf(klass.id, which),
      );
    }
  });

  test("leads to a page of the class undefined when a tab is clicked while the class is loading on the page which creates a lesson (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    const held = await holdAnswer(page, "GET", classPath(klass.id));
    await page.goto(`${baseURL}${pageOf(klass.id, "session/create")}`);
    await expect.poll(() => held.seen()).toBeGreaterThan(0);

    await tabTrigger(page, "students").click();

    await page.waitForURL(`${baseURL}/class/undefined/students`);
    held.release();
    // no class is behind this address: the page of the students does not come
    await expect(trigger(page, klass.id)).toHaveCount(0);
    await expect(page.getByText(klass.name)).toHaveCount(0);
  });
});
