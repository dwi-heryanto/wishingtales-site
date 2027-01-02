"use client";

import { useEffect, useRef, useState } from "react";
import {
  savePrefs,
  updateProfile,
  type AccountContext,
  type AccountUser,
  type PreferenceValue,
} from "@/lib/accounts";
import {
  CONTEXTS,
  ONBOARDING_STEPS,
  READING_TIMES,
  isPreferredFormat,
  isReadingTime,
  nextOnboardingStep,
  onboardingPrefs,
  storedGenres,
  toggleGenre,
  type OnboardingStep,
  type PreferredFormat,
  type ReadingTime,
} from "@/lib/onboarding";
import { GENRES } from "@/lib/tiers";

const QUESTION: Record<OnboardingStep, { title: string; hint: string }> = {
  context: {
    title: "What brings you here?",
    hint: "This only tunes the shelves. There is no child account and no birthdate.",
  },
  genres: {
    title: "What do you want on the home shelf?",
    hint: "Pick up to six. These are the shelves the next version will surface first.",
  },
  format: {
    title: "How do you usually take a story?",
    hint: "Read aloud, read alone, or listen to the narration.",
  },
  time: {
    title: "A usual story night is…",
    hint: "A gentle guide for the shelf, not a target you have to hit.",
  },
  digest: {
    title: "Want the Friday digest?",
    hint: "One email a week: tonight’s story, what’s new, and a read-aloud tip.",
  },
};

const FORMATS: { id: PreferredFormat; label: string; hint: string }[] = [
  { id: "read", label: "Read it myself", hint: "Quiet reading, at your own pace." },
  { id: "listen", label: "Listen", hint: "Narration and the bedtime queue." },
  { id: "both", label: "Both", hint: "Read when I can, listen when my hands are busy." },
];

const TIMES: { id: ReadingTime; label: string; hint: string }[] = [
  { id: "under-10", label: "Under 10 minutes", hint: "A quick story before bed." },
  { id: "10-20", label: "10 to 20 minutes", hint: "The usual one-sitting story." },
  { id: "over-20", label: "Longer is fine", hint: "A chapter or a slow read." },
  { id: "any", label: "Any length", hint: "Pick by mood, not by the clock." },
];

function isAccountContext(value?: string): value is AccountContext {
  return value === "family" || value === "solo" || value === "both";
}

export function AccountOnboarding({
  user,
  prefs,
  onUserChange,
  onPrefsChange,
  onComplete,
}: {
  user: AccountUser;
  prefs: Record<string, PreferenceValue>;
  onUserChange: (user: AccountUser) => void;
  onPrefsChange: (prefs: Record<string, PreferenceValue>) => void;
  onComplete: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [context, setContext] = useState<AccountContext>(
    isAccountContext(user.context) ? user.context : "solo",
  );
  const [genres, setGenres] = useState<string[]>(storedGenres(prefs.favorite_genres));
  const [format, setFormat] = useState<PreferredFormat | null>(
    isPreferredFormat(prefs.preferred_format) ? prefs.preferred_format : null,
  );
  const [time, setTime] = useState<ReadingTime | null>(
    isReadingTime(prefs.reading_time) ? prefs.reading_time : null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const step = ONBOARDING_STEPS[index];

  useEffect(() => {
    headingRef.current?.focus();
  }, [index]);

  useEffect(() => {
    const next = storedGenres(prefs.favorite_genres);
    setGenres((current) =>
      current.length === next.length && current.every((genre) => next.includes(genre)) ? current : next,
    );
  }, [prefs.favorite_genres]);

  async function save(next: Record<string, PreferenceValue>) {
    await savePrefs(next);
    onPrefsChange(next);
  }

  async function finish() {
    await save({ ...onboardingPrefs({ digest }), onboarding_done: true });
    onComplete();
  }

  const digest = prefs.digest_optin === true;

  async function advance() {
    const next = nextOnboardingStep(step);
    if (next) setIndex(ONBOARDING_STEPS.indexOf(next));
    else await finish();
  }

  async function saveStep() {
    setBusy(true);
    setError(null);
    try {
      if (step === "context") {
        await updateProfile({ context });
        onUserChange({ ...user, context });
      } else if (step === "genres") {
        await save(onboardingPrefs({ favoriteGenres: genres }));
      } else if (step === "format") {
        if (!format) return;
        await save(onboardingPrefs({ preferredFormat: format }));
      } else if (step === "time") {
        if (!time) return;
        await save(onboardingPrefs({ readingTime: time }));
      }
      await advance();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this answer.");
    } finally {
      setBusy(false);
    }
  }

  async function skipStep() {
    setBusy(true);
    setError(null);
    try {
      await advance();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not finish setup.");
    } finally {
      setBusy(false);
    }
  }

  async function dismiss() {
    setBusy(true);
    setError(null);
    try {
      await finish();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not finish setup.");
    } finally {
      setBusy(false);
    }
  }

  const question = QUESTION[step];
  const primaryDisabled =
    busy || (step === "format" && !format) || (step === "time" && !time);

  return (
    <section className="onboarding" aria-labelledby="onboarding-heading">
      <div className="onboarding__head">
        <div>
          <p className="onboarding__eyebrow">Finish setting up</p>
          <h2 className="onboarding__title" id="onboarding-heading" ref={headingRef} tabIndex={-1}>
            {question.title}
          </h2>
        </div>
        <button
          className="onboarding__dismiss"
          type="button"
          disabled={busy}
          onClick={() => void dismiss()}
        >
          Not now
        </button>
      </div>
      <p className="onboarding__progress" aria-live="polite">
        Question {index + 1} of {ONBOARDING_STEPS.length}
      </p>
      <p className="onboarding__hint">{question.hint}</p>

      {step === "context" ? (
        <fieldset className="onboarding__options">
          <legend className="onboarding__sr-only">What brings you here?</legend>
          {CONTEXTS.map((option) => (
            <label key={option.id} className="account__choice">
              <input
                type="radio"
                name="onboarding-context"
                value={option.id}
                checked={context === option.id}
                onChange={() => setContext(option.id)}
              />
              <span>
                <strong>{option.label}</strong>
                <span className="account__hint"> {option.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}

      {step === "genres" ? (
        <fieldset className="onboarding__options">
          <legend className="onboarding__sr-only">Pick genres for the home shelf</legend>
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
          <p className="onboarding__hint">
            {genres.length} of 6 chosen. Nothing here hides a story; it only changes what leads.
          </p>
        </fieldset>
      ) : null}

      {step === "format" ? (
        <fieldset className="onboarding__options">
          <legend className="onboarding__sr-only">How do you usually take a story?</legend>
          {FORMATS.map((option) => (
            <label key={option.id} className="account__choice">
              <input
                type="radio"
                name="onboarding-format"
                value={option.id}
                checked={format === option.id}
                onChange={() => setFormat(option.id)}
              />
              <span>
                <strong>{option.label}</strong>
                <span className="account__hint"> {option.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}

      {step === "time" ? (
        <fieldset className="onboarding__options">
          <legend className="onboarding__sr-only">A usual story night</legend>
          {TIMES.map((option) => (
            <label key={option.id} className="account__choice">
              <input
                type="radio"
                name="onboarding-time"
                value={option.id}
                checked={time === option.id}
                onChange={() => setTime(option.id)}
              />
              <span>
                <strong>{option.label}</strong>
                <span className="account__hint"> {option.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}

      {step === "digest" ? (
        <label className="account__choice">
          <input
            type="checkbox"
            checked={digest}
            onChange={(event) => onPrefsChange({ digest_optin: event.target.checked })}
          />
          <span>
            <strong>Send me the Friday digest</strong>
            <span className="account__hint"> One email a week. Unsubscribe any time.</span>
          </span>
        </label>
      ) : null}

      {error ? (
        <p className="account__error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="onboarding__actions">
        <button className="btn btn--primary" type="button" disabled={primaryDisabled} onClick={() => void saveStep()}>
          {busy ? "Saving…" : step === "digest" ? "Finish setup" : "Save and continue"}
        </button>
        <button className="btn btn--quiet" type="button" disabled={busy} onClick={() => void skipStep()}>
          {step === "digest" ? "Skip" : "Skip this"}
        </button>
      </div>
      <p className="onboarding__hint">
        Every question is optional. You can change these later in Account settings.
      </p>
    </section>
  );
}

