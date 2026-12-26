import { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { adminHeaders } from "../task/solve-submit-helpers";
import { classesPath, suffix } from "./class-create-helpers";

export {
  adminId,
  adminName,
  answerWith,
  connectivityText,
  countRequests,
  createStoredClass,
  createUser,
  expectKnownDefect,
  expectNotShown,
  failRequests,
  focusUntil,
  genericLoadText,
  holdAnswer,
  holdRequests,
  jsonAnswer,
  patchStoredClass,
  spinner,
  uniqueName,
} from "./class-update-helpers";
export { chooseFrench } from "../task/solve-load-helpers";
export { blockExternalHosts } from "../robustness/data-loading-helpers";
export { classesPath, suffix };

export const emptyText = "There are no classes yet. Let's create some!";
export const descriptionText =
  "This page displays the classes you have created. Click on a given class to edit the lessons and see your students' progress.";

/** A class as the list answers it. */
export type ListedClass = {
  id: number;
  name: string;
  teacher: { id: number; name: string | null };
};

let nextFakeId = 800_000;

/** A class for a mocked answer: its id exists in no database. */
export const fakeClass = (
  name: string,
  teacherName: string | null = "Teacher Fake",
  teacherId = 700_000,
): ListedClass => ({
  id: nextFakeId++,
  name,
  teacher: { id: teacherId, name: teacherName },
});

/**
 * Answers the list with the classes of `list.classes`, which the test may
 * change before the next request. A gate holds the answers back.
 */
export const mockClassList = async (
  page: Page,
  classes: ListedClass[],
  gate?: Promise<void>,
): Promise<{ classes: ListedClass[]; requests: number; status: number }> => {
  const list = { classes, requests: 0, status: 200 };

  await page.route(
    (url) => url.pathname === classesPath,
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      list.requests++;
      if (gate) {
        await gate;
      }
      try {
        await route.fulfill({
          status: list.status,
          contentType: "application/json",
          headers: { "Access-Control-Allow-Origin": "*" },
          body: JSON.stringify(
            list.status === 200
              ? list.classes
              : { message: "refused by the test" },
          ),
        });
      } catch {
        // the page went away while the answer was held
      }
    },
  );

  return list;
};

/**
 * Lets the page read the real list, but only the classes `keep` accepts.
 * Unlike the shared routeRealClasses, a reset connection on the way to the
 * backend is retried instead of leaving the page's request unanswered.
 */
export const routeRealClasses = async (
  page: Page,
  keep: (item: { id: number; name: string }) => boolean,
  gate?: Promise<void>,
): Promise<void> => {
  await page.route(
    (url) => url.pathname === classesPath,
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      try {
        await gate;
        const response = await route.fetch({ maxRetries: 3 });
        const body: { id: number; name: string }[] = await response.json();
        await route.fulfill({ response, json: body.filter(keep) });
      } catch {
        // the page went away while the answer was on its way
      }
    },
  );
};

/** A name for a teacher made through the API. */
export const createTeacherName = (): string => `Tcr ${suffix()}`;

/** Deletes a class through the API. */
export const deleteStoredClass = async (
  request: APIRequestContext,
  apiURL: string,
  id: number,
): Promise<void> => {
  const response = await request.delete(`${apiURL}${classesPath}/${id}`, {
    headers: adminHeaders(),
    maxRetries: 3,
  });
  expect(response.ok()).toBe(true);
};

/**
 * The names of the given classes in the order the backend answers the list.
 * The database is asked for no order, so this order is not the order of
 * creation once rows were deleted or changed elsewhere.
 */
export const answerOrder = async (
  request: APIRequestContext,
  apiURL: string,
  ids: number[],
): Promise<string[]> => {
  // a connection the server closed while it sat idle is retried
  const response = await request.get(`${apiURL}${classesPath}`, {
    headers: adminHeaders(),
    maxRetries: 3,
  });
  expect(response.status()).toBe(200);
  const body: { id: number; name: string }[] = await response.json();

  return body.filter((klass) => ids.includes(klass.id)).map((k) => k.name);
};

export const nameCells = (page: Page): Locator =>
  page.getByTestId(/^class-\d+-name$/);

export const rowOf = (page: Page, id: number): Locator =>
  page.getByRole("row").filter({ has: page.getByTestId(`class-${id}-name`) });

export const searchBox = (page: Page): Locator =>
  page.getByTestId("table-search-input");

export const createButton = (page: Page): Locator =>
  page.getByTestId("class-create-button");

export const detailsButton = (page: Page, id: number): Locator =>
  page.getByTestId(`class-${id}-details-button`);

export const header = (page: Page, name: string): Locator =>
  page.getByRole("columnheader", { name, exact: true });

export const pagerButton = (page: Page, name: "Next" | "Previous"): Locator =>
  page.getByRole("button", { name, exact: true });

/** The markup of the sort icon of a header, or null when it has none. */
export const sortIconOf = async (head: Locator): Promise<string | null> => {
  const icon = head.locator("svg");
  if ((await icon.count()) === 0) {
    return null;
  }

  return icon.first().innerHTML();
};

/** Opens the list and waits until the cell of the given class is there. */
export const openList = async (
  page: Page,
  baseURL: string,
  waitFor: number,
): Promise<void> => {
  await page.goto(`${baseURL}/class`);
  await expect(page.getByTestId(`class-${waitFor}-name`)).toBeVisible();
};

export const names = (classes: ListedClass[]): string[] =>
  classes.map((klass) => klass.name);
