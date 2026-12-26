import { useAdminUser } from "../../authentication-helpers";
import {
  adminId,
  chooseTeacher,
  openCreateFormFromList,
} from "../classes/class-create-helpers";
import { expect, test } from "../../helpers";
import { failRequests } from "../task/task-form-submit-helpers";
import { toasts } from "../sessions/session-update-helpers";
import {
  authenticationKey,
  classManagerHeading,
  openLogin,
  watchHosts,
  watchReports,
  watchSockets,
} from "./app-shell-helpers";

test.describe("the providers around every page", () => {
  test("give the first element the font class and the pages the font of the theme, with no error reported at load", async ({
    page,
    baseURL,
  }) => {
    const reports = watchReports(page);

    await openLogin(page, baseURL!);

    const look = await page.evaluate(() => {
      const first = document.getElementById("__next")!.firstElementChild!;

      return {
        className: first.className,
        font: window.getComputedStyle(document.body).fontFamily,
      };
    });
    expect(look.className).not.toBe("");
    expect(look.font).toMatch(/^Inter,/);
    expect(reports.pageErrors).toEqual([]);
    expect(reports.consoleErrors).toEqual([]);
  });

  test("reports a hydration error to a visitor whose language is French, not to one whose language is English (known quirk?)", async ({
    browser,
    baseURL,
  }) => {
    const english = await browser.newContext({ locale: "en-US", baseURL });
    const englishPage = await english.newPage();
    const englishReports = watchReports(englishPage);
    await openLogin(englishPage, baseURL!);
    await english.close();
    const french = await browser.newContext({ locale: "fr-FR", baseURL });
    const frenchPage = await french.newPage();
    const frenchReports = watchReports(frenchPage);

    await frenchPage.goto(`${baseURL}/login`);

    await expect(frenchPage.getByTestId("signin-button")).toBeVisible();
    expect(englishReports.pageErrors).toEqual([]);
    expect(frenchReports.pageErrors).toHaveLength(1);
    expect(frenchReports.pageErrors[0]).toContain("Minified React error #418");
    await french.close();
  });

  test("keep the container for the embedded apps empty, after the page and in front of nothing else of the app", async ({
    page,
    baseURL,
  }) => {
    await openLogin(page, baseURL!);

    const order = await page.evaluate(() => {
      const ids = [...document.body.children].map((child) => child.id);

      return {
        app: ids.indexOf("__next"),
        scratch: ids.indexOf("scratch"),
        scratchChildren: document.getElementById("scratch")?.children.length,
      };
    });
    expect(order.app).toBeGreaterThanOrEqual(0);
    expect(order.scratch).toBeGreaterThan(order.app);
    expect(order.scratchChildren).toBe(0);
  });

  test("send every request of a page to the own server, signed out and signed in", async ({
    page,
    context,
    baseURL,
  }) => {
    const requests = watchHosts(page);
    const ownHost = new URL(baseURL!).host;

    await openLogin(page, baseURL!);
    expect(requests.hosts()).toEqual([ownHost]);

    await useAdminUser(context);
    await page.goto(`${baseURL}/class`);
    await expect(classManagerHeading(page)).toBeVisible();
    expect(requests.hosts()).toEqual([ownHost]);
  });
});

test.describe("the connection of a page to the backend", () => {
  const expectOwnSocket = (url: string, baseURL: string): void => {
    const socket = new URL(url);
    expect(socket.host).toBe(new URL(baseURL).host);
    expect(socket.pathname).toBe("/socket.io/");
    expect(socket.searchParams.get("transport")).toBe("websocket");
  };

  test("is one web socket on the own server, for a visitor who is signed out", async ({
    page,
    baseURL,
  }) => {
    const sockets = watchSockets(page);

    await openLogin(page, baseURL!);

    await expect.poll(() => sockets.all.length).toBe(1);
    expectOwnSocket(sockets.all[0].url, baseURL!);
    expect(sockets.all[0].closed).toBe(false);
  });

  test("is one web socket on the own server, for a signed-in user", async ({
    page,
    context,
    baseURL,
  }) => {
    await useAdminUser(context);
    const sockets = watchSockets(page);

    await page.goto(`${baseURL}/class`);
    await expect(classManagerHeading(page)).toBeVisible();

    await expect.poll(() => sockets.all.length).toBe(1);
    expectOwnSocket(sockets.all[0].url, baseURL!);
  });

  test("stays the same when the user goes to another page of the app", async ({
    page,
    context,
    baseURL,
  }) => {
    await useAdminUser(context);
    const sockets = watchSockets(page);
    await page.goto(`${baseURL}/class`);
    await expect(classManagerHeading(page)).toBeVisible();
    await expect.poll(() => sockets.all.length).toBe(1);

    await page.getByRole("link", { name: "Home", exact: true }).click();

    await page.waitForURL(`${baseURL}/`);
    await expect(classManagerHeading(page)).toHaveCount(0);
    expect(sockets.all).toHaveLength(1);
    expect(sockets.all[0].closed).toBe(false);
  });

  test("is replaced by a new one when the user is signed out in another tab", async ({
    page,
    context,
    baseURL,
  }) => {
    await useAdminUser(context);
    const sockets = watchSockets(page);
    await page.goto(`${baseURL}/class`);
    await expect(classManagerHeading(page)).toBeVisible();
    await expect.poll(() => sockets.all.length).toBe(1);
    const other = await context.newPage();
    await other.goto(`${baseURL}/impressum`);

    await other.evaluate(
      (key) => window.localStorage.removeItem(key),
      authenticationKey,
    );

    await page.waitForURL(`${baseURL}/login?redirectUri=/class`);
    await expect.poll(() => sockets.all.length).toBe(2);
    expect(sockets.all.map((socket) => socket.closed)).toEqual([true, false]);
  });
});

test.describe("the messages of the app", () => {
  test("stay on the screen when the user goes to another page", async ({
    page,
    context,
    baseURL,
  }) => {
    await useAdminUser(context);
    const form = await openCreateFormFromList(page, baseURL!);
    await form.inputs.className.fill(`as ${Date.now().toString(36)}`);
    await chooseTeacher(form, adminId);
    await failRequests(page, "POST", "/api/v0/classes", { status: 500 });
    await form.submitButton.click();
    const failure = toasts(page, "There was an error creating the new Class");
    await expect(failure).toBeVisible();

    await page.getByRole("link", { name: "Home", exact: true }).click();

    await page.waitForURL(`${baseURL}/`);
    await expect(failure).toBeVisible();
  });
});
