import { ChevronDown, ChevronUp } from "lucide-react";
import { ASCENSION_CONFIG as C } from "../../lib/ascension/config";
import { useAscensionStore } from "../../lib/ascension/store";

/**
 * Anchor marker for middle-click autoscroll: sits at the click point with up
 * and down arrows, the one in the scroll direction lit. Rendered only while
 * autoscroll is active.
 */
export function AutoscrollIndicator() {
  const { active, anchorX, anchorY, offsetY } = useAscensionStore(
    (s) => s.autoscroll,
  );
  if (!active) return null;

  const beyond = Math.abs(offsetY) > C.autoscrollDeadZone;
  const up = beyond && offsetY < 0;
  const down = beyond && offsetY > 0;

  return (
    <div
      aria-hidden="true"
      data-ocid="ascension.autoscroll.canvas_target"
      className="pointer-events-none fixed left-0 top-0 z-[45] select-none"
      style={{ transform: `translate3d(${anchorX}px, ${anchorY}px, 0)` }}
    >
      <div className="-translate-x-1/2 -translate-y-1/2 flex h-12 w-8 flex-col items-center justify-between rounded-full border border-border bg-background/80 py-0.5 shadow-elevated backdrop-blur-sm">
        <ChevronUp
          className={`h-4 w-4 ${up ? "text-primary" : "text-muted-foreground"}`}
          strokeWidth={up ? 3 : 2}
        />
        <span className="h-1.5 w-1.5 rounded-full bg-primary" />
        <ChevronDown
          className={`h-4 w-4 ${down ? "text-primary" : "text-muted-foreground"}`}
          strokeWidth={down ? 3 : 2}
        />
      </div>
    </div>
  );
}
