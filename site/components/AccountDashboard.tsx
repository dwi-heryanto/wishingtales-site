"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  changePassword,
  getAccountState,
  readLocalProgress,
  savePrefs,
  updateProfile,
  type AccountUser,
  type PreferenceValue,
  type ProgressMap,
  type SyncState,
} from "@/lib/accounts";
import {
  contextLabel,
  mergeContinueReading,
  mergedFavoriteCount,
  summarizePaths,
  type AccountEntry,
} from "@/lib/account-dashboard";
import { FAVORITES_EVENT, readFavorites } from "@/lib/guest-state";
import { toggleGenre } from "@/lib/onboarding";
import { READING_PATHS, readPathProgress } from "@/lib/paths";
import {
  READING_GOAL_OPTIONS,
  favoriteGenresFor,
  profileCardFor,
  profileLineFor,
  profilePatch,
  readingGoalFor,
  type ReadingGoal,
} from "@/lib/profile";
import { shareProfileCard } from "@/lib/share-card";
import { SHELVES, SHELVES_EVENT, readShelves, type ShelvesState } from "@/lib/shelves";
import {
  STATS_EVENT,
  currentStreak,
  formatDuration,
  localDateKey,
  readStats,
  totalSeconds,
  weeklyMinutes,
  type ReadingStats,
} from "@/lib/stats";
import { GENRES } from "@/lib/tiers";

type LocalView = {
  stats: ReadingStats;
  favorites: string[];
  shelves: ShelvesState;
  paths: Record<string, string[]>;
  progress: ProgressMap;
};

function readLocalView(): LocalView {
  return {
    stats: readStats(),
    favorites: readFavorites(),
    shelves: readShelves(),
    paths: Object.fromEntries(READING_PATHS.map((path) => [path.slug, readPathProgress(path.slug)])),
    progress: readLocalProgress(),
  };
}

function dateLabel(value?: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

/**
 * The signed-in reading dashboard (Phase 1 of the account retention work).
 *
 * It answers one question before the settings: what is this account doing for
 * me? The account sync supplies cross-device progress and favourites; local
 * stats, shelves and path progress supply the device's reading history. The
 * split is named on the page, so a reader is never told that a number travels
 * when it does not.
 */
export function AccountDashboard({
  user,
  entries,
  prefs,
  prefsError,
  onRetryPrefs,
  onPrefsChange,
  onUserChange,
}: {
  user: AccountUser;
  entries: AccountEntry[];
  prefs: Record<string, PreferenceValue> | null;
  prefsError: boolean;
  onRetryPrefs: () => void;
  onPrefsChange: (prefs: Record<string, PreferenceValue>) => void;
  onUserChange: (user: AccountUser) => void;
}) {
  const [local, setLocal] = useState<LocalView | null>(null);
  const [account, setAccount] = useState<SyncState | null | undefined>(undefined);
  const [name, setName] = useState(user.name?.trim() || user.username || "");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileStatus, setProfileStatus] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileLine, setProfileLine] = useState(() => profileLineFor(prefs));
  const [readingGoal, setReadingGoal] = useState<ReadingGoal>(() => readingGoalFor(prefs));
  const [genres, setGenres] = useState<string[]>(() => favoriteGenresFor(prefs));
  const [readingBusy, setReadingBusy] = useState(false);
  const [readingStatus, setReadingStatus] = useState<string | null>(null);
  const [readingError, setReadingError] = useState<string | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    const update = () => setLocal(readLocalView());
    update();
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith("wt:")) update();
    };
    window.addEventListener(STATS_EVENT, update);
    window.addEventListener(FAVORITES_EVENT, update);
    window.addEventListener(SHELVES_EVENT, update);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(STATS_EVENT, update);
      window.removeEventListener(FAVORITES_EVENT, update);
      window.removeEventListener(SHELVES_EVENT, update);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    getAccountState()
      .then((state) => {
        if (!cancelled) setAccount(state);
      })
      .catch(() => {
        if (!cancelled) setAccount(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user.id]);

  useEffect(() => {
    setName(user.name?.trim() || user.username || "");
  }, [user.name, user.username]);

  useEffect(() => {
    setProfileLine(profileLineFor(prefs));
  }, [prefs?.profile_line]);

  useEffect(() => {
    setReadingGoal(readingGoalFor(prefs));
  }, [prefs?.reading_goal]);

  useEffect(() => {
    const next = favoriteGenresFor(prefs);
    setGenres((current) =>
      current.length === next.length && current.every((genre) => next.includes(genre)) ? current : next,
    );
  }, [prefs?.favorite_genres]);

  const today = localDateKey();
  const week = local ? weeklyMinutes(local.stats.days, today) : [];
  const weekSeconds = week.reduce((sum, day) => sum + day.seconds, 0);
  const totalRead = local ? totalSeconds(local.stats.days) : 0;
  const finished = local ? Object.keys(local.stats.finished).length : 0;
  const streak = local ? currentStreak(local.stats.days, today) : 0;
  const favorites = local
    ? mergedFavoriteCount(local.favorites, account?.favorites ?? [])
    : account?.favorites.length ?? 0;
  const continueItems = local
    ? mergeContinueReading(local.progress, account?.progress ?? {}, entries, 3)
    : [];
  const paths = local
    ? summarizePaths(
        READING_PATHS,
        (slug) => local.paths[slug] ?? [],
        entries,
        2,
      )
    : [];
  const prefsReady = prefs !== null;
  const savedLine = profileLineFor(prefs);
  const savedGenres = favoriteGenresFor(prefs);
  const card = profileCardFor({
    id: user.id,
    name: user.name,
    createdAt: user.createdAt,
    prefs,
  });
  const profileLoadLabel = prefsError ? "Could not load" : "Loading…";

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    const nextName = name.trim();
    if (nextName.length === 0) {
      setProfileError("Add a display name first.");
      return;
    }
    if (nextName.length > 80) {
      setProfileError("Display names are at most 80 characters.");
      return;
    }
    setProfileBusy(true);
    setProfileError(null);
    setProfileStatus(null);
    try {
      await updateProfile({ name: nextName });
      onUserChange({ ...user, name: nextName });
      setProfileStatus("Display name saved.");
    } catch (cause) {
      setProfileError(cause instanceof Error ? cause.message : "Could not save your profile.");
    } finally {
      setProfileBusy(false);
    }
  }

  async function saveReadingProfile(event: React.FormEvent) {
    event.preventDefault();
    if (!prefsReady) return;
    const line = profileLine.trim();
    if (line.length > 120) {
      setReadingError("Short lines are at most 120 characters.");
      return;
    }
    const patch = profilePatch(
      {
        profileLine: profileLineFor(prefs),
        readingGoal: readingGoalFor(prefs),
        favoriteGenres: savedGenres,
      },
      { profileLine: line, readingGoal, favoriteGenres: genres },
    );
    if (Object.keys(patch).length === 0) {
      setReadingError(null);
      setReadingStatus("Nothing changed.");
      return;
    }
    setReadingBusy(true);
    setReadingError(null);
    setReadingStatus(null);
    try {
      await savePrefs(patch);
      onPrefsChange(patch);
      setProfileLine(line);
      setReadingStatus("Reading profile saved.");
    } catch (cause) {
      setReadingError(cause instanceof Error ? cause.message : "Could not save your reading profile.");
    } finally {
      setReadingBusy(false);
    }
  }

  async function shareCard() {
    setShareBusy(true);
    setShareStatus("Making the reading card…");
    try {
      const result = await shareProfileCard(card);
      setShareStatus(
        result === "shared"
          ? "Share sheet opened."
          : result === "cancelled"
            ? ""
            : "Reading card saved as PNG.",
      );
    } catch {
      setShareStatus("Could not make the reading card in this browser.");
    } finally {
      setShareBusy(false);
    }
  }

  async function savePassword(event: React.FormEvent) {
    event.preventDefault();
    if (newPassword.length < 8) {
      setPasswordError("Passwords need at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("The two new passwords do not match.");
      return;
    }
    setPasswordBusy(true);
    setPasswordError(null);
    setPasswordStatus(null);
    try {
      await changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordStatus("Password changed. Other devices were signed out.");
    } catch (cause) {
      setPasswordError(cause instanceof Error ? cause.message : "Could not change the password.");
    } finally {
      setPasswordBusy(false);
    }
  }

  const readerSince = dateLabel(user.createdAt);

  return (
    <section className="dash" aria-labelledby="dash-heading">
      <header className="dash__profile">
        <span
          className="dash__avatar"
          style={{ background: card.tone.background, color: card.tone.color }}
          aria-hidden="true"
        >
          {card.initials}
        </span>
        <div className="dash__identity">
          <p className="eyebrow">Your reading profile</p>
          <h2 className="dash__name" id="dash-heading">
            {card.name}
          </h2>
          <p className="dash__meta">
            {contextLabel(user.context)}
            {readerSince ? ` · reader since ${readerSince}` : ""}
          </p>
          {savedLine ? <p className="dash__line">{savedLine}</p> : null}
          {user.emailVerified === false ? (
            <p className="dash__meta dash__meta--warn">Email not confirmed yet.</p>
          ) : null}
        </div>
        <p className="dash__sync" role="status">
          {account === undefined
            ? "Checking account sync…"
            : account
              ? "Progress and favourites synced"
              : "Showing this device; sync unavailable"}
        </p>
      </header>

      <dl className="dash__facets" aria-label="Private profile">
        <div className="dash-facet">
          <dt className="dash-facet__label">Home genres</dt>
          <dd className="dash-facet__value">
            {prefsReady
              ? savedGenres.length > 0
                ? savedGenres.join(" · ")
                : "No genres picked yet"
              : profileLoadLabel}
          </dd>
        </div>
        <div className="dash-facet">
          <dt className="dash-facet__label">Reading goal</dt>
          <dd className="dash-facet__value">{prefsReady ? card.goalLabel : profileLoadLabel}</dd>
        </div>
        <div className="dash-facet">
          <dt className="dash-facet__label">Visibility</dt>
          <dd className="dash-facet__value">Private to this account</dd>
        </div>
      </dl>

      <dl className="dash__stats" aria-label="Reading at a glance">
        <div className="dash-stat">
          <dt className="dash-stat__label">This week</dt>
          <dd className="dash-stat__value">{local ? formatDuration(weekSeconds) : "…"}</dd>
          <dd className="dash-stat__note">On this device</dd>
        </div>
        <div className="dash-stat">
          <dt className="dash-stat__label">Stories finished</dt>
          <dd className="dash-stat__value">{local ? finished : "…"}</dd>
          <dd className="dash-stat__note">On this device</dd>
        </div>
        <div className="dash-stat">
          <dt className="dash-stat__label">Reading run</dt>
          <dd className="dash-stat__value">
            {local ? `${streak} ${streak === 1 ? "day" : "days"}` : "…"}
          </dd>
          <dd className="dash-stat__note">Days in a row with reading</dd>
        </div>
        <div className="dash-stat">
          <dt className="dash-stat__label">Favourites</dt>
          <dd className="dash-stat__value">{favorites}</dd>
          <dd className="dash-stat__note">
            {account ? "On your account and this device" : "On this device"}
          </dd>
        </div>
      </dl>
      <p className="dash__note">
        {totalRead > 0
          ? `${formatDuration(totalRead)} read on this device. `
          : ""}
        Story progress and favourites follow the account; minutes, finished stories, shelves and
        reading paths stay in this browser for now.
      </p>

      <div className="dash__grid">
        <section className="dash__panel dash__panel--reading" aria-labelledby="dash-reading-heading">
          <div className="dash__panel-head">
            <h3 className="dash__section-title" id="dash-reading-heading">
              Carry on reading
            </h3>
            {continueItems.length > 0 ? (
              <span className="dash__count">{continueItems.length} open</span>
            ) : null}
          </div>
          {continueItems.length > 0 ? (
            <ul className="dash-reading">
              {continueItems.map((item) => {
                const entry = entries.find((candidate) => candidate.slug === item.slug);
                return (
                  <li className="dash-reading__item" key={item.slug}>
                    {entry ? (
                      <span className="dash-reading__cover">
                        <img src={entry.cover} alt={entry.coverAlt} width={64} height={96} loading="lazy" />
                      </span>
                    ) : null}
                    <div className="dash-reading__body">
                      <Link className="dash-reading__title" href={item.url}>
                        {item.title}
                      </Link>
                      <div
                        className="dash-reading__track"
                        role="progressbar"
                        aria-label={`${item.title} progress`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={item.pct}
                      >
                        <span className="dash-reading__fill" style={{ inlineSize: `${item.pct}%` }} />
                      </div>
                      <p className="dash-reading__meta">
                        {item.pct}% read
                        {item.minutesLeft === null ? "" : ` · about ${item.minutesLeft} min left`}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="dash__empty">
              <p>No open story yet. The next one is a click away.</p>
              <Link className="btn btn--primary" href="/browse/">
                Find a story
              </Link>
            </div>
          )}
        </section>

        <div className="dash__side">
          <section className="dash__panel" aria-labelledby="dash-shelves-heading">
            <div className="dash__panel-head">
              <h3 className="dash__section-title" id="dash-shelves-heading">
                Your shelves
              </h3>
              <Link className="dash__aside" href="/favorites/">
                Open
              </Link>
            </div>
            <ul className="dash-list">
              {SHELVES.map((shelf) => {
                const count = local?.shelves[shelf.id].length ?? 0;
                return (
                  <li key={shelf.id}>
                    <span>{shelf.name}</span>
                    <span className="dash-list__count">
                      {count} {count === 1 ? "story" : "stories"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="dash__panel" aria-labelledby="dash-paths-heading">
            <div className="dash__panel-head">
              <h3 className="dash__section-title" id="dash-paths-heading">
                Reading paths
              </h3>
              <Link className="dash__aside" href="/paths/">
                Browse
              </Link>
            </div>
            {paths.length > 0 ? (
              <ul className="dash-paths">
                {paths.map((path) => (
                  <li key={path.slug}>
                    <Link className="dash-paths__title" href={`/paths/${path.slug}/`}>
                      {path.title}
                    </Link>
                    <div
                      className="dash-reading__track"
                      role="progressbar"
                      aria-label={`${path.title} progress`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={path.percent}
                    >
                      <span className="dash-reading__fill" style={{ inlineSize: `${path.percent}%` }} />
                    </div>
                    <p className="dash-reading__meta">
                      {path.complete
                        ? "Complete"
                        : `${path.done} of ${path.total} read${path.nextTitle ? ` · next: ${path.nextTitle}` : ""}`}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="dash__empty-line">
                No path started. <Link href="/paths/">Choose one</Link> when you want a route
                through the library.
              </p>
            )}
          </section>

          <section className="dash__panel" aria-labelledby="dash-card-heading">
            <div className="dash__panel-head">
              <h3 className="dash__section-title" id="dash-card-heading">
                Reading card
              </h3>
            </div>
            <p className="dash__panel-note">
              Made on this device from your display name, home genres, goal and joining year.
              Your email, username and short line stay off it.
            </p>
            {prefsReady ? (
              <>
                <div className="reader-card">
                  <div className="reader-card__top">
                    <span
                      className="reader-card__avatar"
                      style={{ background: card.tone.background, color: card.tone.color }}
                      aria-hidden="true"
                    >
                      {card.initials}
                    </span>
                    <div className="reader-card__identity">
                      <p className="reader-card__eyebrow">WishingTales · reader card</p>
                      <p className="reader-card__name">{card.name}</p>
                    </div>
                  </div>
                  <dl className="reader-card__details">
                    <div>
                      <dt>Home genres</dt>
                      <dd>{card.genres.length > 0 ? card.genres.join(" · ") : "Open to every shelf"}</dd>
                    </div>
                    <div>
                      <dt>Reading goal</dt>
                      <dd>{card.goalLabel}</dd>
                    </div>
                  </dl>
                  <p className="reader-card__footer">
                    {card.readerSinceYear ? `Reader since ${card.readerSinceYear}` : "WishingTales reader"}
                  </p>
                </div>
                <div className="account__actions">
                  <button className="btn btn--quiet" type="button" disabled={shareBusy} onClick={() => void shareCard()}>
                    {shareBusy ? "Making the card…" : "Share reading card"}
                  </button>
                </div>
                {shareStatus ? (
                  <p className="account__status" role="status">
                    {shareStatus}
                  </p>
                ) : null}
              </>
            ) : (
              <p className="dash__empty-line" role={prefsError ? "alert" : "status"}>
                {prefsError
                  ? "Your saved profile could not be loaded, so the card is paused."
                  : "Loading your reading profile…"}
              </p>
            )}
          </section>
        </div>
      </div>

      <section className="dash__manage" aria-labelledby="dash-manage-heading">
        <h3 className="dash__section-title" id="dash-manage-heading">
          Profile and security
        </h3>
        <div className="dash-manage">
          <div className="dash-manage__col">
            <form className="dash-form" onSubmit={saveProfile}>
              <h4 className="dash-form__title">Display name</h4>
              <p className="account__hint">
                Shown on this page only. There is no public profile and no child profile.
              </p>
              <label className="account__label" htmlFor="dash-name">
                Your name
              </label>
              <input
                className="account__input"
                id="dash-name"
                name="name"
                autoComplete="name"
                maxLength={80}
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              <div className="account__actions">
                <button className="btn btn--quiet" type="submit" disabled={profileBusy}>
                  {profileBusy ? "Saving…" : "Save name"}
                </button>
              </div>
              {profileStatus ? (
                <p className="account__status" role="status">
                  {profileStatus}
                </p>
              ) : null}
              {profileError ? (
                <p className="account__error" role="alert">
                  {profileError}
                </p>
              ) : null}
            </form>

            {prefsReady ? (
              <form className="dash-form" onSubmit={saveReadingProfile}>
                <h4 className="dash-form__title">Reading profile</h4>
                <p className="account__hint">
                  Private to this account. Your short line stays on this page.
                </p>
                <label className="account__label" htmlFor="dash-line">
                  Short line (optional)
                </label>
                <input
                  className="account__input"
                  id="dash-line"
                  name="profile-line"
                  type="text"
                  maxLength={120}
                  value={profileLine}
                  onChange={(event) => setProfileLine(event.target.value)}
                  aria-describedby="dash-line-hint"
                />
                <p className="account__hint" id="dash-line-hint">
                  Up to 120 characters. It stays off the reading card.
                </p>
                <label className="account__label" htmlFor="dash-goal">
                  Reading goal
                </label>
                <select
                  className="account__input"
                  id="dash-goal"
                  name="reading-goal"
                  value={readingGoal}
                  onChange={(event) => setReadingGoal(event.target.value as ReadingGoal)}
                >
                  {READING_GOAL_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <fieldset className="account__fieldset">
                  <legend className="account__label">Home genres ({genres.length} of 6)</legend>
                  <div className="genre-picker__list">
                    {GENRES.map((genre) => (
                      <label key={genre} className="genre-picker__option">
                        <input
                          type="checkbox"
                          checked={genres.includes(genre)}
                          disabled={!genres.includes(genre) && genres.length >= 6}
                          onChange={() => setGenres((current) => toggleGenre(current, genre))}
                        />
                        <span>{genre}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="account__actions">
                  <button className="btn btn--quiet" type="submit" disabled={readingBusy}>
                    {readingBusy ? "Saving…" : "Save reading profile"}
                  </button>
                </div>
                {readingStatus ? (
                  <p className="account__status" role="status">
                    {readingStatus}
                  </p>
                ) : null}
                {readingError ? (
                  <p className="account__error" role="alert">
                    {readingError}
                  </p>
                ) : null}
              </form>
            ) : (
              <div className="dash-form">
                <h4 className="dash-form__title">Reading profile</h4>
                <p
                  className={prefsError ? "account__error" : "account__hint"}
                  role={prefsError ? "alert" : "status"}
                >
                  {prefsError
                    ? "Your saved profile could not be loaded, so editing is paused to protect your answers."
                    : "Loading your saved profile…"}
                </p>
                {prefsError ? (
                  <div className="account__actions">
                    <button className="btn btn--quiet" type="button" onClick={onRetryPrefs}>
                      Try again
                    </button>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          <div className="dash-manage__col">
            <form className="dash-form" onSubmit={savePassword}>
              <h4 className="dash-form__title">Change password</h4>
              <p className="account__hint">
                Other devices are signed out when the password changes.
              </p>
              <label className="account__label" htmlFor="dash-current-password">
                Current password
              </label>
              <input
                className="account__input"
                id="dash-current-password"
                name="current-password"
                type="password"
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
              />
              <label className="account__label" htmlFor="dash-new-password">
                New password
              </label>
              <input
                className="account__input"
                id="dash-new-password"
                name="new-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
              />
              <label className="account__label" htmlFor="dash-confirm-password">
                Confirm new password
              </label>
              <input
                className="account__input"
                id="dash-confirm-password"
                name="confirm-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
              <div className="account__actions">
                <button className="btn btn--quiet" type="submit" disabled={passwordBusy}>
                  {passwordBusy ? "Saving…" : "Change password"}
                </button>
              </div>
              {passwordStatus ? (
                <p className="account__status" role="status">
                  {passwordStatus}
                </p>
              ) : null}
              {passwordError ? (
                <p className="account__error" role="alert">
                  {passwordError}
                </p>
              ) : null}
            </form>
          </div>
        </div>
      </section>
    </section>
  );
}
