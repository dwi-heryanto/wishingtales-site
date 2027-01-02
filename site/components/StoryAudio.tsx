"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AMBIENT_SCENES,
  DEFAULT_AMBIENT_VOLUME,
  createAmbientEngine,
  isAmbientScene,
  readAmbientScene,
  readAmbientVolume,
  writeAmbientScene,
  writeAmbientVolume,
  type AmbientEngine,
  type AmbientScene,
} from "@/lib/ambient";
import { audioUrl, formatAudioTime } from "@/lib/audio";
import {
  AUDIO_QUEUE_EVENT,
  AUDIO_QUEUE_KEY,
  addToAudioQueue,
  clearAudioQueue,
  readAudioQueue,
  removeFromAudioQueue,
  writeAudioQueue,
  type AudioQueueItem,
} from "@/lib/audio-queue";

type Props = {
  slug: string;
  title: string;
  /** Duration recorded in content/audio.json; the file's metadata overrides it. */
  seconds: number;
  cover?: string;
  /** The story page's own address, kept on the queue item for the panel links. */
  url: string;
  /** Narrated stories on the same side of the gate, offered for the queue. */
  queueCandidates?: AudioQueueItem[];
};

const RATES = [1, 1.25, 0.75, 1.5];
const POSITION_PREFIX = "wt:audio:";
const RATE_KEY = "wt:audio:rate";

/*
 * The sleep timer (ADR-0016 A7, extended for the bedtime queue): off → 5 → 15 → 30 → 60
 * minutes, fading over ten seconds before it stops. The deadline is a ref so ticks do not
 * re-render; a running timer keeps counting across queued stories, so a 30-minute timer
 * is one bedtime from the story that started it. Nothing persists — "a sleep timer that
 * remembers itself is an alarm clock" is the ADR's own line.
 */
const TIMER_STEPS = [0, 5, 15, 30, 60];
const TIMER_FADE_MS = 10_000;

function readNumber(key: string): number | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function persistPosition(slug: string, audio: HTMLAudioElement) {
  try {
    // Do not remember the first few seconds (nothing to resume) or the last ones (done).
    if (audio.currentTime > 3 && audio.currentTime < audio.duration - 5) {
      localStorage.setItem(POSITION_PREFIX + slug, String(Math.floor(audio.currentTime)));
    }
  } catch {
    // Private mode or a disabled store: playback still works, resume does not.
  }
}

function clearPosition(slug: string) {
  try {
    localStorage.removeItem(POSITION_PREFIX + slug);
  } catch {
    // ignore
  }
}

export function StoryAudio({ slug, title, seconds, cover, url, queueCandidates = [] }: Props) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [track, setTrack] = useState<AudioQueueItem>(() => ({ slug, title, url, seconds, cover }));
  const trackRef = useRef(track);
  const [queue, setQueue] = useState<AudioQueueItem[]>([]);
  const queueRef = useRef<AudioQueueItem[]>([]);
  const historyRef = useRef<AudioQueueItem[]>([]);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(seconds);
  const [rate, setRate] = useState(1);
  const rateRef = useRef(1);
  const [failed, setFailed] = useState(false);
  const [timerMinutes, setTimerMinutes] = useState(0);
  const timerRef = useRef<number | null>(null);
  const timerDeadlineRef = useRef<number | null>(null);
  const [ambientScene, setAmbientScene] = useState<AmbientScene>("off");
  const [ambientVolume, setAmbientVolume] = useState(DEFAULT_AMBIENT_VOLUME);
  const ambientRef = useRef<AmbientEngine | null>(null);
  const startAmbientRef = useRef<() => void>(() => undefined);

  // Restore the soundscape choice and close its AudioContext with the player.
  useEffect(() => {
    const scene = readAmbientScene();
    const volume = readAmbientVolume();
    setAmbientScene(scene);
    setAmbientVolume(volume);
    if (scene !== "off") {
      const engine = createAmbientEngine();
      if (engine) {
        ambientRef.current = engine;
        engine.setVolume(volume);
        engine.setDucked(false);
        engine.setFade(1);
        engine.setScene(scene);
      }
    }
    return () => {
      ambientRef.current?.close();
      ambientRef.current = null;
    };
  }, []);

  useEffect(() => {
    ambientRef.current?.setDucked(playing);
  }, [playing]);

  const syncQueue = useCallback(() => {
    const stored = readAudioQueue();
    const items = stored.filter((item) => item.slug !== trackRef.current.slug);
    if (items.length !== stored.length) writeAudioQueue(items);
    queueRef.current = items;
    setQueue(items);
  }, []);

  // Keep the queue in step with localStorage, another tab, or the queue panel.
  useEffect(() => {
    syncQueue();
    const onStorage = (event: StorageEvent) => {
      if (event.key === AUDIO_QUEUE_KEY) syncQueue();
    };
    window.addEventListener(AUDIO_QUEUE_EVENT, syncQueue);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(AUDIO_QUEUE_EVENT, syncQueue);
      window.removeEventListener("storage", onStorage);
    };
  }, [syncQueue]);

  const switchTrack = useCallback((item: AudioQueueItem, autoplay: boolean) => {
    const audio = audioRef.current;
    if (!audio) return;
    const previous = trackRef.current;
    if (previous.slug !== item.slug) persistPosition(previous.slug, audio);

    trackRef.current = item;
    setTrack(item);
    audio.src = audioUrl(item.slug);
    const deadline = timerDeadlineRef.current;
    audio.volume =
      deadline !== null && Date.now() >= deadline - TIMER_FADE_MS
        ? Math.max(0, 1 - Math.min(1, (Date.now() - deadline + TIMER_FADE_MS) / TIMER_FADE_MS))
        : 1;
    audio.playbackRate = rateRef.current;
    audio.load();
    setCurrent(0);
    setDuration(item.seconds);
    setFailed(false);
    setPlaying(false);
    if (autoplay) {
      void audio.play().catch(() => {
        setFailed(true);
        setPlaying(false);
      });
    }
  }, []);

  const nextTrack = useCallback(
    (autoplay: boolean): boolean => {
      const remaining = queueRef.current.filter((item) => item.slug !== trackRef.current.slug);
      const next = remaining[0];
      if (!next) {
        if (remaining.length !== queueRef.current.length) {
          queueRef.current = remaining;
          setQueue(writeAudioQueue(remaining));
        }
        return false;
      }
      const rest = remaining.slice(1).filter((item) => item.slug !== next.slug);
      historyRef.current.push(trackRef.current);
      switchTrack(next, autoplay);
      const written = writeAudioQueue(rest);
      queueRef.current = written;
      setQueue(written);
      return true;
    },
    [switchTrack],
  );

  const previousTrack = useCallback(() => {
    const previous = historyRef.current.pop();
    if (!previous) {
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = 0;
        setCurrent(0);
      }
      return;
    }
    const rest = [trackRef.current, ...queueRef.current].filter((item) => item.slug !== previous.slug);
    switchTrack(previous, true);
    const written = writeAudioQueue(rest);
    queueRef.current = written;
    setQueue(written);
  }, [switchTrack]);

  // If the route reuses this component for another story, adopt the new page story.
  const pageSlugRef = useRef(slug);
  useEffect(() => {
    if (pageSlugRef.current === slug) return;
    pageSlugRef.current = slug;
    historyRef.current = [];
    switchTrack({ slug, title, url, seconds, cover }, false);
    syncQueue();
  }, [slug, title, url, seconds, cover, switchTrack, syncQueue]);

  // Native audio element + all playback listeners, attached once; track changes use refs.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.preload = "metadata";
    audio.src = audioUrl(trackRef.current.slug);
    audio.load();

    const savedRate = readNumber(RATE_KEY);
    if (savedRate !== null && RATES.includes(savedRate)) {
      rateRef.current = savedRate;
      setRate(savedRate);
      audio.playbackRate = savedRate;
    }

    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) setDuration(audio.duration);
      const item = trackRef.current;
      const saved = readNumber(POSITION_PREFIX + item.slug);
      if (saved !== null && saved > 3 && saved < audio.duration - 10) {
        audio.currentTime = saved;
        setCurrent(saved);
      }
    };
    const onTime = () => setCurrent(audio.currentTime);
    const onPlay = () => {
      setPlaying(true);
      setFailed(false);
      startAmbientRef.current();
    };
    const onPause = () => {
      setPlaying(false);
      persistPosition(trackRef.current.slug, audio);
    };
    const onEnded = () => {
      setPlaying(false);
      setCurrent(0);
      clearPosition(trackRef.current.slug);
      const deadline = timerDeadlineRef.current;
      // Inside the sleep timer's fade-out, do not start another story.
      if (deadline !== null && Date.now() >= deadline - TIMER_FADE_MS) return;
      nextTrack(true);
    };
    const onError = () => {
      setFailed(true);
      setPlaying(false);
    };
    const onPageHide = () => persistPosition(trackRef.current.slug, audio);

    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);
    window.addEventListener("pagehide", onPageHide);
    // Metadata can arrive before this effect runs; read it once either way.
    if (audio.readyState >= 1) onLoaded();

    const timer = window.setInterval(() => {
      if (!audio.paused) persistPosition(trackRef.current.slug, audio);
    }, 5000);

    return () => {
      audio.removeEventListener("loadedmetadata", onLoaded);
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
      window.removeEventListener("pagehide", onPageHide);
      window.clearInterval(timer);
      persistPosition(trackRef.current.slug, audio);
      audio.pause();
    };
  }, [nextTrack]);

  // Media Session: lock-screen, Bluetooth and car controls follow the current track.
  useEffect(() => {
    if (!("mediaSession" in navigator) || typeof MediaMetadata === "undefined") return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: "WishingTales",
        album: track.title,
        artwork: track.cover
          ? [{ src: new URL(track.cover, window.location.origin).toString(), sizes: "512x768", type: "image/jpeg" }]
          : [],
      });
      const audio = audioRef.current;
      if (!audio) return;
      navigator.mediaSession.setActionHandler("play", () => void audio.play());
      navigator.mediaSession.setActionHandler("pause", () => audio.pause());
      navigator.mediaSession.setActionHandler("seekbackward", () => {
        audio.currentTime = Math.max(0, audio.currentTime - 15);
      });
      navigator.mediaSession.setActionHandler("seekforward", () => {
        audio.currentTime = Math.min(audio.duration || track.seconds, audio.currentTime + 15);
      });
      navigator.mediaSession.setActionHandler(
        "nexttrack",
        queue.length > 0
          ? () => {
              nextTrack(true);
            }
          : null,
      );
      navigator.mediaSession.setActionHandler("previoustrack", () => {
        previousTrack();
      });
      return () => {
        for (const action of [
          "play",
          "pause",
          "seekbackward",
          "seekforward",
          "nexttrack",
          "previoustrack",
        ] as const) {
          try {
            navigator.mediaSession.setActionHandler(action, null);
          } catch {
            // A browser without one action still gets the rest.
          }
        }
      };
    } catch {
      // A browser without lock-screen controls still gets the in-page player.
      return;
    }
  }, [track, queue.length, nextTrack, previousTrack]);

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      try {
        await audio.play();
      } catch {
        setFailed(true);
      }
    } else {
      audio.pause();
    }
  };

  const skip = (delta: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const end = audio.duration || duration;
    audio.currentTime = Math.max(0, Math.min(end, audio.currentTime + delta));
  };

  const seek = (value: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = value;
    setCurrent(value);
  };

  const cycleRate = () => {
    const audio = audioRef.current;
    const next = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
    if (audio) audio.playbackRate = next;
    rateRef.current = next;
    setRate(next);
    try {
      localStorage.setItem(RATE_KEY, String(next));
    } catch {
      // ignore
    }
  };

  const cycleTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    timerDeadlineRef.current = null;
    ambientRef.current?.setFade(1);
    const next = TIMER_STEPS[(TIMER_STEPS.indexOf(timerMinutes) + 1) % TIMER_STEPS.length];
    setTimerMinutes(next);
    const audio = audioRef.current;
    if (audio && audio.volume < 1) audio.volume = 1;
    if (next === 0 || !audio) return;

    const deadline = Date.now() + next * 60_000;
    timerDeadlineRef.current = deadline;
    timerRef.current = window.setInterval(() => {
      const remaining = deadline - Date.now();
      if (remaining > TIMER_FADE_MS) return;
      const fading = audioRef.current;
      if (!fading) return;
      // Fade over the ten seconds before the deadline, then stop and clear.
      const progress = Math.min(1, (Date.now() - deadline + TIMER_FADE_MS) / TIMER_FADE_MS);
      const level = Math.max(0, 1 - progress);
      fading.volume = level;
      ambientRef.current?.setFade(level);
      if (progress >= 1) {
        fading.pause();
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        timerDeadlineRef.current = null;
        fading.volume = 1;
        setTimerMinutes(0);
      }
    }, 250);
  };

  useEffect(
    () => () => {
      // Unmount: no timer outlives the page, and a half-fade must not leave a quiet player.
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      const audio = audioRef.current;
      if (audio && audio.volume < 1) audio.volume = 1;
    },
    [],
  );

  /*
   * Any playback start — the play button, Next/Previous, an auto-advance or the
   * lock-screen play action — calls this through the audio `play` event. It resumes
   * a suspended AudioContext and restores fade after the sleep timer has run.
   */
  const startAmbient = () => {
    if (ambientScene === "off") return;
    const engine = ambientRef.current ?? createAmbientEngine();
    if (!engine) return;
    ambientRef.current = engine;
    const deadline = timerDeadlineRef.current;
    const fade =
      deadline !== null && Date.now() >= deadline - TIMER_FADE_MS
        ? Math.max(0, 1 - Math.min(1, (Date.now() - deadline + TIMER_FADE_MS) / TIMER_FADE_MS))
        : 1;
    engine.setVolume(ambientVolume);
    engine.setDucked(true);
    engine.setFade(fade);
    engine.setScene(ambientScene);
    engine.resume();
  };
  useEffect(() => {
    startAmbientRef.current = startAmbient;
  });

  const changeAmbientScene = (value: string) => {
    const scene: AmbientScene = isAmbientScene(value) ? value : "off";
    setAmbientScene(scene);
    writeAmbientScene(scene);
    const engine = ambientRef.current ?? (scene === "off" ? null : createAmbientEngine());
    if (!engine) return;
    ambientRef.current = engine;
    engine.setVolume(ambientVolume);
    engine.setDucked(playing);
    engine.setFade(1);
    engine.setScene(scene);
    if (scene !== "off") engine.resume();
  };

  const changeAmbientVolume = (value: number) => {
    const volume = Math.min(100, Math.max(0, Math.round(value)));
    setAmbientVolume(volume);
    writeAmbientVolume(volume);
    const engine = ambientRef.current ?? (ambientScene !== "off" ? createAmbientEngine() : null);
    if (!engine) return;
    ambientRef.current = engine;
    engine.setVolume(volume);
    if (ambientScene !== "off") engine.resume();
  };

  const addItem = (item: AudioQueueItem) => {
    const next = addToAudioQueue(item);
    queueRef.current = next;
    setQueue(next);
  };

  const removeItem = (itemSlug: string) => {
    const next = removeFromAudioQueue(itemSlug);
    queueRef.current = next;
    setQueue(next);
  };

  const clearQueue = () => {
    const next = clearAudioQueue();
    queueRef.current = next;
    setQueue(next);
  };

  const suggestions = queueCandidates.filter(
    (candidate) => candidate.slug !== track.slug && !queue.some((item) => item.slug === candidate.slug),
  );

  return (
    <>
      <section className="story-audio" aria-labelledby={"audio-title-" + slug}>
        <audio ref={audioRef} preload="metadata" />
        {/*
         * Without JavaScript the custom controls are inert, so hide them and leave a native
         * audio element: the story can still be heard, just without resume or speed.
         */}
        <noscript>
          <style>{".story-audio__ui,.ambient,.audio-queue{display:none}"}</style>
          <audio controls preload="metadata" src={audioUrl(slug)} />
        </noscript>

        <div className="story-audio__ui">
          {/*
           * The v2 mini-bar (issue #208): one pill — play, title, seek, time, controls —
           * instead of a card with three stacked rows. All the behaviour underneath is
           * unchanged; only the shape around it moved.
           */}
          <div className="story-audio__bar">
            <button
              type="button"
              className="story-audio__play"
              onClick={() => void toggle()}
              aria-label={playing ? "Pause narration" : "Play narration"}
            >
              <span aria-hidden="true">{playing ? "❚❚" : "▶"}</span>
            </button>
            <div className="story-audio__mid">
              <p className="story-audio__title" id={"audio-title-" + slug}>
                {track.slug === slug
                  ? `Listen · narrated · ${formatAudioTime(duration)}`
                  : `Now playing · ${track.title} · ${formatAudioTime(duration)}`}
              </p>
              <input
                className="story-audio__seek"
                type="range"
                min={0}
                max={Math.max(1, duration)}
                step={1}
                value={Math.min(current, Math.max(1, duration))}
                onChange={(event) => seek(Number(event.target.value))}
                aria-label="Seek through the narration"
                aria-valuetext={`${formatAudioTime(current)} of ${formatAudioTime(duration)}`}
              />
            </div>
            <span className="story-audio__time">{formatAudioTime(current)}</span>
            <div className="story-audio__buttons">
              <button type="button" className="story-audio__small" onClick={() => skip(-15)}>
                −15s
              </button>
              <button type="button" className="story-audio__small" onClick={() => skip(15)}>
                +15s
              </button>
              {queue.length > 0 ? (
                <button
                  type="button"
                  className="story-audio__small"
                  onClick={() => nextTrack(true)}
                  aria-label={`Play next: ${queue[0].title}`}
                >
                  Next
                </button>
              ) : null}
              <button
                type="button"
                className="story-audio__small"
                onClick={cycleRate}
                aria-label={"Playback speed " + rate + "×"}
              >
                {rate}×
              </button>
              <button
                type="button"
                className={timerMinutes === 0 ? "story-audio__small" : "story-audio__small story-audio__small--on"}
                onClick={cycleTimer}
                aria-label={
                  timerMinutes === 0 ? "Sleep timer off" : "Sleep timer " + timerMinutes + " minutes"
                }
              >
                {timerMinutes === 0 ? "Sleep" : timerMinutes + " min"}
              </button>
            </div>
          </div>

          {failed ? (
            <p className="story-audio__error" role="status">
              The audio could not load. You can still read the story below.
            </p>
          ) : null}
        </div>
      </section>

      <div className="ambient" data-scene={ambientScene}>
        <label className="ambient__label" htmlFor={"ambient-scene-" + slug}>
          Ambient sound
        </label>
        <select
          id={"ambient-scene-" + slug}
          className="ambient__select"
          value={ambientScene}
          onChange={(event) => changeAmbientScene(event.target.value)}
        >
          {AMBIENT_SCENES.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
        <label className="ambient__label" htmlFor={"ambient-volume-" + slug}>
          Volume
        </label>
        <input
          id={"ambient-volume-" + slug}
          className="ambient__volume"
          type="range"
          min={0}
          max={100}
          step={5}
          value={ambientVolume}
          onChange={(event) => changeAmbientVolume(Number(event.target.value))}
          aria-valuetext={`${ambientVolume}%`}
        />
        <span className="ambient__value" aria-hidden="true">
          {ambientVolume}%
        </span>
      </div>

      <div className="audio-queue">
        <details className="audio-queue__details">
          <summary className="audio-queue__summary">
            <span>Bedtime queue</span>{" "}
            <span className="audio-queue__count" aria-live="polite">
              {queue.length === 0 ? "empty" : queue.length + " up next"}
            </span>
          </summary>
          <div className="audio-queue__panel">
            <p className="audio-queue__note">Stories play one after another when this one ends.</p>
            {track.slug !== slug ? (
              <p className="audio-queue__now">
                Now playing: <Link href={track.url}>{track.title}</Link>
              </p>
            ) : null}
            {queue.length > 0 ? (
              <>
                <ol className="audio-queue__list">
                  {queue.map((item) => (
                    <li key={item.slug} className="audio-queue__item">
                      <Link className="audio-queue__link" href={item.url}>
                        {item.title}
                      </Link>
                      <span className="audio-queue__meta">{formatAudioTime(item.seconds)}</span>
                      <button
                        type="button"
                        className="audio-queue__remove"
                        onClick={() => removeItem(item.slug)}
                        aria-label={`Remove ${item.title} from the bedtime queue`}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ol>
                <button type="button" className="audio-queue__button" onClick={clearQueue}>
                  Clear queue
                </button>
              </>
            ) : (
              <p className="audio-queue__empty">Add a story below to play it after this one.</p>
            )}
            <h2 className="audio-queue__heading">Add a story</h2>
            {suggestions.length > 0 ? (
              <ul className="audio-queue__suggestions">
                {suggestions.map((item) => (
                  <li key={item.slug} className="audio-queue__suggestion">
                    <Link className="audio-queue__link" href={item.url}>
                      {item.title}
                    </Link>
                    <button
                      type="button"
                      className="audio-queue__add"
                      onClick={() => addItem(item)}
                      aria-label={`Add ${item.title} to the bedtime queue`}
                    >
                      Add
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="audio-queue__empty">No other narrated stories to add right now.</p>
            )}
          </div>
        </details>
      </div>
    </>
  );
}
