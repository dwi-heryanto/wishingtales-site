"use client";

import { useEffect, useRef } from "react";
import type { MergePreview } from "@/lib/merge-preview";

/**
 * The last step before a signed-in reader's device state is written to the
 * account. Counts only: no story titles leave the page, and the real merge is
 * still the Worker's union/max transaction.
 */
export function AccountMergePreview({
  email,
  preview,
  busy,
  error,
  onMerge,
  onKeepSeparate,
}: {
  email: string;
  preview: MergePreview;
  busy: boolean;
  error: string | null;
  onMerge: () => void;
  onKeepSeparate: () => void;
}) {
  const accountKnown = preview.account !== null && preview.merged !== null;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  return (
    <section className="merge-preview" aria-labelledby="merge-preview-heading">
      <p className="merge-preview__eyebrow">Before you merge</p>
      <h2 className="merge-preview__title" id="merge-preview-heading" ref={headingRef} tabIndex={-1}>
        Bring this device&rsquo;s reading with you?
      </h2>
      <p className="merge-preview__intro">
        You are signed in as <strong>{email}</strong>. Nothing has been written to your account
        yet. Here is what would change.
      </p>

      <dl className="merge-preview__compare" aria-label="Reading before and after the merge">
        <div>
          <dt>On this device</dt>
          <dd>{preview.local.favorites} saved</dd>
          <dd>{preview.local.inProgress} in progress</dd>
        </div>
        <div>
          <dt>In your account</dt>
          <dd>{preview.account ? `${preview.account.favorites} saved` : "Could not read"}</dd>
          <dd>{preview.account ? `${preview.account.inProgress} in progress` : "Check again"}</dd>
        </div>
        <div>
          <dt>After merge</dt>
          <dd>{preview.merged ? `${preview.merged.favorites} saved` : "This device is added"}</dd>
          <dd>{preview.merged ? `${preview.merged.inProgress} in progress` : "to the account copy"}</dd>
        </div>
      </dl>

      <ul className="merge-preview__rules">
        <li>The furthest point in each story wins, so no progress goes backwards.</li>
        <li>Saved stories from this device and the account are combined.</li>
        <li>
          Reader settings chosen on this device are kept; your email setting stays as it is.
        </li>
      </ul>

      {!accountKnown ? (
        <p className="merge-preview__note" role="status">
          We could not read the account copy just now. Merging still adds this device&rsquo;s
          reading to the account without removing what is there.
        </p>
      ) : null}
      {error ? (
        <p className="account__error" role="alert" tabIndex={-1} ref={errorRef}>
          {error}
        </p>
      ) : null}

      <div className="merge-preview__actions">
        <button className="btn btn--primary" type="button" disabled={busy} onClick={onMerge}>
          {busy ? "Merging…" : "Merge into my account"}
        </button>
        <button className="btn btn--quiet" type="button" disabled={busy} onClick={onKeepSeparate}>
          Sign out and keep this device separate
        </button>
      </div>
    </section>
  );
}
