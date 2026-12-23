import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { adminUser } from "../../setup/seeding/user";
import { chooseFrench } from "../task/solve-load-helpers";
import { UserListPageModel } from "./user-list-page-model";
import {
  createButton,
  createStoredUser,
  deleteStoredUser,
  header,
  nameCells,
  rowOf,
  searchBox,
  uniqueName,
  usersPath,
} from "./user-list-helpers";

test.describe("/user list of real users", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  const open = async (
    page: import("@playwright/test").Page,
    baseURL: string,
  ): Promise<UserListPageModel> => {
    await page.goto(`${baseURL}/user`);

    return UserListPageModel.create(page);
  };

  test("lists the seeded admin with the name and the role Admin", async ({
    page,
    baseURL,
  }) => {
    const list = await open(page, baseURL!);

    await expect(list.getName(adminUser.id)).toHaveText(adminUser.name);
    await expect(rowOf(page, adminUser.id)).toContainText("Admin");
    await expect(rowOf(page, adminUser.id)).not.toContainText("Teacher");
  });

  test("lists a created teacher with the name and the role Teacher", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    const id = await createStoredUser(request, apiURL, name, "TEACHER");
    const list = await open(page, baseURL!);

    await searchBox(page).fill(name);

    await expect(list.getName(id)).toHaveText(name);
    await expect(rowOf(page, id)).toContainText("Teacher");
    await expect(rowOf(page, id)).not.toContainText("Admin");
  });

  test("lists a created admin with the role Admin", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    const id = await createStoredUser(request, apiURL, name, "ADMIN");
    const list = await open(page, baseURL!);

    await searchBox(page).fill(name);

    await expect(list.getName(id)).toHaveText(name);
    await expect(rowOf(page, id)).toContainText("Admin");
  });

  test("lists a user created through the form after saving", async ({
    page,
    baseURL,
  }) => {
    const list = await open(page, baseURL!);
    const name = uniqueName();

    const id = await list.createUser(
      name,
      `${name.replace(/ /g, ".")}@example.com`,
      "TEACHER",
    );

    await expect(list.getName(id)).toHaveText(name);
    await expect(rowOf(page, id)).toContainText("Teacher");
  });

  test("shows the heading, the column headers and the create button", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!);

    await expect(
      page.getByText("User Manager", { exact: true }).first(),
    ).toBeVisible();
    await expect(page).toHaveTitle(/Users/);
    await expect(header(page, "Name")).toBeVisible();
    await expect(header(page, "Role")).toBeVisible();
    await expect(page.getByRole("columnheader")).toHaveCount(3);
    await expect(page.getByRole("columnheader").nth(2)).toHaveText("");
    await expect(createButton(page)).toHaveText("Create User");
  });

  test("has no filter dropdown beside the search box", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!);

    await expect(searchBox(page)).toBeVisible();
    await expect(page.getByRole("button", { name: /filter/i })).toHaveCount(0);
  });

  test("opens the detail page of the row from the role cell", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    const id = await createStoredUser(request, apiURL, name);
    await open(page, baseURL!);
    await searchBox(page).fill(name);

    await rowOf(page, id).getByText("Teacher", { exact: true }).click();

    await expect(page).toHaveURL(`${baseURL}/user/${id}/detail`);
  });

  test("opens the detail page of its own row from the details button", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const first = uniqueName();
    const second = uniqueName();
    const firstId = await createStoredUser(request, apiURL, first);
    const secondId = await createStoredUser(request, apiURL, second);
    await open(page, baseURL!);
    await searchBox(page).fill(second);

    await expect(nameCells(page)).toHaveCount(1);
    const button = page.getByTestId(`user-${secondId}-details-button`);
    await expect(button).toHaveAccessibleName("View user Details");
    const urls: string[] = [];
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) {
        urls.push(frame.url());
      }
    });
    await button.click();

    await expect(page).toHaveURL(`${baseURL}/user/${secondId}/detail`);
    expect(urls).not.toContain(`${baseURL}/user/${firstId}/detail`);
  });

  test("opens the create form from the create button", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!);

    await createButton(page).click();

    await expect(page).toHaveURL(`${baseURL}/user/create`);
  });

  test("no longer lists a user who was deleted", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    const id = await createStoredUser(request, apiURL, name);
    const list = await open(page, baseURL!);
    await searchBox(page).fill(name);
    await expect(list.getName(id)).toHaveText(name);

    await deleteStoredUser(request, apiURL, id);
    await page.goto(`${baseURL}/user`);
    await UserListPageModel.create(page);
    await searchBox(page).fill(name);

    await expect(rowOf(page, adminUser.id).or(searchBox(page))).toBeVisible();
    await expect(nameCells(page)).toHaveCount(0);
  });

  test("asks for the list without any query parameter", async ({
    page,
    baseURL,
  }) => {
    const request = page.waitForRequest(
      (candidate) =>
        candidate.method() === "GET" &&
        new URL(candidate.url()).pathname === usersPath,
    );

    await page.goto(`${baseURL}/user`);

    expect(new URL((await request).url()).search).toBe("");
  });

  test("shows the page in French when the header language is French", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    const id = await createStoredUser(request, apiURL, name, "TEACHER");
    await open(page, baseURL!);
    await chooseFrench(page);
    await searchBox(page).fill(name);

    await expect(
      page.getByText("Gestion des Utilisateurs", { exact: true }).first(),
    ).toBeVisible();
    await expect(header(page, "Nom")).toBeVisible();
    await expect(header(page, "Rôle")).toBeVisible();
    await expect(createButton(page)).toHaveText("Créer un Utilisateur");
    await expect(rowOf(page, id)).toContainText("Enseignant");
    await expect(
      page.getByTestId(`user-${id}-details-button`),
    ).toHaveAccessibleName("Voir les détails de l'utilisateur");
    await searchBox(page).fill("Jane");
    await expect(rowOf(page, adminUser.id)).toContainText("Administrateur");
  });
});
