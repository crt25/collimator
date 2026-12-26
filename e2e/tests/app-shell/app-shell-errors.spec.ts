import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";

test.describe("the page for an address the app does not have", () => {
  test("is part of the app and is shown to a signed-in user", async ({
    page,
    context,
    baseURL,
  }) => {
    await useAdminUser(context);

    await page.goto(`${baseURL}/404.html`);

    await expect(page.locator("#__next")).toContainText("404");
    await expect(page.locator("#__next")).toContainText(
      "This page could not be found.",
    );
    expect(page.url()).toBe(`${baseURL}/404.html`);
  });

  test("is shown to a visitor who is signed out as well, without a redirect to the login page", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/404.html`);

    await expect(page.locator("#__next")).toContainText("404");
    await expect(page.locator("#__next")).toContainText(
      "This page could not be found.",
    );
    await expect(page.getByTestId("signin-button")).toHaveCount(0);
    expect(page.url()).toBe(`${baseURL}/404.html`);
  });

  test("is not what the e2e server answers for an unknown address: it answers with its own text and status 404", async ({
    page,
    baseURL,
  }) => {
    const response = await page.goto(`${baseURL}/nonexistent`);

    expect(response?.status()).toBe(404);
    await expect(page.locator("body")).toHaveText("Cannot GET /nonexistent");
    await expect(page.locator("#__next")).toHaveCount(0);
  });
});
