import { expect, test } from "../../helpers";
import { returningTeacher } from "./oidc-redirect-helpers";
import {
  callbackPath,
  openCard,
  passwords,
  stored,
  texts,
} from "./teacher-key-setup-helpers";

test.describe("the card of the teacher key setup", () => {
  test("shows the form of a first sign-in with both password fields", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model } = await openCard(page, baseURL!, apiURL);

    await expect(page.getByText(texts.title, { exact: true })).toBeVisible();
    await expect(
      page.getByText(texts.firstTimeDescription, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(texts.firstTimeExplanation, { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(texts.returningDescription)).toHaveCount(0);
    await expect(model.password).toBeVisible();
    await expect(model.backupPassword).toBeVisible();
    await expect(model.submit).toHaveValue("Sign In");
  });

  test("shows the form of a returning teacher with one password field", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: await returningTeacher(passwords.first),
    });

    await expect(page.getByText(texts.title, { exact: true })).toBeVisible();
    await expect(
      page.getByText(texts.returningDescription, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(texts.returningExplanation, { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(texts.firstTimeDescription)).toHaveCount(0);
    await expect(model.password).toBeVisible();
    await expect(model.backupPassword).toHaveCount(0);
    await expect(model.submit).toHaveValue("Sign In");
  });

  test("masks what is typed into both fields", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model } = await openCard(page, baseURL!, apiURL);

    await expect(model.password).toHaveAttribute("type", "password");
    await expect(model.backupPassword).toHaveAttribute("type", "password");
  });

  test("masks the field of a returning teacher", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: await returningTeacher(passwords.first),
    });

    await expect(model.password).toHaveAttribute("type", "password");
  });

  test("keeps the Sign In button disabled until something is typed", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model } = await openCard(page, baseURL!, apiURL);

    await expect(model.submit).toBeDisabled();
    await model.password.fill("x");
    await expect(model.submit).toBeEnabled();
  });

  test("refuses a submit without a password and sends nothing", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model, uploads } = await openCard(page, baseURL!, apiURL);

    await model.backupPassword.fill(passwords.second);
    await model.submit.click();

    await expect(model.field("password")).toContainText(
      "password is a required field",
    );
    await expect(model.field("backupPassword")).not.toContainText(
      "password is a required field",
    );
    expect(uploads.uploads()).toHaveLength(0);
    expect(page.url()).toContain(callbackPath);
    expect(await stored(page)).toBeNull();
  });
});
