"use client";

import { useEffect, useRef, useState } from "react";
import { AccountDashboard } from "@/components/AccountDashboard";
import { AccountMergePreview } from "@/components/AccountMergePreview";
import { AccountOnboarding } from "@/components/AccountOnboarding";
import {
  accountIssues,
  classifyAuthError,
  describedBy,
  validateCreate,
  validateForgot,
  validateReset,
  validateSignIn,
  type AccountFieldErrors,
  type AccountFieldId,
} from "@/lib/account-form";
import type { AccountEntry } from "@/lib/account-dashboard";
import { buildMergePreview, describeLocalReading, type MergePreview } from "@/lib/merge-preview";
import { shouldShowOnboarding } from "@/lib/onboarding";
import { FAVORITES_EVENT } from "@/lib/guest-state";
import {
  accountsEnabled,
  currentSession,
  getAccountState,
  hasPendingMerge,
  readLocalFavorites,
  readLocalProgress,
  setPendingMerge,
  requestPasswordReset,
  resendVerification,
  resetPassword,
  signIn,
  signOut,
  signUp,
  syncNow,
  getPrefs,
  getTeenShelf,
  savePrefs,
  setTeenShelf,
  subscribeToDigest,
  type AccountUser,
  type PreferenceValue,
  type TeenShelfState,
} from "@/lib/accounts";

/*
 * The account surface (ADR-0015, issue #214): register with email + username +
 * password, log in with either identifier, and carry the guest's reading up.
 * The context question moved into progressive onboarding after the account
 * exists; there is no child account and no birthdate field.
 */

type Mode = "create" | "signin";

export function AccountForm({ entries }: { entries: AccountEntry[] }) {
  const [enabled] = useState(accountsEnabled);
  const [user, setUser] = useState<AccountUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [mode, setMode] = useState<Mode>("create");
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<AccountFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [errorToken, setErrorToken] = useState(0);
  const [status, setStatus] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [prefs, setPrefs] = useState<Record<string, PreferenceValue> | null>(null);
  const [prefsError, setPrefsError] = useState(false);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent">("idle");
  const summaryRef = useRef<HTMLDivElement>(null);
  const createTabRef = useRef<HTMLButtonElement>(null);
  const signinTabRef = useRef<HTMLButtonElement>(null);
  const [teen, setTeen] = useState<TeenShelfState | null>(null);
  const [teenPin, setTeenPin] = useState("");
  const [teenError, setTeenError] = useState<string | null>(null);
  const [teenBusy, setTeenBusy] = useState(false);
  const [digest, setDigest] = useState<boolean | null>(null);
  const [digestEmail, setDigestEmail] = useState("");
  const [digestStatus, setDigestStatus] = useState<string | null>(null);
  const [digestError, setDigestError] = useState<string | null>(null);
  const [digestBusy, setDigestBusy] = useState(false);
  const [localLine, setLocalLine] = useState<string | null>(null);
  const [mergePreview, setMergePreview] = useState<MergePreview | null>(null);
  const [mergeBusy, setMergeBusy] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    /*
     * Better Auth's reset link lands on `redirectTo` with `?token=` appended
     * (password.mjs: `redirectCallback(ctx.context, callbackURL, { token })`).
     * The form used to read `?reset=` only, so the reset form could never
     * open — accept both, keeping the old name for links already in the wild.
     */
    const token = params.get("token") ?? params.get("reset");
    if (token) setResetToken(token);
    if (params.get("verified") === "1") {
      setStatus("Email confirmed. Thank you; your account is fully set up.");
      // Drop the query so a refresh does not repeat the notice.
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  /* Move focus to the error summary when a submission produces problems; the
     summary links then move focus to the matching inline field error. */
  useEffect(() => {
    if (errorToken === 0) return;
    summaryRef.current?.focus();
  }, [errorToken]);

  useEffect(() => {
    if (!enabled) {
      setChecking(false);
      return;
    }
    let cancelled = false;
    currentSession().then(async (session) => {
      if (cancelled) return;
      if (!session) setPendingMerge(false);
      setUser(session);
      if (session && hasPendingMerge()) {
        const server = await getAccountState();
        if (!cancelled) {
          setMergePreview(buildMergePreview(readLocalProgress(), readLocalFavorites(), server));
        }
      }
      if (!cancelled) setChecking(false);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || user) {
      setLocalLine(null);
      return;
    }
    const update = () => {
      const preview = buildMergePreview(readLocalProgress(), readLocalFavorites(), null);
      setLocalLine(describeLocalReading(preview.local));
    };
    update();
    window.addEventListener(FAVORITES_EVENT, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(FAVORITES_EVENT, update);
      window.removeEventListener("storage", update);
    };
  }, [enabled, user]);

  useEffect(() => {
    if (!enabled || !user) {
      setTeen(null);
      setPrefs(null);
      setPrefsError(false);
      setDigest(null);
      return;
    }
    let cancelled = false;
    setPrefs(null);
    setPrefsError(false);
    getTeenShelf()
      .then((state) => {
        if (!cancelled) setTeen(state);
      })
      .catch(() => {});
    getPrefs()
      .then((next) => {
        if (cancelled) return;
        if (next === null) {
          setPrefsError(true);
          return;
        }
        setPrefs(next);
        setDigest(Boolean(next.digest_optin));
      })
      .catch(() => {
        if (!cancelled) setPrefsError(true);
      });
    return () => {
      cancelled = true;
    };
    // Only the account identity reloads prefs; a display-name or context save
    // must not replace the object and reset an unsaved profile form.
  }, [enabled, user?.id]);

  function resetErrors() {
    setFieldErrors({});
    setFormError(null);
    setStatus(null);
  }

  function showErrors(fields: AccountFieldErrors, form: string | null) {
    setFieldErrors(fields);
    setFormError(form);
    if (Object.keys(fields).length > 0 || form !== null) {
      setErrorToken((token) => token + 1);
    }
  }

  function clearFieldError(field: AccountFieldId) {
    setFieldErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  }

  function focusField(field: AccountFieldId) {
    const target = document.getElementById(field);
    if (target instanceof HTMLElement) target.focus();
  }

  function updatePrefs(patch: Record<string, PreferenceValue>) {
    setPrefs((current) => ({ ...(current ?? {}), ...patch }));
    if ("digest_optin" in patch) setDigest(Boolean(patch.digest_optin));
  }

  async function retryPrefs() {
    if (!enabled || !user) return;
    setPrefsError(false);
    const next = await getPrefs().catch(() => null);
    if (next === null) {
      setPrefsError(true);
      return;
    }
    setPrefs(next);
    setDigest(Boolean(next.digest_optin));
  }

  function switchMode(next: Mode) {
    if (busy) return;
    setMode(next);
    resetErrors();
  }

  function focusTab(next: Mode) {
    window.requestAnimationFrame(() => {
      (next === "create" ? createTabRef : signinTabRef).current?.focus();
    });
  }

  /* WAI-ARIA tabs: horizontal list, roving tab stop, arrows activate and move focus. */
  function onTabKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (busy) return;
    let next: Mode | undefined;
    if (event.key === "ArrowRight") next = mode === "create" ? "signin" : "create";
    else if (event.key === "ArrowLeft") next = mode === "create" ? "signin" : "create";
    else if (event.key === "Home") next = "create";
    else if (event.key === "End") next = "signin";
    if (!next) return;
    event.preventDefault();
    if (next !== mode) switchMode(next);
    focusTab(next);
  }

  async function submitSignIn(event: React.FormEvent) {
    event.preventDefault();
    const invalid = validateSignIn({ identifier, password });
    if (Object.keys(invalid).length > 0) {
      resetErrors();
      showErrors(invalid, null);
      return;
    }
    setBusy(true);
    resetErrors();
    setPendingMerge(false);
    const local = buildMergePreview(readLocalProgress(), readLocalFavorites(), null).local;
    const hasLocalReading = local.favorites > 0 || local.inProgress > 0;
    try {
      const account = await signIn({ identifier: identifier.trim(), password });
      if (hasLocalReading) {
        // Set the gate before the account GET: a reload during that request
        // must reopen this preview, not let AccountSync write the merge.
        setPendingMerge(true);
        const server = await getAccountState();
        const preview = buildMergePreview(readLocalProgress(), readLocalFavorites(), server);
        setMergeError(null);
        setMergePreview(preview);
        setUser(account);
        return;
      }
      setUser(account);
      await syncNow().catch(() => null);
      setStatus("Signed in. Your progress and favourites are synced.");
    } catch (cause) {
      setPendingMerge(false);
      const next = classifyAuthError(cause, "signin");
      showErrors(next.fields, next.form);
    } finally {
      setBusy(false);
    }
  }

  async function mergeNow() {
    if (!mergePreview) return;
    setMergeBusy(true);
    setMergeError(null);
    try {
      const state = await syncNow();
      if (!state) throw new Error("The account did not answer. Nothing on this device changed.");
      setPendingMerge(false);
      setMergePreview(null);
      setStatus("Merged. This device's reading is now part of your account.");
    } catch (cause) {
      setMergeError(cause instanceof Error ? cause.message : "Could not merge this device's reading.");
    } finally {
      setMergeBusy(false);
    }
  }

  async function keepSeparate() {
    setMergeBusy(true);
    setMergeError(null);
    await signOut().catch(() => {});
    setPendingMerge(false);
    setUser(null);
    setMergePreview(null);
    setPrefs(null);
    setPrefsError(false);
    setDigest(null);
    setPassword("");
    setIdentifier("");
    setShowPassword(false);
    setStatus("Signed out. Your reading on this device is still here.");
    setMergeBusy(false);
  }

  async function submitCreate() {
    const invalid = validateCreate({ email, username, password });
    if (Object.keys(invalid).length > 0) {
      resetErrors();
      showErrors(invalid, null);
      return;
    }
    setBusy(true);
    resetErrors();
    setPendingMerge(false);
    const local = buildMergePreview(readLocalProgress(), readLocalFavorites(), null).local;
    const hasLocalReading = local.favorites > 0 || local.inProgress > 0;
    try {
      const account = await signUp({
        name: email.split("@")[0] ?? "Reader",
        email: email.trim(),
        username: username.trim().toLowerCase(),
        password,
      });
      if (hasLocalReading) {
        // A new account is empty, so the comparison needs no extra read.
        setPendingMerge(true);
        const preview = buildMergePreview(readLocalProgress(), readLocalFavorites(), {
          progress: {},
          favorites: [],
        });
        setMergeError(null);
        setMergePreview(preview);
        setUser(account);
        return;
      }
      setUser(account);
      await syncNow().catch(() => null);
      setStatus("Account created. Guest progress on this device has been merged up.");
    } catch (cause) {
      setPendingMerge(false);
      const next = classifyAuthError(cause, "create");
      showErrors(next.fields, next.form);
    } finally {
      setBusy(false);
    }
  }

  async function logOut() {
    await signOut().catch(() => {});
    setPendingMerge(false);
    setUser(null);
    setMergePreview(null);
    setPrefs(null);
    setPrefsError(false);
    setDigest(null);
    setPassword("");
    setIdentifier("");
    setShowPassword(false);
    setStatus("Signed out. Reading as a guest keeps working exactly as before.");
  }

  async function resend() {
    setResendState("sending");
    resetErrors();
    try {
      await resendVerification();
      setResendState("sent");
      setStatus("Confirmation email sent again; check the inbox for this address.");
    } catch (cause) {
      setResendState("idle");
      showErrors({}, cause instanceof Error ? cause.message : "Could not send the confirmation email.");
    }
  }

  async function submitReset() {
    if (!resetToken) return;
    const invalid = validateReset({ password: newPassword });
    if (Object.keys(invalid).length > 0) {
      resetErrors();
      showErrors(invalid, null);
      return;
    }
    setBusy(true);
    resetErrors();
    try {
      await resetPassword({ token: resetToken, password: newPassword });
      setResetToken(null);
      window.history.replaceState(null, "", window.location.pathname);
      setMode("signin");
      setStatus("Password updated. Sign in with it below.");
    } catch (cause) {
      const next = classifyAuthError(cause, "reset");
      showErrors(next.fields, next.form);
    } finally {
      setBusy(false);
    }
  }

  async function forgotPassword() {
    const invalid = validateForgot({ identifier });
    if (Object.keys(invalid).length > 0) {
      resetErrors();
      showErrors(invalid, null);
      return;
    }
    const email = identifier.trim();
    setBusy(true);
    resetErrors();
    try {
      await requestPasswordReset(email);
      setStatus(
        "If that address has an account, a reset link is on its way. Reset mail only goes to confirmed addresses.",
      );
    } catch (cause) {
      const next = classifyAuthError(cause, "forgot");
      showErrors(next.fields, next.form);
    } finally {
      setBusy(false);
    }
  }

  async function saveTeen(input: { enabled?: boolean; pin?: string | null }) {
    setTeenBusy(true);
    setTeenError(null);
    try {
      setTeen(await setTeenShelf(input));
    } catch (cause) {
      setTeenError(cause instanceof Error ? cause.message : "Could not save the teen-shelf setting.");
    } finally {
      setTeenBusy(false);
    }
  }

  async function submitTeenPin(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\d{4,8}$/.test(teenPin)) {
      setTeenError("PINs are 4 to 8 digits.");
      return;
    }
    await saveTeen({ pin: teenPin });
    setTeenPin("");
  }

  async function toggleDigest() {
    setDigestBusy(true);
    resetErrors();
    try {
      const next = digest !== true;
      await savePrefs({ digest_optin: next });
      updatePrefs({ digest_optin: next });
    } catch (cause) {
      showErrors({}, cause instanceof Error ? cause.message : "Could not save the digest setting.");
    } finally {
      setDigestBusy(false);
    }
  }

  async function subscribeDigest(event: React.FormEvent) {
    event.preventDefault();
    setDigestBusy(true);
    setDigestError(null);
    try {
      const result = await subscribeToDigest(digestEmail.trim());
      setDigestStatus(
        result.status === "already"
          ? "That address is already on the list."
          : "Check your inbox for the confirmation link.",
      );
      setDigestEmail("");
    } catch (cause) {
      setDigestError(cause instanceof Error ? cause.message : "Could not subscribe that address.");
    } finally {
      setDigestBusy(false);
    }
  }

  const issues = accountIssues(fieldErrors, formError);
  const errorSummary =
    issues.length > 0 ? (
      <div
        className="account__error-summary"
        role="alert"
        tabIndex={-1}
        ref={summaryRef}
        aria-labelledby="account-error-summary-heading"
      >
        <h2 className="account__error-summary-title" id="account-error-summary-heading">
          There is a problem
        </h2>
        <ul className="account__error-summary-list">
          {issues.map((issue, index) => {
            const field = issue.field;
            return (
              <li key={`${field ?? "form"}-${index}`}>
                {field ? (
                  <a
                    href={`#${field}`}
                    onClick={(event) => {
                      event.preventDefault();
                      focusField(field);
                    }}
                  >
                    {issue.message}
                  </a>
                ) : (
                  issue.message
                )}
              </li>
            );
          })}
        </ul>
      </div>
    ) : null;

  if (!enabled) {
    return (
      <p className="account__note">
        Accounts are not enabled on this build yet. Everything is readable as a guest; nothing on
        the site requires an account.
      </p>
    );
  }

  if (checking) {
    return (
      <p className="account__note" aria-live="polite">
        Checking your session…
      </p>
    );
  }

  if (resetToken) {
    return (
      <div className="account">
        <h2 className="account__legend">Choose a new password</h2>
        {errorSummary}
        <form
          className="account__form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submitReset();
          }}
        >
          <label className="account__label" htmlFor="account-reset-password">
            New password
          </label>
          <input
            className="account__input"
            id="account-reset-password"
            name="new-password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            required
            minLength={8}
            aria-invalid={fieldErrors["account-reset-password"] ? true : undefined}
            aria-describedby={describedBy(
              "account-reset-password",
              fieldErrors,
              "account-reset-password-hint",
            )}
            value={newPassword}
            onChange={(event) => {
              setNewPassword(event.target.value);
              clearFieldError("account-reset-password");
            }}
          />
          {fieldErrors["account-reset-password"] ? (
            <p className="account__field-error" id="account-reset-password-error">
              {fieldErrors["account-reset-password"]}
            </p>
          ) : null}
          <label className="account__choice">
            <input
              type="checkbox"
              checked={showPassword}
              aria-controls="account-reset-password"
              onChange={(event) => setShowPassword(event.target.checked)}
            />
            <span className="account__hint">Show password</span>
          </label>
          <p className="account__hint" id="account-reset-password-hint">
            At least 8 characters.
          </p>
          <button className="btn btn--primary" type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save password"}
          </button>
        </form>
      </div>
    );
  }

  if (user && mergePreview) {
    return (
      <div className="account account--signedin">
        <AccountMergePreview
          email={user.email}
          preview={mergePreview}
          busy={mergeBusy}
          error={mergeError}
          onMerge={() => void mergeNow()}
          onKeepSeparate={() => void keepSeparate()}
        />
      </div>
    );
  }

  if (user) {
    return (
      <div className="account account--signedin">
        {errorSummary}
        {shouldShowOnboarding(prefs) && prefs ? (
          <AccountOnboarding
            user={user}
            prefs={prefs}
            onUserChange={setUser}
            onPrefsChange={updatePrefs}
            onComplete={() => {
              updatePrefs({ onboarding_done: true });
              setStatus("Setup saved. You can change these any time below.");
            }}
          />
        ) : null}
        <AccountDashboard
          user={user}
          entries={entries}
          prefs={prefs}
          prefsError={prefsError}
          onRetryPrefs={() => void retryPrefs()}
          onPrefsChange={updatePrefs}
          onUserChange={setUser}
        />
        {user.emailVerified === false ? (
          <section className="account__verify" aria-labelledby="account-verify-heading">
            <h2 className="account__legend" id="account-verify-heading">
              Confirm your email
            </h2>
            <p className="account__note">
              Check the inbox for {user.email} and click the link. Reset mail only goes to
              confirmed addresses.
            </p>
            <div className="account__actions">
              <button
                className="btn btn--quiet"
                type="button"
                disabled={resendState === "sending" || resendState === "sent"}
                onClick={() => void resend()}
              >
                {resendState === "sent" ? "Confirmation sent" : resendState === "sending" ? "Sending…" : "Resend confirmation email"}
              </button>
            </div>
          </section>
        ) : null}
        <section className="account__settings" aria-labelledby="account-settings-heading">
          <h2 className="account__legend" id="account-settings-heading">
            Email settings
          </h2>
          {digest !== null ? (
            <label className="account__choice">
              <input
                type="checkbox"
                checked={digest}
                disabled={digestBusy}
                onChange={() => void toggleDigest()}
              />
              <span>
                <strong>Weekly digest email</strong>
                <span className="account__hint"> Tonight&rsquo;s story, what&rsquo;s new, a read-aloud tip. Unsubscribe any time.</span>
              </span>
            </label>
          ) : null}
        </section>
        <div className="account__teen">
          <h2 className="account__legend">Teen shelf (13+)</h2>
          <p className="account__hint">
            The 13+ shelf and its stories ask every visitor to confirm they are an adult. With
            this account you can skip that notice on devices you trust, and set an optional PIN
            so a child on the same device cannot.
          </p>
          <p className="account__note">
            {teen === null
              ? "Loading…"
              : teen.enabled
                ? "Teen shelf is on for this account."
                : "Teen shelf is off."}
            {teen?.enabled && teen.has_pin ? " A PIN is set." : ""}
          </p>
          <div className="account__actions">
            <button
              className="btn btn--quiet"
              type="button"
              disabled={teenBusy || !teen}
              onClick={() => void saveTeen({ enabled: !teen?.enabled })}
            >
              {teen?.enabled ? "Turn off" : "Turn on"}
            </button>
          </div>
          {teen?.enabled ? (
            <form className="account__form" onSubmit={submitTeenPin}>
              <label className="account__label" htmlFor="teen-pin">
                {teen.has_pin ? "Change or clear the PIN" : "Set an optional PIN (4–8 digits)"}
              </label>
              <input
                className="account__input"
                id="teen-pin"
                name="teen-pin"
                inputMode="numeric"
                pattern="\d{4,8}"
                maxLength={8}
                value={teenPin}
                onChange={(event) => setTeenPin(event.target.value)}
                placeholder="····"
              />
              <div className="account__actions">
                <button className="btn btn--quiet" type="submit" disabled={teenBusy || !teenPin}>
                  Save PIN
                </button>
                {teen.has_pin ? (
                  <button
                    className="btn btn--quiet"
                    type="button"
                    disabled={teenBusy}
                    onClick={() => void saveTeen({ pin: null })}
                  >
                    Remove PIN
                  </button>
                ) : null}
              </div>
            </form>
          ) : null}
          {teenError ? (
            <p className="account__error" role="alert">
              {teenError}
            </p>
          ) : null}
        </div>
        <button className="btn btn--quiet" type="button" onClick={logOut}>
          Sign out
        </button>
        {status ? (
          <p className="account__status" role="status" aria-live="polite">
            {status}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="account">
      {localLine ? (
        <p className="account__carry" role="status">
          {localLine} Signing in shows what will merge before anything is saved to your account.
        </p>
      ) : null}
      <div
        className="account__tabs"
        role="tablist"
        aria-label="Account action"
        aria-orientation="horizontal"
        onKeyDown={onTabKeyDown}
      >
        <button
          ref={createTabRef}
          type="button"
          role="tab"
          id="account-tab-create"
          aria-selected={mode === "create"}
          aria-controls="account-panel"
          tabIndex={mode === "create" ? 0 : -1}
          disabled={busy}
          className={"account__tab" + (mode === "create" ? " account__tab--on" : "")}
          onClick={() => switchMode("create")}
        >
          Create account
        </button>
        <button
          ref={signinTabRef}
          type="button"
          role="tab"
          id="account-tab-signin"
          aria-selected={mode === "signin"}
          aria-controls="account-panel"
          tabIndex={mode === "signin" ? 0 : -1}
          disabled={busy}
          className={"account__tab" + (mode === "signin" ? " account__tab--on" : "")}
          onClick={() => switchMode("signin")}
        >
          Sign in
        </button>
      </div>

      {/* Status and errors live with the form they belong to, below the tabs.
          The summary takes focus on a failed submission and links to inline errors. */}
      <div
        id="account-panel"
        role="tabpanel"
        aria-labelledby={mode === "signin" ? "account-tab-signin" : "account-tab-create"}
      >
        {errorSummary}
        {status ? (
          <p className="account__status" role="status" aria-live="polite" aria-atomic="true">
            {status}
          </p>
        ) : null}

        {mode === "signin" ? (
          <form className="account__form" noValidate onSubmit={submitSignIn}>
            <label className="account__label" htmlFor="account-identifier">
              Email or username
            </label>
            <input
              className="account__input"
              id="account-identifier"
              name="identifier"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              aria-invalid={fieldErrors["account-identifier"] ? true : undefined}
              aria-describedby={describedBy("account-identifier", fieldErrors)}
              value={identifier}
              onChange={(event) => {
                setIdentifier(event.target.value);
                clearFieldError("account-identifier");
              }}
            />
            {fieldErrors["account-identifier"] ? (
              <p className="account__field-error" id="account-identifier-error">
                {fieldErrors["account-identifier"]}
              </p>
            ) : null}

            <label className="account__label" htmlFor="account-password">
              Password
            </label>
            <input
              className="account__input"
              id="account-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              aria-invalid={fieldErrors["account-password"] ? true : undefined}
              aria-describedby={describedBy("account-password", fieldErrors)}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                clearFieldError("account-password");
              }}
            />
            {fieldErrors["account-password"] ? (
              <p className="account__field-error" id="account-password-error">
                {fieldErrors["account-password"]}
              </p>
            ) : null}

            {/* WCAG 2.2 / form guidance: let the reader see what they typed. */}
            <label className="account__choice">
              <input
                type="checkbox"
                checked={showPassword}
                aria-controls="account-password"
                onChange={(event) => setShowPassword(event.target.checked)}
              />
              <span className="account__hint">Show password</span>
            </label>
            <button className="btn btn--primary" type="submit" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
            <button
              className="btn btn--quiet"
              type="button"
              disabled={busy}
              onClick={() => void forgotPassword()}
            >
              Forgot password?
            </button>
          </form>
        ) : (
          <form
            className="account__form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void submitCreate();
            }}
          >
            <label className="account__label" htmlFor="account-email">
              Email
            </label>
            <input
              className="account__input"
              id="account-email"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              aria-invalid={fieldErrors["account-email"] ? true : undefined}
              aria-describedby={describedBy("account-email", fieldErrors)}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                clearFieldError("account-email");
              }}
            />
            {fieldErrors["account-email"] ? (
              <p className="account__field-error" id="account-email-error">
                {fieldErrors["account-email"]}
              </p>
            ) : null}

            <label className="account__label" htmlFor="account-username">
              Username
            </label>
            <input
              className="account__input"
              id="account-username"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              minLength={3}
              maxLength={30}
              /* Matches the server's own validator with the normalizer applied:
                 lowercase, digits, underscores, dots. */
              pattern="[a-z0-9_.]+"
              title="Lowercase letters, digits, underscores or dots."
              aria-invalid={fieldErrors["account-username"] ? true : undefined}
              aria-describedby={describedBy(
                "account-username",
                fieldErrors,
                "account-username-hint",
              )}
              value={username}
              onChange={(event) => {
                setUsername(event.target.value);
                clearFieldError("account-username");
              }}
            />
            {fieldErrors["account-username"] ? (
              <p className="account__field-error" id="account-username-error">
                {fieldErrors["account-username"]}
              </p>
            ) : null}
            <p className="account__hint" id="account-username-hint">
              3 to 30 characters: lowercase letters, digits, underscores or dots. You can sign in
              with either your email or username.
            </p>

            <label className="account__label" htmlFor="account-new-password">
              Password
            </label>
            <input
              className="account__input"
              id="account-new-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              minLength={8}
              aria-invalid={fieldErrors["account-new-password"] ? true : undefined}
              aria-describedby={describedBy(
                "account-new-password",
                fieldErrors,
                "account-new-password-hint",
              )}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                clearFieldError("account-new-password");
              }}
            />
            {fieldErrors["account-new-password"] ? (
              <p className="account__field-error" id="account-new-password-error">
                {fieldErrors["account-new-password"]}
              </p>
            ) : null}
            <p className="account__hint" id="account-new-password-hint">
              At least 8 characters.
            </p>
            <label className="account__choice">
              <input
                type="checkbox"
                checked={showPassword}
                aria-controls="account-new-password"
                onChange={(event) => setShowPassword(event.target.checked)}
              />
              <span className="account__hint">Show password</span>
            </label>
            <button className="btn btn--primary" type="submit" disabled={busy}>
              {busy ? "Creating…" : "Create account"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
