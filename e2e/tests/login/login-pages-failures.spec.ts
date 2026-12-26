import { expect, test } from "../../helpers";
import { expectKnownDefect } from "../task/task-form-fields-helpers";
import {
  LoginPageModel,
  setupProvider,
  startedSignIn,
  storedSignIn,
  studentLink,
  studentPath,
  teacherPath,
  texts,
} from "./login-pages-helpers";

test.describe("the teacher button", () => {
  test("shows its spinner while the provider is asked, and a second click starts nothing", async ({
    page,
    baseURL,
  }) => {
    const provider = await setupProvider(page, { discovery: "hold" });
    const login = LoginPageModel.teacher(page);
    await login.open(baseURL!, teacherPath);

    await login.button.click();
    // the button hides its content while it works, so the spinner is counted
    await expect(login.spinner).toHaveCount(1);
    // a click event which the page receives although the button is busy
    await login.button.dispatchEvent("click");

    await expect.poll(() => provider.discoveryRequests()).toBe(1);
    provider.release();
    await startedSignIn(page, provider);
    expect(provider.discoveryRequests()).toBe(1);
    expect(provider.authorizeUrls()).toHaveLength(1);
  });

  test("shows a message, stores nothing and stays on the page when the provider cannot be reached", async ({
    page,
    baseURL,
  }) => {
    const provider = await setupProvider(page, { discovery: "server-error" });
    const login = LoginPageModel.teacher(page);
    await login.open(baseURL!, teacherPath);

    await login.button.click();

    await expect(page.getByText(texts.startFailed)).toBeVisible();
    // the handler catches the failure, so the button shows its success mark
    await expect(login.successIcon).toBeVisible();
    await expect(login.failureIcon).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(teacherPath);
    expect(await storedSignIn(page)).toBeNull();
    expect(provider.authorizeUrls()).toHaveLength(0);
  });

  test("starts the sign-in on a second try, because the failed answer was not kept", async ({
    page,
    baseURL,
  }) => {
    const provider = await setupProvider(page, { discovery: "abort" });
    const login = LoginPageModel.teacher(page);
    await login.open(baseURL!, teacherPath);
    await login.button.click();
    await expect(page.getByText(texts.startFailed)).toBeVisible();
    // the button ignores clicks while its result mark is shown
    await expect(login.successIcon).toHaveCount(0);
    provider.answerDiscovery("ok");

    await login.button.click();

    const { stored } = await startedSignIn(page, provider);
    expect(stored.isStudent).toBe(false);
    expect(provider.discoveryRequests()).toBe(2);
  });
});

test.describe("the student button", () => {
  test("shows nothing when the provider cannot be reached, which is a rejection nobody handles (known defect)", async ({
    page,
    baseURL,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const provider = await setupProvider(page, { discovery: "server-error" });
    const login = LoginPageModel.student(page);
    await login.open(baseURL!, `${studentPath}?${studentLink}`);

    await login.button.click();

    await expect.poll(() => provider.discoveryRequests()).toBe(1);
    // what happens today: the failure ends as an error of the page
    await expect.poll(() => errors.length).toBeGreaterThan(0);
    await login.expectIdle();
    expect(await storedSignIn(page)).toBeNull();
    expect(provider.authorizeUrls()).toHaveLength(0);
    // the teacher page tells its user; the student page does not
    await expectKnownDefect(
      expect(page.getByText(texts.startFailed)).toBeVisible({ timeout: 1000 }),
    );
  });

  test("can be tried again after a failure, with no result mark in between", async ({
    page,
    baseURL,
  }) => {
    const provider = await setupProvider(page, { discovery: "abort" });
    page.on("pageerror", () => undefined);
    const login = LoginPageModel.student(page);
    await login.open(baseURL!, `${studentPath}?${studentLink}`);
    await login.button.click();
    await expect.poll(() => provider.discoveryRequests()).toBe(1);
    provider.answerDiscovery("ok");

    await login.button.click();

    const { stored } = await startedSignIn(page, provider);
    expect(stored.isStudent).toBe(true);
  });
});
