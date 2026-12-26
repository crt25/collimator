import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  allTabs,
  breadcrumb,
  makeClass,
  makeLesson,
  pageOf,
  tabTrigger,
} from "./class-actions-helpers";

const lessonPages = ["detail", "progress", "task"];

test.describe("the class crumbs of the pages of a lesson", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  for (const which of lessonPages) {
    test(`shows the Lessons crumb and the crumb of the lesson, and no tabs, on the ${which} page of a lesson`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const klass = await makeClass(request, apiURL);
      const lesson = await makeLesson(request, apiURL, klass.id);

      await page.goto(
        `${baseURL}${pageOf(klass.id, `session/${lesson.sessionId}/${which}`)}`,
      );

      const crumbs = breadcrumb(page);
      await expect(
        crumbs.getByRole("link", { name: "Lessons", exact: true }),
      ).toHaveCount(1, { timeout: 20_000 });
      await expect(
        crumbs.getByRole("link", { name: "Lessons", exact: true }),
      ).toHaveAttribute("href", pageOf(klass.id, "session"));
      await expect(
        crumbs.getByRole("link", { name: lesson.title, exact: true }),
      ).toHaveAttribute(
        "href",
        pageOf(klass.id, `session/${lesson.sessionId}/progress`),
      );
      // the other two tabs are no crumbs and there is no tab bar
      await expect(
        crumbs.getByRole("link", { name: "Class Details", exact: true }),
      ).toHaveCount(0);
      await expect(
        crumbs.getByRole("link", { name: "Students", exact: true }),
      ).toHaveCount(0);
      await expect(allTabs(page)).toHaveCount(0);
      await expect(tabTrigger(page, "session")).toHaveCount(0);
      await expect(page.getByRole("tab", { name: "Lessons" })).toHaveCount(0);
    });
  }

  test("leads to the progress page of the lesson when the crumb of the lesson is clicked", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    const lesson = await makeLesson(request, apiURL, klass.id);
    await page.goto(
      `${baseURL}${pageOf(klass.id, `session/${lesson.sessionId}/detail`)}`,
    );
    const crumb = breadcrumb(page).getByRole("link", {
      name: lesson.title,
      exact: true,
    });
    await expect(crumb).toBeVisible({ timeout: 20_000 });

    await crumb.click();

    await page.waitForURL(
      `${baseURL}${pageOf(klass.id, `session/${lesson.sessionId}/progress`)}`,
    );
  });

  test("leads to the list of lessons of the class when the Lessons crumb is clicked", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    const lesson = await makeLesson(request, apiURL, klass.id);
    await page.goto(
      `${baseURL}${pageOf(klass.id, `session/${lesson.sessionId}/detail`)}`,
    );
    const crumb = breadcrumb(page).getByRole("link", {
      name: "Lessons",
      exact: true,
    });
    await expect(crumb).toBeVisible({ timeout: 20_000 });

    await crumb.click();

    await page.waitForURL(`${baseURL}${pageOf(klass.id, "session")}`);
    await expect(tabTrigger(page, "session")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByTestId("session-list")).toBeVisible();
  });
});
