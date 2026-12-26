"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { shareAchievementCard } from "@/lib/share-card";
import {
  STATS_EVENT,
  STATS_KEY,
  badgesFor,
  currentStreak,
  emptyStats,
  formatDuration,
  localDateKey,
  readStats,
  totalSeconds,
  weeklyMinutes,
  writeStats,
  type ReadingStats,
} from "@/lib/stats";

const DATEFORMAT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function ReadingStatsPanel() {
  const [stats, setStats] = useState<ReadingStats | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareStatus, setShareStatus] = useState("");

  useEffect(() => {
    setStats(readStats());
    const sync = () => setStats(readStats());
    const onStorage = (event: StorageEvent) => {
      if (event.key === STATS_KEY) sync();
    };
    window.addEventListener(STATS_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(STATS_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const todayKey = localDateKey();
  const view = useMemo(() => {
    if (!stats) return null;
    const total = totalSeconds(stats.days);
    const finished = Object.keys(stats.finished).length;
    const streak = currentStreak(stats.days, todayKey);
    const week = weeklyMinutes(stats.days, todayKey);
    const badges = badgesFor(stats, todayKey);
    return {
      total,
      finished,
      streak,
      week,
      badges,
      earned: badges.filter((badge) => badge.earned).length,
      maxWeekMinutes: Math.max(1, ...week.map((day) => day.minutes)),
      empty: total === 0 && finished === 0,
    };
  }, [stats, todayKey]);

  if (!stats || !view) {
    return (
      <div className="stats__panel">
        <p className="stats__loading" role="status">
          Loading your reading…
        </p>
      </div>
    );
  }

  const reset = () => {
    const next = emptyStats();
    setStats(next);
    setConfirmReset(false);
    setShareStatus("");
    writeStats(next);
  };

  const shareCard = async () => {
    if (!view) return;
    setSharing(true);
    setShareStatus("Making the reading card…");
    try {
      const result = await shareAchievementCard({
        totalSeconds: view.total,
        finished: view.finished,
        streak: view.streak,
        badges: view.badges.filter((badge) => badge.earned).map((badge) => badge.title),
        earned: view.earned,
        totalBadges: view.badges.length,
        dateLabel: DATEFORMAT.format(new Date()),
      });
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
      setSharing(false);
    }
  };

  return (
    <div className="stats__panel">
      {view.empty ? (
        <div className="stats__empty">
          <h2 className="section__title">No reading logged yet</h2>
          <p>
            Time starts counting while a story is open, and a story joins your finished list when you reach
            the end. Everything stays in this browser.
          </p>
          <div className="actions">
            <Link className="btn btn--primary" href="/browse/">
              Find a story
            </Link>
            <Link className="btn btn--quiet" href="/paths/">
              Browse reading paths
            </Link>
          </div>
        </div>
      ) : null}

      <section className="stats__summary" aria-label="Reading summary">
        <div className="stat-card">
          <p className="stat-card__label">Total reading</p>
          <p className="stat-card__value">{formatDuration(view.total)}</p>
          <p className="stat-card__note">Counted while a story page is open</p>
        </div>
        <div className="stat-card">
          <p className="stat-card__label">Stories finished</p>
          <p className="stat-card__value">{view.finished}</p>
          <p className="stat-card__note">Reached the end of the story</p>
        </div>
        <div className="stat-card">
          <p className="stat-card__label">Reading streak</p>
          <p className="stat-card__value">
            {view.streak} {view.streak === 1 ? "day" : "days"}
          </p>
          <p className="stat-card__note">A missed day pauses it, never scolds</p>
        </div>
        <div className="stat-card">
          <p className="stat-card__label">Badges</p>
          <p className="stat-card__value">
            {view.earned} / {view.badges.length}
          </p>
          <p className="stat-card__note">Earned from what you have already read</p>
        </div>
      </section>

      <section className="stats__chart" aria-labelledby="stats-week-heading">
        <h2 className="section__title" id="stats-week-heading">
          Last seven days
        </h2>
        <figure>
          <figcaption className="stats__chart-caption">Minutes read each day, today marked on the right.</figcaption>
          <ol className="stats-chart">
            {view.week.map((day) => {
              const points = day.minutes === 0 ? 0 : Math.max(4, Math.round((day.minutes / view.maxWeekMinutes) * 100));
              return (
                <li
                  key={day.date}
                  className={"stats-chart__item" + (day.isToday ? " stats-chart__item--today" : "")}
                  aria-current={day.isToday ? "date" : undefined}
                  aria-label={`${day.weekday} ${day.dayLabel}: ${day.minutes} ${day.minutes === 1 ? "minute" : "minutes"}${day.isToday ? ", today" : ""}`}
                >
                  <span className="stats-chart__value" aria-hidden="true">
                    {day.minutes > 0 ? day.minutes : ""}
                  </span>
                  <span className="stats-chart__track" aria-hidden="true">
                    <span className="stats-chart__bar" style={{ blockSize: `${points}%` }} />
                  </span>
                  <span className="stats-chart__label" aria-hidden="true">
                    {day.weekday}
                  </span>
                </li>
              );
            })}
          </ol>
        </figure>
      </section>

      <section className="stats__badges-section" aria-labelledby="stats-badges-heading">
        <div className="section__head">
          <h2 className="section__title" id="stats-badges-heading">
            Badges
          </h2>
          <span className="section__note">
            {view.earned} of {view.badges.length} earned
          </span>
        </div>
        <ul className="stats-badges">
          {view.badges.map((badge) => (
            <li className={"stats-badge" + (badge.earned ? " stats-badge--earned" : "")} key={badge.id}>
              <span className="stats-badge__mark" aria-hidden="true">
                {badge.earned ? "✓" : "·"}
              </span>
              <div className="stats-badge__copy">
                <h3 className="stats-badge__title">{badge.title}</h3>
                <p className="stats-badge__desc">{badge.description}</p>
              </div>
              <span className="stats-badge__state">{badge.earned ? "Earned" : badge.progress}</span>
            </li>
          ))}
        </ul>
      </section>

      {!view.empty ? (
        <>
          <div className="stats__actions">
            <button type="button" className="btn" onClick={shareCard} disabled={sharing}>
              Share reading card
            </button>
            <button type="button" className="btn btn--primary" onClick={() => window.print()}>
              Print certificate
            </button>
            {confirmReset ? (
              <>
                <button type="button" className="btn" onClick={reset}>
                  Confirm reset
                </button>
                <button type="button" className="btn btn--quiet" onClick={() => setConfirmReset(false)}>
                  Cancel
                </button>
              </>
            ) : (
              <button type="button" className="btn btn--quiet" onClick={() => setConfirmReset(true)}>
                Reset reading stats
              </button>
            )}
            <Link className="btn btn--quiet" href="/browse/">
              Find a story
            </Link>
          </div>
          {shareStatus ? (
            <p className="stats__note" role="status">
              {shareStatus}
            </p>
          ) : null}
          {confirmReset ? (
            <p className="stats__note" role="status">
              This clears reading time and finished stories stored in this browser. It cannot be undone.
            </p>
          ) : null}
        </>
      ) : null}

      <section className="stats-certificate" aria-label="Reading certificate">
        <p className="stats-certificate__eyebrow">WishingTales</p>
        <h2 className="stats-certificate__title">Reading certificate</h2>
        <p>
          This reader has spent <strong>{formatDuration(view.total)}</strong> reading on WishingTales, finished{" "}
          <strong>{view.finished}</strong> {view.finished === 1 ? "story" : "stories"}, and earned{" "}
          <strong>{view.earned}</strong> {view.earned === 1 ? "badge" : "badges"}.
        </p>
        {view.badges.some((badge) => badge.earned) ? (
          <p>Badges earned: {view.badges.filter((badge) => badge.earned).map((badge) => badge.title).join(", ")}.</p>
        ) : null}
        <p className="stats-certificate__date">{DATEFORMAT.format(new Date())}</p>
      </section>
    </div>
  );
}
