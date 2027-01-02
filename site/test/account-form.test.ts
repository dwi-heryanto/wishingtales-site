import assert from "node:assert/strict";
import test from "node:test";
import { AccountsError } from "../lib/accounts.ts";
import {
  accountIssues,
  classifyAuthError,
  describedBy,
  isValidEmail,
  normalizeUsername,
  validateCreate,
  validateForgot,
  validateReset,
  validateSignIn,
} from "../lib/account-form.ts";

test("sign-in validation names the empty fields", () => {
  assert.deepEqual(validateSignIn({ identifier: "  ", password: "" }), {
    "account-identifier": "Enter your email address or username.",
    "account-password": "Enter your password.",
  });
  assert.deepEqual(validateSignIn({ identifier: "ada@example.com", password: "secret" }), {});
});

test("account creation validates email, username and password", () => {
  assert.deepEqual(validateCreate({ email: "", username: "", password: "" }), {
    "account-email": "Enter your email address.",
    "account-username": "Enter a username.",
    "account-new-password": "Enter a password.",
  });
  assert.equal(
    validateCreate({ email: "not-an-email", username: "a", password: "short" })["account-email"],
    "Enter an email address in the right format, like name@example.com.",
  );
  assert.equal(
    validateCreate({ email: "ada@example.com", username: "a", password: "short" })["account-username"],
    "Usernames must be 3 to 30 characters using lowercase letters, digits, underscores or dots.",
  );
  assert.equal(
    validateCreate({ email: "ada@example.com", username: "ada", password: "short" })["account-new-password"],
    "Passwords need at least 8 characters.",
  );
  assert.deepEqual(
    validateCreate({ email: "ada@example.com", username: "Ada_Reader", password: "password123" }),
    {},
  );
});

test("reset and forgot-password validation stay field-specific", () => {
  assert.deepEqual(validateReset({ password: "" }), {
    "account-reset-password": "Enter a new password.",
  });
  assert.deepEqual(validateReset({ password: "password123" }), {});
  assert.deepEqual(validateForgot({ identifier: "" }), {
    "account-identifier": "Enter the email address for your account.",
  });
  assert.deepEqual(validateForgot({ identifier: "ada_reader" }), {
    "account-identifier":
      "Enter the email address for your account. A username cannot receive a reset link.",
  });
  assert.deepEqual(validateForgot({ identifier: "ada@example.com" }), {});
});

test("email and username helpers are defensive", () => {
  assert.equal(isValidEmail("ada@example.com"), true);
  assert.equal(isValidEmail("ada@example"), false);
  assert.equal(isValidEmail("ada reader@example.com"), false);
  assert.equal(normalizeUsername("  Ada_Reader "), "ada_reader");
});

test("error summary issues follow field order and link descriptions", () => {
  const fields = {
    "account-new-password": "Passwords need at least 8 characters.",
    "account-email": "Enter your email address.",
  };
  assert.deepEqual(accountIssues(fields, "The account server is unavailable."), [
    { field: "account-email", message: "Enter your email address." },
    { field: "account-new-password", message: "Passwords need at least 8 characters." },
    { message: "The account server is unavailable." },
  ]);
  assert.equal(
    describedBy("account-email", fields, "account-email-hint"),
    "account-email-error account-email-hint",
  );
  assert.equal(describedBy("account-username", fields, "account-username-hint"), "account-username-hint");
  assert.equal(describedBy("account-username", fields), undefined);
});

test("service outages are form-level, never field errors", () => {
  const network = classifyAuthError(
    new AccountsError("The account server is unavailable right now. Check your connection and try again.", "NETWORK_ERROR"),
    "signin",
  );
  assert.deepEqual(network.fields, {});
  assert.match(network.form ?? "", /unavailable/);

  const server = classifyAuthError(
    new AccountsError("The account server is unavailable right now. Please try again in a moment.", "SERVER_UNAVAILABLE"),
    "create",
  );
  assert.deepEqual(server.fields, {});
  assert.match(server.form ?? "", /unavailable/);
});

test("credential mismatch is form-level and known server field errors map to inputs", () => {
  const mismatch = "That email or username and password do not match. Check both and try again.";
  assert.deepEqual(
    classifyAuthError(new AccountsError(mismatch, "INVALID_EMAIL_OR_PASSWORD"), "signin"),
    { fields: {}, form: mismatch },
  );
  assert.deepEqual(
    classifyAuthError(new AccountsError(mismatch, "INVALID_USERNAME_OR_PASSWORD"), "signin"),
    { fields: {}, form: mismatch },
  );
  assert.deepEqual(
    classifyAuthError(new AccountsError("That email address does not look right; check it and try again.", "INVALID_EMAIL"), "signin").fields,
    { "account-identifier": "That email address does not look right; check it and try again." },
  );
  assert.deepEqual(
    classifyAuthError(new AccountsError("That password is too long.", "PASSWORD_TOO_LONG"), "signin").fields,
    { "account-password": "That password is too long." },
  );
  assert.deepEqual(
    classifyAuthError(new AccountsError("That username is already in use; try another one.", "USERNAME_IS_ALREADY_TAKEN"), "create").fields,
    { "account-username": "That username is already in use; try another one." },
  );
  assert.deepEqual(
    classifyAuthError(
      new AccountsError("An account with that email already exists. Sign in instead?", "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"),
      "create",
    ).fields,
    { "account-email": "An account with that email already exists. Sign in instead?" },
  );
  assert.deepEqual(
    classifyAuthError(new AccountsError("That email address does not look right; check it and try again.", "INVALID_EMAIL"), "create").fields,
    { "account-email": "That email address does not look right; check it and try again." },
  );
  assert.deepEqual(
    classifyAuthError(new AccountsError("Passwords need at least 8 characters.", "PASSWORD_TOO_SHORT"), "reset").fields,
    { "account-reset-password": "Passwords need at least 8 characters." },
  );
  assert.deepEqual(
    classifyAuthError(new AccountsError("That link has expired or was already used. Ask for a fresh one.", "INVALID_TOKEN"), "reset"),
    {
      fields: {},
      form: "That link has expired or was already used. Ask for a fresh one.",
    },
  );
});
