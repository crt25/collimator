/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { nicknameFor } from "../sessions/progress-overview-helpers";
import { analysesPathOf } from "../sessions/starred-solutions-helpers";
import { routeBridgeApp } from "./embedded-app-bridge-helpers";
import { Lesson } from "./solve-submit-helpers";
import {
  createShowcaseLesson,
  prepareStudents,
  ShowcaseLesson,
} from "./showcase-selection-helpers";
import { getSolutionsControllerDownloadOneV0Url } from "@/api/collimator/generated/endpoints/solutions/solutions";

export {
  analyseReferences,
  createShowcaseLesson,
  prepareStudents,
  readAnalyses,
  referenceIds,
  star,
  uniqueProject,
} from "./showcase-selection-helpers";
export type { ShowcaseLesson } from "./showcase-selection-helpers";
export { watchPageErrors } from "../sessions/starred-solutions-helpers";

export const noSelectionText =
  "No solutions selected for showcase presentation.";
export const invalidSelectionLog = "Invalid selected solution IDs:";

/** A student of the lesson with stored and analysed work. */
export type Presented = Awaited<ReturnType<typeof prepareStudents>>[number] & {
  /** The nickname the page shows for the student. */
  nickname: string;
};

/** A lesson of its own with this many students whose work is analysed. */
export const createPresentLesson = async (
  request: APIRequestContext,
  apiURL: string,
  count: number,
  options: Parameters<typeof createShowcaseLesson>[2] = {},
): Promise<{ lesson: ShowcaseLesson; students: Presented[] }> => {
  const lesson = await createShowcaseLesson(request, apiURL, options);
  const students = (await prepareStudents(
    request,
    apiURL,
    lesson,
    count,
    0,
  )) as Presented[];
  for (const student of students) {
    student.nickname = nicknameFor(student.studentId);
  }

  return { lesson, students };
};

export const presentBase = (lesson: Lesson, taskId = lesson.taskIds[0]) =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}/showcase/present`;

/** The path of the presentation of these solution ids, as the selection page builds it. */
export const presentPath = (
  lesson: Lesson,
  ids: string[],
  taskId = lesson.taskIds[0],
) =>
  `${presentBase(lesson, taskId)}?selected=${encodeURIComponent(JSON.stringify(ids))}`;

/** The page model of the presentation page. */
export class PresentPageModel {
  protected constructor(readonly page: Page) {}

  /** Waits for the frame of the page: the back button is there from the first render. */
  static async create(page: Page): Promise<PresentPageModel> {
    await expect(
      page.getByRole("button", { name: "Back to task details" }),
    ).toBeVisible();

    return new PresentPageModel(page);
  }

  get back(): Locator {
    return this.page.getByRole("button", { name: "Back to task details" });
  }

  get heading(): Locator {
    return this.page.getByText("Showcase", { exact: true });
  }

  get previous(): Locator {
    return this.page.getByRole("button", { name: "Previous" });
  }

  get next(): Locator {
    return this.page.getByRole("button", { name: "Next" });
  }

  get noSelection(): Locator {
    return this.page.getByText(noSelectionText);
  }

  /** All slides, the hidden ones too. */
  get slides(): Locator {
    return this.page.locator('[data-scope="carousel"][data-part="item"]');
  }

  /** The texts of the slides in the order of the carousel. */
  async slideTexts(): Promise<string[]> {
    return this.slides.evaluateAll((items) =>
      items.map((item) => (item.textContent ?? "").replace(/\s+/g, " ").trim()),
    );
  }

  /** The slide the carousel shows now (the one that is in view). */
  get current(): Locator {
    return this.page.locator(
      '[data-scope="carousel"][data-part="item"][data-inview]',
    );
  }

  /** The text of the slide shown now, one slide only. */
  async currentText(): Promise<string | null> {
    const texts = await this.current.evaluateAll((items) =>
      items.map((item) => (item.textContent ?? "").replace(/\s+/g, " ").trim()),
    );

    return texts.length === 1 ? texts[0] : texts.join(" | ");
  }

  async expectCurrent(text: string): Promise<void> {
    await expect
      .poll(() => this.currentText(), { message: "the slide shown now" })
      .toBe(text);
  }

  /** The slide texts for these names: the number, a dot and the name, with no space. */
  static numbered(names: string[]): string[] {
    return names.map((name, index) => `${index + 1}.${name}`);
  }
}

/** Opens the presentation of the given ids as the teacher. */
export const openPresent = async (
  page: Page,
  baseURL: string,
  lesson: Lesson,
  ids: string[],
  taskId = lesson.taskIds[0],
): Promise<PresentPageModel> => {
  await useAdminUser(page.context());
  await page.goto(`${baseURL}${presentPath(lesson, ids, taskId)}`);

  return PresentPageModel.create(page);
};

/** Opens an address as the teacher, whatever it is. */
export const openAddress = async (
  page: Page,
  baseURL: string,
  address: string,
): Promise<PresentPageModel> => {
  await useAdminUser(page.context());
  await page.goto(`${baseURL}${address}`);

  return PresentPageModel.create(page);
};

/** The stand-in for the app which shows the solutions, routed before the page opens. */
export const routeShowApp = async (page: Page) => {
  await useAdminUser(page.context());

  return routeBridgeApp(page);
};

/** The path of the download of one stored solution of a task of the lesson. */
export const downloadPath = (
  lesson: Lesson,
  hash: string,
  taskId = lesson.taskIds[0],
) =>
  getSolutionsControllerDownloadOneV0Url(
    lesson.classId,
    lesson.sessionId,
    taskId,
    hash,
  );

export type AnalysesBody = {
  studentAnalyses: Record<string, unknown>[];
  referenceAnalyses: Record<string, unknown>[];
};

/**
 * Lets the page ask the backend for the current analyses and changes what the
 * answer says, as long as `state.change` is set: the change gets the real body.
 */
export const reshapeAnalyses = async (
  page: Page,
  lesson: Lesson,
  taskId = lesson.taskIds[0],
): Promise<{ change?: (body: AnalysesBody) => AnalysesBody }> => {
  const state: { change?: (body: AnalysesBody) => AnalysesBody } = {};
  await page.route(
    (url) => url.pathname === analysesPathOf(lesson, taskId),
    async (route) => {
      if (route.request().method() !== "GET" || !state.change) {
        return route.fallback();
      }
      const response = await route.fetch();
      const body = (await response.json()) as AnalysesBody;

      return route.fulfill({ response, json: state.change(body) });
    },
  );

  return state;
};

/** Marks the page to show the real names of students, before it loads. */
export const showRealNames = (page: Page) =>
  page.addInitScript(() =>
    localStorage.setItem(
      "anonymization",
      JSON.stringify({ showActualName: true }),
    ),
  );
