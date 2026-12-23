/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  chooseFrench,
  confirmButton,
  createButton,
  createStoredTask,
  deleteButton,
  detailsButton,
  filterTrigger,
  headerOf,
  openTaskBank,
  rows,
  routeEditor,
  routeRealTasks,
  routeTaskList,
  stubTask,
  toast,
  unique,
} from "./task-list-helpers";

const stored = (
  request: Parameters<typeof createStoredTask>[0],
  apiURL: string,
  title: string,
  isPublic = false,
) =>
  createStoredTask(request, apiURL, {
    title,
    description: "A stored description.",
    isPublic,
  });

test.describe("the task bank page: opening, creating and the look of a row", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("opens the detail page of a task when its title is clicked", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await stored(request, apiURL, unique("open by title"));
    const other = await stored(request, apiURL, unique("open by title other"));
    await routeEditor(page);
    await routeRealTasks(page, [taskId, other]);
    await openTaskBank(page, baseURL!);

    await page.getByTestId(`task-${taskId}-title`).click();

    await page.waitForURL(`${baseURL}/task/${taskId}/detail`);
    await expect(page.getByTestId("task-form")).toBeVisible();
  });

  test("opens the detail page of a task when another cell of its row is clicked", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const first = await stored(request, apiURL, unique("open by cell first"));
    const second = await stored(request, apiURL, unique("open by cell second"));
    await routeEditor(page);
    await routeRealTasks(page, [first, second]);
    await openTaskBank(page, baseURL!);

    await page.getByTestId(`task-${second}-taskType`).click();

    await page.waitForURL(`${baseURL}/task/${second}/detail`);
  });

  test("opens the detail page once from the details button: one step back returns to the list", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await stored(request, apiURL, unique("open by button"));
    await routeEditor(page);
    await routeRealTasks(page, [taskId]);
    await openTaskBank(page, baseURL!);

    await detailsButton(page, taskId).click();

    await page.waitForURL(`${baseURL}/task/${taskId}/detail`);
    await expect(page.getByTestId("task-form")).toBeVisible();

    await page.goBack();

    await page.waitForURL(`${baseURL}/task`);
    await expect(page.getByTestId(`task-${taskId}-title`)).toBeVisible();
  });

  test("gives the same test id to the cell of the delete button and to the cell of the details button (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const task = stubTask(unique("shared id"), false);
    await routeTaskList(page, [task]);
    await openTaskBank(page, baseURL!);

    const cells = page.getByTestId(`task-${task.id}-actions`);

    await expect(cells).toHaveCount(2);
    await expect(
      cells.nth(0).getByTestId(`task-${task.id}-delete-button`),
    ).toHaveCount(1);
    await expect(
      cells.nth(0).getByTestId(`task-${task.id}-details-button`),
    ).toHaveCount(0);
    await expect(
      cells.nth(1).getByTestId(`task-${task.id}-details-button`),
    ).toHaveCount(1);
    await expect(
      cells.nth(1).getByTestId(`task-${task.id}-delete-button`),
    ).toHaveCount(0);
  });

  test("opens the form for a new task from the create button", async ({
    page,
    baseURL,
  }) => {
    await routeEditor(page);
    await routeTaskList(page, [stubTask(unique("create button"), false)]);
    await openTaskBank(page, baseURL!);

    await createButton(page).click();

    await page.waitForURL(`${baseURL}/task/create`);
    await expect(page.getByTestId("task-form")).toBeVisible();
  });

  test("opens the form for a new task from the create button when the list was opened with a slash at the end of the address", async ({
    page,
    baseURL,
  }) => {
    await routeEditor(page);
    await routeTaskList(page, [stubTask(unique("create slash"), false)]);
    await page.goto(`${baseURL}/task/`);
    await expect(createButton(page)).toBeVisible();

    await createButton(page).click();

    await page.waitForURL(`${baseURL}/task/create`);
    await expect(page.getByTestId("task-form")).toBeVisible();
  });

  test("shows a task which was made elsewhere after the page is loaded again, with the stored id", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const first = await stored(request, apiURL, unique("later first"));
    const ids = [first];
    await page.route(
      (url) => url.pathname === "/api/v0/tasks",
      async (route) => {
        if (route.request().method() !== "GET") {
          return route.fallback();
        }
        const response = await route.fetch();
        const body: { id: number }[] = await response.json();

        return route.fulfill({
          response,
          json: body.filter((task) => ids.includes(task.id)),
        });
      },
    );
    await openTaskBank(page, baseURL!);
    await expect(rows(page)).toHaveCount(1);
    const title = unique("later second");
    const second = await stored(request, apiURL, title);
    ids.push(second);

    await page.reload();

    await expect(rows(page)).toHaveCount(2);
    await expect(page.getByTestId(`task-${second}-title`)).toHaveText(title);
    await expect(page.getByTestId(`task-${second}-id`)).toHaveText(
      String(second),
    );
  });

  test("keeps a long title without spaces inside its cell and the table inside the page", async ({
    page,
    baseURL,
  }) => {
    const longTitle = "a".repeat(200);
    const task = stubTask(longTitle, true);
    await routeTaskList(page, [task]);

    await openTaskBank(page, baseURL!);

    const title = await page.getByTestId(`task-${task.id}-title`).boundingBox();
    const table = await page.locator("table").boundingBox();
    const viewport = page.viewportSize()!;
    expect(title).not.toBeNull();
    expect(table).not.toBeNull();
    expect(title!.x + title!.width).toBeLessThanOrEqual(
      table!.x + table!.width,
    );
    expect(table!.x + table!.width).toBeLessThanOrEqual(viewport.width);
    await expect(
      page.locator("html").evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).resolves.toBe(true);
  });

  test("shows the headings, headers, buttons, dialog and success message in French", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const title = unique("french list");
    const taskId = await stored(request, apiURL, title);
    await routeRealTasks(page, [taskId]);
    await openTaskBank(page, baseURL!);
    await chooseFrench(page);

    await expect(page).toHaveTitle(/Activités/);
    await expect(page.getByText("Gestion des activités")).toBeVisible();
    await expect(
      page.getByText(
        "Cette page répertorie toutes les activités ClassMosaic que vous pouvez inclure dans vos leçons.",
      ),
    ).toBeVisible();
    await expect(page.getByRole("columnheader")).toHaveText([
      "ID",
      "Titre",
      "Type d'activité",
      "Actions rapides",
      "",
    ]);
    await expect(headerOf(page, "Titre")).toBeVisible();
    await expect(filterTrigger(page)).toHaveText("Toutes les activités");
    await expect(createButton(page)).toHaveText("Créer une activité");
    await expect(deleteButton(page, taskId)).toHaveAccessibleName(
      "Effacer l'activité",
    );
    await expect(detailsButton(page, taskId)).toHaveAccessibleName(
      "Voir les détails de l'activité",
    );

    await deleteButton(page, taskId).click();

    const modal = page.getByTestId("confirmation-modal");
    await expect(modal).toContainText("Effacer l'activité");
    await expect(modal).toContainText(
      "Êtes-vous sûr de vouloir effacer cette activité ?",
    );

    await confirmButton(page).click();

    await expect(
      toast(page, "L'activité a été supprimée avec succès"),
    ).toBeVisible();
  });

  test("shows the empty state in French when there is no task", async ({
    page,
    baseURL,
  }) => {
    await routeTaskList(page, []);
    await openTaskBank(page, baseURL!);

    await chooseFrench(page);

    await expect(page.getByTestId("empty-state-content")).toHaveText(
      "Il n'y a pas encore d'activités. Créez-en quelques-unes!",
    );
  });
});
