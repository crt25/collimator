import { useAdminUser } from "../../authentication-helpers";
import { expect, jsonResponse, test } from "../../helpers";
import { expectKnownDefect } from "../task/task-form-fields-helpers";
import {
  chooseFrench,
  LoginPageModel,
  setupProvider,
  startedSignIn,
  studentLink,
  studentPath,
  teacherPath,
  texts,
} from "./login-pages-helpers";
import { getSessionsControllerIsAnonymousV0Url } from "@/api/collimator/generated/endpoints/sessions/sessions";

test.describe("the teacher login page", () => {
  test("shows its title, heading, card and button", async ({
    page,
    baseURL,
  }) => {
    const login = LoginPageModel.teacher(page);

    await login.open(baseURL!, teacherPath);

    await expect(page).toHaveTitle(texts.teacherTitle);
    await expect(page.getByText(texts.heading)).toBeVisible();
    await expect(page.getByText(texts.teacherDescription)).toBeVisible();
    await expect(
      page.getByText(texts.teacherCardTitle, { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(texts.teacherCardText)).toBeVisible();
    await expect(login.button).toHaveText(texts.button);
    await expect(
      page.getByRole("link", { name: /imprint|impressum/i }),
    ).toBeVisible();
  });

  test("has no sign-in link in the header but keeps the language chooser", async ({
    page,
    baseURL,
  }) => {
    const login = LoginPageModel.teacher(page);

    await login.open(baseURL!, teacherPath);

    await expect(login.signInLink).toHaveCount(0);
    await expect(page.getByRole("button", { name: "English" })).toBeVisible();
  });

  test("still shows the sign-in card to a user who is signed in, and stays", async ({
    page,
    context,
    baseURL,
  }) => {
    await useAdminUser(context);
    const login = LoginPageModel.teacher(page);

    await login.open(baseURL!, teacherPath);

    await expect(login.button).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(teacherPath);
  });

  test("is shown in French when the language is chosen", async ({
    page,
    baseURL,
  }) => {
    const login = LoginPageModel.teacher(page);
    await login.open(baseURL!, teacherPath);

    await chooseFrench(page);

    await expect(page.getByText("Connexion", { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        "Vous êtes sur le point d'accéder au portail des enseignants.",
      ),
    ).toBeVisible();
    await expect(
      page.getByText("Connexion Enseignant", { exact: true }),
    ).toBeVisible();
    await expect(login.button).toHaveText("S'authentifier avec Microsoft");
  });

  test("keeps only what comes before the first ampersand of the page to come back to (known defect)", async ({
    page,
    baseURL,
  }) => {
    const route = "/class/1/session/2/task/3/detail?a=1&b=2";
    const provider = await setupProvider(page);
    await page.goto(`${baseURL}${route}`);
    const login = LoginPageModel.teacher(page);
    await expect(login.button).toBeVisible();

    await login.button.click();

    const { stored } = await startedSignIn(page, provider);
    // control: the part before the ampersand is kept
    expect(stored.redirectPath).toContain("/class/1/session/2/task/3/detail");
    await expectKnownDefect(
      Promise.resolve().then(() => expect(stored.redirectPath).toBe(route)),
    );
  });
});

test.describe("the student login page", () => {
  test("shows its title, heading, card and button for a complete link", async ({
    page,
    baseURL,
  }) => {
    const login = LoginPageModel.student(page);

    await login.open(baseURL!, `${studentPath}?${studentLink}`);

    await expect(page).toHaveTitle(texts.studentTitle);
    await expect(page.getByText(texts.studentDescription)).toBeVisible();
    await expect(
      page.getByText(texts.studentCardTitle, { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(texts.studentCardText)).toBeVisible();
    await expect(login.button).toHaveText(texts.button);
    await expect(login.signInLink).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: /imprint|impressum/i }),
    ).toBeVisible();
  });

  for (const [missing, query] of [
    ["all parameters", ""],
    ["the class", "?sessionId=2&key=abc"],
    ["the lesson", "?classId=1&key=abc"],
    ["the key", "?classId=1&sessionId=2"],
  ] as const) {
    test(`shows only the text of an invalid link when ${missing} are missing, without card and footer`, async ({
      page,
      baseURL,
    }) => {
      await page.goto(`${baseURL}${studentPath}${query}`);

      await expect(page.getByText(texts.invalidLink)).toBeVisible();
      await expect(page.getByTestId("signin-student-button")).toHaveCount(0);
      await expect(
        page.getByText(texts.studentCardTitle, { exact: true }),
      ).toHaveCount(0);
      await expect(page.getByTestId("sign-in-button")).toHaveCount(0);
      await expect(
        page.getByRole("link", { name: /imprint|impressum/i }),
      ).toHaveCount(0);
    });
  }

  test("is shown in French when the language is chosen, but for the sentence under the heading, which stays English (known defect)", async ({
    page,
    baseURL,
  }) => {
    const login = LoginPageModel.student(page);
    await login.open(baseURL!, `${studentPath}?${studentLink}`);

    await chooseFrench(page);

    await expect(
      page.getByText("Authentifies-toi ci-dessous pour accéder à la leçon."),
    ).toBeVisible();
    await expect(login.button).toHaveText("S'authentifier avec Microsoft");
    // control: the sentence is on the page, in English
    await expect(page.getByText(texts.studentDescription)).toBeVisible();
    await expectKnownDefect(
      expect(
        page.getByText(
          "Vous êtes sur le point de rejoindre votre leçon en tant qu'élève.",
        ),
      ).toBeVisible({ timeout: 1000 }),
    );
  });

  test("is where a student without a login arrives from the join page of a lesson that is not anonymous", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    await page.route(
      `${apiURL}${getSessionsControllerIsAnonymousV0Url(2, 3)}`,
      (route) =>
        route.fulfill({
          ...jsonResponse,
          body: JSON.stringify({ id: 3, isAnonymous: false }),
        }),
    );

    await page.goto(`${baseURL}/class/2/session/3/join?key=abc`);

    await page.waitForURL(
      `${baseURL}${studentPath}?classId=2&sessionId=3&key=abc`,
    );
    await expect(LoginPageModel.student(page).button).toBeVisible();
    await expect(page.getByText(texts.studentDescription)).toBeVisible();
  });
});
