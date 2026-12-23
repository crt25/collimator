import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  answerWith,
  breadcrumb,
  chooseFrench,
  connectivityText,
  createCreateSetup,
  CreateSetup,
  createRoute,
  expectNotShown,
  genericLoadText,
  openCreateForm,
  openList,
  pushRoute,
  spinner,
  tab,
} from "./session-create-helpers";

test.describe("/class/{id}/session/create page", () => {
  let setup: CreateSetup;

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    setup = await createCreateSetup(request, apiURL);
  });

  test("shows the heading, the form, the class in the breadcrumb and the tabs of the class", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreateForm(page, baseURL!, setup.classId);

    await expect(form.form).toBeVisible();
    await expect(
      page.getByRole("paragraph").filter({ hasText: /^Create Lesson$/ }),
    ).toHaveCount(1);
    await expect(page).toHaveTitle(/^\S+ - Create Lesson$/);
    await expect(form.submitButton).toHaveValue("Create Lesson");
    await expect(breadcrumb(page).getByRole("listitem").last()).toHaveText(
      setup.className,
    );
    await expect(breadcrumb(page).getByRole("link").last()).toHaveAttribute(
      "href",
      `/class/${setup.classId}/detail`,
    );
    await expect(tab(page, "Class Details")).toHaveAttribute(
      "data-value",
      `/class/${setup.classId}/detail`,
    );
    await expect(tab(page, "Lessons")).toHaveAttribute(
      "data-value",
      `/class/${setup.classId}/session`,
    );
    await expect(tab(page, "Students")).toHaveAttribute(
      "data-value",
      `/class/${setup.classId}/students`,
    );
    await expect(tab(page, "Lessons")).toHaveAttribute("aria-selected", "true");
  });

  test("shows the heading and the submit button in French after the language was changed", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreateForm(page, baseURL!, setup.classId);

    await chooseFrench(page);

    await expect(
      page.getByRole("paragraph").filter({ hasText: /^Créer une leçon$/ }),
    ).toHaveCount(1);
    await expect(page).toHaveTitle(/^\S+ - Créer une leçon$/);
    await expect(form.submitButton).toHaveValue("Créer une leçon");
  });

  test("shows the load error and no form for a class which does not exist", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${createRoute(999999999)}`);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expectNotShown(page.getByTestId("session-form"));
    await expectNotShown(spinner(page));
  });

  test("shows the network message and no form when the class cannot be reached", async ({
    page,
    baseURL,
  }) => {
    await answerWith(page, "GET", `/api/v0/classes/${setup.classId}`, "abort");
    await page.goto(`${baseURL}/class/${setup.classId}/session`);

    await pushRoute(page, createRoute(setup.classId));

    await expect(page.getByText(connectivityText)).toBeVisible();
    await expect(page).toHaveURL(`${baseURL}${createRoute(setup.classId)}`);
    await expectNotShown(page.getByText(genericLoadText));
    await expectNotShown(page.getByTestId("session-form"));
  });

  test("keeps the spinner for a class id that is not a number, with no error and no form (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await openList(page, baseURL!, setup.classId);

    await pushRoute(page, createRoute("abc"));

    await expect(page).toHaveURL(`${baseURL}${createRoute("abc")}`);
    await expect(spinner(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(spinner(page)).toBeVisible();
    await expectNotShown(page.getByText(genericLoadText));
    await expectNotShown(page.getByTestId("session-form"));
  });

  test("opens the class whose number starts a class id with trailing characters (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await openList(page, baseURL!, setup.classId);

    await pushRoute(page, createRoute(`${setup.classId}abc`));

    await expect(page).toHaveURL(
      `${baseURL}${createRoute(`${setup.classId}abc`)}`,
    );
    await expect(page.getByTestId("session-form")).toBeVisible();
    await expect(breadcrumb(page).getByRole("listitem").last()).toHaveText(
      setup.className,
    );
  });
});
