import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ReactNode } from "react";
import { useEffect } from "react";

interface ActionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eyebrow: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
  ocid: string;
}

/**
 * Stops wheel/touch input from reaching the window-level scroll engine
 * while a dialog is open (capture phase on window runs before it).
 */
function useIsolateScrollInput(active: boolean) {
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

/** Glass cinematic dialog shell shared by challenge actions. */
export function ActionDialog({
  open,
  onOpenChange,
  eyebrow,
  title,
  description,
  children,
  ocid,
}: ActionDialogProps) {
  useIsolateScrollInput(open);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-ocid={`${ocid}.dialog`}
        onWheel={(e) => e.stopPropagation()}
        className="glass-panel max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto overscroll-contain rounded-sm border-0 p-0 text-foreground shadow-2xl sm:max-w-md [&>button]:h-9 [&>button]:w-9 [&>button]:p-2.5 [&>button]:right-3 [&>button]:top-3 [&>button]:flex [&>button]:items-center [&>button]:justify-center [&>button]:transition-smooth"
      >
        <DialogHeader className="gap-0 px-6 pb-5 pt-6 text-left sm:text-left">
          <div className="label-cine flex items-center gap-3 text-[10px] text-muted-foreground">
            {eyebrow}
          </div>
          <DialogTitle className="text-cine-title text-silver-fade mt-3 pb-1 text-4xl font-normal">
            {title}
          </DialogTitle>
          {description && (
            <DialogDescription className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {description}
            </DialogDescription>
          )}
        </DialogHeader>
        <div className="hairline-divider" />
        <div className="px-6 pb-6 pt-5">{children}</div>
      </DialogContent>
    </Dialog>
  );
}

export const dialogPrimaryButton =
  "label-cine flex h-11 w-full items-center justify-center gap-2.5 rounded-sm bg-primary px-6 text-[10px] text-primary-foreground outline-none transition-smooth hover:opacity-90 focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50";

export const dialogSecondaryButton =
  "label-cine flex h-11 w-full items-center justify-center gap-2.5 rounded-sm border border-foreground/25 px-6 text-[10px] text-foreground/85 outline-none transition-smooth hover:border-foreground/60 hover:bg-foreground/[0.05] hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98] disabled:opacity-50";
