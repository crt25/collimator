import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  createButton,
  failList,
  fakeUser,
  genericError,
  holdList,
  mockList,
  nameCells,
  networkError,
  searchBox,
  spinner,
} from "./user-list-helpers";

test.describe("/user while the list is empty, loading or failing", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows neither table nor search box for an empty list, but the create button", async ({
    page,
    baseURL,
  }) => {
    await mockList(page, []);

    await page.goto(`${baseURL}/user`);

    await expect(createButton(page)).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(searchBox(page)).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
  });

  test("shows a spinner and the create button while loading, then the rows", async ({
    page,
    baseURL,
  }) => {
    const users = [fakeUser("Alice"), fakeUser("Bob")];
    const held = await holdList(page, users);

    await page.goto(`${baseURL}/user`);

    await expect(spinner(page)).toBeVisible();
    await expect(createButton(page)).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);

    held.release();

    await expect(nameCells(page)).toHaveText(["Alice", "Bob"]);
    await expect(spinner(page)).toHaveCount(0);
  });

  test("replaces the table with the general message after a server error", async ({
    page,
    baseURL,
  }) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") {
        errors.push(message.text());
      }
    });
    await failList(page, { status: 500 });

    await page.goto(`${baseURL}/user`);

    await expect(page.getByText(genericError).first()).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(searchBox(page)).toHaveCount(0);
    await expect(createButton(page)).toBeVisible();
    expect(errors.some((line) => line.includes("[ErrorMessage]"))).toBe(true);
  });

  test("shows the network message when the server cannot be reached", async ({
    page,
    baseURL,
  }) => {
    await failList(page, "abort");

    await page.goto(`${baseURL}/user`);

    await expect(page.getByText(networkError).first()).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(createButton(page)).toBeVisible();
  });
});
