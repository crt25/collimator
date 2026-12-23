/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { createStoredClass } from "../sessions/session-form-fields-helpers";
import {
  answerWith,
  classesPath,
  classPath,
  connectivityMessages,
  connectivityText,
  expectNone,
  gatewayAnswer,
  genericMessages,
  jsonAnswer,
  makeGate,
  routeRealClasses,
  spinner,
  watchConsole,
} from "./data-loading-helpers";

const className = () => `loading class ${Date.now()}`;

test.describe("a list which cannot be loaded", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the connectivity message once and no table when the server cannot be reached", async ({
    page,
    baseURL,
  }) => {
    await answerWith(page, "GET", classesPath, "abort");

    await page.goto(`${baseURL}/class`);

    await expect(connectivityMessages(page)).toHaveCount(1);
    await expect(genericMessages(page)).toHaveCount(0);
    await expect(page.getByTestId("class-list").locator("table")).toHaveCount(
      0,
    );
    await expect(spinner(page)).toHaveCount(0);
  });

  test("logs the technical error of a failed connection and shows none of its words", async ({
    page,
    baseURL,
  }) => {
    const logs = watchConsole(page);
    await answerWith(page, "GET", classesPath, "abort");

    await page.goto(`${baseURL}/class`);

    await expect(connectivityMessages(page)).toHaveCount(1);
    const logged = logs.lines.filter(
      (line) =>
        line.type === "error" &&
        line.text.startsWith(
          "[ErrorMessage] NetworkError: The backend could not be reached",
        ),
    );
    expect(logged.length).toBeGreaterThanOrEqual(1);
    const bodyText = (await page.locator("body").innerText()).toLowerCase();
    expect(bodyText).not.toContain("failed to fetch");
    expect(bodyText).not.toContain("networkerror");
    expect(bodyText).not.toContain("load failed");
    expect(bodyText).not.toContain("backend could not be reached");
  });

  test("shows the general loading message, not the connectivity one, when the server answers with an error", async ({
    page,
    baseURL,
  }) => {
    const logs = watchConsole(page);
    await answerWith(
      page,
      "GET",
      classesPath,
      jsonAnswer(500, { message: "boom" }),
    );

    await page.goto(`${baseURL}/class`);

    await expect(genericMessages(page)).toHaveCount(1);
    await expect(page.getByText(connectivityText)).toHaveCount(0);
    await expect(page.getByTestId("class-list").locator("table")).toHaveCount(
      0,
    );
    await expect(spinner(page)).toHaveCount(0);
    expect(
      logs.lines.some(
        (line) =>
          line.type === "error" &&
          line.text.startsWith("[ErrorMessage] ApiError: boom"),
      ),
    ).toBe(true);
  });

  test("keeps the message of the server out of the page and in the console", async ({
    page,
    baseURL,
  }) => {
    const logs = watchConsole(page);
    await answerWith(
      page,
      "GET",
      classesPath,
      jsonAnswer(500, { message: "secret detail" }),
    );

    await page.goto(`${baseURL}/class`);

    await expect(genericMessages(page)).toHaveCount(1);
    expect(await page.locator("body").innerText()).not.toContain(
      "secret detail",
    );
    expect(
      logs.lines.some(
        (line) =>
          line.type === "error" &&
          line.text.startsWith("[ErrorMessage] ApiError: secret detail"),
      ),
    ).toBe(true);
  });

  test("shows the general loading message when the answer is a page of a gateway", async ({
    page,
    baseURL,
  }) => {
    const logs = watchConsole(page);
    await answerWith(page, "GET", classesPath, gatewayAnswer(502));

    await page.goto(`${baseURL}/class`);

    await expect(genericMessages(page)).toHaveCount(1);
    await expect(page.getByText(connectivityText)).toHaveCount(0);
    expect(await page.locator("body").innerText()).not.toContain("Bad Gateway");
    // the answer is not JSON: the error is not an ApiError
    expect(
      logs.lines.some(
        (line) =>
          line.type === "error" &&
          line.text.startsWith("[ErrorMessage] SyntaxError:"),
      ),
    ).toBe(true);
  });

  test("shows the general loading message when a successful answer has no body", async ({
    page,
    baseURL,
  }) => {
    const logs = watchConsole(page);
    await answerWith(page, "GET", classesPath, {
      status: 200,
      contentType: "application/json",
      body: "",
    });

    await page.goto(`${baseURL}/class`);

    await expect(genericMessages(page)).toHaveCount(1);
    await expect(page.getByTestId("class-list").locator("table")).toHaveCount(
      0,
    );
    expect(
      logs.lines.some(
        (line) =>
          line.type === "error" &&
          line.text.startsWith("[ErrorMessage] SyntaxError:"),
      ),
    ).toBe(true);
  });

  test("shows the general loading message for a class which does not exist", async ({
    page,
    baseURL,
  }) => {
    const answered = page.waitForResponse(
      (response) => new URL(response.url()).pathname === classPath(999998),
    );

    await page.goto(`${baseURL}/class/999998/detail`);

    expect((await answered).status()).toBe(404);
    await expect(genericMessages(page)).toHaveCount(1);
    await expect(page.locator("form")).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
  });

  test("shows a spinner and no message or table while the first request is outstanding", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(request, apiURL, className());
    const { gate, open } = makeGate();
    await routeRealClasses(page, (item) => item.id === classId, gate);

    await page.goto(`${baseURL}/class`);

    await expect(spinner(page)).toBeVisible();
    await expect(page.getByTestId(`class-${classId}-name`)).toHaveCount(0);
    await expectNone(genericMessages(page));
    await expectNone(connectivityMessages(page));

    open();

    await expect(page.getByTestId(`class-${classId}-name`)).toBeVisible();
    await expect(spinner(page)).toHaveCount(0);
  });
});
