import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  createListSetup,
  header,
  nextButton,
  openList,
  pageButton,
  pagination,
  previousButton,
  rows,
  titleCells,
  unique,
} from "./session-list-helpers";

/** Titles which sort the same as their number, created in the order given. */
const numbered = (tag: string, numbers: number[]): string[] =>
  numbers.map((number) => `${tag} ${String(number).padStart(2, "0")}`);

const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

test.describe("/class/{id}/session sorting and paging", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("sorts by title ascending on the first click, descending on the second, and never goes back to the order of creation", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const tag = unique("sorted lesson");
    const titles = [`${tag} c`, `${tag} a`, `${tag} b`];
    const setup = await createListSetup(
      request,
      apiURL,
      titles.map((title) => ({ title })),
    );
    await openList(page, baseURL!, setup.classId);
    await expect(titleCells(page)).toHaveText(titles);

    await header(page, "Title").click();
    await expect(titleCells(page)).toHaveText([
      `${tag} a`,
      `${tag} b`,
      `${tag} c`,
    ]);

    await header(page, "Title").click();
    await expect(titleCells(page)).toHaveText([
      `${tag} c`,
      `${tag} b`,
      `${tag} a`,
    ]);

    await header(page, "Title").click();
    await expect(titleCells(page)).toHaveText([
      `${tag} a`,
      `${tag} b`,
      `${tag} c`,
    ]);
  });

  test("does not sort by the other columns", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const tag = unique("unsorted lesson");
    const titles = [`${tag} c`, `${tag} a`, `${tag} b`];
    const setup = await createListSetup(
      request,
      apiURL,
      titles.map((title, index) => ({ title, isAnonymous: index === 1 })),
    );
    await openList(page, baseURL!, setup.classId);
    await expect(titleCells(page)).toHaveText(titles);

    for (const name of ["ID", "Start Date", "Sharing Type", "Quick Action"]) {
      await header(page, name).click();
      await expect(titleCells(page)).toHaveText(titles);
    }

    // after a sort by title, they leave that order alone as well
    await header(page, "Title").click();
    await header(page, "Title").click();
    const descending = [`${tag} c`, `${tag} b`, `${tag} a`];
    await expect(titleCells(page)).toHaveText(descending);
    for (const name of ["ID", "Start Date", "Sharing Type"]) {
      await header(page, name).click();
      await expect(titleCells(page)).toHaveText(descending);
    }
  });

  test("shows the first ten lessons with a pagination and the rest on the second page", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const titles = numbered(unique("paged lesson"), range(1, 12));
    const setup = await createListSetup(
      request,
      apiURL,
      titles.map((title) => ({ title })),
    );

    await openList(page, baseURL!, setup.classId);

    await expect(rows(page)).toHaveCount(10);
    await expect(titleCells(page)).toHaveText(titles.slice(0, 10));
    await expect(previousButton(page)).toBeDisabled();
    await expect(nextButton(page)).toBeEnabled();
    await expect(pageButton(page, 1)).toBeVisible();
    await expect(pageButton(page, 2)).toBeVisible();
    await expect(pageButton(page, 3)).toHaveCount(0);

    await nextButton(page).click();

    await expect(titleCells(page)).toHaveText(titles.slice(10));
    await expect(rows(page)).toHaveCount(2);
    await expect(nextButton(page)).toBeDisabled();
    await expect(previousButton(page)).toBeEnabled();

    await previousButton(page).click();

    await expect(titleCells(page)).toHaveText(titles.slice(0, 10));
    await expect(previousButton(page)).toBeDisabled();
  });

  test("shows no pagination for exactly ten lessons", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const titles = numbered(unique("boundary lesson"), range(1, 10));
    const setup = await createListSetup(
      request,
      apiURL,
      titles.map((title) => ({ title })),
    );

    await openList(page, baseURL!, setup.classId);

    await expect(titleCells(page)).toHaveText(titles);
    await expect(pagination(page)).toHaveCount(0);
    await expect(previousButton(page)).toHaveCount(0);
    await expect(nextButton(page)).toHaveCount(0);
  });

  test("shows a second page with one row for eleven lessons", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const titles = numbered(unique("eleven lesson"), range(1, 11));
    const setup = await createListSetup(
      request,
      apiURL,
      titles.map((title) => ({ title })),
    );

    await openList(page, baseURL!, setup.classId);

    await expect(rows(page)).toHaveCount(10);
    await nextButton(page).click();

    await expect(titleCells(page)).toHaveText([titles[10]]);
    await expect(nextButton(page)).toBeDisabled();
  });

  test("sorts all pages by title, not only the visible one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const tag = unique("all pages lesson");
    // created from the largest title to the smallest, so that the order of
    // creation differs from the order of the sort on both pages
    const created = numbered(tag, range(1, 12)).reverse();
    const setup = await createListSetup(
      request,
      apiURL,
      created.map((title) => ({ title })),
    );
    const ascending = [...created].reverse();
    await openList(page, baseURL!, setup.classId);
    await expect(titleCells(page)).toHaveText(created.slice(0, 10));

    await header(page, "Title").click();
    await expect(titleCells(page)).toHaveText(ascending.slice(0, 10));

    await nextButton(page).click();
    await expect(titleCells(page)).toHaveText(ascending.slice(10));
    await expect(rows(page)).toHaveCount(2);
  });

  test("goes back to the first page when the sort is changed on the second page", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const titles = numbered(unique("second page lesson"), range(1, 12));
    const setup = await createListSetup(
      request,
      apiURL,
      titles.map((title) => ({ title })),
    );
    await openList(page, baseURL!, setup.classId);
    await nextButton(page).click();
    await expect(titleCells(page)).toHaveText(titles.slice(10));

    await header(page, "Title").click();

    // the rows of the page which is shown after the change
    await expect(titleCells(page)).toHaveText(titles.slice(0, 10));
    await expect(previousButton(page)).toBeDisabled();
  });
});
