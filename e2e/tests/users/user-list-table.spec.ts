import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { expectKnownDefect } from "../task/task-form-fields-helpers";
import {
  createButton,
  fakeUser,
  header,
  ListedUser,
  mockList,
  nameCells,
  pagerButton,
  rowOf,
  searchBox,
} from "./user-list-helpers";

const names = (users: ListedUser[]): string[] =>
  users.map((user) => user.name ?? "");

test.describe("/user table with a mocked list", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  const open = async (
    page: Page,
    baseURL: string,
    users: ListedUser[],
  ): Promise<void> => {
    await mockList(page, users);
    await page.goto(`${baseURL}/user`);
    await expect(nameCells(page).first()).toBeAttached();
  };

  test("keeps the order of the response without any sorting", async ({
    page,
    baseURL,
  }) => {
    const users = [fakeUser("Charlie"), fakeUser("alice"), fakeUser("Bob")];

    await open(page, baseURL!, users);

    await expect(nameCells(page)).toHaveText(names(users));
  });

  test("sorts by name ascending, descending, ascending and never back to the response order", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!, [
      fakeUser("Charlie"),
      fakeUser("Alice"),
      fakeUser("Bob"),
    ]);

    await header(page, "Name").click();
    await expect(nameCells(page)).toHaveText(["Alice", "Bob", "Charlie"]);

    await header(page, "Name").click();
    await expect(nameCells(page)).toHaveText(["Charlie", "Bob", "Alice"]);

    await header(page, "Name").click();
    await expect(nameCells(page)).toHaveText(["Alice", "Bob", "Charlie"]);
  });

  test("sorts a name with a lowercase first letter after all names with a capital (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!, [
      fakeUser("Charlie"),
      fakeUser("alice"),
      fakeUser("Bob"),
    ]);

    await header(page, "Name").click();
    await expect(nameCells(page)).toHaveText(["Bob", "Charlie", "alice"]);

    await header(page, "Name").click();
    await expect(nameCells(page)).toHaveText(["alice", "Charlie", "Bob"]);
  });

  test("does not sort by role", async ({ page, baseURL }) => {
    const users = [
      fakeUser("Zed", "TEACHER"),
      fakeUser("Amy", "ADMIN"),
      fakeUser("Max", "TEACHER"),
    ];
    await open(page, baseURL!, users);

    await header(page, "Role").click();
    await expect(nameCells(page)).toHaveText(names(users));
    await header(page, "Role").click();

    await expect(nameCells(page)).toHaveText(names(users));
  });

  test("filters by name, ignoring case, by any part of the name", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!, [
      fakeUser("Alice Smith"),
      fakeUser("Bob Jones"),
      fakeUser("alice cooper"),
    ]);

    await searchBox(page).fill("ALICE");
    await expect(nameCells(page)).toHaveText(["Alice Smith", "alice cooper"]);

    await searchBox(page).fill("ones");
    await expect(nameCells(page)).toHaveText(["Bob Jones"]);
  });

  test("shows no row for an unmatched search and all rows again once it is cleared", async ({
    page,
    baseURL,
  }) => {
    const users = [fakeUser("Alice"), fakeUser("Bob")];
    await open(page, baseURL!, users);

    await searchBox(page).fill("zzz");

    await expect(nameCells(page)).toHaveCount(0);
    await expect(searchBox(page)).toBeVisible();
    await expect(header(page, "Name")).toBeVisible();

    await searchBox(page).fill("");

    await expect(nameCells(page)).toHaveText(names(users));
  });

  test("searches the name only, not the address or the role", async ({
    page,
    baseURL,
  }) => {
    await mockList(page, [
      { ...fakeUser("Alice", "TEACHER"), email: "needle@example.com" },
    ]);
    await page.goto(`${baseURL}/user`);
    await expect(nameCells(page)).toHaveCount(1);

    await searchBox(page).fill("needle");
    await expect(nameCells(page)).toHaveCount(0);

    await searchBox(page).fill("Teacher");
    await expect(nameCells(page)).toHaveCount(0);

    await searchBox(page).fill("Alice");
    await expect(nameCells(page)).toHaveCount(1);
  });

  const numbered = (count: number): ListedUser[] =>
    Array.from({ length: count }, (_, index) =>
      fakeUser(`User ${String(index + 1).padStart(2, "0")}`),
    );

  test("shows no pager for ten users", async ({ page, baseURL }) => {
    await open(page, baseURL!, numbered(10));

    await expect(nameCells(page)).toHaveCount(10);
    await expect(pagerButton(page, "Next")).toHaveCount(0);
    await expect(pagerButton(page, "Previous")).toHaveCount(0);
  });

  test("shows ten rows and a pager for eleven users", async ({
    page,
    baseURL,
  }) => {
    const users = numbered(11);
    await open(page, baseURL!, users);

    await expect(nameCells(page)).toHaveText(names(users.slice(0, 10)));
    await expect(pagerButton(page, "Previous")).toBeDisabled();

    await pagerButton(page, "Next").click();

    await expect(nameCells(page)).toHaveText(["User 11"]);
    await expect(pagerButton(page, "Next")).toBeDisabled();
  });

  test("finds a user of the second page by name and drops the pager", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!, numbered(11));

    await searchBox(page).fill("User 11");

    await expect(nameCells(page)).toHaveText(["User 11"]);
    await expect(pagerButton(page, "Next")).toHaveCount(0);
  });

  test("sorts all pages, not only the visible one", async ({
    page,
    baseURL,
  }) => {
    const users = numbered(11).reverse();
    await open(page, baseURL!, users);
    await expect(nameCells(page)).toHaveText(names(users.slice(0, 10)));

    await header(page, "Name").click();

    await expect(nameCells(page)).toHaveText(names(users.slice(1).reverse()));
  });

  test("shows an empty name for a user without a name and still opens it", async ({
    page,
    baseURL,
  }) => {
    const nameless = fakeUser(null);
    await open(page, baseURL!, [nameless, fakeUser("Bob")]);

    await expect(page.getByTestId(`user-${nameless.id}-name`)).toHaveText("");
    await expect(rowOf(page, nameless.id)).toContainText("Teacher");

    await rowOf(page, nameless.id).getByText("Teacher").click();

    await expect(page).toHaveURL(`${baseURL}/user/${nameless.id}/detail`);
  });

  test("finds a user by a part of the name when a user without a name is not the first", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!, [
      fakeUser("Bob"),
      fakeUser(null),
      fakeUser("Alice"),
    ]);

    await searchBox(page).fill("ali");

    await expect(nameCells(page)).toHaveText(["Alice"]);
  });

  test("finds a user by a part of the name when the first user has no name (B)", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!, [
      fakeUser(null),
      fakeUser("Alice"),
      fakeUser("Bob"),
    ]);
    await expect(nameCells(page)).toHaveCount(3);

    await searchBox(page).fill("ali");

    // a search for a part of a name finds nothing here, but the same search
    // finds the user when the first row has a name (control above)
    await expectKnownDefect(
      expect(nameCells(page)).toHaveText(["Alice"], { timeout: 3_000 }),
    );
  });

  test("lists two users with the same name as two rows with their own ids", async ({
    page,
    baseURL,
  }) => {
    const first = fakeUser("Twin");
    const second = fakeUser("Twin");
    await open(page, baseURL!, [first, second]);

    await expect(nameCells(page)).toHaveText(["Twin", "Twin"]);

    await rowOf(page, second.id).getByText("Teacher").click();

    await expect(page).toHaveURL(`${baseURL}/user/${second.id}/detail`);
  });

  test("keeps a long name inside the table", async ({ page, baseURL }) => {
    const user = fakeUser("W".repeat(100));
    await open(page, baseURL!, [user]);

    const cell = await page.getByTestId(`user-${user.id}-name`).boundingBox();
    const table = await page.getByRole("table").boundingBox();
    const viewport = page.viewportSize()!;

    expect(cell!.x + cell!.width).toBeLessThanOrEqual(
      table!.x + table!.width + 1,
    );
    expect(table!.x + table!.width).toBeLessThanOrEqual(viewport.width);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
  });

  test("shows a name with markup as text", async ({ page, baseURL }) => {
    const user = fakeUser("<b>x</b>");
    await open(page, baseURL!, [user]);

    const cell = page.getByTestId(`user-${user.id}-name`);

    await expect(cell).toHaveText("<b>x</b>");
    await expect(cell.locator("b")).toHaveCount(0);
    await expect(createButton(page)).toBeVisible();
  });
});
