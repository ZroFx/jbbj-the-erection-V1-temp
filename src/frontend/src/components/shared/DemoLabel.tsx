import { cn } from "@/lib/utils";

interface DemoLabelProps {
  className?: string;
  title?: string;
}

/** Gold "DEMO" chip marking simulated JBBJ / market-cap values. */
export function DemoLabel({
  className,
  title = "Demo value — no real tokens are moved",
}: DemoLabelProps) {
  return (
    <span className={cn("label-demo", className)} title={title}>
      Demo
    </span>
  );
}
