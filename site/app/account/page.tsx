import type { Metadata } from "next";
import { AccountForm } from "@/components/AccountForm";
import type { AccountEntry } from "@/lib/account-dashboard";
import { getKidsEntries } from "@/lib/content";

export const metadata: Metadata = {
  title: "Account",
  description:
    "Sign in or create a parent/reader account so your reading progress and favourites follow you between devices. Reading stays free and complete as a guest.",
  alternates: { canonical: "/account/" },
  robots: { index: false, follow: false },
};

export default function AccountPage() {
  /*
   * The dashboard resolves a story slug from the account's synced progress even
   * when this browser has never opened it. The candidate list is the children's
   * corpus, the same shelf the account serves; gated titles stay on their own
   * shelf behind the adult gate.
   */
  const entries: AccountEntry[] = getKidsEntries().map((entry) => ({
    slug: entry.slug,
    title: entry.title,
    url: entry.url,
    cover: entry.cover,
    coverAlt: entry.coverAlt,
    readingTime: entry.readingTime,
  }));

  return (
    <div className="page doc account-page">
      <h1>Your account</h1>
      <p>
        An account carries your reading progress, favourites and reader settings between devices.
        Reading is free as a guest; nothing on this site requires an account, and there are no
        child accounts: the account holder is always a parent or an adult reader.
      </p>
      <AccountForm entries={entries} />
    </div>
  );
}
