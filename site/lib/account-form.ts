import { AccountsError } from "./accounts.ts";

/**
 * Accessible account-form rules (research idea 12).
 *
 * The component owns DOM focus; this module owns validation, error summary
 * ordering and the split between field errors and a service-level error. That
 * split is what lets the UI say "the server is unavailable" without marking a
 * password invalid, and turn a clear server response into a linked field error.
 */

export type AccountFieldId =
  | "account-identifier"
  | "account-email"
  | "account-username"
  | "account-password"
  | "account-new-password"
  | "account-reset-password";

export type AccountFieldErrors = Partial<Record<AccountFieldId, string>>;

export type AccountIssue = {
  field?: AccountFieldId;
  message: string;
};

export type AuthErrorContext = "signin" | "create" | "reset" | "forgot" | "signed-in";

const FIELD_ORDER: readonly AccountFieldId[] = [
  "account-identifier",
  "account-email",
  "account-username",
  "account-password",
  "account-new-password",
  "account-reset-password",
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-z0-9_.]+$/;

export function isValidEmail(value: string): boolean {
  const email = value.trim();
  return email.length <= 254 && EMAIL_RE.test(email);
}

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

/** Field errors in form order, then any form-level (service) error. */
export function accountIssues(fields: AccountFieldErrors, form: string | null): AccountIssue[] {
  const issues: AccountIssue[] = [];
  for (const field of FIELD_ORDER) {
    const message = fields[field];
    if (message) issues.push({ field, message });
  }
  for (const [field, message] of Object.entries(fields) as [AccountFieldId, string | undefined][]) {
    if (!FIELD_ORDER.includes(field) && message) issues.push({ field, message });
  }
  if (form && form.trim().length > 0) issues.push({ message: form });
  return issues;
}

/** The `aria-describedby` value for an input: its inline error, then its hint. */
export function describedBy(
  field: AccountFieldId,
  fields: AccountFieldErrors,
  hintId?: string,
): string | undefined {
  const ids = [fields[field] ? `${field}-error` : null, hintId ?? null].filter(Boolean);
  return ids.length > 0 ? ids.join(" ") : undefined;
}

export function validateSignIn(input: { identifier: string; password: string }): AccountFieldErrors {
  const errors: AccountFieldErrors = {};
  if (input.identifier.trim().length === 0) {
    errors["account-identifier"] = "Enter your email address or username.";
  }
  if (input.password.length === 0) {
    errors["account-password"] = "Enter your password.";
  }
  return errors;
}

export function validateCreate(input: {
  email: string;
  username: string;
  password: string;
}): AccountFieldErrors {
  const errors: AccountFieldErrors = {};
  const email = input.email.trim();
  if (email.length === 0) {
    errors["account-email"] = "Enter your email address.";
  } else if (!isValidEmail(email)) {
    errors["account-email"] = "Enter an email address in the right format, like name@example.com.";
  }

  const username = normalizeUsername(input.username);
  if (username.length === 0) {
    errors["account-username"] = "Enter a username.";
  } else if (username.length < 3 || username.length > 30 || !USERNAME_RE.test(username)) {
    errors["account-username"] =
      "Usernames must be 3 to 30 characters using lowercase letters, digits, underscores or dots.";
  }

  if (input.password.length === 0) {
    errors["account-new-password"] = "Enter a password.";
  } else if (input.password.length < 8) {
    errors["account-new-password"] = "Passwords need at least 8 characters.";
  }
  return errors;
}

export function validateReset(input: { password: string }): AccountFieldErrors {
  const errors: AccountFieldErrors = {};
  if (input.password.length === 0) {
    errors["account-reset-password"] = "Enter a new password.";
  } else if (input.password.length < 8) {
    errors["account-reset-password"] = "Passwords need at least 8 characters.";
  }
  return errors;
}

export function validateForgot(input: { identifier: string }): AccountFieldErrors {
  const errors: AccountFieldErrors = {};
  const identifier = input.identifier.trim();
  if (identifier.length === 0) {
    errors["account-identifier"] = "Enter the email address for your account.";
  } else if (!isValidEmail(identifier)) {
    errors["account-identifier"] =
      "Enter the email address for your account. A username cannot receive a reset link.";
  }
  return errors;
}

/**
 * Turn a thrown auth error into linked field errors or a form-level service
 * error. Network/server outages never mark a field invalid; wrong credentials
 * point to the password field while keeping the word "unavailable" out of it.
 */
export function classifyAuthError(
  cause: unknown,
  context: AuthErrorContext,
): { fields: AccountFieldErrors; form: string | null } {
  const code = cause instanceof AccountsError ? cause.code : undefined;
  const message =
    cause instanceof Error && cause.message.trim().length > 0
      ? cause.message
      : "Something went wrong. Try again.";

  if (code === "NETWORK_ERROR" || code === "SERVER_UNAVAILABLE") {
    return { fields: {}, form: message };
  }

  if (context === "signin") {
    if (code === "INVALID_EMAIL_OR_PASSWORD" || code === "INVALID_USERNAME_OR_PASSWORD") {
      // The same server response covers a mistyped identifier and a wrong
      // password, so it stays form-level instead of blaming one input.
      return { fields: {}, form: message };
    }
    if (code === "INVALID_EMAIL" || code === "VALIDATION_ERROR") {
      return { fields: { "account-identifier": message }, form: null };
    }
    if (code === "PASSWORD_TOO_SHORT" || code === "PASSWORD_TOO_LONG") {
      return { fields: { "account-password": message }, form: null };
    }
  }

  if (context === "create") {
    if (code === "VALIDATION_ERROR" || code === "INVALID_EMAIL") {
      return { fields: { "account-email": message }, form: null };
    }
    if (code === "USER_ALREADY_EXISTS" || code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") {
      return { fields: { "account-email": message }, form: null };
    }
    if (
      code === "USERNAME_TOO_SHORT" ||
      code === "USERNAME_TOO_LONG" ||
      code === "INVALID_USERNAME" ||
      code === "USERNAME_IS_ALREADY_TAKEN"
    ) {
      return { fields: { "account-username": message }, form: null };
    }
    if (code === "PASSWORD_TOO_SHORT" || code === "PASSWORD_TOO_LONG") {
      return { fields: { "account-new-password": message }, form: null };
    }
  }

  if (context === "reset") {
    if (code === "PASSWORD_TOO_SHORT" || code === "PASSWORD_TOO_LONG") {
      return { fields: { "account-reset-password": message }, form: null };
    }
  }

  if (context === "forgot" && code === "VALIDATION_ERROR") {
    return { fields: { "account-identifier": message }, form: null };
  }

  return { fields: {}, form: message };
}
