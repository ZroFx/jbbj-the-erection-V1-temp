import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useDialogStore } from "@/lib/ui/dialogStore";
import { X } from "lucide-react";
import { type ElementType, type ReactNode, useEffect } from "react";

/** Pink/plum glass surface shared by the Mission and Token popups. */
export const glassDialogClass =
  "flex max-h-[88dvh] w-[calc(100vw-2rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-3xl border border-primary/40 bg-card/80 p-0 text-foreground shadow-2xl backdrop-blur-xl";

export const glassCloseClass =
  "nav-item -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-foreground/70";

/** Blocks wheel/touch input from reaching the window-level scroll engine. */
export function useIsolateScrollInput(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const stop = (e: Event) => e.stopPropagation();
    window.addEventListener("wheel", stop, { capture: true });
    window.addEventListener("touchmove", stop, { capture: true });
    return () => {
      window.removeEventListener("wheel", stop, { capture: true });
      window.removeEventListener("touchmove", stop, { capture: true });
    };
  }, [active]);
}

export const missionEyebrowClass =
  "font-body text-[11px] font-semibold uppercase tracking-[0.18em] text-primary";

const POINTS = [
  {
    title: "Climb",
    body: "Every challenge sits on the timeline at a market cap. The higher JBBJ climbs, the more of them unlock.",
  },
  {
    title: "Pledge",
    body: "Back the challenges you want to see. The community stacks the pot, the crowd picks the chaos.",
  },
  {
    title: "Deliver",
    body: "Once the target market cap is hit, the creator has to do it. On video. With proof. No excuses.",
  },
] as const;

interface TextProps {
  className?: string;
  children?: ReactNode;
}

interface MissionBodyProps {
  /** Heading element: a Radix DialogTitle in the popup, a plain h2 on the page. */
  Title?: ElementType<TextProps>;
  Description?: ElementType<TextProps>;
}

/** The Mission copy: headline, intro and the three numbered points. */
export function MissionBody({
  Title = "h2",
  Description = "p",
}: MissionBodyProps) {
  return (
    <>
      <p
        data-ocid="mission.headline"
        className="mb-4 font-display text-4xl font-extrabold uppercase leading-none tracking-tight text-foreground sm:text-5xl md:text-6xl"
      >
        HOW HARD R U?
      </p>
      <Title className="text-cine-title text-2xl text-primary md:text-3xl">
        MISSION
      </Title>
      <Description className="mt-4 font-body text-base leading-relaxed text-foreground/90">
        JBBJ: THE ERECTION is a community timeline of ridiculous challenges that
        unlock as the JBBJ token's market cap climbs. Pledge to fund the ones
        you want. When the target is reached, the creator must complete the
        challenge with video proof.
      </Description>

      <ol className="mt-6 flex flex-col gap-3">
        {POINTS.map((p, i) => (
          <li
            key={p.title}
            className="flex gap-4 rounded-2xl border border-primary/20 bg-background/40 p-4"
          >
            <span
              aria-hidden="true"
              className="font-display text-2xl font-extrabold leading-none text-primary"
            >
              {i + 1}
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-lg font-extrabold leading-tight text-foreground">
                {p.title}
              </h3>
              <p className="mt-1 font-body text-sm leading-relaxed text-foreground/75">
                {p.body}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

export function MissionDialog() {
  const open = useDialogStore((s) => s.missionOpen);
  const closeMission = useDialogStore((s) => s.closeMission);

  useIsolateScrollInput(open);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeMission()}>
      <DialogContent
        showCloseButton={false}
        data-testid="mission-dialog"
        data-ocid="mission.dialog"
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        className={glassDialogClass}
      >
        <div className="flex shrink-0 items-center justify-between gap-4 px-6 pt-4">
          <span className={missionEyebrowClass}>JBBJ: The Erection</span>
          <DialogClose asChild>
            <button
              type="button"
              aria-label="Close mission"
              data-ocid="mission.close_button"
              className={glassCloseClass}
            >
              <X className="h-4 w-4" strokeWidth={2} />
            </button>
          </DialogClose>
        </div>

        <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-6 pb-8 pt-2">
          <MissionBody Title={DialogTitle} Description={DialogDescription} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
