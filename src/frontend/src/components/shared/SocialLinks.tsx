import { cn } from "@/lib/utils";
import type { IconType } from "react-icons";
import { SiInstagram, SiTiktok, SiX, SiYoutube } from "react-icons/si";

interface SocialLinksProps {
  x?: string;
  youtube?: string;
  tiktok?: string;
  instagram?: string;
  className?: string;
  ocidPrefix?: string;
}

type Network = "x" | "youtube" | "tiktok" | "instagram";

const NETWORKS: {
  key: Network;
  label: string;
  Icon: IconType;
  base: string;
}[] = [
  { key: "x", label: "X", Icon: SiX, base: "https://x.com/" },
  {
    key: "youtube",
    label: "YouTube",
    Icon: SiYoutube,
    base: "https://www.youtube.com/@",
  },
  {
    key: "tiktok",
    label: "TikTok",
    Icon: SiTiktok,
    base: "https://www.tiktok.com/@",
  },
  {
    key: "instagram",
    label: "Instagram",
    Icon: SiInstagram,
    base: "https://www.instagram.com/",
  },
];

/** Accepts a full URL or a bare handle ("@name" / "name"). */
export function socialUrl(base: string, value: string): string {
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return base + encodeURIComponent(trimmed.replace(/^@/, ""));
}

/** Row of outbound social icons; renders nothing when no links are set. */
export function SocialLinks({
  className,
  ocidPrefix = "social",
  ...links
}: SocialLinksProps) {
  const present = NETWORKS.filter((n) => links[n.key]?.trim());
  if (present.length === 0) return null;

  return (
    <ul className={cn("flex items-center gap-1", className)}>
      {present.map(({ key, label, Icon, base }) => (
        <li key={key}>
          <a
            href={socialUrl(base, links[key] ?? "")}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${label} profile`}
            data-ocid={`${ocidPrefix}.${key}.link`}
            className="flex h-9 w-9 items-center justify-center rounded-sm text-foreground/60 outline-none transition-smooth hover:-translate-y-0.5 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </a>
        </li>
      ))}
    </ul>
  );
}
