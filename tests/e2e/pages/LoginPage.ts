import type { Locator, Page } from '@playwright/test';

/**
 * Page Object Model for the Login page.
 *
 * Locators use accessible roles and labels so they work cleanly across
 * standard login implementations. Override selectors via env or subclassing
 * if your target app uses different labels or routes.
 */
export class LoginPage {
  readonly page: Page;
  readonly path: string;
  readonly emailInput: Locator;
  readonly passwordInput: Locator;
  readonly submitButton: Locator;
  readonly rememberMeCheckbox: Locator;
  readonly togglePasswordButton: Locator;
  readonly errorBanner: Locator;

  constructor(page: Page, path = process.env.LOGIN_PATH ?? '/login') {
    this.page = page;
    this.path = path;

    this.emailInput = page.getByLabel(/email|username/i);
    this.passwordInput = page.getByLabel(/^password$/i);
    this.submitButton = page.getByRole('button', { name: /sign in|log in|login/i });
    this.rememberMeCheckbox = page.getByRole('checkbox', { name: /remember me/i });
    this.togglePasswordButton = page.getByRole('button', {
      name: /show password|hide password|toggle password/i,
    });
    this.errorBanner = page.getByRole('alert');
  }

  async goto(): Promise<void> {
    await this.page.goto(this.path);
  }

  async fillCredentials(email: string, password: string): Promise<void> {
    await this.emailInput.fill(email);
    await this.passwordInput.fill(password);
  }

  async login(
    email: string,
    password: string,
    options: { rememberMe?: boolean } = {},
  ): Promise<void> {
    await this.fillCredentials(email, password);
    if (options.rememberMe) {
      await this.rememberMeCheckbox.check();
    }
    await this.submitButton.click();
  }
}
