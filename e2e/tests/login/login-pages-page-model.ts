import { Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";

/** One of the two pages which start a sign-in with the identity provider. */
export class LoginPageModel {
  readonly button: Locator;
  readonly spinner: Locator;
  readonly successIcon: Locator;
  readonly failureIcon: Locator;
  readonly signInLink: Locator;

  protected constructor(
    readonly page: Page,
    buttonTestId: string,
  ) {
    this.button = page.getByTestId(buttonTestId);
    this.spinner = page.getByTestId("loading-spinner");
    this.successIcon = page.getByTestId("success-icon");
    this.failureIcon = page.getByTestId("failure-icon");
    this.signInLink = page.getByTestId("sign-in-button");
  }

  static teacher(page: Page): LoginPageModel {
    return new LoginPageModel(page, "signin-button");
  }

  static student(page: Page): LoginPageModel {
    return new LoginPageModel(page, "signin-student-button");
  }

  async open(baseURL: string, path: string): Promise<void> {
    await this.page.goto(`${baseURL}${path}`);
    await expect(this.page.getByText("Welcome to ClassMosaic!")).toBeVisible();
  }

  /** The button is usable again: no spinner and no result mark. */
  async expectIdle(): Promise<void> {
    await expect(this.spinner).toHaveCount(0);
    await expect(this.successIcon).toHaveCount(0);
    await expect(this.failureIcon).toHaveCount(0);
  }
}
