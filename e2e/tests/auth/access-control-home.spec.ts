import { expect, test } from "../../helpers";
import {
  adminHomeHeading,
  chooseFrench,
  frenchMessages,
  heading,
  homeCard,
  pageHeadings,
  seedAdminOnce,
  seedTeacherOnce,
  teacherHomeHeading,
} from "./access-control-helpers";

const adminText =
  "Welcome to the Admin Dashboard of ClassMosaic. Edit classes, tasks, or manage user profiles.";
const teacherText = "Welcome to the Teacher Dashboard of ClassMosaic.";

const cards = {
  "/class": ["Classes", "Manage your classes and students."],
  "/task": ["Tasks", "Create and manage tasks for your classes."],
  "/user": ["Users", "Manage user accounts and permissions."],
} as const;

test.describe("the home page of an admin", () => {
  test.beforeEach(async ({ context }) => {
    await seedAdminOnce(context);
  });

  test("shows the admin headline and text, and the cards of classes, tasks and users", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/`);

    await expect(adminHomeHeading(page)).toBeVisible();
    await expect(page.getByText(adminText, { exact: true })).toBeVisible();
    await expect(teacherHomeHeading(page)).toHaveCount(0);
    for (const [route, [name, description]] of Object.entries(cards)) {
      const card = homeCard(page, route, name);
      await expect(card).toHaveCount(1);
      await expect(card).toContainText(description);
    }
  });

  test("leads to the list of each card", async ({ page, baseURL }) => {
    for (const [route, [name]] of Object.entries(cards)) {
      await page.goto(`${baseURL}/`);
      await homeCard(page, route, name).click();

      await page.waitForURL(`${baseURL}${route}`);
      await expect(
        heading(page, pageHeadings[route as keyof typeof pageHeadings]),
      ).toBeVisible();
    }
  });

  test("is written in French when the language is French, with the texts of the translation", async ({
    page,
    baseURL,
  }) => {
    const french = frenchMessages();
    await page.goto(`${baseURL}/`);
    await expect(adminHomeHeading(page)).toBeVisible();

    await chooseFrench(page);

    await expect(
      page.getByText(french["Home.adminHeader"].message, { exact: true }),
    ).toBeVisible();
    await expect(adminHomeHeading(page)).toHaveCount(0);
    await expect(
      page.getByText(french["Home.adminDescription"].message, { exact: true }),
    ).toBeVisible();
    for (const [route, id] of [
      ["/class", "Home.classes"],
      ["/task", "Home.tasks"],
      ["/user", "Home.users"],
    ]) {
      await expect(
        homeCard(page, route, french[id].message).first(),
      ).toBeVisible();
    }
    await expect(
      page.getByText(french["Home.usersDescription"].message),
    ).toBeVisible();
  });
});

test.describe("the home page of a teacher", () => {
  test.beforeEach(async ({ context }) => {
    await seedTeacherOnce(context);
  });

  test("shows the teacher headline and text, and the cards of classes and tasks only", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/`);

    await expect(teacherHomeHeading(page)).toBeVisible();
    await expect(page.getByText(teacherText, { exact: true })).toBeVisible();
    await expect(adminHomeHeading(page)).toHaveCount(0);
    for (const route of ["/class", "/task"] as const) {
      await expect(homeCard(page, route, cards[route][0])).toHaveCount(1);
    }
    await expect(homeCard(page, "/user", "Users")).toHaveCount(0);
    await expect(page.getByText(cards["/user"][1])).toHaveCount(0);
  });

  test("leads to the class list and the task bank from the two cards", async ({
    page,
    baseURL,
  }) => {
    for (const route of ["/class", "/task"] as const) {
      await page.goto(`${baseURL}/`);
      await homeCard(page, route, cards[route][0]).click();

      await page.waitForURL(`${baseURL}${route}`);
      await expect(heading(page, pageHeadings[route])).toBeVisible();
    }
  });
});
