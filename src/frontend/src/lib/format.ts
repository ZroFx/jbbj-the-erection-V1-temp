/** Shared formatters for JBBJ amounts, market caps and nanosecond timestamps. */

const NS_PER_MS = 1_000_000n;

/** Convert a backend nanosecond timestamp into a JS Date (null when invalid). */
export function timestampToDate(timestamp: bigint): Date | null {
  const date = new Date(Number(timestamp / NS_PER_MS));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Convert a JS Date into a backend nanosecond timestamp. */
export function dateToTimestamp(date: Date): bigint {
  return BigInt(date.getTime()) * NS_PER_MS;
}

/** Current time as a backend nanosecond timestamp. */
export function nowTimestamp(): bigint {
  return BigInt(Date.now()) * NS_PER_MS;
}

const intFormatter = new Intl.NumberFormat("en-US");

/** 184000n -> "184,000" (or "184,000 JBBJ" with unit). */
export function formatJbbj(amount: bigint, withUnit = false): string {
  const value = intFormatter.format(amount);
  return withUnit ? `${value} JBBJ` : value;
}

const compactUsd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});

/** 2400000n -> "$2.4M". */
export function formatMarketCap(value: bigint): string {
  return compactUsd.format(Number(value));
}

/** Market-cap target label; `undefined` means the pledge triggers immediately. */
export function formatMcTarget(target?: bigint): string {
  return target === undefined ? "Immediate" : formatMarketCap(target);
}

export interface Countdown {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalMs: number;
  expired: boolean;
}

/** Break the time until `deadline` (ns) into countdown parts. */
export function getCountdown(deadline: bigint, nowMs = Date.now()): Countdown {
  const target = timestampToDate(deadline)?.getTime() ?? nowMs;
  const totalMs = Math.max(0, target - nowMs);
  const totalSec = Math.floor(totalMs / 1000);
  return {
    days: Math.floor(totalSec / 86_400),
    hours: Math.floor((totalSec % 86_400) / 3600),
    minutes: Math.floor((totalSec % 3600) / 60),
    seconds: totalSec % 60,
    totalMs,
    expired: totalMs === 0,
  };
}

export function pad2(value: number): string {
  return value.toString().padStart(2, "0");
}

/** "04d 11h 32m 08s" */
export function formatCountdown(c: Countdown): string {
  return `${pad2(c.days)}d ${pad2(c.hours)}h ${pad2(c.minutes)}m ${pad2(c.seconds)}s`;
}

/** "Oct 21, 2026 · 18:00" */
export function formatDeadline(deadline: bigint): string {
  const date = timestampToDate(deadline);
  if (!date) return "—";
  const day = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const time = date.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${day} · ${time}`;
}

/** "Oct 21, 2026" */
export function formatDate(timestamp: bigint): string {
  const date = timestampToDate(timestamp);
  if (!date) return "—";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** "10:42:08 AM" — used on activity rails. */
export function formatClockTime(timestamp: bigint): string {
  const date = timestampToDate(timestamp);
  if (!date) return "—";
  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

const relative = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" });

/** "3 minutes ago", "in 2 days" */
export function formatRelativeTime(
  timestamp: bigint,
  nowMs = Date.now(),
): string {
  const date = timestampToDate(timestamp);
  if (!date) return "—";
  const diffSec = Math.round((date.getTime() - nowMs) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 60) return relative.format(diffSec, "second");
  if (abs < 3600) return relative.format(Math.round(diffSec / 60), "minute");
  if (abs < 86_400) return relative.format(Math.round(diffSec / 3600), "hour");
  if (abs < 2_592_000)
    return relative.format(Math.round(diffSec / 86_400), "day");
  return formatDate(timestamp);
}

/** Initials for avatar fallbacks: "night_rider" -> "NR". */
export function initialsFor(name: string): string {
  const parts = name
    .replace(/^@/, "")
    .split(/[\s._-]+/)
    .filter(Boolean);
  const letters =
    parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2);
  return letters.toUpperCase() || "?";
}
