import {
  absoluteUrl,
  canNativeShare,
  copyLink,
  nativeShare,
  shareToX,
} from "@/lib/share";
import { cn } from "@/lib/utils";
import { Check, Link2, Send } from "lucide-react";
import { useState } from "react";
import { SiX } from "react-icons/si";
import { toast } from "sonner";

interface ShareActionsProps {
  /** App path, e.g. "/challenge/3". */
  path: string;
  title: string;
  text: string;
  className?: string;
  ocidPrefix?: string;
}

/** Copy link · Share to X · Native share (when supported). */
export function ShareActions({
  path,
  title,
  text,
  className,
  ocidPrefix = "share",
}: ShareActionsProps) {
  const [copied, setCopied] = useState(false);
  const url = absoluteUrl(path);

  const handleCopy = async () => {
    const ok = await copyLink(url);
    if (ok) {
      setCopied(true);
      toast.success("Link copied");
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      toast.error("Couldn't copy the link");
    }
  };

  const handleNative = async () => {
    const ok = await nativeShare({ title, text, url });
    if (!ok && !canNativeShare()) await handleCopy();
  };

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <button
        type="button"
        className="share-btn"
        aria-label="Copy link"
        data-ocid={`${ocidPrefix}.copy.button`}
        onClick={() => void handleCopy()}
      >
        {copied ? (
          <Check className="h-4 w-4 text-accent" strokeWidth={1.5} />
        ) : (
          <Link2 className="h-4 w-4" strokeWidth={1.5} />
        )}
      </button>
      <button
        type="button"
        className="share-btn"
        aria-label="Share to X"
        data-ocid={`${ocidPrefix}.x.button`}
        onClick={() => shareToX(text, url)}
      >
        <SiX className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {canNativeShare() && (
        <button
          type="button"
          className="share-btn"
          aria-label="Share"
          data-ocid={`${ocidPrefix}.native.button`}
          onClick={() => void handleNative()}
        >
          <Send className="h-4 w-4" strokeWidth={1.5} />
        </button>
      )}
    </div>
  );
}
