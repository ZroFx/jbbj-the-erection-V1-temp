import { Slider } from "@/components/ui/slider";
import { useRadioLibrarySync } from "@/hooks/useRadio";
import { armRadioAutoplay, useRadioStore } from "@/lib/radio/radioStore";
import { cn } from "@/lib/utils";
import {
  ChevronDown,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { UploadTrackDialog } from "./UploadTrackDialog";

const EQ_BARS = ["a", "b", "c"] as const;

function Equalizer({ active }: { active: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-3 w-3.5 shrink-0 items-end gap-[2px]"
    >
      {EQ_BARS.map((bar, i) => (
        <span
          key={bar}
          style={{ animationDelay: `${i * 180}ms` }}
          className={cn(
            "w-[3px] rounded-full bg-accent",
            active
              ? "h-full animate-pulse motion-reduce:animate-none"
              : "h-[3px] opacity-60",
          )}
        />
      ))}
    </span>
  );
}

const iconButton =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-foreground/80 outline-none transition-smooth hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-95 disabled:pointer-events-none disabled:opacity-40 md:h-8 md:w-8";

/** Unobtrusive, collapsible HEAVENLY RADIO dock (mounted once in Layout). */
export function RadioPlayer() {
  useRadioLibrarySync();

  const tracks = useRadioStore((s) => s.tracks);
  const loaded = useRadioStore((s) => s.loaded);
  const currentTrackId = useRadioStore((s) => s.currentTrackId);
  const playing = useRadioStore((s) => s.playing);
  const volume = useRadioStore((s) => s.volume);
  const muted = useRadioStore((s) => s.muted);
  const blocked = useRadioStore((s) => s.blocked);
  const error = useRadioStore((s) => s.error);
  const { toggle, skip, playTrack, setVolume, setMuted } =
    useRadioStore.getState();

  const [expanded, setExpanded] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => armRadioAutoplay(), []);

  // The radio never lets wheel/touch input reach the timeline scroll engine.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const stop = (e: Event) => e.stopPropagation();
    el.addEventListener("wheel", stop, { passive: true });
    el.addEventListener("touchmove", stop, { passive: true });
    return () => {
      el.removeEventListener("wheel", stop);
      el.removeEventListener("touchmove", stop);
    };
  }, []);

  const current = tracks.find((t) => t.id === currentTrackId) ?? null;
  const hasTracks = tracks.length > 0;
  const silent = muted || volume === 0;
  const pillTitle = blocked
    ? "Tap play to start"
    : (current?.title ?? (loaded && !hasTracks ? "No songs yet" : "Tune in"));

  const playButton = (size: "sm" | "lg") => (
    <button
      type="button"
      onClick={() => void toggle()}
      disabled={loaded && !hasTracks}
      aria-label={playing ? "Pause radio" : "Play radio"}
      data-ocid={size === "sm" ? "radio.pill.toggle" : "radio.play.toggle"}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-none transition-smooth hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background active:scale-95 disabled:opacity-40",
        size === "sm" ? "h-9 w-9 md:h-8 md:w-8" : "h-11 w-11",
        blocked &&
          !playing &&
          "ring-2 ring-accent ring-offset-1 ring-offset-background motion-safe:animate-pulse",
      )}
    >
      {playing ? (
        <Pause className="h-4 w-4" fill="currentColor" strokeWidth={1.5} />
      ) : (
        <Play
          className="h-4 w-4 translate-x-px"
          fill="currentColor"
          strokeWidth={1.5}
        />
      )}
    </button>
  );

  return (
    <div
      ref={rootRef}
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Escape" && expanded) setExpanded(false);
      }}
      data-ocid="radio.root"
      className="flex flex-col items-end gap-2"
    >
      {expanded && (
        <section
          aria-label="HEAVENLY RADIO"
          data-ocid="radio.panel"
          className="glass-panel w-[min(20rem,calc(100vw-1.5rem))] overflow-hidden rounded-lg text-foreground shadow-2xl"
        >
          <header className="flex items-center justify-between gap-2 px-4 pt-3">
            <span className="label-cine flex items-center gap-2 text-[10px] text-muted-foreground">
              <Music2 className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
              Heavenly Radio
            </span>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-label="Collapse radio"
              data-ocid="radio.collapse.button"
              className={iconButton}
            >
              <ChevronDown className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </header>

          <div className="px-4 pb-3 pt-1">
            <p
              className="truncate font-display text-lg leading-tight"
              data-ocid="radio.now_playing.title"
            >
              {current?.title ??
                (hasTracks ? "Pick a song" : "Nothing playing")}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {current?.artist ?? "\u00a0"}
            </p>
            {blocked && !playing && (
              <output
                data-ocid="radio.blocked_state"
                className="mt-2 block rounded-sm border border-accent/40 px-2.5 py-1.5 text-xs text-foreground/90"
              >
                Your browser paused autoplay. Press play to start the music.
              </output>
            )}
            {error && (
              <p
                role="alert"
                data-ocid="radio.error_state"
                className="mt-2 text-xs text-destructive"
              >
                {error}
              </p>
            )}
          </div>

          <div className="flex items-center justify-center gap-3 px-4 pb-3">
            <button
              type="button"
              onClick={() => void skip(-1)}
              disabled={!hasTracks}
              aria-label="Previous song"
              data-ocid="radio.prev.button"
              className={iconButton}
            >
              <SkipBack
                className="h-4 w-4"
                fill="currentColor"
                strokeWidth={1.5}
              />
            </button>
            {playButton("lg")}
            <button
              type="button"
              onClick={() => void skip(1)}
              disabled={!hasTracks}
              aria-label="Next song"
              data-ocid="radio.next.button"
              className={iconButton}
            >
              <SkipForward
                className="h-4 w-4"
                fill="currentColor"
                strokeWidth={1.5}
              />
            </button>
          </div>

          <div className="flex items-center gap-2 px-4 pb-3">
            <button
              type="button"
              onClick={() => setMuted(!muted)}
              aria-label={muted ? "Unmute radio" : "Mute radio"}
              aria-pressed={muted}
              data-ocid="radio.mute.toggle"
              className={iconButton}
            >
              {silent ? (
                <VolumeX className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <Volume2 className="h-4 w-4" strokeWidth={1.5} />
              )}
            </button>
            <Slider
              min={0}
              max={100}
              step={1}
              value={[silent ? 0 : Math.round(volume * 100)]}
              onValueChange={([v]) => setVolume((v ?? 0) / 100)}
              aria-label="Radio volume"
              data-ocid="radio.volume.input"
              className="min-h-9 flex-1"
            />
          </div>

          <div className="hairline-divider" />

          <ul
            aria-label="Approved songs"
            data-ocid="radio.track.list"
            className="max-h-44 overflow-y-auto overscroll-contain px-2 py-2"
          >
            {hasTracks ? (
              tracks.map((t, i) => {
                const active = t.id === currentTrackId;
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => void playTrack(t.id)}
                      aria-current={active ? "true" : undefined}
                      data-ocid={`radio.track.item.${i + 1}`}
                      className={cn(
                        "flex min-h-11 w-full items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-left outline-none transition-smooth hover:bg-foreground/[0.07] focus-visible:ring-2 focus-visible:ring-ring",
                        active && "bg-foreground/10",
                      )}
                    >
                      <Equalizer active={active && playing} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">
                          {t.title}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {t.artist}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })
            ) : (
              <li
                data-ocid="radio.empty_state"
                className="px-3 py-5 text-center"
              >
                <p className="font-display text-base">
                  {loaded ? "The airwaves are quiet" : "Tuning in…"}
                </p>
                {loaded && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    No songs have been approved yet. Be the first to share one.
                  </p>
                )}
              </li>
            )}
          </ul>

          <div className="hairline-divider" />
          <div className="p-3">
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              data-ocid="radio.share.open_modal_button"
              className="label-cine flex h-11 w-full items-center justify-center gap-2 rounded-full border border-foreground/25 text-[10px] text-foreground/90 outline-none transition-smooth hover:border-foreground/60 hover:bg-foreground/[0.06] focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]"
            >
              <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
              Share a song
            </button>
          </div>
        </section>
      )}

      {!expanded && (
        <div
          data-ocid="radio.pill"
          className="glass-panel flex max-w-[min(16rem,calc(100vw-1.5rem))] items-center gap-1 rounded-full py-1 pl-1 pr-3 text-foreground shadow-lg"
        >
          {playButton("sm")}
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-expanded={false}
            aria-label="Open Heavenly Radio"
            data-ocid="radio.expand.button"
            className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-full pl-1.5 pr-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Equalizer active={playing} />
            <span className="min-w-0">
              <span className="label-cine block text-[8px] leading-tight tracking-[0.24em] text-muted-foreground">
                Heavenly Radio
              </span>
              <span className="block max-w-[9.5rem] truncate text-xs leading-tight">
                {pillTitle}
              </span>
            </span>
          </button>
        </div>
      )}

      <UploadTrackDialog open={uploadOpen} onOpenChange={setUploadOpen} />
    </div>
  );
}
