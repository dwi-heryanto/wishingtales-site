import assert from "node:assert/strict";
import test from "node:test";

const store = new Map<string, string>();
const storage = {
  getItem(key: string) {
    return store.get(key) ?? null;
  },
  setItem(key: string, value: string) {
    store.set(key, value);
  },
  removeItem(key: string) {
    store.delete(key);
  },
  clear() {
    store.clear();
  },
  key(index: number) {
    return [...store.keys()][index] ?? null;
  },
  get length() {
    return store.size;
  },
} as Storage;

(globalThis as { sessionStorage?: Storage }).sessionStorage = storage;
process.env.NEXT_PUBLIC_ACCOUNTS_API = "https://api.test";

type FetchCall = { url: string; init: RequestInit | undefined };
const calls: FetchCall[] = [];
let syncStatus = 200;
let signInStatus = 200;
let signUpCode: string | null = null;
let failNetwork = false;

(globalThis as { fetch: typeof fetch }).fetch = async (input, init) => {
  const url = String(input);
  calls.push({ url, init });
  if (failNetwork) throw new TypeError("fetch failed");
  if (url.endsWith("/change-password")) {
    return new Response(JSON.stringify({ token: "new-token", user: { id: "u1" } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }
  if (url.endsWith("/sync")) {
    if (syncStatus !== 200) return new Response(null, { status: syncStatus });
    return new Response(JSON.stringify({ progress: {}, favorites: [], prefs: {} }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }
  if (url.endsWith("/sign-in/email") || url.endsWith("/sign-in/username")) {
    if (signInStatus !== 200) {
      return new Response(JSON.stringify({ message: "service unavailable" }), {
        status: signInStatus,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ token: "signin-token", user: { id: "u3" } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }
  if (url.endsWith("/update-user")) {
    return new Response(JSON.stringify({ status: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }
  if (url.endsWith("/sign-up/email")) {
    if (signUpCode) {
      return new Response(JSON.stringify({ code: signUpCode, message: "raw server message" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ token: "signup-token", user: { id: "u2" } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }
  return new Response(null, { status: 404 });
};

const accounts = await import("../lib/accounts.ts");

test("changing the password stores the replacement bearer token", async () => {
  store.set("wt:token", "old-token");
  calls.length = 0;

  await accounts.changePassword({
    currentPassword: "old-password",
    newPassword: "new-password-123",
  });

  assert.equal(store.get("wt:token"), "new-token");
  const call = calls.find((entry) => entry.url.endsWith("/change-password"));
  assert.ok(call);
  assert.equal(new Headers(call.init?.headers).get("authorization"), "Bearer old-token");
  assert.deepEqual(JSON.parse(String(call.init?.body)), {
    currentPassword: "old-password",
    newPassword: "new-password-123",
    revokeOtherSessions: true,
  });
});

test("a dead sync token is cleared instead of retried", async () => {
  store.set("wt:token", "dead-token");
  syncStatus = 401;

  assert.equal(await accounts.getAccountState(), null);
  assert.equal(store.has("wt:token"), false);
  syncStatus = 200;
});

test("the profile update uses the name field and the bearer token", async () => {
  store.set("wt:token", "live-token");
  calls.length = 0;

  await accounts.updateProfile({ name: "Jane Doe" });

  const call = calls.find((entry) => entry.url.endsWith("/update-user"));
  assert.ok(call);
  assert.equal(new Headers(call.init?.headers).get("authorization"), "Bearer live-token");
  assert.deepEqual(JSON.parse(String(call.init?.body)), { name: "Jane Doe" });
});

test("onboarding updates the context without touching the name", async () => {
  store.set("wt:token", "live-token");
  calls.length = 0;

  await accounts.updateProfile({ context: "family" });

  const call = calls.find((entry) => entry.url.endsWith("/update-user"));
  assert.ok(call);
  assert.deepEqual(JSON.parse(String(call.init?.body)), { context: "family" });
});

test("account creation sends only the three fields, leaving context to onboarding", async () => {
  store.clear();
  calls.length = 0;

  const user = await accounts.signUp({
    name: "Ada",
    email: "ada@example.com",
    username: "ada",
    password: "password123",
  });

  assert.equal(user.id, "u2");
  assert.equal(store.get("wt:token"), "signup-token");
  const call = calls.find((entry) => entry.url.endsWith("/sign-up/email"));
  assert.ok(call);
  assert.deepEqual(JSON.parse(String(call.init?.body)), {
    name: "Ada",
    email: "ada@example.com",
    username: "ada",
    password: "password123",
  });
});

test("preference batches carry arrays and flags in one request", async () => {
  store.set("wt:token", "live-token");
  calls.length = 0;

  await accounts.savePrefs({
    favorite_genres: ["family", "funny"],
    preferred_format: "both",
    onboarding_done: true,
    profile_line: "Bedtime stories",
    reading_goal: "30",
  });

  const call = calls.find((entry) => entry.url.endsWith("/sync"));
  assert.ok(call);
  assert.deepEqual(JSON.parse(String(call.init?.body)), {
    prefs: {
      favorite_genres: ["family", "funny"],
      preferred_format: "both",
      onboarding_done: true,
      profile_line: "Bedtime stories",
      reading_goal: "30",
    },
  });
});

test("a network failure becomes a service-unavailable error, not a credential error", async () => {
  store.clear();
  failNetwork = true;
  try {
    await assert.rejects(
      () => accounts.signIn({ identifier: "ada@example.com", password: "password123" }),
      (error: unknown) =>
        error instanceof accounts.AccountsError &&
        error.code === "NETWORK_ERROR" &&
        /unavailable/.test(error.message),
    );
  } finally {
    failNetwork = false;
  }
  assert.equal(store.has("wt:token"), false);
});

test("a 5xx sign-in response is distinguished from wrong credentials", async () => {
  signInStatus = 503;
  try {
    await assert.rejects(
      () => accounts.signIn({ identifier: "ada@example.com", password: "password123" }),
      (error: unknown) =>
        error instanceof accounts.AccountsError &&
        error.code === "SERVER_UNAVAILABLE" &&
        /unavailable/.test(error.message),
    );
  } finally {
    signInStatus = 200;
  }
});

test("the real duplicate-email code gets friendly field copy", async () => {
  signUpCode = "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL";
  try {
    await assert.rejects(
      () =>
        accounts.signUp({
          name: "Ada",
          email: "ada@example.com",
          username: "ada2",
          password: "password123",
        }),
      (error: unknown) =>
        error instanceof accounts.AccountsError &&
        error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" &&
        error.message === "An account with that email already exists. Sign in instead?",
    );
  } finally {
    signUpCode = null;
  }
});

test("token changes dispatch the account-session event for the header", async () => {
  const target = new EventTarget();
  const hadWindow = "window" in globalThis;
  const previousWindow = hadWindow ? Reflect.get(globalThis, "window") : undefined;
  Object.defineProperty(globalThis, "window", { value: target, configurable: true, writable: true });
  let events = 0;
  const onSession = () => {
    events += 1;
  };
  target.addEventListener(accounts.ACCOUNT_SESSION_EVENT, onSession);
  try {
    store.clear();
    await accounts.signUp({
      name: "Ada",
      email: "ada@example.com",
      username: "ada",
      password: "password123",
    });
    assert.equal(events, 1);
    await accounts.signOut();
    assert.equal(events, 2);
  } finally {
    target.removeEventListener(accounts.ACCOUNT_SESSION_EVENT, onSession);
    if (hadWindow) {
      Object.defineProperty(globalThis, "window", {
        value: previousWindow,
        configurable: true,
        writable: true,
      });
    } else {
      Reflect.deleteProperty(globalThis, "window");
    }
  }
});

test("the pending merge flag survives until the preview is resolved", async () => {
  accounts.setPendingMerge(true);
  assert.equal(accounts.hasPendingMerge(), true);
  accounts.setPendingMerge(false);
  assert.equal(accounts.hasPendingMerge(), false);
});
