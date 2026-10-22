import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Heavenly Radio playback store. The store keeps module-level state (singleton
 * audio element, "autoplay spent" flag), so every test re-imports a fresh copy.
 * jsdom has no media pipeline: HTMLMediaElement.play/pause/load are stubbed and
 * no real audio, network or backend is involved.
 */

type RadioModule = typeof import("../lib/radio/radioStore");

const KEY = "jbbj.radio.v1";
const TRACKS = [
  { id: "1", title: "One", artist: "A", url: "https://audio.test/1.mp3" },
  { id: "2", title: "Two", artist: "B", url: "https://audio.test/2.mp3" },
  { id: "3", title: "Three", artist: "C", url: "https://audio.test/3.mp3" },
];

const playSpy = vi.fn<(el: HTMLMediaElement) => Promise<void>>();
const pauseSpy = vi.fn();

async function loadStore(): Promise<RadioModule> {
  vi.resetModules();
  return import("../lib/radio/radioStore");
}

function notAllowed() {
  return new DOMException("blocked", "NotAllowedError");
}

beforeEach(() => {
  window.localStorage.clear();
  playSpy.mockReset();
  pauseSpy.mockReset();
  playSpy.mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    return playSpy(this);
  });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(pauseSpy);
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("persistence in localStorage (jbbj.radio.v1)", () => {
  it("starts with the default volume, unmuted and nothing selected", async () => {
    const { useRadioStore } = await loadStore();
    const s = useRadioStore.getState();
    expect(s.volume).toBe(0.6);
    expect(s.muted).toBe(false);
    expect(s.currentTrackId).toBeNull();
    expect(s.playing).toBe(false);
  });

  it("restores selection, volume and mute from storage", async () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ trackId: "2", volume: 0.25, muted: true }),
    );
    const { useRadioStore } = await loadStore();
    const s = useRadioStore.getState();
    expect(s.currentTrackId).toBe("2");
    expect(s.volume).toBe(0.25);
    expect(s.muted).toBe(true);
  });

  it("ignores corrupt storage and clamps out-of-range volume", async () => {
    window.localStorage.setItem(KEY, "{not json");
    let mod = await loadStore();
    expect(mod.useRadioStore.getState().volume).toBe(0.6);

    window.localStorage.setItem(
      KEY,
      JSON.stringify({ trackId: 7, volume: 9, muted: "yes" }),
    );
    mod = await loadStore();
    const s = mod.useRadioStore.getState();
    expect(s.currentTrackId).toBeNull();
    expect(s.volume).toBe(1);
    expect(s.muted).toBe(false);
  });

  it("writes only trackId, volume and muted when they change", async () => {
    const { useRadioStore, RADIO_STORAGE_KEY } = await loadStore();
    expect(RADIO_STORAGE_KEY).toBe(KEY);
    useRadioStore.getState().setTracks(TRACKS);
    useRadioStore.getState().select("2");
    useRadioStore.getState().setVolume(0.3);
    useRadioStore.getState().setMuted(true);

    const stored = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    expect(stored).toEqual({ trackId: "2", volume: 0.3, muted: true });
  });

  it("clamps volume to 0..1", async () => {
    const { useRadioStore } = await loadStore();
    useRadioStore.getState().setVolume(5);
    expect(useRadioStore.getState().volume).toBe(1);
    useRadioStore.getState().setVolume(-3);
    expect(useRadioStore.getState().volume).toBe(0);
  });
});

describe("library and selection", () => {
  it("selecting a track never starts playback or loads audio", async () => {
    const { useRadioStore } = await loadStore();
    useRadioStore.getState().setTracks(TRACKS);
    useRadioStore.getState().select("2");
    expect(useRadioStore.getState().currentTrackId).toBe("2");
    expect(playSpy).not.toHaveBeenCalled();
  });

  it("drops a remembered selection that is no longer an approved track", async () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ trackId: "99", volume: 0.6, muted: false }),
    );
    const { useRadioStore } = await loadStore();
    expect(useRadioStore.getState().currentTrackId).toBe("99");
    useRadioStore.getState().setTracks(TRACKS);
    expect(useRadioStore.getState().currentTrackId).toBeNull();
    expect(useRadioStore.getState().loaded).toBe(true);
  });

  it("keeps a remembered selection that is still approved", async () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ trackId: "3", volume: 0.6, muted: false }),
    );
    const { useRadioStore } = await loadStore();
    useRadioStore.getState().setTracks(TRACKS);
    expect(useRadioStore.getState().currentTrackId).toBe("3");
  });

  it("skips forward and backward through the approved list, wrapping around", async () => {
    const { useRadioStore } = await loadStore();
    useRadioStore.getState().setTracks(TRACKS);
    useRadioStore.getState().select("3");
    await useRadioStore.getState().skip(1);
    expect(useRadioStore.getState().currentTrackId).toBe("1");
    await useRadioStore.getState().skip(-1);
    expect(useRadioStore.getState().currentTrackId).toBe("3");
  });
});

describe("playback and blocked autoplay", () => {
  it("applies the stored volume and mute to the audio element and loads lazily on play", async () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ trackId: "2", volume: 0.4, muted: true }),
    );
    const { useRadioStore } = await loadStore();
    useRadioStore.getState().setTracks(TRACKS);
    await useRadioStore.getState().play();

    expect(playSpy).toHaveBeenCalledTimes(1);
    const el = playSpy.mock.calls[0][0] as HTMLAudioElement;
    expect(el.src).toBe("https://audio.test/2.mp3");
    expect(el.volume).toBeCloseTo(0.4);
    // A muted listener stays muted: the radio never forces sound on.
    expect(el.muted).toBe(true);
    expect(el.preload).toBe("none");
  });

  it("a NotAllowedError marks playback blocked without muting, unmuting or retrying", async () => {
    playSpy.mockRejectedValue(notAllowed());
    const { useRadioStore } = await loadStore();
    useRadioStore.getState().setTracks(TRACKS);
    await useRadioStore.getState().play();

    const s = useRadioStore.getState();
    expect(s.blocked).toBe(true);
    expect(s.playing).toBe(false);
    expect(s.error).toBeNull();
    expect(s.muted).toBe(false);
    expect(playSpy).toHaveBeenCalledTimes(1);
    const el = playSpy.mock.calls[0][0] as HTMLAudioElement;
    expect(el.muted).toBe(false);
  });

  it("a manual play after a block clears the blocked state", async () => {
    playSpy.mockRejectedValueOnce(notAllowed());
    const { useRadioStore } = await loadStore();
    useRadioStore.getState().setTracks(TRACKS);
    await useRadioStore.getState().play();
    expect(useRadioStore.getState().blocked).toBe(true);

    await useRadioStore.getState().play();
    expect(useRadioStore.getState().blocked).toBe(false);
    expect(playSpy).toHaveBeenCalledTimes(2);
  });

  it("reports a friendly error for other playback failures", async () => {
    playSpy.mockRejectedValue(new DOMException("bad", "NotSupportedError"));
    const { useRadioStore } = await loadStore();
    useRadioStore.getState().setTracks(TRACKS);
    await useRadioStore.getState().play();
    const s = useRadioStore.getState();
    expect(s.blocked).toBe(false);
    expect(s.error).toBe("This track could not be played.");
  });

  it("does nothing when there are no approved tracks", async () => {
    const { useRadioStore } = await loadStore();
    useRadioStore.getState().setTracks([]);
    await useRadioStore.getState().play();
    expect(playSpy).not.toHaveBeenCalled();
  });
});

describe("armRadioAutoplay (first-gesture attempt)", () => {
  async function armed(tracks = TRACKS) {
    const mod = await loadStore();
    mod.useRadioStore.getState().setTracks(tracks);
    const dispose = mod.armRadioAutoplay();
    return { ...mod, dispose };
  }

  it("tries to play once on the first activating click, then never again", async () => {
    const { dispose } = await armed();
    window.dispatchEvent(new Event("click"));
    await vi.waitFor(() => expect(playSpy).toHaveBeenCalledTimes(1));
    window.dispatchEvent(new Event("click"));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    await Promise.resolve();
    expect(playSpy).toHaveBeenCalledTimes(1);
    dispose();
  });

  it("does not spend the attempt on a mouse pointerdown (not an activation)", async () => {
    const { dispose } = await armed();
    const down = new Event("pointerdown");
    Object.defineProperty(down, "pointerType", { value: "mouse" });
    window.dispatchEvent(down);
    expect(playSpy).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("click"));
    await vi.waitFor(() => expect(playSpy).toHaveBeenCalledTimes(1));
    dispose();
  });

  it("ignores modifier and Escape keys", async () => {
    const { dispose } = await armed();
    for (const key of ["Shift", "Control", "Alt", "Meta", "Escape"]) {
      window.dispatchEvent(new KeyboardEvent("keydown", { key }));
    }
    expect(playSpy).not.toHaveBeenCalled();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await vi.waitFor(() => expect(playSpy).toHaveBeenCalledTimes(1));
    dispose();
  });

  it("waits for the library to load instead of giving up", async () => {
    const mod = await loadStore();
    const dispose = mod.armRadioAutoplay();
    window.dispatchEvent(new Event("click"));
    expect(playSpy).not.toHaveBeenCalled();
    mod.useRadioStore.getState().setTracks(TRACKS);
    window.dispatchEvent(new Event("click"));
    await vi.waitFor(() => expect(playSpy).toHaveBeenCalledTimes(1));
    dispose();
  });

  it("leaves the radio alone when the gesture happens inside the radio dock", async () => {
    const { dispose } = await armed();
    const dock = document.createElement("div");
    dock.setAttribute("data-ocid", "radio.dock");
    const btn = document.createElement("button");
    dock.appendChild(btn);
    document.body.appendChild(dock);
    btn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    window.dispatchEvent(new Event("click"));
    await Promise.resolve();
    expect(playSpy).not.toHaveBeenCalled();
    dock.remove();
    dispose();
  });

  it("does not play with an empty library", async () => {
    const { dispose } = await armed([]);
    window.dispatchEvent(new Event("click"));
    await Promise.resolve();
    expect(playSpy).not.toHaveBeenCalled();
    dispose();
  });

  it("a blocked autoplay surfaces blocked state, stays unmuted and does not retry", async () => {
    playSpy.mockRejectedValue(notAllowed());
    const { useRadioStore, dispose } = await armed();
    window.dispatchEvent(new Event("click"));
    await vi.waitFor(() => expect(useRadioStore.getState().blocked).toBe(true));
    expect(useRadioStore.getState().muted).toBe(false);
    window.dispatchEvent(new Event("click"));
    await Promise.resolve();
    expect(playSpy).toHaveBeenCalledTimes(1);
    dispose();
  });

  it("the disposer removes the listeners", async () => {
    const { dispose } = await armed();
    dispose();
    window.dispatchEvent(new Event("click"));
    await Promise.resolve();
    expect(playSpy).not.toHaveBeenCalled();
  });
});
