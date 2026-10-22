import { create } from "zustand";

export interface RadioTrack {
  id: string;
  title: string;
  artist: string;
  url: string;
}

export const RADIO_STORAGE_KEY = "jbbj.radio.v1";

interface StoredPrefs {
  trackId: string | null;
  volume: number;
  muted: boolean;
}

const DEFAULT_PREFS: StoredPrefs = { trackId: null, volume: 0.6, muted: false };

function clamp01(n: number): number {
  return Number.isFinite(n)
    ? Math.min(1, Math.max(0, n))
    : DEFAULT_PREFS.volume;
}

function readPrefs(): StoredPrefs {
  try {
    const raw = window.localStorage.getItem(RADIO_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<StoredPrefs>;
    return {
      trackId: typeof parsed.trackId === "string" ? parsed.trackId : null,
      volume:
        typeof parsed.volume === "number"
          ? clamp01(parsed.volume)
          : DEFAULT_PREFS.volume,
      muted: parsed.muted === true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function writePrefs(prefs: StoredPrefs) {
  try {
    window.localStorage.setItem(RADIO_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // storage unavailable (private mode / quota): preferences stay in memory
  }
}

/* ------------------------------------------------------------------ */
/* Singleton audio element (survives route changes)                    */
/* ------------------------------------------------------------------ */

let audioEl: HTMLAudioElement | null = null;
let loadedTrackId: string | null = null;

function getAudio(): HTMLAudioElement {
  if (audioEl) return audioEl;
  const el = new Audio();
  el.preload = "none";
  el.addEventListener("play", () => useRadioStore.setState({ playing: true }));
  el.addEventListener("pause", () =>
    useRadioStore.setState({ playing: false }),
  );
  el.addEventListener("ended", () => useRadioStore.getState().handleEnded());
  el.addEventListener("error", () => {
    if (!el.src) return;
    useRadioStore.setState({
      playing: false,
      error: "This track could not be played.",
    });
  });
  audioEl = el;
  return el;
}

/** Points the audio element at a track only when it is actually played. */
function ensureLoaded(audio: HTMLAudioElement, track: RadioTrack) {
  if (loadedTrackId === track.id && audio.src) return;
  audio.src = track.url;
  loadedTrackId = track.id;
}

function unloadAudio() {
  if (!audioEl) return;
  audioEl.pause();
  audioEl.removeAttribute("src");
  audioEl.load();
  loadedTrackId = null;
}

/* ------------------------------------------------------------------ */
/* Store                                                               */
/* ------------------------------------------------------------------ */

interface RadioState {
  tracks: RadioTrack[];
  /** True once the approved library has been fetched at least once. */
  loaded: boolean;
  currentTrackId: string | null;
  playing: boolean;
  volume: number;
  muted: boolean;
  /** Browser refused to start playback without a gesture. */
  blocked: boolean;
  error: string | null;
  setTracks: (tracks: RadioTrack[]) => void;
  /** Selects a track without starting playback or downloading audio. */
  select: (id: string) => void;
  playTrack: (id: string) => Promise<void>;
  play: () => Promise<void>;
  pause: () => void;
  toggle: () => Promise<void>;
  skip: (delta: 1 | -1) => Promise<void>;
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
  handleEnded: () => void;
}

const initialPrefs =
  typeof window === "undefined" ? DEFAULT_PREFS : readPrefs();

export const useRadioStore = create<RadioState>()((set, get) => ({
  tracks: [],
  loaded: false,
  currentTrackId: initialPrefs.trackId,
  playing: false,
  volume: initialPrefs.volume,
  muted: initialPrefs.muted,
  blocked: false,
  error: null,

  setTracks: (tracks) => {
    const { currentTrackId } = get();
    const stillThere =
      currentTrackId !== null && tracks.some((t) => t.id === currentTrackId);
    if (currentTrackId !== null && !stillThere) unloadAudio();
    set({
      tracks,
      loaded: true,
      currentTrackId: stillThere ? currentTrackId : null,
      ...(stillThere ? {} : { playing: false }),
    });
  },

  select: (id) => {
    if (get().currentTrackId === id) return;
    if (loadedTrackId !== null && loadedTrackId !== id) unloadAudio();
    set({ currentTrackId: id, error: null });
  },

  playTrack: async (id) => {
    const track = get().tracks.find((t) => t.id === id);
    if (!track) return;
    get().select(id);
    await get().play();
  },

  play: async () => {
    const { tracks, currentTrackId, volume, muted } = get();
    const track =
      tracks.find((t) => t.id === currentTrackId) ?? tracks[0] ?? null;
    if (!track) return;
    if (track.id !== currentTrackId) set({ currentTrackId: track.id });
    const audio = getAudio();
    ensureLoaded(audio, track);
    audio.volume = volume;
    audio.muted = muted;
    set({ error: null });
    try {
      await audio.play();
      set({ blocked: false });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError") {
        set({ blocked: true, playing: false });
      } else if (name !== "AbortError") {
        set({ playing: false, error: "This track could not be played." });
      }
    }
  },

  pause: () => {
    audioEl?.pause();
  },

  toggle: async () => {
    if (get().playing) get().pause();
    else await get().play();
  },

  skip: async (delta) => {
    const { tracks, currentTrackId } = get();
    if (tracks.length === 0) return;
    const index = tracks.findIndex((t) => t.id === currentTrackId);
    const base = index === -1 ? (delta === 1 ? -1 : 0) : index;
    const next = tracks[(base + delta + tracks.length) % tracks.length];
    await get().playTrack(next.id);
  },

  setVolume: (volume) => {
    const v = clamp01(volume);
    if (audioEl) audioEl.volume = v;
    set({ volume: v, muted: v === 0 ? get().muted : false });
    if (audioEl && v > 0) audioEl.muted = false;
  },

  setMuted: (muted) => {
    if (audioEl) audioEl.muted = muted;
    set({ muted });
  },

  handleEnded: () => {
    const { tracks } = get();
    if (tracks.length <= 1) {
      if (audioEl && tracks.length === 1) {
        audioEl.currentTime = 0;
        void get().play();
      }
      return;
    }
    void get().skip(1);
  },
}));

// Persist only the three local preferences.
useRadioStore.subscribe((state, prev) => {
  if (
    state.currentTrackId !== prev.currentTrackId ||
    state.volume !== prev.volume ||
    state.muted !== prev.muted
  ) {
    if (typeof window === "undefined") return;
    writePrefs({
      trackId: state.currentTrackId,
      volume: state.volume,
      muted: state.muted,
    });
  }
});

/* ------------------------------------------------------------------ */
/* Autoplay: one attempt on the first activating gesture               */
/* ------------------------------------------------------------------ */

const GESTURES = ["pointerdown", "click", "keydown", "touchend"] as const;
const NON_ACTIVATING_KEYS = new Set([
  "Escape",
  "Shift",
  "Control",
  "Alt",
  "Meta",
  "CapsLock",
]);

let autoplaySpent = false;

/**
 * Arms window listeners that try to start playback once, on the first
 * activating user gesture. Returns a disposer. Never mutes to force
 * playback and never retries after a rejection.
 */
export function armRadioAutoplay(): () => void {
  if (typeof window === "undefined" || autoplaySpent) return () => {};

  const dispose = () => {
    for (const type of GESTURES) window.removeEventListener(type, onGesture);
  };

  function onGesture(e: Event) {
    if (
      e.type === "keydown" &&
      NON_ACTIVATING_KEYS.has((e as KeyboardEvent).key)
    )
      return;
    const target = e.target instanceof Element ? e.target : null;
    // Using the radio itself is an explicit choice; never second-guess it.
    if (target?.closest('[data-ocid="radio.dock"]')) {
      autoplaySpent = true;
      dispose();
      return;
    }
    const state = useRadioStore.getState();
    // Library still loading: keep waiting for a later gesture.
    if (!state.loaded) return;
    if (state.tracks.length === 0 || state.playing) {
      autoplaySpent = true;
      dispose();
      return;
    }
    // pointerdown is not an activation in most browsers: let click follow.
    if (e.type === "pointerdown" && (e as PointerEvent).pointerType !== "pen") {
      return;
    }
    autoplaySpent = true;
    dispose();
    void state.play();
  }

  for (const type of GESTURES)
    window.addEventListener(type, onGesture, { passive: true });
  return dispose;
}
