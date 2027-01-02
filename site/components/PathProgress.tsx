"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CoverImage } from "@/components/CoverImage";
import { readingLabel } from "@/lib/format";
import { pathProgress, readPathProgress, writePathProgress } from "@/lib/paths";

export type PathStep = {
  slug: string;
  title: string;
  url: string;
  summary: string;
  cover: string;
  coverAlt: string;
  readingTime: number;
  genre: string;
};

export function ReadingPathProgress({
  pathSlug,
  pathTitle,
  steps,
}: {
  pathSlug: string;
  pathTitle: string;
  steps: PathStep[];
}) {
  const [done, setDone] = useState<string[]>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setDone(readPathProgress(pathSlug));
    setMounted(true);
  }, [pathSlug]);

  const orderedSlugs = useMemo(() => steps.map((step) => step.slug), [steps]);
  const progress = useMemo(() => pathProgress(orderedSlugs, done), [orderedSlugs, done]);
  const nextStep = progress.nextSlug ? steps.find((step) => step.slug === progress.nextSlug) : undefined;

  const toggle = (slug: string) => {
    const next = done.includes(slug)
      ? done.filter((item) => item !== slug && orderedSlugs.includes(item))
      : [...done.filter((item) => orderedSlugs.includes(item) && item !== slug), slug];
    setDone(next);
    writePathProgress(pathSlug, next);
  };

  const reset = () => {
    setDone([]);
    writePathProgress(pathSlug, []);
  };

  return (
    <section className="path" aria-label={`${pathTitle} progress`}>
      {mounted ? (
        <div className="path-meter">
          <div className="path-meter__top">
            <p className="path-meter__count" role="status" aria-live="polite">
              {progress.complete
                ? "Path complete"
                : `${progress.done} of ${progress.total} read`}
            </p>
            {progress.done > 0 ? (
              <button type="button" className="btn btn--quiet path-meter__reset" onClick={reset}>
                Start over
              </button>
            ) : null}
          </div>
          <div
            className="path-meter__bar"
            role="progressbar"
            aria-label={`${pathTitle} progress`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.percent}
          >
            <span className="path-meter__fill" style={{ inlineSize: `${progress.percent}%` }} />
          </div>
          <p className="path-meter__next">
            {progress.complete ? (
              <>
                You have read every story on this path.{" "}
                <Link href="/paths/">Choose another path</Link> or{" "}
                <Link href="/browse/">browse all stories</Link>.
              </>
            ) : nextStep ? (
              <>
                Next up:{" "}
                <Link href={nextStep.url}>
                  {nextStep.title}
                </Link>
              </>
            ) : null}
          </p>
        </div>
      ) : null}

      <ol className="path-steps">
        {steps.map((step, index) => {
          const isDone = done.includes(step.slug);
          return (
            <li className={"path-step" + (isDone ? " path-step--done" : "")} key={step.slug}>
              <span className="path-step__num" aria-hidden="true">
                {isDone ? "✓" : index + 1}
              </span>
              <span className="path-step__cover">
                <CoverImage entry={step} sizes="(min-width: 48rem) 6rem, 5rem" />
              </span>
              <div className="path-step__copy">
                <h2 className="path-step__title">
                  <Link href={step.url}>{step.title}</Link>
                </h2>
                <p className="path-step__summary">{step.summary}</p>
                <p className="path-step__meta">
                  {step.genre} · {readingLabel(step.readingTime)}
                  {isDone ? <span className="path-step__done"> · Read</span> : null}
                </p>
              </div>
              {mounted ? (
                <button
                  type="button"
                  className="btn btn--quiet path-step__toggle"
                  aria-pressed={isDone}
                  aria-label={`Mark “${step.title}” as read`}
                  onClick={() => toggle(step.slug)}
                >
                  {isDone ? "Read ✓" : "Mark read"}
                </button>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
