import { expect, test } from '@playwright/test';
import { LoginPage } from './pages/LoginPage';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const VALID_EMAIL = process.env.TEST_USER_EMAIL ?? 'qa.user@example.com';
const VALID_PASSWORD = process.env.TEST_USER_PASSWORD ?? 'ValidPass123!';
const POST_LOGIN_URL_PATTERN = new RegExp(
  process.env.POST_LOGIN_URL_REGEX ?? '/(dashboard|projects|home)?$',
);

test.describe('Login Feature', () => {
  test.use({ baseURL: BASE_URL });

  test('TC-LOGIN-001: logs in successfully with valid credentials', async ({ page }) => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();

    await loginPage.login(VALID_EMAIL, VALID_PASSWORD);

    await expect(page).not.toHaveURL(/\/login/i);
    await expect(page).toHaveURL(POST_LOGIN_URL_PATTERN);
  });

  test('TC-LOGIN-002: submits login form when pressing Enter in password field', async ({
    page,
  }) => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();

    await loginPage.fillCredentials(VALID_EMAIL, VALID_PASSWORD);
    await loginPage.passwordInput.press('Enter');

    await expect(page).not.toHaveURL(/\/login/i);
  });

  test('TC-LOGIN-005: shows error and stays on login page for wrong password', async ({
    page,
  }) => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();

    await loginPage.login(VALID_EMAIL, 'WrongPassword999!');

    await expect(page).toHaveURL(/\/login/i);
    await expect(loginPage.errorBanner).toBeVisible();
    await expect(loginPage.errorBanner).toContainText(/invalid|incorrect|failed/i);
  });

  test('TC-LOGIN-006: shows generic error for unregistered email', async ({ page }) => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();

    await loginPage.login('unregistered.user@example.com', 'SomePassword123!');

    await expect(page).toHaveURL(/\/login/i);
    await expect(loginPage.errorBanner).toBeVisible();
    await expect(loginPage.errorBanner).toContainText(/invalid|incorrect|failed/i);
  });

  test('TC-LOGIN-007: prevents login when email and password are empty', async ({ page }) => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();

    await loginPage.submitButton.click();

    await expect(page).toHaveURL(/\/login/i);
    const emailValid = await loginPage.emailInput.evaluate(
      (el) => (el as HTMLInputElement).checkValidity(),
    );
    const passwordValid = await loginPage.passwordInput.evaluate(
      (el) => (el as HTMLInputElement).checkValidity(),
    );
    expect(emailValid && passwordValid).toBe(false);
  });

  test('TC-LOGIN-008: rejects malformed email address', async ({ page }) => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();

    await loginPage.login('not-a-valid-email', VALID_PASSWORD);

    await expect(page).toHaveURL(/\/login/i);
    const emailValid = await loginPage.emailInput.evaluate(
      (el) => (el as HTMLInputElement).checkValidity(),
    );
    if (emailValid) {
      await expect(loginPage.errorBanner).toBeVisible();
    }
  });

  test('TC-LOGIN-010: masks password input by default and toggles visibility', async ({
    page,
  }) => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();

    await loginPage.passwordInput.fill(VALID_PASSWORD);
    await expect(loginPage.passwordInput).toHaveAttribute('type', 'password');

    if (await loginPage.togglePasswordButton.isVisible()) {
      await loginPage.togglePasswordButton.click();
      await expect(loginPage.passwordInput).toHaveAttribute('type', 'text');

      await loginPage.togglePasswordButton.click();
      await expect(loginPage.passwordInput).toHaveAttribute('type', 'password');
    }
  });

  test('TC-LOGIN-013: supports keyboard-only navigation across login controls', async ({
    page,
  }) => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();

    await loginPage.emailInput.focus();
    await expect(loginPage.emailInput).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(loginPage.passwordInput).toBeFocused();
  });
});
