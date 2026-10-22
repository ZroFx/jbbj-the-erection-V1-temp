import type { Completion } from "@/backend";
import { DemoLabel } from "@/components/shared/DemoLabel";
import { formatDate, formatJbbj, formatMarketCap } from "@/lib/format";
import { ExternalLink } from "lucide-react";

interface ProofViewProps {
  completion: Completion;
}

/** Submitted proof: media, link, note and completion stats. */
export function ProofView({ completion }: ProofViewProps) {
  const url = completion.proofMedia?.getDirectURL();
  const isVideo = completion.proofMediaKind?.startsWith("video/") ?? false;

  const stats = [
    {
      label: "Completed",
      value: formatDate(completion.completedAt),
      demo: false,
    },
    {
      label: "MC at completion",
      value: formatMarketCap(completion.mcAtCompletion),
      demo: true,
    },
    {
      label: "JBBJ earned",
      value: formatJbbj(completion.jbbjEarned),
      demo: true,
    },
  ];

  return (
    <section
      aria-label="Submitted proof"
      data-ocid="challenge.proof.section"
      className="animate-fade-up"
    >
      <div className="flex items-center gap-3">
        <span className="label-cine text-[10px] text-accent">
          Proof submitted
        </span>
        <span className="h-px flex-1 bg-accent/30" aria-hidden="true" />
      </div>

      {url && (
        <div className="mt-5 overflow-hidden rounded-sm border border-foreground/10 bg-card">
          {isVideo ? (
            <video
              src={url}
              controls
              playsInline
              preload="metadata"
              className="max-h-[480px] w-full bg-background object-contain"
              data-ocid="challenge.proof.video"
            >
              <track kind="captions" />
            </video>
          ) : (
            <img
              src={url}
              alt="Submitted proof"
              loading="lazy"
              className="max-h-[480px] w-full object-contain"
              data-ocid="challenge.proof.image"
            />
          )}
        </div>
      )}

      <dl className="mt-6 grid grid-cols-1 gap-px overflow-hidden rounded-sm border border-foreground/10 bg-foreground/10 sm:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className="bg-background/80 px-4 py-4">
            <dt className="label-cine flex items-center gap-2 text-[9px] text-muted-foreground">
              {s.label}
              {s.demo && <DemoLabel />}
            </dt>
            <dd className="mt-2 font-mono text-lg tabular-nums text-foreground">
              {s.value}
            </dd>
          </div>
        ))}
      </dl>

      {completion.note && (
        <blockquote className="mt-6 border-l border-accent/50 pl-4 font-body text-base italic leading-relaxed text-foreground/80 break-words whitespace-pre-line">
          {completion.note}
        </blockquote>
      )}

      {completion.proofLink && (
        <a
          href={completion.proofLink}
          target="_blank"
          rel="noopener noreferrer"
          data-ocid="challenge.proof.link"
          className="label-cine mt-6 inline-flex h-10 max-w-full items-center gap-2 rounded-sm border border-foreground/20 px-4 text-[10px] text-foreground/80 outline-none transition-smooth hover:border-foreground/60 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
        >
          <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
          <span className="truncate">View proof link</span>
        </a>
      )}
    </section>
  );
}
