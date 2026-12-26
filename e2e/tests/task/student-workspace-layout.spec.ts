import { Browser, BrowserContext, Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import { closeStudents, getLesson, Lesson } from "./solve-submit-helpers";
import { holdRequests, joinWithStub } from "./solve-load-helpers";
import { header, layout } from "./student-workspace-helpers";
import { getAuthenticationControllerLoginAnonymousStudentV0Url } from "@/api/collimator/generated/endpoints/authentication/authentication";

const contexts: BrowserContext[] = [];

/** The join page of the lesson, with a window of the given size. */
const openJoinPage = async (
  browser: Browser,
  lesson: Lesson,
  size: { width: number; height: number },
  prepare?: (page: Page) => Promise<unknown>,
): Promise<Page> => {
  const context = await browser.newContext({ viewport: size });
  contexts.push(context);
  const page = await context.newPage();
  await prepare?.(page);
  await page.goto(lesson.link);

  return page;
};

/**
 * The join page of a student who is signed in for another lesson: the page
 * waits for the sign-in of this one, which the test holds back.
 */
const openWaitingPage = async (
  browser: Browser,
  lesson: Lesson,
): Promise<Page> => {
  const page = await joinWithStub(browser, lesson);
  await page.evaluate(() => {
    const state = JSON.parse(
      window.localStorage.getItem("authenticationState")!,
    );
    state.sessionId = -1;
    window.localStorage.setItem("authenticationState", JSON.stringify(state));
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await holdRequests(
    page,
    getAuthenticationControllerLoginAnonymousStudentV0Url(),
  );
  await page.goto(lesson.link);

  return page;
};

/** Top and bottom of the page footer. */
const footerTop = (page: Page): Promise<{ top: number; bottom: number }> =>
  page.getByRole("link", { name: "Impressum" }).evaluate((link) => {
    const root = document.querySelector("header")!.parentElement!;
    let footer: Element = link;
    while (footer.parentElement !== root) {
      footer = footer.parentElement!;
    }
    const box = footer.getBoundingClientRect();

    return { top: box.top, bottom: box.bottom };
  });

const headerBottom = (page: Page): Promise<number> =>
  header(page).evaluate((element) => element.getBoundingClientRect().bottom);

test.describe("height of the solve page", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("lets the app fill the window below the header without scrolling the page", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);

    await page.setViewportSize({ width: 1280, height: 800 });

    await expect
      .poll(async () => {
        const frame = await page.locator("iframe").boundingBox();

        return Math.round(frame!.y + frame!.height);
      })
      .toBe(800);
    const frame = await page.locator("iframe").boundingBox();
    expect(frame!.y).toBe(await headerBottom(page));
    expect(await layout(page)).toEqual({ innerHeight: 800, scrollHeight: 800 });
  });

  test("grows the page beyond a short window instead of squeezing the header", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(async () => (await layout(page)).scrollHeight).toBe(800);
    const tall = await header(page).boundingBox();

    await page.setViewportSize({ width: 1280, height: 300 });

    await expect
      .poll(async () => (await layout(page)).scrollHeight)
      .toBeGreaterThan(300);
    const short = await header(page).boundingBox();
    expect(short).toEqual(tall);
    const frame = await page.locator("iframe").boundingBox();
    expect(frame!.height).toBeGreaterThan(300);
  });
});

test.describe("remaining height of the join page", () => {
  test.afterEach(async () => {
    await closeStudents();
    for (const context of contexts.splice(0)) {
      await context.close();
    }
  });

  test("lets the lesson fill the space down to the footer", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await openJoinPage(browser, lesson, {
      width: 1280,
      height: 800,
    });
    const join = page.getByTestId("join-session-button");
    await expect(join).toBeVisible();

    const container = await join.locator("xpath=../..").boundingBox();
    const footer = await footerTop(page);
    const above = container!.y - (await headerBottom(page));

    // the same space lies above and below the content
    expect(footer.top - (container!.y + container!.height)).toBeCloseTo(
      above,
      0,
    );
    expect(footer.bottom).toBe(800);
    expect(await layout(page)).toEqual({ innerHeight: 800, scrollHeight: 800 });
  });

  test("lets the waiting text fill the space down to the footer", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await openWaitingPage(browser, lesson);
    const waiting = page.getByText("Waiting for the teacher's machine");
    await expect(waiting).toBeVisible();

    const container = await waiting.boundingBox();
    const footer = await footerTop(page);
    const above = container!.y - (await headerBottom(page));

    expect(footer.top - (container!.y + container!.height)).toBeCloseTo(
      above,
      0,
    );
    expect(footer.bottom).toBe(800);
  });

  test("stacks the waiting text and the spinner in one column of the page width", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await openWaitingPage(browser, lesson);
    const waiting = page.getByText("Waiting for the teacher's machine");
    await expect(waiting).toBeVisible();

    const placement = await waiting.evaluate((container) => {
      const text = document.createRange();
      text.selectNodeContents(container.firstChild!);
      const textBox = text.getBoundingClientRect();
      const spinner = container.lastElementChild!.getBoundingClientRect();
      const parent = container.parentElement!.getBoundingClientRect();
      const own = container.getBoundingClientRect();

      return {
        spinnerBelowText: spinner.top >= textBox.bottom,
        sameWidth: own.width === parent.width,
        direction: getComputedStyle(container).flexDirection,
      };
    });

    expect(placement).toEqual({
      spinnerBelowText: true,
      sameWidth: true,
      direction: "column",
    });
  });
});
