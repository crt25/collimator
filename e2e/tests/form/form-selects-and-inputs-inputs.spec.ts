import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  allBadges,
  chooseFrench,
  classNameBadge,
  createLessonClass,
  createStoredAccount,
  createStoredClass,
  createStoredLesson,
  createStoredTasks,
  descriptionRequired,
  fieldOf,
  nameRequired,
  openClassCreate,
  openClassDetail,
  openLessonCreate,
  openLessonDetail,
  openUserDetail,
  uniqueClassName,
  unique,
} from "./form-selects-and-inputs-helpers";

test.describe("text inputs of the forms", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("show their label and keep what is typed until it is cleared", async ({
    page,
    baseURL,
  }) => {
    const form = await openClassCreate(page, baseURL!);
    const label = form.getForm().locator("label").filter({ hasText: /^Name/ });
    const name = uniqueClassName();

    await expect(label).toHaveText("Name");
    await expect(form.inputs.className).toHaveValue("");

    await form.inputs.className.fill(name);
    await expect(form.inputs.className).toHaveValue(name);
    await expect(label).toHaveText("Name");

    await form.inputs.className.fill("");
    await expect(form.inputs.className).toHaveValue("");
  });

  test("show an error text under the input, mark it invalid and take both away when it is valid", async ({
    page,
    baseURL,
  }) => {
    const form = await openClassCreate(page, baseURL!);
    const field = fieldOf(form.getForm(), "name");
    await expect(form.inputs.className).not.toHaveAttribute(
      "aria-invalid",
      "true",
    );

    await form.submitButton.click();

    await expect(field.locator('[data-part="error-text"]')).toHaveText(
      nameRequired,
    );
    await expect(form.inputs.className).toHaveAttribute("aria-invalid", "true");

    await form.inputs.className.fill(uniqueClassName());

    await expect(field.locator('[data-part="error-text"]')).toHaveCount(0);
    await expect(form.inputs.className).not.toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  test("of a stored class are marked edited only when their text differs from the stored one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueClassName();
    const classId = await createStoredClass(request, apiURL, name);
    const form = await openClassDetail(page, baseURL!, classId);
    await expect(form.inputs.className).toHaveValue(name);
    await expect(classNameBadge(form)).toHaveCount(0);

    await form.inputs.className.fill(`${name} changed`);

    await expect(classNameBadge(form)).toHaveCount(1);
    await expect(allBadges(form.getForm())).toHaveCount(1);

    await form.inputs.className.fill(name);

    await expect(classNameBadge(form)).toHaveCount(0);
    await expect(allBadges(form.getForm())).toHaveCount(0);
  });

  test("of a user show the identifier read-only, empty for a new user and without a mark", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    const form = await openUserDetail(page, baseURL!, user.id);
    await expect(form.inputs.name).toHaveValue(user.name!);
    const label = form.form
      .locator("label")
      .filter({ hasText: "OpenID Connect Identifier" });

    await expect(label).toHaveCount(1);
    await expect(form.inputs.oidcSub).toBeDisabled();
    await expect(form.inputs.oidcSub).toHaveValue("");
    await expect(label.getByText("Edited")).toHaveCount(0);

    await form.inputs.name.fill(`${user.name} changed`);

    await expect(allBadges(form.form)).toHaveCount(1);
    await expect(label.getByText("Edited")).toHaveCount(0);
    await expect(form.inputs.oidcSub).toHaveValue("");
  });

  test("of the list show the search symbol and the placeholder, filter the rows and give them back when cleared", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const token = unique("fsi").replace(" ", "-");
    const alpha = await createStoredAccount(request, apiURL, {
      name: `${token} alpha`,
    });
    const beta = await createStoredAccount(request, apiURL, {
      name: `${token} beta`,
    });
    await page.goto(`${baseURL}/user`);
    const search = page.getByTestId("table-search-input");
    const rows = page.getByTestId(/^user-\d+-name$/);
    await expect(rows.first()).toBeVisible();
    const before = await rows.count();

    await expect(search).toHaveAttribute("placeholder", "Search");
    await expect(search.locator("xpath=..").locator("svg")).toHaveCount(1);
    await expect(search).toHaveValue("");

    await search.fill(`${token} alpha`);

    await expect(search).toHaveValue(`${token} alpha`);
    await expect(rows).toHaveCount(1);
    await expect(page.getByTestId(`user-${alpha.id}-name`)).toBeVisible();
    await expect(page.getByTestId(`user-${beta.id}-name`)).toHaveCount(0);

    await search.fill(token);
    await expect(rows).toHaveCount(2);

    await search.fill("");
    await expect(rows).toHaveCount(before);
  });

  test("of the class list filter by the name whatever the case", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const token = unique("fsiclass").replace(" ", "");
    const wanted = await createStoredClass(request, apiURL, `${token} Physics`);
    const other = await createStoredClass(request, apiURL, `${token} Art`);
    await page.goto(`${baseURL}/class`);
    const search = page.getByTestId("table-search-input");
    await expect(search.locator("xpath=..").locator("svg")).toHaveCount(1);

    await search.fill(`${token.toUpperCase()} pHYSICS`);

    await expect(page.getByTestId(/^class-\d+-name$/)).toHaveCount(1);
    await expect(page.getByTestId(`class-${wanted}-name`)).toBeVisible();
    await expect(page.getByTestId(`class-${other}-name`)).toHaveCount(0);

    await search.fill(token.toLowerCase());
    await expect(page.getByTestId(/^class-\d+-name$/)).toHaveCount(2);
  });

  test("of the text area show the label, keep the line break and show an error text under it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createLessonClass(request, apiURL, unique("fsi c"));
    await createStoredTasks(request, apiURL, [unique("fsi t")]);
    const form = await openLessonCreate(page, baseURL!, classId);
    const label = form.form
      .locator("label")
      .filter({ hasText: /^Description/ });

    await expect(label).toHaveText("Description");

    await form.inputs.title.fill(unique("fsi lesson"));
    await form.inputs.description.fill("first line\nsecond line");
    await expect(form.inputs.description).toHaveValue(
      "first line\nsecond line",
    );

    await form.inputs.description.fill("");
    await form.submitButton.click();

    const error = form.inputs.description.locator(
      'xpath=following-sibling::*[@data-part="error-text"]',
    );
    await expect(error).toHaveText(descriptionRequired);
    await expect(form.inputs.description).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  test("of the text area is marked edited on a change and clean when the text is restored", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createLessonClass(request, apiURL, unique("fsi c"));
    const lesson = await createStoredLesson(request, apiURL, {
      classId,
      title: unique("fsi lesson"),
      description: "stored text",
    });
    const form = await openLessonDetail(page, baseURL!, lesson);
    await expect(form.inputs.description).toHaveValue("stored text");
    await expect(form.badge("description")).toHaveCount(0);

    await form.inputs.description.fill("changed text");

    await expect(form.badge("description")).toHaveCount(1);
    await expect(form.allBadges).toHaveCount(1);

    await form.inputs.description.fill("stored text");

    await expect(form.badge("description")).toHaveCount(0);
    await expect(form.allBadges).toHaveCount(0);
  });

  test("show the mark in the language of the header", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createLessonClass(request, apiURL, unique("fsi c"));
    const lesson = await createStoredLesson(request, apiURL, {
      classId,
      title: unique("fsi lesson"),
    });
    const form = await openLessonDetail(page, baseURL!, lesson);
    await chooseFrench(page);

    await form.inputs.title.fill(`${lesson.title} changed`);

    await expect(form.form.getByText("Modifié", { exact: true })).toHaveCount(
      1,
    );
    await expect(form.allBadges).toHaveCount(0);
    await expect(
      form.form
        .locator("label")
        .filter({ hasText: /^Titre/ })
        .getByText("Modifié", { exact: true }),
    ).toHaveCount(1);
  });
});
