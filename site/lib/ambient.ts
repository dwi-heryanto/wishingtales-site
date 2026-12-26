/**
 * Procedural ambient soundscapes for the narration player.
 *
 * No audio files: every scene is a looping noise buffer through Web Audio filters
 * and slow LFOs, mixed under the narration with automatic ducking and the sleep
 * timer's fade. Preferences are local (`wt:ambient:*`); nothing is uploaded.
 */

export const AMBIENT_SCENES = [
  { id: "off", label: "Off" },
  { id: "rain", label: "Rain" },
  { id: "ocean", label: "Ocean" },
  { id: "wind", label: "Wind" },
  { id: "fire", label: "Fire" },
] as const;

export type AmbientScene = (typeof AMBIENT_SCENES)[number]["id"];

export const AMBIENT_SCENE_KEY = "wt:ambient:scene";
export const AMBIENT_VOLUME_KEY = "wt:ambient:volume";
export const DEFAULT_AMBIENT_VOLUME = 35;

export function isAmbientScene(value: string | null): value is AmbientScene {
  return AMBIENT_SCENES.some((option) => option.id === value);
}

export function readAmbientScene(): AmbientScene {
  try {
    const stored = localStorage.getItem(AMBIENT_SCENE_KEY);
    return isAmbientScene(stored) ? stored : "off";
  } catch {
    return "off";
  }
}

export function readAmbientVolume(): number {
  try {
    const raw = localStorage.getItem(AMBIENT_VOLUME_KEY);
    if (raw === null) return DEFAULT_AMBIENT_VOLUME;
    const value = Number(raw);
    return Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : DEFAULT_AMBIENT_VOLUME;
  } catch {
    return DEFAULT_AMBIENT_VOLUME;
  }
}

export function writeAmbientScene(scene: AmbientScene): void {
  try {
    localStorage.setItem(AMBIENT_SCENE_KEY, scene);
  } catch {
    /* private mode */
  }
}

export function writeAmbientVolume(volume: number): void {
  try {
    localStorage.setItem(AMBIENT_VOLUME_KEY, String(volume));
  } catch {
    /* private mode */
  }
}

export type AmbientEngine = {
  setScene(scene: AmbientScene): void;
  setVolume(volume: number): void;
  setDucked(ducked: boolean): void;
  setFade(factor: number): void;
  resume(): void;
  close(): void;
};

type ActiveScene = {
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
};

export function createAmbientEngine(): AmbientEngine | null {
  if (typeof window === "undefined") return null;
  const audioWindow: Window & { webkitAudioContext?: typeof AudioContext } = window;
  const Ctor = typeof AudioContext !== "undefined" ? AudioContext : audioWindow.webkitAudioContext;
  if (!Ctor) return null;
  let context: AudioContext;
  try {
    context = new Ctor();
  } catch {
    return null;
  }

  const master = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);

  const noiseBuffer = context.createBuffer(1, Math.floor(context.sampleRate * 2), context.sampleRate);
  const noise = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noise.length; i += 1) {
    noise[i] = Math.random() * 2 - 1;
  }

  let scene: AmbientScene = "off";
  let volume = DEFAULT_AMBIENT_VOLUME;
  let ducked = false;
  let fade = 1;
  let active: ActiveScene | null = null;

  function targetGain(): number {
    return (volume / 100) * 0.5 * (ducked ? 0.35 : 1) * fade;
  }

  function applyGain(immediate = false): void {
    const gain = targetGain();
    const now = context.currentTime;
    if (immediate) {
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(gain, now);
    } else {
      master.gain.setTargetAtTime(gain, now, 0.05);
    }
  }

  function stopActive(): void {
    if (!active) return;
    for (const source of active.sources) {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
    }
    for (const node of active.nodes) {
      try {
        node.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    active = null;
  }

  function buildScene(next: Exclude<AmbientScene, "off">): ActiveScene {
    const out = context.createGain();
    out.gain.value = 0;
    out.connect(master);
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [out];

    const source = () => {
      const node = context.createBufferSource();
      node.buffer = noiseBuffer;
      node.loop = true;
      node.start();
      sources.push(node);
      nodes.push(node);
      return node;
    };
    const filter = (type: BiquadFilterType, frequency: number, q = 1) => {
      const node = context.createBiquadFilter();
      node.type = type;
      node.frequency.value = frequency;
      node.Q.value = q;
      nodes.push(node);
      return node;
    };
    const gain = (value: number) => {
      const node = context.createGain();
      node.gain.value = value;
      nodes.push(node);
      return node;
    };
    const lfo = (frequency: number, depth: number, target: AudioParam, base: number) => {
      target.value = base;
      const oscillator = context.createOscillator();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      const amount = context.createGain();
      amount.gain.value = depth;
      oscillator.connect(amount);
      amount.connect(target);
      oscillator.start();
      sources.push(oscillator);
      nodes.push(oscillator, amount);
    };

    if (next === "rain") {
      const hp = filter("highpass", 1200);
      const lp = filter("lowpass", 6500);
      const body = gain(0.42);
      source().connect(hp).connect(lp).connect(body).connect(out);
      const band = filter("bandpass", 3800, 2.5);
      const drops = gain(0.12);
      lfo(0.7, 0.06, drops.gain, 0.12);
      source().connect(band).connect(drops).connect(out);
    } else if (next === "ocean") {
      const hp = filter("highpass", 60);
      const lp = filter("lowpass", 500, 0.8);
      const swell = gain(0.55);
      lfo(0.08, 0.32, swell.gain, 0.55);
      source().connect(hp).connect(lp).connect(swell).connect(out);
    } else if (next === "wind") {
      const band = filter("bandpass", 420, 1.2);
      const gust = gain(0.65);
      lfo(0.07, 140, band.frequency, 420);
      lfo(0.05, 0.22, gust.gain, 0.65);
      source().connect(band).connect(gust).connect(out);
    } else {
      // Fire: a low body plus a flickering band of higher noise.
      const hp = filter("highpass", 90);
      const lp = filter("lowpass", 1100);
      const body = gain(0.65);
      lfo(0.9, 0.12, body.gain, 0.65);
      source().connect(hp).connect(lp).connect(body).connect(out);
      const crackle = filter("bandpass", 2300, 2.6);
      const flicker = gain(0.16);
      lfo(1.6, 0.12, flicker.gain, 0.16);
      source().connect(crackle).connect(flicker).connect(out);
    }

    out.gain.setValueAtTime(0, context.currentTime);
    out.gain.linearRampToValueAtTime(1, context.currentTime + 0.3);
    return { sources, nodes };
  }

  return {
    setScene(next) {
      if (next === scene && active) return;
      stopActive();
      scene = next;
      if (next !== "off") {
        active = buildScene(next);
      }
      applyGain();
    },
    setVolume(next) {
      volume = Math.min(100, Math.max(0, Math.round(next)));
      applyGain();
    },
    setDucked(next) {
      ducked = next;
      applyGain();
    },
    setFade(next) {
      fade = Math.min(1, Math.max(0, next));
      applyGain();
    },
    resume() {
      if (context.state === "suspended") {
        void context.resume().catch(() => undefined);
      }
    },
    close() {
      stopActive();
      scene = "off";
      try {
        void context.close().catch(() => undefined);
      } catch {
        /* already closed */
      }
    },
  };
}
