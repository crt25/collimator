import { Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";

/** The page which completes the sign-in after the identity provider. */
export class OidcRedirectPageModel {
  readonly waitingHeading: Locator;
  readonly failureHeading: Locator;
  readonly retryLink: Locator;
  readonly form: Locator;
  readonly password: Locator;
  readonly backupPassword: Locator;
  readonly submit: Locator;

  protected constructor(readonly page: Page) {
    this.waitingHeading = page.getByText("You are being authenticated...");
    this.failureHeading = page.getByText("Authentication failed");
    this.retryLink = page.getByRole("link", { name: "Retry" });
    this.form = page.getByTestId("user-sign-in-form");
    this.password = page.getByTestId("password");
    this.backupPassword = page.getByTestId("backupPassword");
    this.submit = page.getByTestId("submit");
  }

  static create(page: Page): OidcRedirectPageModel {
    return new OidcRedirectPageModel(page);
  }

  /** The page has given up: the failure heading and the retry link show. */
  async expectFailed(): Promise<void> {
    await expect(this.failureHeading).toBeVisible();
    await expect(this.retryLink).toBeVisible();
  }

  async expectRetryTo(path: string): Promise<void> {
    await expect(this.retryLink).toHaveAttribute("href", path);
  }
}
