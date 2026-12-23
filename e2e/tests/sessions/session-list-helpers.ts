/* eslint-disable @typescript-eslint/explicit-function-return-type */
import {
  APIRequestContext,
  BrowserContext,
  Locator,
  Page,
} from "@playwright/test";
import { expect } from "../../helpers";
import {
  createStoredClass,
  createStoredLesson,
  StoredLesson,
  unique,
} from "./session-form-fields-helpers";
import { LessonRecord, readLessons } from "./copy-lesson-helpers";

export {
  answerWith,
  connectivityText,
  genericLoadText,
  holdAnswer,
} from "../robustness/data-loading-helpers";
export { chooseFrench } from "../task/task-view-helpers";
export { createStoredClass, createStoredLesson, unique, readLessons };
export type { LessonRecord, StoredLesson };

export const listPath = (classId: number | string) =>
  `/class/${classId}/session`;
export const sessionsApiPath = (classId: number | string) =>
  `/api/v0/classes/${classId}/sessions`;
export const progressPath = (
  classId: number | string,
  sessionId: number | string,
) => `/class/${classId}/session/${sessionId}/progress`;
export const detailPath = (
  classId: number | string,
  sessionId: number | string,
) => `/class/${classId}/session/${sessionId}/detail`;

export const privateInfo =
  "This Lesson will be shared privately. Students will need to login to join the lesson.";
export const anonymousInfo =
  "This Lesson will be shared anonymously. Anyone with this link can join the lesson.";
export const emptyStateText = "There are no lessons yet. Let's create some!";
export const cannotShareTitle =
  "You can only share lessons belonging to your classes.";

/** The table of the list. */
export const listRoot = (page: Page): Locator =>
  page.getByTestId("session-list");

/** The body rows of the table, in the order they are shown. */
export const rows = (page: Page): Locator => listRoot(page).locator("tbody tr");

/** The title cells of the shown rows, in the order they are shown. */
export const titleCells = (page: Page): Locator =>
  listRoot(page).locator("tbody [data-testid$='-title']");

/** The row of the lesson with the id. */
export const rowOf = (page: Page, sessionId: number): Locator =>
  rows(page).filter({ has: page.getByTestId(`session-${sessionId}-title`) });

/** The cell of a row: 0 id, 1 title, 2 date, 3 sharing type, 4 share, 5 details. */
export const cellOf = (page: Page, sessionId: number, index: number): Locator =>
  rowOf(page, sessionId).locator("td").nth(index);

export const headers = (page: Page): Locator =>
  listRoot(page).locator("thead th");

export const header = (page: Page, name: string): Locator =>
  listRoot(page)
    .locator("thead th")
    .filter({ hasText: new RegExp(`^${name}$`) });

export const shareButton = (page: Page, sessionId: number): Locator =>
  page.getByTestId(`session-${sessionId}-copy-session-link-button`);

export const detailsButton = (page: Page, sessionId: number): Locator =>
  page.getByTestId(`session-${sessionId}-details-button`);

export const shareModal = (page: Page): Locator =>
  page.getByTestId("share-modal");

export const previousButton = (page: Page): Locator =>
  page.getByRole("button", { name: "Previous" });
export const nextButton = (page: Page): Locator =>
  page.getByRole("button", { name: "Next" });

/** Opens the list of a class and waits for its table or empty state. */
export const openList = async (
  page: Page,
  baseURL: string,
  classId: number,
): Promise<void> => {
  await page.goto(`${baseURL}${listPath(classId)}`);
  // the first request of a page can be slow on a loaded machine: wait for the
  // button of the loaded page for longer than the default
  await expect(page.getByTestId("session-create-button")).toBeVisible({
    timeout: 20_000,
  });
};

export type ListSetup = {
  classId: number;
  className: string;
  lessons: StoredLesson[];
};

/** Creates a class and, one after the other, lessons with the titles, through the API. */
export const createListSetup = async (
  request: APIRequestContext,
  apiURL: string,
  lessons: { title: string; isAnonymous?: boolean }[] = [],
): Promise<ListSetup> => {
  const className = unique("list class");
  const classId = await createStoredClass(request, apiURL, className);
  const created: StoredLesson[] = [];
  for (const lesson of lessons) {
    created.push(
      await createStoredLesson(request, apiURL, {
        classId,
        title: lesson.title,
        isAnonymous: lesson.isAnonymous ?? false,
      }),
    );
  }

  return { classId, className, lessons: created };
};

/**
 * Lets the real answer of the lessons of a class through, with the lessons changed by
 * `change`. Register before the page loads.
 */
export const changeLessonsAnswer = async (
  page: Page,
  classId: number,
  change: (lessons: Record<string, unknown>[]) => Record<string, unknown>[],
) => {
  await page.route(
    (url) => url.pathname === sessionsApiPath(classId),
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      try {
        const response = await route.fetch();
        const body = (await response.json()) as Record<string, unknown>[];
        await route.fulfill({ response, json: change(body) });
      } catch {
        // the page went away while the answer was on its way
      }
    },
  );
};

/** Makes the login of the page a teacher who does not teach the class. */
export const actAsOtherTeacher = (context: BrowserContext) =>
  context.addInitScript(() => {
    const raw = window.localStorage.getItem("authenticationState");
    if (raw) {
      const state = JSON.parse(raw);
      state.role = "TEACHER";
      state.userId = state.userId + 1000;
      window.localStorage.setItem("authenticationState", JSON.stringify(state));
    }
  });

/** The date and time of a stamp as the list shows them in the language of the page. */
export const shownStamp = (page: Page, stamp: string, locale = "en") =>
  page.evaluate(
    ([value, tag]) => {
      const date = new Date(value);

      return `${new Intl.DateTimeFormat(tag).format(date)} ${new Intl.DateTimeFormat(
        tag,
        { hour: "numeric", minute: "numeric" },
      ).format(date)}`;
    },
    [stamp, locale],
  );

/** The shown titles in the order of the rows. */
export const shownTitles = (page: Page): Promise<string[]> =>
  titleCells(page).allTextContents();

export const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The heading of the page: the paragraph which carries exactly the text. */
export const heading = (page: Page, text: string): Locator =>
  page
    .getByRole("paragraph")
    .filter({ hasText: new RegExp(`^${escapeRegExp(text)}$`) });

/** The spinner the page shows while a request is outstanding. */
export const loadingSpinner = (page: Page): Locator =>
  page.locator(".p-progress-spinner");

/** The pagination under the table. */
export const pagination = (page: Page): Locator =>
  page.getByRole("navigation", { name: "pagination" });

/** The button of a page number in the pagination. */
export const pageButton = (page: Page, number: number): Locator =>
  pagination(page)
    .getByRole("button")
    .filter({ hasText: new RegExp(`^${number}$`) });
