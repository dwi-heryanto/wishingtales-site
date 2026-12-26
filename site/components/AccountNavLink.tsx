"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ACCOUNT_SESSION_EVENT, hasSessionToken } from "@/lib/accounts";

/**
 * The header's Account link. On desktop it is the plain text link as before;
 * on a phone it stays hidden while signed out and appears as a 44px primary
 * icon when this tab carries a session. The token lives in sessionStorage, so
 * the signed-in state is read after hydration and kept current by the session
 * event (writeToken in lib/accounts.ts). The `data-account-session` attribute
 * on <html> tightens the phone gaps and lets the sticky offset follow the row
 * when the primary icon wraps on narrow screens.
 */
export function AccountNavLink() {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    const sync = () => {
      const next = hasSessionToken();
      setSignedIn(next);
      if (next) document.documentElement.dataset.accountSession = "true";
      else delete document.documentElement.dataset.accountSession;
    };
    sync();
    window.addEventListener(ACCOUNT_SESSION_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ACCOUNT_SESSION_EVENT, sync);
      window.removeEventListener("storage", sync);
      delete document.documentElement.dataset.accountSession;
    };
  }, []);

  return (
    <Link
      className="nav__link nav__link--page nav__link--account"
      href="/account/"
      data-signed-in={signedIn ? "true" : "false"}
      aria-label="Account"
    >
      <svg className="nav__account-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle cx="12" cy="8" r="3.25" />
        <path d="M5.5 20c.6-3.4 3.2-5.25 6.5-5.25s5.9 1.85 6.5 5.25" />
      </svg>
      <span className="nav__account-label">Account</span>
    </Link>
  );
}
