# Login Feature — Test Cases

> **Scope:** Login feature only (authentication entry, validation, error handling, session/redirect, and basic security & accessibility checks).
> **Note:** `qa-office` does not currently implement a `/login` route or auth backend, so these test cases use standard web login conventions (`BASE_URL/login`) and can be mapped directly to your target application.

---

## 1. Functional / Happy Path

### TC-LOGIN-001: Successful login with valid credentials
- **Priority:** P0 (Critical)
- **Type:** E2E / Functional
- **Preconditions:** A valid user account exists (`TEST_USER_EMAIL` / `TEST_USER_PASSWORD`); user is logged out.
- **Steps:**
  1. Navigate to `/login`.
  2. Enter a valid email/username in the email field.
  3. Enter the matching valid password in the password field.
  4. Click the **Sign In / Log In** button.
- **Expected Result:**
  - Authentication request succeeds (HTTP `200`).
  - User is redirected to the authenticated landing page (e.g., `/dashboard` or `/`).
  - Authenticated session/cookie/token is established and persists across a page reload.

### TC-LOGIN-002: Submit login form using Enter key
- **Priority:** P1 (High)
- **Type:** E2E / Usability
- **Preconditions:** User is on `/login`.
- **Steps:**
  1. Enter valid email and valid password.
  2. Press `Enter` while focus is inside the password input.
- **Expected Result:**
  - Form submits and logs the user in, identical to clicking the submit button.

### TC-LOGIN-003: Redirect to originally requested protected route after login
- **Priority:** P1 (High)
- **Type:** E2E / Navigation
- **Preconditions:** User is logged out.
- **Steps:**
  1. Navigate directly to a protected route (e.g., `/settings` or `/projects`).
  2. Verify redirect to `/login` (with optional `redirect`/`next` query param).
  3. Log in with valid credentials.
- **Expected Result:**
  - After successful login, user is redirected back to the originally requested protected route.

### TC-LOGIN-004: "Remember Me" persists session across browser contexts/restarts
- **Priority:** P2 (Medium)
- **Type:** E2E / Session
- **Preconditions:** Login form includes a "Remember me" checkbox; user is logged out.
- **Steps:**
  1. Navigate to `/login`.
  2. Enter valid credentials and check **Remember me**.
  3. Submit the form and verify login succeeds.
  4. Reload or reopen the page with persisted storage/cookies.
- **Expected Result:**
  - User remains authenticated without being prompted to log in again.

---

## 2. Validation & Negative Cases

### TC-LOGIN-005: Login fails with incorrect password
- **Priority:** P0 (Critical)
- **Type:** E2E / Negative
- **Preconditions:** Valid user email exists; user is on `/login`.
- **Steps:**
  1. Enter a valid email.
  2. Enter an incorrect password.
  3. Click **Sign In**.
- **Expected Result:**
  - Login is rejected (HTTP `401`).
  - User remains on `/login`.
  - A generic error message is displayed (e.g., `"Invalid email or password"`), without revealing whether the email exists.

### TC-LOGIN-006: Login fails with unregistered email
- **Priority:** P0 (Critical)
- **Type:** E2E / Negative
- **Preconditions:** Email is not registered; user is on `/login`.
- **Steps:**
  1. Enter an unregistered email (e.g., `unknown@example.com`).
  2. Enter any non-empty password.
  3. Click **Sign In**.
- **Expected Result:**
  - Login is rejected (HTTP `401`).
  - User remains on `/login`.
  - Generic invalid credentials message is shown (same wording as TC-LOGIN-005 to prevent account enumeration).

### TC-LOGIN-007: Empty email and password submission
- **Priority:** P1 (High)
- **Type:** E2E / Validation
- **Preconditions:** User is on `/login`.
- **Steps:**
  1. Leave both email and password fields empty.
  2. Click **Sign In**.
- **Expected Result:**
  - Form is not submitted to the server (or returns validation error).
  - Required-field validation feedback is shown for email and password.

### TC-LOGIN-008: Invalid email format validation
- **Priority:** P1 (High)
- **Type:** E2E / Validation
- **Preconditions:** User is on `/login`.
- **Steps:**
  1. Enter an invalid email string (e.g., `not-an-email` or `user@`).
  2. Enter a password.
  3. Click **Sign In**.
- **Expected Result:**
  - Client-side or server-side validation prevents login and displays an email format error.

### TC-LOGIN-009: Leading/trailing whitespace in email
- **Priority:** P2 (Medium)
- **Type:** Functional / Edge Case
- **Preconditions:** Valid user account exists.
- **Steps:**
  1. Enter `"  valid.user@example.com  "` with leading/trailing spaces.
  2. Enter valid password and click **Sign In**.
- **Expected Result:**
  - Email is trimmed (or rejected cleanly with a clear validation message), never causing a server `500` error.

---

## 3. UI, Security & Accessibility

### TC-LOGIN-010: Password field masks input and toggles visibility
- **Priority:** P2 (Medium)
- **Type:** E2E / UI
- **Preconditions:** User is on `/login`.
- **Steps:**
  1. Type a password into the password field.
  2. Verify input `type` is `"password"`.
  3. Click the show/hide password toggle (if present).
  4. Click the toggle again.
- **Expected Result:**
  - Password characters are masked by default (`type="password"`).
  - Clicking the toggle reveals (`type="text"`) and then re-masks (`type="password"`) the password.

### TC-LOGIN-011: Submit button prevents duplicate requests while loading
- **Priority:** P2 (Medium)
- **Type:** E2E / Reliability
- **Preconditions:** User is on `/login`; network response is slow/throttled.
- **Steps:**
  1. Enter valid credentials.
  2. Rapidly double-click **Sign In**.
- **Expected Result:**
  - Button enters a disabled/loading state after the first click; only one login API request is sent.

### TC-LOGIN-012: Rate limiting / account lockout after repeated failed attempts
- **Priority:** P1 (High)
- **Type:** Security
- **Preconditions:** User is on `/login`.
- **Steps:**
  1. Submit invalid credentials repeatedly (e.g., 5+ consecutive times).
- **Expected Result:**
  - Application throttles or locks further attempts (HTTP `429` or lockout message) and displays a clear retry/lockout notice.

### TC-LOGIN-013: Keyboard navigation and accessible form labels
- **Priority:** P2 (Medium)
- **Type:** Accessibility
- **Preconditions:** User is on `/login`.
- **Steps:**
  1. Navigate the form using only `Tab` / `Shift+Tab`.
  2. Inspect email, password, and submit controls for accessible labels/roles.
- **Expected Result:**
  - Focus order follows Email -> Password -> Remember Me (if present) -> Submit.
  - All inputs have associated `<label>` or `aria-label` attributes, and error messages are announced (e.g., `role="alert"` or `aria-live`).
