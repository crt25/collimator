import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  answerWith,
  blockExternalHosts,
  chooseFrench,
  classesPath,
  connectivityText,
  createButton,
  createStoredClass,
  detailsButton,
  emptyText,
  expectNotShown,
  fakeClass,
  focusUntil,
  genericLoadText,
  header,
  holdAnswer,
  jsonAnswer,
  mockClassList,
  nameCells,
  routeRealClasses,
  searchBox,
  spinner,
  uniqueName,
} from "./class-list-helpers";

test.describe("/class while the list is empty, loading or failing", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the empty message instead of a table and a search box, but keeps the create button", async ({
    page,
    baseURL,
  }) => {
    await mockClassList(page, []);

    await page.goto(`${baseURL}/class`);

    await expect(page.getByTestId("empty-state-content")).toHaveText(emptyText);
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(searchBox(page)).toHaveCount(0);
    await expect(createButton(page)).toBeVisible();
  });

  test("shows a spinner and the create button, but no table, while the list is loading, then the rows", async ({
    page,
    baseURL,
  }) => {
    const classes = [fakeClass("Alpha"), fakeClass("Beta")];
    let open = (): void => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    await mockClassList(page, classes, gate);

    await page.goto(`${baseURL}/class`);

    await expect(spinner(page)).toBeVisible();
    await expect(createButton(page)).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await expectNotShown(page.getByTestId("empty-state-content"));

    open();

    await expect(nameCells(page)).toHaveText(["Alpha", "Beta"]);
    await expect(spinner(page)).toHaveCount(0);
  });

  for (const status of [500, 403]) {
    test(`shows the general error, no table and the create button when the list is refused with ${status}`, async ({
      page,
      baseURL,
    }) => {
      await answerWith(page, "GET", classesPath, jsonAnswer(status));

      await page.goto(`${baseURL}/class`);

      await expect(page.getByText(genericLoadText).first()).toBeVisible();
      await expect(page.getByRole("table")).toHaveCount(0);
      await expectNotShown(page.getByTestId("empty-state-content"));
      await expect(createButton(page)).toBeVisible();
    });
  }

  test("shows the network message and the create button when the server cannot be reached", async ({
    page,
    baseURL,
  }) => {
    await answerWith(page, "GET", classesPath, "abort");

    await page.goto(`${baseURL}/class`);

    await expect(page.getByText(connectivityText).first()).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(createButton(page)).toBeVisible();
  });

  test("signs the user out when the list is refused with 401", async ({
    page,
    baseURL,
  }) => {
    await blockExternalHosts(page);
    await answerWith(page, "GET", classesPath, jsonAnswer(401));
    const signOut = page.waitForRequest(
      (request) =>
        new URL(request.url()).pathname.replace(/\/$/, "") === "/logout",
    );

    await page.goto(`${baseURL}/class`);

    await signOut;
    await page.waitForURL(
      (url) => url.pathname.replace(/\/$/, "") === "/login",
    );
  });

  test("keeps the rows, the search and the sort when a later request for the list fails", async ({
    page,
    baseURL,
  }) => {
    const list = await mockClassList(page, [
      fakeClass("Group B"),
      fakeClass("Group A"),
      fakeClass("Other"),
    ]);
    await page.goto(`${baseURL}/class`);
    await expect(nameCells(page)).toHaveCount(3);
    await searchBox(page).fill("group");
    await header(page, "Name").click();
    await expect(nameCells(page)).toHaveText(["Group A", "Group B"]);
    list.status = 500;
    const before = list.requests;

    await focusUntil(page, () => list.requests > before);

    await expect(nameCells(page)).toHaveText(["Group A", "Group B"]);
    await expect(searchBox(page)).toHaveValue("group");
    await expectNotShown(page.getByText(genericLoadText));
  });

  test("shows the create button while the list is held and still opens the form from it", async ({
    page,
    baseURL,
  }) => {
    const held = await holdAnswer(page, "GET", classesPath);
    await page.goto(`${baseURL}/class`);

    await createButton(page).click();

    await expect(page).toHaveURL(`${baseURL}/class/create`);
    held.release();
  });

  test("opens the form once and goes back to the list with one step after a double click on the create button", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const id = await createStoredClass(request, apiURL, uniqueName());
    await routeRealClasses(page, (klass) => klass.id === id);
    await page.goto(`${baseURL}/class`);
    await expect(page.getByTestId(`class-${id}-name`)).toBeVisible();

    await createButton(page).dblclick();
    await expect(page).toHaveURL(`${baseURL}/class/create`);
    await expect(page.getByTestId("class-form")).toBeVisible();
    await page.goBack();

    await expect(page).toHaveURL(`${baseURL}/class`);
    await expect(page.getByTestId(`class-${id}-name`)).toBeVisible();
  });

  test("shows the page in French when the header language is French", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const id = await createStoredClass(request, apiURL, uniqueName());
    await routeRealClasses(page, (klass) => klass.id === id);
    await page.goto(`${baseURL}/class`);
    await expect(page.getByTestId(`class-${id}-name`)).toBeVisible();

    await chooseFrench(page);

    await expect(page).toHaveTitle(/^\S+ - Gestion des classes$/);
    await expect(
      page.getByText("Gestion des classes", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Cette page affiche les classes que vous avez créés. Cliquez sur une classe donné pour modifier les leçons et voir les progrès de vos élèves.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(header(page, "Nom")).toBeVisible();
    await expect(header(page, "Enseignant")).toBeVisible();
    await expect(searchBox(page)).toHaveAttribute(
      "placeholder",
      "Rechercher...",
    );
    await expect(createButton(page)).toHaveText("Créer une classe");
    await expect(detailsButton(page, id)).toHaveAccessibleName(
      "Voir les détails de la classe",
    );
  });

  test("shows the empty message in French", async ({ page, baseURL }) => {
    await mockClassList(page, []);
    await page.goto(`${baseURL}/class`);
    await expect(page.getByTestId("empty-state-content")).toBeVisible();

    await chooseFrench(page);

    await expect(page.getByTestId("empty-state-content")).toHaveText(
      "Il n'y a pas encore de classes. Créez-en quelques unes!",
    );
  });
});

test.describe("/class without a stored login", () => {
  test("leaves the page for a visitor who is not signed in", async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await blockExternalHosts(page);

      await page.goto(`${baseURL}/class`);

      await page.waitForURL(
        (url) => url.pathname.replace(/\/$/, "") !== "/class",
      );
      await expect(page.getByTestId("class-list")).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});
